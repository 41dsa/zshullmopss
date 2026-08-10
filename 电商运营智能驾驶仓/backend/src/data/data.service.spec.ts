import { BadRequestException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { Repository } from 'typeorm';
import { CompetitorSnapshot } from '../platform/entities/competitor-snapshot.entity';
import { OrderDailyStat } from '../platform/entities/order-daily-stat.entity';
import { PlatformConnection } from '../platform/entities/platform-connection.entity';
import { ProductDailyStat } from '../platform/entities/product-daily-stat.entity';
import { ProductReviewSummary } from '../platform/entities/product-review-summary.entity';
import { Product } from '../platform/entities/product.entity';
import { SalesDailyStat } from '../platform/entities/sales-daily-stat.entity';
import { TrafficDailyStat } from '../platform/entities/traffic-daily-stat.entity';
import { DataService, MAX_DATA_RANGE_DAYS } from './data.service';

describe('DataService', () => {
  const connectionRepository = {
    find: jest.fn<(...args: unknown[]) => Promise<PlatformConnection[]>>(),
  };
  const salesRepository = {
    find: jest.fn<(...args: unknown[]) => Promise<SalesDailyStat[]>>(),
  };
  const orderRepository = {
    find: jest.fn<(...args: unknown[]) => Promise<OrderDailyStat[]>>(),
  };
  const trafficRepository = {
    find: jest.fn<(...args: unknown[]) => Promise<TrafficDailyStat[]>>(),
  };
  const productRepository = {
    findOne: jest.fn<(...args: unknown[]) => Promise<Product | null>>(),
  };
  const productDailyRepository = {
    find: jest.fn<(...args: unknown[]) => Promise<ProductDailyStat[]>>(),
  };
  const reviewRepository = {
    findOne: jest.fn<(...args: unknown[]) => Promise<ProductReviewSummary | null>>(),
  };
  const competitorRepository = {
    find: jest.fn<(...args: unknown[]) => Promise<CompetitorSnapshot[]>>(),
  };

  let service: DataService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new DataService(
      connectionRepository as unknown as Repository<PlatformConnection>,
      salesRepository as unknown as Repository<SalesDailyStat>,
      orderRepository as unknown as Repository<OrderDailyStat>,
      trafficRepository as unknown as Repository<TrafficDailyStat>,
      productRepository as unknown as Repository<Product>,
      productDailyRepository as unknown as Repository<ProductDailyStat>,
      reviewRepository as unknown as Repository<ProductReviewSummary>,
      competitorRepository as unknown as Repository<CompetitorSnapshot>,
    );
  });

  it('lists sales with dataUpdatedAt and date filter', async () => {
    connectionRepository.find.mockResolvedValue([{ id: '1' } as PlatformConnection]);
    salesRepository.find.mockResolvedValue([
      {
        statDate: '2026-08-09',
        gmvCent: '10000',
        grossProfitCent: '3000',
        productSalesQty: '12',
        dataUpdatedAt: new Date('2026-08-09T12:00:00.000Z'),
      } as SalesDailyStat,
      {
        statDate: '2026-08-08',
        gmvCent: '9000',
        grossProfitCent: '2700',
        productSalesQty: '10',
        dataUpdatedAt: new Date('2026-08-09T10:00:00.000Z'),
      } as SalesDailyStat,
    ]);

    const result = await service.listSales('2026-08-01', '2026-08-09');
    expect(result.list).toHaveLength(2);
    expect(result.list[0].gmvCent).toBe(10000);
    expect(result.dataUpdatedAt).toBe('2026-08-09T12:00:00.000Z');
  });

  it('rejects oversized date range', async () => {
    await expect(service.listOrders('2026-01-01', '2026-12-31')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(MAX_DATA_RANGE_DAYS).toBe(93);
  });

  it('returns empty list when no connection', async () => {
    connectionRepository.find.mockResolvedValue([]);
    const result = await service.listTraffic('2026-08-01', '2026-08-07');
    expect(result).toEqual({ list: [], dataUpdatedAt: null });
  });

  it('returns product with metrics summary', async () => {
    productRepository.findOne.mockResolvedValue({
      id: '1',
      connectionId: '1',
      externalProductId: 'MOCK-1001',
      productName: '模拟商品·智能保温杯',
      categoryName: '日用百货',
      priceCent: '8900',
      aiScore: null,
      status: 'on_sale',
    } as Product);
    productDailyRepository.find.mockResolvedValue([
      {
        statDate: '2026-08-10',
        salesAmountCent: '10000',
        salesQty: '5',
        conversionRate: '0.03',
        searchTraffic: '100',
        clickRate: '0.08',
        trendFlag: 'up',
        dataUpdatedAt: new Date('2026-08-10T01:00:00.000Z'),
      } as ProductDailyStat,
    ]);
    reviewRepository.findOne.mockResolvedValue(null);
    competitorRepository.find.mockResolvedValue([]);

    const result = await service.getProduct(1);
    expect(result.externalProductId).toBe('MOCK-1001');
    expect(result.metricsSummary.salesQty).toBe(5);
    expect(result.metricsSummary.metricsMissing).toBe(false);
  });

  it('throws 404 when product missing', async () => {
    productRepository.findOne.mockResolvedValue(null);
    await expect(service.getProduct(999)).rejects.toBeInstanceOf(NotFoundException);
  });
});
