import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { OrderDailyStat } from '../entities/order-daily-stat.entity';
import { ProductDailyStat } from '../entities/product-daily-stat.entity';
import { Product } from '../entities/product.entity';
import { SalesDailyStat } from '../entities/sales-daily-stat.entity';
import { TrafficDailyStat } from '../entities/traffic-daily-stat.entity';
import { PlatformAdapter, SyncPullStats } from './platform-adapter';

const MOCK_PRODUCTS = [
  {
    externalProductId: 'MOCK-1001',
    productName: '模拟商品·智能保温杯',
    categoryName: '日用百货',
    priceCent: 8900,
    aiScore: 45,
  },
  {
    externalProductId: 'MOCK-1002',
    productName: '模拟商品·无线蓝牙耳机',
    categoryName: '数码配件',
    priceCent: 15900,
    aiScore: 72,
  },
  {
    externalProductId: 'MOCK-1003',
    productName: '模拟商品·轻薄羽绒服',
    categoryName: '服饰鞋包',
    priceCent: 29900,
    aiScore: 88,
  },
] as const;

@Injectable()
export class MockPlatformAdapter implements PlatformAdapter {
  readonly name = 'mock';

  constructor(
    @InjectRepository(SalesDailyStat)
    private readonly salesRepository: Repository<SalesDailyStat>,
    @InjectRepository(OrderDailyStat)
    private readonly orderRepository: Repository<OrderDailyStat>,
    @InjectRepository(TrafficDailyStat)
    private readonly trafficRepository: Repository<TrafficDailyStat>,
    @InjectRepository(Product)
    private readonly productRepository: Repository<Product>,
    @InjectRepository(ProductDailyStat)
    private readonly productDailyRepository: Repository<ProductDailyStat>,
  ) {}

  async pullAndPersist(
    connectionId: string,
    jobType: 'full' | 'incremental',
  ): Promise<SyncPullStats> {
    // 全量拉 14 天：首页 wow（较上周同日）有对照数据
    const dayCount = jobType === 'full' ? 14 : 1;
    const dates = buildRecentDates(dayCount);
    const now = new Date();

    for (const [index, statDate] of dates.entries()) {
      const dayFactor = dayCount - index;
      await this.salesRepository.upsert(
        {
          connectionId,
          statDate,
          gmvCent: String(1200000 + dayFactor * 85000),
          grossProfitCent: String(360000 + dayFactor * 22000),
          productSalesQty: String(80 + dayFactor * 12),
          dataUpdatedAt: now,
        },
        ['connectionId', 'statDate'],
      );

      const orderCount = 40 + dayFactor * 5;
      const gmv = 1200000 + dayFactor * 85000;
      await this.orderRepository.upsert(
        {
          connectionId,
          statDate,
          orderCount: String(orderCount),
          avgOrderValueCent: String(Math.round(gmv / orderCount)),
          dataUpdatedAt: now,
        },
        ['connectionId', 'statDate'],
      );

      await this.trafficRepository.upsert(
        {
          connectionId,
          statDate,
          pv: String(18000 + dayFactor * 900),
          uv: String(6200 + dayFactor * 280),
          searchTraffic: String(3100 + dayFactor * 120),
          clickCount: String(2400 + dayFactor * 90),
          dataUpdatedAt: now,
        },
        ['connectionId', 'statDate'],
      );
    }

    let productDailyRows = 0;
    for (const item of MOCK_PRODUCTS) {
      await this.productRepository.upsert(
        {
          connectionId,
          externalProductId: item.externalProductId,
          productName: item.productName,
          categoryName: item.categoryName,
          priceCent: String(item.priceCent),
          aiScore: String(item.aiScore),
          status: 'on_sale',
          rawJson: { source: 'mock-adapter', jobType },
          updatedAt: now,
        },
        ['connectionId', 'externalProductId'],
      );

      const product = await this.productRepository.findOneOrFail({
        where: { connectionId, externalProductId: item.externalProductId },
      });

      for (const [index, statDate] of dates.entries()) {
        const dayFactor = dayCount - index;
        await this.productDailyRepository.upsert(
          {
            productId: product.id,
            statDate,
            salesAmountCent: String(item.priceCent * (8 + dayFactor)),
            salesQty: String(8 + dayFactor),
            conversionRate: '0.0320',
            searchTraffic: String(400 + dayFactor * 20),
            clickRate: '0.0850',
            trendFlag: dayFactor > 3 ? 'up' : 'flat',
            dataUpdatedAt: now,
          },
          ['productId', 'statDate'],
        );
        productDailyRows += 1;
      }
    }

    return {
      salesDays: dates.length,
      orderDays: dates.length,
      trafficDays: dates.length,
      products: MOCK_PRODUCTS.length,
      productDailyRows,
      dataUpdatedAt: now.toISOString(),
      adapter: this.name,
    };
  }
}

function buildRecentDates(dayCount: number): string[] {
  const dates: string[] = [];
  const cursor = new Date();
  cursor.setUTCHours(0, 0, 0, 0);
  for (let offset = 0; offset < dayCount; offset += 1) {
    const day = new Date(cursor);
    day.setUTCDate(cursor.getUTCDate() - offset);
    dates.push(day.toISOString().slice(0, 10));
  }
  return dates;
}
