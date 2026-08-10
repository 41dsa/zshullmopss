import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { Repository } from 'typeorm';
import { AgentWorkerClient } from '../common/agent/agent-worker.client';
import { DiagnosisReport } from '../platform/entities/diagnosis-report.entity';
import { OrderDailyStat } from '../platform/entities/order-daily-stat.entity';
import { PlatformConnection } from '../platform/entities/platform-connection.entity';
import { Product } from '../platform/entities/product.entity';
import { SalesDailyStat } from '../platform/entities/sales-daily-stat.entity';
import { DashboardService } from './dashboard.service';

function createQb(raw: Record<string, unknown>) {
  const qb = {
    select: jest.fn().mockReturnThis(),
    addSelect: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    getRawOne: jest.fn(async () => raw),
  };
  return qb;
}

describe('DashboardService', () => {
  const connectionRepository = {
    find: jest.fn<(...args: unknown[]) => Promise<PlatformConnection[]>>(),
    findOne: jest.fn<(...args: unknown[]) => Promise<PlatformConnection | null>>(),
  };
  const salesRepository = {
    createQueryBuilder: jest.fn(),
    count: jest.fn(async () => 0),
  };
  const orderRepository = {
    createQueryBuilder: jest.fn(),
    count: jest.fn(async () => 0),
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
    expect(result.connectionScope).toBe('all');
    expect(redis.set).toHaveBeenCalled();
  });

  it('aggregates today metrics across connections', async () => {
    connectionRepository.find.mockResolvedValue([
      { id: '1' } as PlatformConnection,
      { id: '2' } as PlatformConnection,
    ]);
    salesRepository.createQueryBuilder
      .mockReturnValueOnce(
        createQb({
          gmv: '3000000',
          grossProfit: '900000',
          dataUpdatedAt: '2026-08-10T02:00:00.000Z',
          rowCount: '2',
        }),
      )
      .mockReturnValueOnce(
        createQb({
          gmv: '1500000',
          grossProfit: '450000',
          dataUpdatedAt: '2026-08-03T02:00:00.000Z',
          rowCount: '2',
        }),
      );
    orderRepository.createQueryBuilder
      .mockReturnValueOnce(
        createQb({
          orderCount: '150',
          dataUpdatedAt: '2026-08-10T02:00:00.000Z',
          rowCount: '2',
        }),
      )
      .mockReturnValueOnce(
        createQb({
          orderCount: '75',
          dataUpdatedAt: '2026-08-03T02:00:00.000Z',
          rowCount: '2',
        }),
      );

    const result = await service.getOverview('wow');
    expect(result.empty).toBe(false);
    expect(result.gmv).toBe(3000000);
    expect(result.orderCount).toBe(150);
    expect(result.connectionScope).toBe('all');
    expect(result.connectionId).toBeNull();
    expect(redis.set).toHaveBeenCalledWith(
      'dashboard:overview:all',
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
      connectionId: null,
      connectionScope: 'all' as const,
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
