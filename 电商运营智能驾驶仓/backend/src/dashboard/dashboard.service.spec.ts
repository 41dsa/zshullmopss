import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { Repository } from 'typeorm';
import { AgentWorkerClient } from '../common/agent/agent-worker.client';
import { DiagnosisReport } from '../platform/entities/diagnosis-report.entity';
import { OrderDailyStat } from '../platform/entities/order-daily-stat.entity';
import { PlatformConnection } from '../platform/entities/platform-connection.entity';
import { Product } from '../platform/entities/product.entity';
import { SalesDailyStat } from '../platform/entities/sales-daily-stat.entity';
import { DASHBOARD_CACHE_KEY } from '../platform/sync/sync-queue.constants';
import { DashboardService } from './dashboard.service';

describe('DashboardService', () => {
  const connectionRepository = {
    find: jest.fn<(...args: unknown[]) => Promise<PlatformConnection[]>>(),
  };
  const salesRepository = {
    findOne: jest.fn<(...args: unknown[]) => Promise<SalesDailyStat | null>>(),
  };
  const orderRepository = {
    findOne: jest.fn<(...args: unknown[]) => Promise<OrderDailyStat | null>>(),
  };
  const diagnosisRepository = {
    find: jest.fn<(...args: unknown[]) => Promise<DiagnosisReport[]>>(),
    create: jest.fn((value: unknown) => value),
    save: jest.fn(async (value: unknown) => value),
  };
  const productRepository = {
    find: jest.fn<(...args: unknown[]) => Promise<Product[]>>(),
  };
  const redis = {
    status: 'ready',
    get: jest.fn<(...args: unknown[]) => Promise<string | null>>(),
    set: jest.fn<(...args: unknown[]) => Promise<'OK'>>(),
    connect: jest.fn<(...args: unknown[]) => Promise<void>>(),
  };
  const agentWorkerClient = {
    invoke: jest.fn<(...args: unknown[]) => Promise<unknown>>(),
  };

  let service: DashboardService;

  beforeEach(() => {
    jest.clearAllMocks();
    redis.status = 'ready';
    redis.get.mockResolvedValue(null);
    redis.set.mockResolvedValue('OK');
    service = new DashboardService(
      connectionRepository as unknown as Repository<PlatformConnection>,
      salesRepository as unknown as Repository<SalesDailyStat>,
      orderRepository as unknown as Repository<OrderDailyStat>,
      diagnosisRepository as unknown as Repository<DiagnosisReport>,
      productRepository as unknown as Repository<Product>,
      redis as never,
      agentWorkerClient as unknown as AgentWorkerClient,
    );
  });

  it('returns empty overview when no connection', async () => {
    connectionRepository.find.mockResolvedValue([]);
    const result = await service.getOverview('wow');
    expect(result.empty).toBe(true);
    expect(result.gmv).toBe(0);
    expect(redis.set).toHaveBeenCalled();
  });

  it('aggregates today metrics and wow change rates', async () => {
    const today = new Date().toISOString().slice(0, 10);
    connectionRepository.find.mockResolvedValue([{ id: '1' } as PlatformConnection]);
    salesRepository.findOne.mockImplementation(async (options: unknown) => {
      const where = (options as { where: { statDate: string } }).where;
      if (where.statDate === today) {
        return {
          gmvCent: '2000000',
          grossProfitCent: '600000',
          dataUpdatedAt: new Date('2026-08-10T02:00:00.000Z'),
        } as SalesDailyStat;
      }
      return {
        gmvCent: '1000000',
        grossProfitCent: '300000',
        dataUpdatedAt: new Date('2026-08-03T02:00:00.000Z'),
      } as SalesDailyStat;
    });
    orderRepository.findOne.mockImplementation(async (options: unknown) => {
      const where = (options as { where: { statDate: string } }).where;
      if (where.statDate === today) {
        return {
          orderCount: '100',
          dataUpdatedAt: new Date('2026-08-10T02:00:00.000Z'),
        } as OrderDailyStat;
      }
      return {
        orderCount: '50',
        dataUpdatedAt: new Date('2026-08-03T02:00:00.000Z'),
      } as OrderDailyStat;
    });

    const result = await service.getOverview('wow');
    expect(result.empty).toBe(false);
    expect(result.gmv).toBe(2000000);
    expect(redis.set).toHaveBeenCalledWith(
      DASHBOARD_CACHE_KEY,
      expect.any(String),
      'EX',
      300,
    );
  });

  it('returns cached overview without hitting repositories', async () => {
    const cached = {
      gmv: 1,
      orderCount: 2,
      grossProfit: 3,
      gmvChangeRate: 0.1,
      orderChangeRate: 0.2,
      profitChangeRate: 0.3,
      dataUpdatedAt: '2026-08-10T00:00:00.000Z',
      compareType: 'wow' as const,
      statDate: '2026-08-10',
      empty: false,
    };
    redis.get.mockResolvedValue(JSON.stringify(cached));

    const result = await service.getOverview('wow');
    expect(result).toEqual(cached);
    expect(connectionRepository.find).not.toHaveBeenCalled();
  });

  it('returns empty diagnosis highlights when no products and no reports', async () => {
    diagnosisRepository.find.mockResolvedValue([]);
    productRepository.find.mockResolvedValue([]);
    const result = await service.listDiagnosisHighlights(5, false);
    expect(result).toEqual({ list: [], generated: false, llmMode: null });
    expect(agentWorkerClient.invoke).not.toHaveBeenCalled();
  });

  it('calls agent worker and persists when no high reports', async () => {
    diagnosisRepository.find
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        {
          id: '11',
          productId: '2',
          problem: '转化率下降',
          reasonJson: ['竞品降价'],
          suggestionsJson: ['调价'],
          priority: 'high',
          createdAt: new Date('2026-08-10T03:00:00.000Z'),
        } as DiagnosisReport,
      ]);
    productRepository.find
      .mockResolvedValueOnce([{ id: '2', productName: '模拟商品·无线蓝牙耳机' } as Product])
      .mockResolvedValueOnce([{ id: '2', productName: '模拟商品·无线蓝牙耳机' } as Product]);
    agentWorkerClient.invoke.mockResolvedValue({
      status: 'ok',
      diagnosis: {
        problem: '转化率下降',
        reasons: ['竞品降价'],
        suggestions: ['调价'],
        priority: 'high',
        evidence: [],
      },
      llm: { mode: 'mock' },
    });

    const result = await service.listDiagnosisHighlights(5, false);
    expect(agentWorkerClient.invoke).toHaveBeenCalledWith('diagnose', {
      sceneCode: 'diagnose',
      payload: { productId: 2 },
    });
    expect(diagnosisRepository.save).toHaveBeenCalled();
    expect(result.generated).toBe(true);
    expect(result.llmMode).toBe('mock');
    expect(result.list[0]?.reportId).toBe(11);
  });

  it('skips agent when high reports already exist and refresh=false', async () => {
    diagnosisRepository.find.mockResolvedValue([
      {
        id: '9',
        productId: '2',
        problem: '已有报告',
        reasonJson: ['a'],
        suggestionsJson: ['b'],
        priority: 'high',
        createdAt: new Date('2026-08-10T03:00:00.000Z'),
      } as DiagnosisReport,
    ]);
    productRepository.find.mockResolvedValue([
      { id: '2', productName: '模拟商品·无线蓝牙耳机' } as Product,
    ]);

    const result = await service.listDiagnosisHighlights(5, false);
    expect(agentWorkerClient.invoke).not.toHaveBeenCalled();
    expect(result.generated).toBe(false);
    expect(result.list).toHaveLength(1);
  });
});
