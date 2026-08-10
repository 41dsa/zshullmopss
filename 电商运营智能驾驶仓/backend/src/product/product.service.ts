import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, In, Repository } from 'typeorm';
import { PRODUCT_METRICS_LOOKBACK_DAYS } from '../data/data.service';
import { DiagnosisReport } from '../platform/entities/diagnosis-report.entity';
import { OptimizationPlan } from '../platform/entities/optimization-plan.entity';
import { ProductDailyStat } from '../platform/entities/product-daily-stat.entity';
import { ProductOperationLog } from '../platform/entities/product-operation-log.entity';
import { ProductReviewSummary } from '../platform/entities/product-review-summary.entity';
import { Product } from '../platform/entities/product.entity';
import { normalizeEvidenceList } from '../assistant/structured-result';
import { ProductSortBy } from './dto/list-products.query.dto';

export interface ProductListItemView {
  id: number;
  externalProductId: string;
  productName: string;
  categoryName: string | null;
  salesAmount: number;
  salesQty: number;
  conversionRate: number | null;
  trendFlag: string | null;
  aiScore: number | null;
  price: number | null;
  status: string;
}

export interface ProductDetailView {
  basicInfo: ProductListItemView;
  salesPerformance: {
    rangeStart: string;
    rangeEnd: string;
    salesAmount: number;
    salesQty: number;
    conversionRate: number | null;
    metricsMissing: boolean;
    daily: Array<{
      statDate: string;
      salesAmount: number;
      salesQty: number;
      conversionRate: number | null;
    }>;
  };
  trafficAnalysis: {
    rangeStart: string;
    rangeEnd: string;
    searchTraffic: number | null;
    clickRateAvg: number | null;
    metricsMissing: boolean;
    daily: Array<{
      statDate: string;
      searchTraffic: number | null;
      clickRate: number | null;
    }>;
  };
  reviewSummary: {
    ratingAvg: number | null;
    reviewCount: number | null;
    summaryText: string | null;
    updatedAt: string;
  } | null;
  latestDiagnosis: {
    id: number;
    productId: number;
    problem: string;
    reasons: string[];
    suggestions: string[];
    priority: string;
    evidence: Array<Record<string, unknown>>;
    status: string;
    createdAt: string;
  } | null;
  optimizationPlans: Array<{
    id: number;
    diagnosisReportId: number;
    planTitle: string;
    planContent: Record<string, unknown> | unknown[];
    createdAt: string;
  }>;
  operationLogs: Array<{
    id: number;
    actionType: string;
    actionDetail: string | null;
    operatorId: number | null;
    refId: number | null;
    createdAt: string;
  }>;
}

@Injectable()
export class ProductService {
  constructor(
    @InjectRepository(Product)
    private readonly productRepository: Repository<Product>,
    @InjectRepository(ProductDailyStat)
    private readonly productDailyRepository: Repository<ProductDailyStat>,
    @InjectRepository(ProductReviewSummary)
    private readonly reviewRepository: Repository<ProductReviewSummary>,
    @InjectRepository(DiagnosisReport)
    private readonly diagnosisRepository: Repository<DiagnosisReport>,
    @InjectRepository(OptimizationPlan)
    private readonly planRepository: Repository<OptimizationPlan>,
    @InjectRepository(ProductOperationLog)
    private readonly operationLogRepository: Repository<ProductOperationLog>,
  ) {}

