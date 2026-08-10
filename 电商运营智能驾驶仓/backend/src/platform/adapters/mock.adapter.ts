import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { OrderDailyStat } from '../entities/order-daily-stat.entity';
import { PlatformConnection } from '../entities/platform-connection.entity';
import { ProductDailyStat } from '../entities/product-daily-stat.entity';
import { Product } from '../entities/product.entity';
import { SalesDailyStat } from '../entities/sales-daily-stat.entity';
import { TrafficDailyStat } from '../entities/traffic-daily-stat.entity';
import { PlatformAdapter, SyncPullStats } from './platform-adapter';

interface MockPlatformProfile {
  label: string;
  gmvBase: number;
  profitBase: number;
  qtyBase: number;
  orderBase: number;
  productPrefix: string;
  externalPrefix: string;
  products: ReadonlyArray<{
    suffix: string;
    productName: string;
    categoryName: string;
    priceCent: number;
    aiScore: number;
  }>;
}

const DEFAULT_PROFILE: MockPlatformProfile = {
  label: 'mock',
  gmvBase: 1_000_000,
  profitBase: 300_000,
  qtyBase: 70,
  orderBase: 35,
  productPrefix: '模拟商品',
  externalPrefix: 'MOCK',
  products: [
    {
      suffix: '1001',
      productName: '智能保温杯',
      categoryName: '日用百货',
      priceCent: 8900,
      aiScore: 45,
    },
    {
      suffix: '1002',
      productName: '无线蓝牙耳机',
      categoryName: '数码配件',
      priceCent: 15900,
      aiScore: 72,
    },
    {
      suffix: '1003',
      productName: '轻薄羽绒服',
      categoryName: '服饰鞋包',
      priceCent: 29900,
      aiScore: 88,
    },
  ],
};

const PLATFORM_PROFILES: Record<string, MockPlatformProfile> = {
  douyin: {
    ...DEFAULT_PROFILE,
    label: 'douyin',
    gmvBase: 1_200_000,
    profitBase: 360_000,
    qtyBase: 80,
    orderBase: 40,
    productPrefix: '抖音·',
    externalPrefix: 'DY',
  },
  pinduoduo: {
    ...DEFAULT_PROFILE,
    label: 'pinduoduo',
    gmvBase: 860_000,
    profitBase: 210_000,
    qtyBase: 110,
    orderBase: 95,
    productPrefix: '拼多多·',
    externalPrefix: 'PDD',
    products: [
      {
        suffix: '2001',
        productName: '家用抽纸整箱',
        categoryName: '日用百货',
        priceCent: 3990,
        aiScore: 58,
      },
      {
        suffix: '2002',
        productName: '运动鞋男款',
        categoryName: '服饰鞋包',
        priceCent: 12900,
        aiScore: 66,
      },
      {
        suffix: '2003',
        productName: '儿童益智积木',
        categoryName: '母婴玩具',
        priceCent: 6900,
        aiScore: 74,
      },
    ],
  },
  xiaohongshu: {
    ...DEFAULT_PROFILE,
    label: 'xiaohongshu',
    gmvBase: 520_000,
    profitBase: 180_000,
    qtyBase: 42,
    orderBase: 28,
    productPrefix: '小红书·',
    externalPrefix: 'XHS',
    products: [
      {
        suffix: '3001',
        productName: '护肤精华液',
        categoryName: '美妆护肤',
        priceCent: 19900,
        aiScore: 81,
      },
      {
        suffix: '3002',
        productName: '香氛护手霜',
        categoryName: '美妆护肤',
        priceCent: 6900,
        aiScore: 69,
      },
      {
        suffix: '3003',
        productName: '便携化妆包',
        categoryName: '服饰鞋包',
        priceCent: 8900,
        aiScore: 63,
      },
    ],
  },
};

@Injectable()
export class MockPlatformAdapter implements PlatformAdapter {
  readonly name = 'mock';

  constructor(
    @InjectRepository(PlatformConnection)
    private readonly connectionRepository: Repository<PlatformConnection>,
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
    const connection = await this.connectionRepository.findOne({
      where: { id: connectionId },
    });
    const profile =
      PLATFORM_PROFILES[connection?.platformCode ?? ''] ?? DEFAULT_PROFILE;

    // 全量拉 14 天：首页 wow（较上周同日）有对照数据
    const dayCount = jobType === 'full' ? 14 : 1;
    const dates = buildRecentDates(dayCount);
    const now = new Date();

    for (const [index, statDate] of dates.entries()) {
      const dayFactor = dayCount - index;
      const gmv = profile.gmvBase + dayFactor * 85_000;
      await this.salesRepository.upsert(
        {
          connectionId,
          statDate,
          gmvCent: String(gmv),
          grossProfitCent: String(profile.profitBase + dayFactor * 22_000),
          productSalesQty: String(profile.qtyBase + dayFactor * 12),
          dataUpdatedAt: now,
        },
        ['connectionId', 'statDate'],
      );

      const orderCount = profile.orderBase + dayFactor * 5;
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
          pv: String(18_000 + dayFactor * 900),
          uv: String(6_200 + dayFactor * 280),
          searchTraffic: String(3_100 + dayFactor * 120),
          clickCount: String(2_400 + dayFactor * 90),
          dataUpdatedAt: now,
        },
        ['connectionId', 'statDate'],
      );
    }

    let productDailyRows = 0;
    for (const item of profile.products) {
      const externalProductId = `${profile.externalPrefix}-${item.suffix}`;
      const productName = `${profile.productPrefix}${item.productName}`;
      await this.productRepository.upsert(
        {
          connectionId,
          externalProductId,
          productName,
          categoryName: item.categoryName,
          priceCent: String(item.priceCent),
          aiScore: String(item.aiScore),
          status: 'on_sale',
          rawJson: {
            source: 'mock-adapter',
            platformCode: connection?.platformCode ?? undefined,
            jobType,
          },
          updatedAt: now,
        },
        ['connectionId', 'externalProductId'],
      );

      const product = await this.productRepository.findOneOrFail({
        where: { connectionId, externalProductId },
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
      products: profile.products.length,
      productDailyRows,
      dataUpdatedAt: now.toISOString(),
      adapter: `${this.name}:${profile.label}`,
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
