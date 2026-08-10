import { Inject, Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import Redis from 'ioredis';
import { Repository } from 'typeorm';
import { OrderDailyStat } from '../platform/entities/order-daily-stat.entity';
import { PlatformConnection } from '../platform/entities/platform-connection.entity';
import { SalesDailyStat } from '../platform/entities/sales-daily-stat.entity';
import { DASHBOARD_CACHE_KEY } from '../platform/sync/sync-queue.constants';
import { REDIS_CLIENT } from '../redis/redis.constants';
import { OverviewCompareType } from './dto/overview.query.dto';

/** 首页概览缓存 TTL（秒） */
export const OVERVIEW_CACHE_TTL_SECONDS = 300;

export interface DailyOverviewMetrics {
  gmv: number;
  orderCount: number;
  grossProfit: number;
  gmvChangeRate: number | null;
  orderChangeRate: number | null;
  profitChangeRate: number | null;
  dataUpdatedAt: string | null;
  compareType: OverviewCompareType;
  statDate: string | null;
  empty: boolean;
}

@Injectable()
export class DashboardService {
  private readonly logger = new Logger(DashboardService.name);

  constructor(
    @InjectRepository(PlatformConnection)
    private readonly connectionRepository: Repository<PlatformConnection>,
    @InjectRepository(SalesDailyStat)
    private readonly salesRepository: Repository<SalesDailyStat>,
    @InjectRepository(OrderDailyStat)
    private readonly orderRepository: Repository<OrderDailyStat>,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
  ) {}

  async getOverview(compareType: OverviewCompareType = 'wow'): Promise<DailyOverviewMetrics> {
    const cacheKey = overviewCacheKey(compareType);
    const cached = await this.readCache(cacheKey);
    if (cached) {
      return cached;
    }

    const overview = await this.buildOverview(compareType);
    await this.writeCache(cacheKey, overview);
    return overview;
  }

  private async buildOverview(compareType: OverviewCompareType): Promise<DailyOverviewMetrics> {
    const connectionId = await this.resolveConnectionId();
    if (!connectionId) {
      return emptyOverview(compareType);
    }

    const statDate = utcToday();
    const compareDate =
      compareType === 'dod' ? shiftUtcDate(statDate, -1) : shiftUtcDate(statDate, -7);

    const [currentSales, compareSales, currentOrders, compareOrders] = await Promise.all([
      this.salesRepository.findOne({ where: { connectionId, statDate } }),
      this.salesRepository.findOne({ where: { connectionId, statDate: compareDate } }),
      this.orderRepository.findOne({ where: { connectionId, statDate } }),
      this.orderRepository.findOne({ where: { connectionId, statDate: compareDate } }),
    ]);

    if (!currentSales && !currentOrders) {
      return emptyOverview(compareType);
    }

    const gmv = currentSales ? toNumber(currentSales.gmvCent) : 0;
    const grossProfit = currentSales ? toNumber(currentSales.grossProfitCent) : 0;
    const orderCount = currentOrders ? toNumber(currentOrders.orderCount) : 0;
    const compareGmv = compareSales ? toNumber(compareSales.gmvCent) : null;
    const compareProfit = compareSales ? toNumber(compareSales.grossProfitCent) : null;
    const compareOrderCount = compareOrders ? toNumber(compareOrders.orderCount) : null;

    const updatedCandidates = [
      currentSales?.dataUpdatedAt,
      currentOrders?.dataUpdatedAt,
    ].filter((value): value is Date => value != null);

    return {
      gmv,
      orderCount,
      grossProfit,
      gmvChangeRate: changeRate(gmv, compareGmv),
      orderChangeRate: changeRate(orderCount, compareOrderCount),
      profitChangeRate: changeRate(grossProfit, compareProfit),
      dataUpdatedAt:
        updatedCandidates.length === 0
          ? null
          : new Date(Math.max(...updatedCandidates.map((d) => d.getTime()))).toISOString(),
      compareType,
      statDate,
      empty: false,
    };
  }

  private async readCache(cacheKey: string): Promise<DailyOverviewMetrics | null> {
    try {
      await this.ensureRedisReady();
      const raw = await this.redis.get(cacheKey);
      if (!raw) {
        return null;
      }
      return JSON.parse(raw) as DailyOverviewMetrics;
    } catch (error) {
      this.logger.warn(
        `overview cache read skipped: ${error instanceof Error ? error.message : String(error)}`,
      );
      return null;
    }
  }

  private async writeCache(cacheKey: string, overview: DailyOverviewMetrics): Promise<void> {
    try {
      await this.ensureRedisReady();
      await this.redis.set(cacheKey, JSON.stringify(overview), 'EX', OVERVIEW_CACHE_TTL_SECONDS);
    } catch (error) {
      this.logger.warn(
        `overview cache write skipped: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  private async resolveConnectionId(): Promise<string | null> {
    const rows = await this.connectionRepository.find({
      order: { id: 'ASC' },
      take: 1,
    });
    return rows[0]?.id ?? null;
  }

  private async ensureRedisReady(): Promise<void> {
    if (this.redis.status === 'ready') {
      return;
    }
    if (this.redis.status === 'connecting') {
      await new Promise<void>((resolve, reject) => {
        const onReady = () => {
          cleanup();
          resolve();
        };
        const onError = (error: Error) => {
          cleanup();
          reject(error);
        };
        const cleanup = () => {
          this.redis.off('ready', onReady);
          this.redis.off('error', onError);
        };
        this.redis.once('ready', onReady);
        this.redis.once('error', onError);
      });
      return;
    }
    await this.redis.connect();
  }
}

export function overviewCacheKey(compareType: OverviewCompareType): string {
  return compareType === 'wow' ? DASHBOARD_CACHE_KEY : `${DASHBOARD_CACHE_KEY}:${compareType}`;
}

function emptyOverview(compareType: OverviewCompareType): DailyOverviewMetrics {
  return {
    gmv: 0,
    orderCount: 0,
    grossProfit: 0,
    gmvChangeRate: null,
    orderChangeRate: null,
    profitChangeRate: null,
    dataUpdatedAt: null,
    compareType,
    statDate: null,
    empty: true,
  };
}

function utcToday(): string {
  return new Date().toISOString().slice(0, 10);
}

function shiftUtcDate(isoDate: string, dayDelta: number): string {
  const date = new Date(`${isoDate}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + dayDelta);
  return date.toISOString().slice(0, 10);
}

function toNumber(value: string | number): number {
  return typeof value === 'number' ? value : Number(value);
}

function changeRate(current: number, previous: number | null): number | null {
  if (previous == null || previous === 0) {
    return null;
  }
  return (current - previous) / previous;
}
