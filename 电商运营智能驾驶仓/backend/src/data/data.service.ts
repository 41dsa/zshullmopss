import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, Repository } from 'typeorm';
import { CompetitorSnapshot } from '../platform/entities/competitor-snapshot.entity';
import { OrderDailyStat } from '../platform/entities/order-daily-stat.entity';
import { PlatformConnection } from '../platform/entities/platform-connection.entity';
import { ProductDailyStat } from '../platform/entities/product-daily-stat.entity';
import { ProductReviewSummary } from '../platform/entities/product-review-summary.entity';
import { Product } from '../platform/entities/product.entity';
import { SalesDailyStat } from '../platform/entities/sales-daily-stat.entity';
import { TrafficDailyStat } from '../platform/entities/traffic-daily-stat.entity';

/** 单次查询允许的最大日跨度（含起止日） */
export const MAX_DATA_RANGE_DAYS = 93;
/** 商品近期指标摘要默认天数 */
export const PRODUCT_METRICS_LOOKBACK_DAYS = 7;

export interface SalesRowView {
  statDate: string;
  gmvCent: number;
  grossProfitCent: number;
  productSalesQty: number;
  dataUpdatedAt: string;
}

export interface OrderRowView {
  statDate: string;
  orderCount: number;
  avgOrderValueCent: number | null;
  dataUpdatedAt: string;
}

export interface TrafficRowView {
  statDate: string;
  pv: number;
  uv: number | null;
  searchTraffic: number | null;
  clickCount: number | null;
  dataUpdatedAt: string;
}