  async listProducts(params: {
    keyword?: string;
    sortBy: ProductSortBy;
    order: 'asc' | 'desc';
    startDate?: string;
    endDate?: string;
    page: number;
    pageSize: number;
  }): Promise<{ list: ProductListItemView[]; total: number; dataUpdatedAt: string | null }> {
    const { startDate, endDate } = resolveRange(params.startDate, params.endDate);
    assertDateOrder(startDate, endDate);

    const page = Math.max(1, params.page);
    const pageSize = Math.min(100, Math.max(1, params.pageSize));
    const sortBy = params.sortBy;
    const order = params.order === 'asc' ? 'ASC' : 'DESC';

    const baseQb = this.productRepository
      .createQueryBuilder('p')
      .leftJoin(
        'product_daily_stat',
        's',
        's.product_id = p.id AND s.stat_date BETWEEN :startDate AND :endDate',
        { startDate, endDate },
      );

    const keyword = params.keyword?.trim();
    if (keyword) {
      baseQb.andWhere(
        '(p.product_name ILIKE :kw OR p.external_product_id ILIKE :kw OR COALESCE(p.category_name, \'\') ILIKE :kw)',
        { kw: `%${keyword}%` },
      );
    }

    const totalRow = await baseQb
      .clone()
      .select('COUNT(DISTINCT p.id)', 'cnt')
      .getRawOne<{ cnt: string }>();
    const total = Number(totalRow?.cnt ?? 0);

    const sortColumn =
      sortBy === 'salesQty'
        ? 'sales_qty'
        : sortBy === 'aiScore'
          ? 'ai_score'
          : 'sales_amount';

    const rows = await baseQb
      .clone()
      .select('p.id', 'id')
      .addSelect('p.external_product_id', 'external_product_id')
      .addSelect('p.product_name', 'product_name')
      .addSelect('p.category_name', 'category_name')
      .addSelect('p.price_cent', 'price_cent')
      .addSelect('p.ai_score', 'ai_score')
      .addSelect('p.status', 'status')
      .addSelect('COALESCE(SUM(s.sales_amount_cent), 0)', 'sales_amount')
      .addSelect('COALESCE(SUM(s.sales_qty), 0)', 'sales_qty')
      .addSelect('AVG(s.conversion_rate)', 'conversion_rate')
      .addSelect('MAX(s.data_updated_at)', 'metrics_updated_at')
      .addSelect('MAX(p.updated_at)', 'product_updated_at')
      .addSelect(
        `(SELECT s2.trend_flag
          FROM product_daily_stat s2
          WHERE s2.product_id = p.id
            AND s2.stat_date BETWEEN :startDate AND :endDate
          ORDER BY s2.stat_date DESC
          LIMIT 1)`,
        'trend_flag',
      )
      .groupBy('p.id')
      .orderBy(sortColumn, order, 'NULLS LAST')
      .addOrderBy('p.id', 'ASC')
      .offset((page - 1) * pageSize)
      .limit(pageSize)
      .getRawMany<{
        id: string;
        external_product_id: string;
        product_name: string;
        category_name: string | null;
        price_cent: string | null;
        ai_score: string | null;
        status: string;
        sales_amount: string;
        sales_qty: string;
        conversion_rate: string | null;
        trend_flag: string | null;
        metrics_updated_at: Date | string | null;
        product_updated_at: Date | string | null;
      }>();

    const list = rows.map((row) => ({
      id: Number(row.id),
      externalProductId: row.external_product_id,
      productName: row.product_name,
      categoryName: row.category_name,
      salesAmount: Number(row.sales_amount ?? 0),
      salesQty: Number(row.sales_qty ?? 0),
      conversionRate: row.conversion_rate == null ? null : Number(row.conversion_rate),
      trendFlag: row.trend_flag,
      aiScore: row.ai_score == null ? null : Number(row.ai_score),
      price: row.price_cent == null ? null : Number(row.price_cent),
      status: row.status,
    }));

    const updatedCandidates = rows
      .flatMap((row) => [row.metrics_updated_at, row.product_updated_at])
      .filter((value): value is Date | string => value != null)
      .map((value) => (value instanceof Date ? value.toISOString() : new Date(value).toISOString()));

    return {
      list,
      total,
      dataUpdatedAt: maxIso(updatedCandidates),
    };
  }

