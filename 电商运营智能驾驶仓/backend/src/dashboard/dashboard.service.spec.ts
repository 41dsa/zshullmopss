import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { Repository } from 'typeorm';
import { OrderDailyStat } from '../platform/entities/order-daily-stat.entity';
import { PlatformConnection } from '../platform/entities/platform-connection.entity';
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
  const redis = {
    status: 'ready',
    get: jest.fn<(...args: unknown[]) => Promise<string | null>>(),
    set: jest.fn<(...args: unknown[]) => Promise<'OK'>>(),
    connect: jest.fn<(...args: unknown[]) => Promise<void>>(),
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
      redis as never,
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
    expect(result.orderCount).toBe(100);
    expect(result.grossProfit).toBe(600000);
    expect(result.gmvChangeRate).toBe(1);
    expect(result.orderChangeRate).toBe(1);
    expect(result.profitChangeRate).toBe(1);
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
    expect(salesRepository.findOne).not.toHaveBeenCalled();
  });
});