@Injectable()
export class DataService {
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
    @InjectRepository(ProductReviewSummary)
    private readonly reviewRepository: Repository<ProductReviewSummary>,
    @InjectRepository(CompetitorSnapshot)
    private readonly competitorRepository: Repository<CompetitorSnapshot>,
  ) {}

  async listSales(
    startDate: string,
    endDate: string,
    productId?: number,
  ): Promise<{ list: SalesRowView[]; dataUpdatedAt: string | null }> {
    this.assertDateRange(startDate, endDate);

    if (productId != null) {
      const product = await this.productRepository.findOne({
        where: { id: String(productId) },
      });
      if (!product) {
        return { list: [], dataUpdatedAt: null };
      }
      const rows = await this.productDailyRepository.find({
        where: {
          productId: product.id,
          statDate: Between(startDate, endDate),
        },
        order: { statDate: 'DESC' },
      });
      const list = rows.map((row) => ({
        statDate: normalizeDate(row.statDate),
        gmvCent: toNumber(row.salesAmountCent),
        grossProfitCent: 0,
        productSalesQty: toNumber(row.salesQty),
        dataUpdatedAt: row.dataUpdatedAt.toISOString(),
      }));
      return { list, dataUpdatedAt: maxUpdatedAt(list.map((item) => item.dataUpdatedAt)) };
    }

    const connectionId = await this.resolveConnectionId();
    if (!connectionId) {
      return { list: [], dataUpdatedAt: null };
    }

    const rows = await this.salesRepository.find({
      where: {
        connectionId,
        statDate: Between(startDate, endDate),
      },
      order: { statDate: 'DESC' },
    });
    const list = rows.map((row) => ({
      statDate: normalizeDate(row.statDate),
      gmvCent: toNumber(row.gmvCent),
      grossProfitCent: toNumber(row.grossProfitCent),
      productSalesQty: toNumber(row.productSalesQty),
      dataUpdatedAt: row.dataUpdatedAt.toISOString(),
    }));
    return { list, dataUpdatedAt: maxUpdatedAt(list.map((item) => item.dataUpdatedAt)) };
  }

  async listOrders(
    startDate: string,
    endDate: string,
  ): Promise<{ list: OrderRowView[]; dataUpdatedAt: string | null }> {
    this.assertDateRange(startDate, endDate);
    const connectionId = await this.resolveConnectionId();
    if (!connectionId) {
      return { list: [], dataUpdatedAt: null };
    }

    const rows = await this.orderRepository.find({
      where: {
        connectionId,
        statDate: Between(startDate, endDate),
      },
      order: { statDate: 'DESC' },
    });
    const list = rows.map((row) => ({
      statDate: normalizeDate(row.statDate),
      orderCount: toNumber(row.orderCount),
      avgOrderValueCent: row.avgOrderValueCent == null ? null : toNumber(row.avgOrderValueCent),
      dataUpdatedAt: row.dataUpdatedAt.toISOString(),
    }));
    return { list, dataUpdatedAt: maxUpdatedAt(list.map((item) => item.dataUpdatedAt)) };
  }

  async getProduct(productId: number) {
    const product = await this.productRepository.findOne({
      where: { id: String(productId) },
    });
    if (!product) {
      throw new NotFoundException('商品不存在');
    }

    const endDate = new Date();
    endDate.setUTCHours(0, 0, 0, 0);
    const startDate = new Date(endDate);
    startDate.setUTCDate(endDate.getUTCDate() - (PRODUCT_METRICS_LOOKBACK_DAYS - 1));
    const rangeStart = startDate.toISOString().slice(0, 10);
    const rangeEnd = endDate.toISOString().slice(0, 10);

    const dailyRows = await this.productDailyRepository.find({
      where: {
        productId: product.id,
        statDate: Between(rangeStart, rangeEnd),
      },
      order: { statDate: 'DESC' },
    });

    const daily = dailyRows.map((row) => ({
      statDate: normalizeDate(row.statDate),
      salesAmountCent: toNumber(row.salesAmountCent),
      salesQty: toNumber(row.salesQty),
      conversionRate: row.conversionRate == null ? null : Number(row.conversionRate),
      searchTraffic: row.searchTraffic == null ? null : toNumber(row.searchTraffic),
      clickRate: row.clickRate == null ? null : Number(row.clickRate),
      trendFlag: row.trendFlag,
      dataUpdatedAt: row.dataUpdatedAt.toISOString(),
    }));

    const salesAmountCent = daily.reduce((sum, row) => sum + row.salesAmountCent, 0);
    const salesQty = daily.reduce((sum, row) => sum + row.salesQty, 0);
    const conversionSamples = daily
      .map((row) => row.conversionRate)
      .filter((value): value is number => value != null);
    const conversionRate =
      conversionSamples.length === 0
        ? null
        : conversionSamples.reduce((sum, value) => sum + value, 0) / conversionSamples.length;
    const searchTraffic = daily.reduce(
      (sum, row) => sum + (row.searchTraffic ?? 0),
      0,
    );
    const metricsMissing = daily.length === 0;

    const review = await this.reviewRepository.findOne({
      where: { productId: product.id },
    });
    const competitors = await this.competitorRepository.find({
      where: { productId: product.id },
      order: { capturedAt: 'DESC' },
      take: 5,
    });

    return {
      id: Number(product.id),
      connectionId: Number(product.connectionId),
      externalProductId: product.externalProductId,
      productName: product.productName,
      categoryName: product.categoryName,
      priceCent: product.priceCent == null ? null : toNumber(product.priceCent),
      aiScore: product.aiScore == null ? null : Number(product.aiScore),
      status: product.status,
      metricsSummary: {
        rangeStart,
        rangeEnd,
        salesAmountCent,
        salesQty,
        conversionRate,
        searchTraffic: metricsMissing ? null : searchTraffic,
        trendFlag: daily[0]?.trendFlag ?? null,
        dataUpdatedAt: maxUpdatedAt(daily.map((row) => row.dataUpdatedAt)),
        metricsMissing,
        daily,
      },
      reviewSummary: review
        ? {
            ratingAvg: review.ratingAvg == null ? null : Number(review.ratingAvg),
            reviewCount: review.reviewCount == null ? null : toNumber(review.reviewCount),
            summaryText: review.summaryText,
            updatedAt: review.updatedAt.toISOString(),
          }
        : null,
      competitorSnapshots: competitors.map((item) => ({
        competitorName: item.competitorName,
        competitorPriceCent:
          item.competitorPriceCent == null ? null : toNumber(item.competitorPriceCent),
        capturedAt: item.capturedAt.toISOString(),
      })),
    };
  }

  async listTraffic(
    startDate: string,
    endDate: string,
    productId?: number,
  ): Promise<{ list: TrafficRowView[]; dataUpdatedAt: string | null }> {
    this.assertDateRange(startDate, endDate);

    if (productId != null) {
      const product = await this.productRepository.findOne({
        where: { id: String(productId) },
      });
      if (!product) {
        return { list: [], dataUpdatedAt: null };
      }
      const rows = await this.productDailyRepository.find({
        where: {
          productId: product.id,
          statDate: Between(startDate, endDate),
        },
        order: { statDate: 'DESC' },
      });
      const list = rows.map((row) => ({
        statDate: normalizeDate(row.statDate),
        pv: 0,
        uv: null,
        searchTraffic: row.searchTraffic == null ? null : toNumber(row.searchTraffic),
        clickCount: null,
        dataUpdatedAt: row.dataUpdatedAt.toISOString(),
      }));
      return { list, dataUpdatedAt: maxUpdatedAt(list.map((item) => item.dataUpdatedAt)) };
    }

    const connectionId = await this.resolveConnectionId();
    if (!connectionId) {
      return { list: [], dataUpdatedAt: null };
    }

    const rows = await this.trafficRepository.find({
      where: {
        connectionId,
        statDate: Between(startDate, endDate),
      },
      order: { statDate: 'DESC' },
    });
    const list = rows.map((row) => ({
      statDate: normalizeDate(row.statDate),
      pv: toNumber(row.pv),
      uv: row.uv == null ? null : toNumber(row.uv),
      searchTraffic: row.searchTraffic == null ? null : toNumber(row.searchTraffic),
      clickCount: row.clickCount == null ? null : toNumber(row.clickCount),
      dataUpdatedAt: row.dataUpdatedAt.toISOString(),
    }));
    return { list, dataUpdatedAt: maxUpdatedAt(list.map((item) => item.dataUpdatedAt)) };
  }

  private assertDateRange(startDate: string, endDate: string): void {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
      throw new BadRequestException('startDate/endDate 须为 YYYY-MM-DD');
    }
    const start = parseUtcDate(startDate);
    const end = parseUtcDate(endDate);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
      throw new BadRequestException('日期无效');
    }
    if (start.getTime() > end.getTime()) {
      throw new BadRequestException('startDate 不能晚于 endDate');
    }
    const daySpan =
      Math.floor((end.getTime() - start.getTime()) / (24 * 60 * 60 * 1000)) + 1;
    if (daySpan > MAX_DATA_RANGE_DAYS) {
      throw new BadRequestException(`日期范围不能超过 ${MAX_DATA_RANGE_DAYS} 天`);
    }
  }

  private async resolveConnectionId(): Promise<string | null> {
    const rows = await this.connectionRepository.find({
      order: { id: 'ASC' },
      take: 1,
    });
    return rows[0]?.id ?? null;
  }
}

function parseUtcDate(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

function normalizeDate(value: string | Date): string {
  if (typeof value === 'string') {
    return value.slice(0, 10);
  }
  return value.toISOString().slice(0, 10);
}

function toNumber(value: string | number): number {
  return typeof value === 'number' ? value : Number(value);
}

function maxUpdatedAt(values: string[]): string | null {
  if (values.length === 0) {
    return null;
  }
  return values.reduce((latest, current) => (current > latest ? current : latest));
}