  async getProductDetail(
    productId: number,
    range?: { startDate?: string; endDate?: string },
  ): Promise<ProductDetailView> {
    const product = await this.productRepository.findOne({
      where: { id: String(productId) },
    });
    if (!product) {
      throw new NotFoundException('商品不存在');
    }

    const { startDate, endDate } = resolveRange(range?.startDate, range?.endDate);
    assertDateOrder(startDate, endDate);

    const dailyRows = await this.productDailyRepository.find({
      where: {
        productId: product.id,
        statDate: Between(startDate, endDate),
      },
      order: { statDate: 'DESC' },
    });

    const salesAmount = dailyRows.reduce((sum, row) => sum + toNumber(row.salesAmountCent), 0);
    const salesQty = dailyRows.reduce((sum, row) => sum + toNumber(row.salesQty), 0);
    const conversionSamples = dailyRows
      .map((row) => (row.conversionRate == null ? null : Number(row.conversionRate)))
      .filter((value): value is number => value != null);
    const conversionRate =
      conversionSamples.length === 0
        ? null
        : conversionSamples.reduce((sum, value) => sum + value, 0) / conversionSamples.length;
    const searchTrafficSum = dailyRows.reduce(
      (sum, row) => sum + (row.searchTraffic == null ? 0 : toNumber(row.searchTraffic)),
      0,
    );
    const clickSamples = dailyRows
      .map((row) => (row.clickRate == null ? null : Number(row.clickRate)))
      .filter((value): value is number => value != null);
    const clickRateAvg =
      clickSamples.length === 0
        ? null
        : clickSamples.reduce((sum, value) => sum + value, 0) / clickSamples.length;
    const metricsMissing = dailyRows.length === 0;
    const trendFlag = dailyRows[0]?.trendFlag ?? null;

    const [review, latestDiagnosis, plans, logs] = await Promise.all([
      this.reviewRepository.findOne({ where: { productId: product.id } }),
      this.diagnosisRepository.findOne({
        where: {
          productId: product.id,
          status: In(['succeeded', 'reused']),
        },
        order: { createdAt: 'DESC' },
      }),
      this.planRepository.find({
        where: { productId: product.id },
        order: { createdAt: 'DESC' },
        take: 20,
      }),
      this.operationLogRepository.find({
        where: { productId: product.id },
        order: { createdAt: 'DESC' },
        take: 50,
      }),
    ]);

    const basicInfo: ProductListItemView = {
      id: Number(product.id),
      externalProductId: product.externalProductId,
      productName: product.productName,
      categoryName: product.categoryName,
      salesAmount,
      salesQty,
      conversionRate,
      trendFlag,
      aiScore: product.aiScore == null ? null : Number(product.aiScore),
      price: product.priceCent == null ? null : toNumber(product.priceCent),
      status: product.status,
    };

    return {
      basicInfo,
      salesPerformance: {
        rangeStart: startDate,
        rangeEnd: endDate,
        salesAmount,
        salesQty,
        conversionRate,
        metricsMissing,
        daily: dailyRows.map((row) => ({
          statDate: normalizeDate(row.statDate),
          salesAmount: toNumber(row.salesAmountCent),
          salesQty: toNumber(row.salesQty),
          conversionRate: row.conversionRate == null ? null : Number(row.conversionRate),
        })),
      },
      trafficAnalysis: {
        rangeStart: startDate,
        rangeEnd: endDate,
        searchTraffic: metricsMissing ? null : searchTrafficSum,
        clickRateAvg,
        metricsMissing,
        daily: dailyRows.map((row) => ({
          statDate: normalizeDate(row.statDate),
          searchTraffic: row.searchTraffic == null ? null : toNumber(row.searchTraffic),
          clickRate: row.clickRate == null ? null : Number(row.clickRate),
        })),
      },
      reviewSummary: review
        ? {
            ratingAvg: review.ratingAvg == null ? null : Number(review.ratingAvg),
            reviewCount: review.reviewCount == null ? null : toNumber(review.reviewCount),
            summaryText: review.summaryText,
            updatedAt: review.updatedAt.toISOString(),
          }
        : null,
      latestDiagnosis: latestDiagnosis
        ? {
            id: Number(latestDiagnosis.id),
            productId: Number(latestDiagnosis.productId),
            problem: latestDiagnosis.problem,
            reasons: Array.isArray(latestDiagnosis.reasonJson) ? latestDiagnosis.reasonJson : [],
            suggestions: Array.isArray(latestDiagnosis.suggestionsJson)
              ? latestDiagnosis.suggestionsJson
              : [],
            priority: latestDiagnosis.priority,
            evidence: normalizeEvidenceList(latestDiagnosis.evidenceJson),
            status: latestDiagnosis.status,
            createdAt: latestDiagnosis.createdAt.toISOString(),
          }
        : null,
      optimizationPlans: plans.map((plan) => ({
        id: Number(plan.id),
        diagnosisReportId: Number(plan.diagnosisReportId),
        planTitle: plan.planTitle,
        planContent: plan.planContentJson,
        createdAt: plan.createdAt.toISOString(),
      })),
      operationLogs: logs.map((log) => ({
        id: Number(log.id),
        actionType: log.actionType,
        actionDetail: log.actionDetail,
        operatorId: log.operatorId == null ? null : Number(log.operatorId),
        refId: log.refId == null ? null : Number(log.refId),
        createdAt: log.createdAt.toISOString(),
      })),
    };
  }
}

function resolveRange(startDate?: string, endDate?: string): { startDate: string; endDate: string } {
  if (startDate && endDate) {
    return { startDate, endDate };
  }
  if (startDate || endDate) {
    throw new BadRequestException('startDate 与 endDate 需同时提供');
  }
  const end = new Date();
  end.setUTCHours(0, 0, 0, 0);
  const start = new Date(end);
  start.setUTCDate(end.getUTCDate() - (PRODUCT_METRICS_LOOKBACK_DAYS - 1));
  return {
    startDate: start.toISOString().slice(0, 10),
    endDate: end.toISOString().slice(0, 10),
  };
}

function assertDateOrder(startDate: string, endDate: string): void {
  if (startDate > endDate) {
    throw new BadRequestException('startDate 不能晚于 endDate');
  }
  const start = new Date(`${startDate}T00:00:00.000Z`);
  const end = new Date(`${endDate}T00:00:00.000Z`);
  const days = Math.floor((end.getTime() - start.getTime()) / 86_400_000) + 1;
  if (days > 93) {
    throw new BadRequestException('日期范围不能超过 93 天');
  }
}

function maxIso(values: string[]): string | null {
  if (values.length === 0) return null;
  return values.reduce((latest, current) => (current > latest ? current : latest));
}

function toNumber(value: string | number): number {
  return typeof value === 'number' ? value : Number(value);
}

function normalizeDate(value: string | Date): string {
  if (typeof value === 'string') {
    return value.slice(0, 10);
  }
  return value.toISOString().slice(0, 10);
}
