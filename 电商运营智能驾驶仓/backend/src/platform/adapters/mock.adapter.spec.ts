import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { Repository } from 'typeorm';
import { OrderDailyStat } from '../entities/order-daily-stat.entity';
import { PlatformConnection } from '../entities/platform-connection.entity';
import { ProductDailyStat } from '../entities/product-daily-stat.entity';
import { Product } from '../entities/product.entity';
import { SalesDailyStat } from '../entities/sales-daily-stat.entity';
import { TrafficDailyStat } from '../entities/traffic-daily-stat.entity';
import { MockPlatformAdapter } from './mock.adapter';

describe('MockPlatformAdapter', () => {
  const upsert = jest.fn(async () => undefined);
  const findOneOrFail = jest.fn(async () => ({ id: '10' }) as Product);

  const connectionRepository = {
    findOne: jest.fn(async () => ({ id: '1', platformCode: 'douyin' }) as PlatformConnection),
  };
  const salesRepository = { upsert };
  const orderRepository = { upsert };
  const trafficRepository = { upsert };
  const productRepository = { upsert, findOneOrFail };
  const productDailyRepository = { upsert };

  let adapter: MockPlatformAdapter;

  beforeEach(() => {
    jest.clearAllMocks();
    adapter = new MockPlatformAdapter(
      connectionRepository as unknown as Repository<PlatformConnection>,
      salesRepository as unknown as Repository<SalesDailyStat>,
      orderRepository as unknown as Repository<OrderDailyStat>,
      trafficRepository as unknown as Repository<TrafficDailyStat>,
      productRepository as unknown as Repository<Product>,
      productDailyRepository as unknown as Repository<ProductDailyStat>,
    );
  });

  it('writes simulated stats without platform write side effects', async () => {
    const stats = await adapter.pullAndPersist('1', 'incremental');
    expect(stats.adapter).toBe('mock:douyin');
    expect(stats.salesDays).toBe(1);
    expect(stats.products).toBe(3);
    expect(stats.dataUpdatedAt).toBeTruthy();
    expect(upsert.mock.calls.length).toBeGreaterThan(0);
  });
});
