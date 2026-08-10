import { Inject, Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import Redis from 'ioredis';
import { In, Repository } from 'typeorm';
import { AgentWorkerClient } from '../common/agent/agent-worker.client';
import { normalizeEvidenceList } from '../assistant/structured-result';
import { DiagnosisReport } from '../platform/entities/diagnosis-report.entity';
import { OrderDailyStat } from '../platform/entities/order-daily-stat.entity';
import { PlatformConnection } from '../platform/entities/platform-connection.entity';
import { Product } from '../platform/entities/product.entity';
import { SalesDailyStat } from '../platform/entities/sales-daily-stat.entity';
import { DASHBOARD_CACHE_KEY } from '../platform/sync/sync-queue.constants';
import { REDIS_CLIENT } from '../redis/redis.constants';
import {
  DEFAULT_DIAGNOSIS_HIGHLIGHT_LIMIT,
  MAX_DIAGNOSIS_HIGHLIGHT_LIMIT,
} from './dto/diagnosis-highlights.query.dto';
import { OverviewCompareType } from './dto/overview.query.dto';

/** 首页概览缓存 TTL（秒） */
export const OVERVIEW_CACHE_TTL_SECONDS = 300;
/** 无刷新时最多为多少商品触发 LLM 诊断 */
export const DIAGNOSIS_GENERATE_PRODUCT_LIMIT = 3;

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
  /** null 表示全平台汇总 */
  connectionId: number | null;
  connectionScope: 'all' | 'single';
}

export interface DiagnosisHighlightView {
  reportId: number;
  productId: number;
  productName: string;
  problem: string;
  reasonSummary: string;
  suggestionSummary: string;
  priority: string;
  createdAt: string;
}

export interface DiagnosisHighlightsResult {
  list: DiagnosisHighlightView[];
  generated: boolean;
  llmMode: string | null;
}

interface AgentDiagnosisPayload {
  status?: string;
  message?: string;
  diagnosis?: {
    problem?: string;
    reasons?: string[];
    suggestions?: string[];
    priority?: string;
    evidence?: Array<Record<string, unknown>>;
  };
  llm?: { mode?: string };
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
    @InjectRepository(DiagnosisReport)
    private readonly diagnosisRepository: Repository<DiagnosisReport>,
    @InjectRepository(Product)
    private readonly productRepository: Repository<Product>,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
    private readonly agentWorkerClient: AgentWorkerClient,
  ) {}

  async getOverview(
    compareType: OverviewCompareType = 'wow',
    connectionId?: number,
  ): Promise<DailyOverviewMetrics> {
    const cacheKey = overviewCacheKey(compareType, connectionId);
    const cached = await this.readCache(cacheKey);
    if (cached) {
      return cached;
    }

    const overview = await this.buildOverview(compareType, connectionId);
    await this.writeCache(cacheKey, overview);
    return overview;
  }

  async listDiagnosisHighlights(
    limit = DEFAULT_DIAGNOSIS_HIGHLIGHT_LIMIT,
    refresh = false,
  ): Promise<DiagnosisHighlightsResult> {
    const take = Math.min(Math.max(limit, 1), MAX_DIAGNOSIS_HIGHLIGHT_LIMIT);
    let generated = false;
    let llmMode: string | null = null;

    const existing = await this.loadHighHighlights(take);
    if (refresh || existing.length === 0) {
      const generation = await this.generateDiagnosesViaAgent(take);
      generated = generation.generated;
      llmMode = generation.llmMode;
    }

    return {
      list: await this.loadHighHighlights(take),
      generated,
      llmMode,
    };
  }

  private async loadHighHighlights(take: number): Promise<DiagnosisHighlightView[]> {
    const reports = await this.diagnosisRepository.find({
      where: {
        priority: 'high',
        status: In(['succeeded', 'reused']),
      },
      order: { createdAt: 'DESC' },
      take,
    });
    if (reports.length === 0) {
      return [];
    }

    const products = await this.productRepository.find({
      where: { id: In(reports.map((row) => row.productId)) },
    });
    const productNameById = new Map(
      products.map((product) => [product.id, product.productName]),
    );

    return reports.map((report) => ({
      reportId: Number(report.id),
      productId: Number(report.productId),
      productName: productNameById.get(report.productId) ?? `商品 #${report.productId}`,
      problem: report.problem,
      reasonSummary: summarizeJsonList(report.reasonJson),
      suggestionSummary: summarizeJsonList(report.suggestionsJson),
      priority: report.priority,
      createdAt: report.createdAt.toISOString(),
    }));
  }

  private async generateDiagnosesViaAgent(
    take: number,
  ): Promise<{ generated: boolean; llmMode: string | null }> {
    const products = await this.productRepository.find({
      order: { id: 'ASC' },
      take: Math.min(take, DIAGNOSIS_GENERATE_PRODUCT_LIMIT),
    });
    if (products.length === 0) {
      return { generated: false, llmMode: null };
    }

    let generated = false;
    let llmMode: string | null = null;
    const rangeEnd = utcToday();
    const rangeStart = shiftUtcDate(rangeEnd, -6);

    for (const product of products) {
      try {
        const raw = (await this.agentWorkerClient.invoke('diagnose', {
          sceneCode: 'diagnose',
          payload: { productId: Number(product.id) },
        })) as AgentDiagnosisPayload;

        if (raw.status !== 'ok' || !raw.diagnosis?.problem) {
          this.logger.warn(
            `diagnose skipped product=${product.id}: ${raw.message ?? 'invalid payload'}`,
          );
          continue;
        }

        const priority = normalizePriority(raw.diagnosis.priority);
        await this.diagnosisRepository.save(
          this.diagnosisRepository.create({
            productId: product.id,
            rangeStart,
            rangeEnd,
            problem: String(raw.diagnosis.problem).slice(0, 512),
            reasonJson: asStringList(raw.diagnosis.reasons),
            suggestionsJson: asStringList(raw.diagnosis.suggestions),
            priority,
            evidenceJson: Array.isArray(raw.diagnosis.evidence)
              ? normalizeEvidenceList(raw.diagnosis.evidence)
              : null,
            status: 'succeeded',
            createdBy: null,
          }),
        );
        generated = true;
        llmMode = raw.llm?.mode ?? llmMode;
      } catch (error) {
        this.logger.warn(
          `diagnose failed product=${product.id}: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }
    }

    return { generated, llmMode };
  }

  private async buildOverview(
    compareType: OverviewCompareType,
    connectionId?: number,
  ): Promise<DailyOverviewMetrics> {
    const connectionIds = await this.resolveConnectionIds(connectionId);
    if (connectionIds.length === 0) {
      return emptyOverview(compareType, connectionId ?? null);
    }

    const scopeConnectionId =
      connectionId != null && connectionIds.length === 1 ? Number(connectionIds[0]) : null;
    const connectionScope: 'all' | 'single' = scopeConnectionId == null ? 'all' : 'single';

    const statDate = utcToday();
    const compareDate =
      compareType === 'dod' ? shiftUtcDate(statDate, -1) : shiftUtcDate(statDate, -7);

    const [currentSales, compareSales, currentOrders, compareOrders] = await Promise.all([
      this.sumSales(connectionIds, statDate),
      this.sumSales(connectionIds, compareDate),
      this.sumOrders(connectionIds, statDate),
      this.sumOrders(connectionIds, compareDate),
    ]);

    if (currentSales.gmv === 0 && currentSales.grossProfit === 0 && currentOrders.orderCount === 0) {
      // 区分「无行」与「真零」：任一日统计行存在则不算 empty
      const hasAny = await this.hasAnyStatRow(connectionIds, statDate);
      if (!hasAny) {
        return emptyOverview(compareType, scopeConnectionId);
      }
    }

    const gmv = currentSales.gmv;
    const grossProfit = currentSales.grossProfit;
    const orderCount = currentOrders.orderCount;
    const compareGmv = compareSales.hasRow ? compareSales.gmv : null;
    const compareProfit = compareSales.hasRow ? compareSales.grossProfit : null;
    const compareOrderCount = compareOrders.hasRow ? compareOrders.orderCount : null;

    const updatedCandidates = [currentSales.dataUpdatedAt, currentOrders.dataUpdatedAt].filter(
      (value): value is Date => value != null,
    );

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
      connectionId: scopeConnectionId,
      connectionScope,
    };
  }

  private async resolveConnectionIds(connectionId?: number): Promise<string[]> {
    if (connectionId != null) {
      const row = await this.connectionRepository.findOne({
        where: { id: String(connectionId) },
      });
      return row ? [row.id] : [];
    }
    const rows = await this.connectionRepository.find({
      order: { id: 'ASC' },
      select: ['id'],
    });
    return rows.map((row) => row.id);
  }

  private async sumSales(
    connectionIds: string[],
    statDate: string,
  ): Promise<{ gmv: number; grossProfit: number; dataUpdatedAt: Date | null; hasRow: boolean }> {
    const raw = await this.salesRepository
      .createQueryBuilder('s')
      .select('COALESCE(SUM(s.gmv_cent), 0)', 'gmv')
      .addSelect('COALESCE(SUM(s.gross_profit_cent), 0)', 'grossProfit')
      .addSelect('MAX(s.data_updated_at)', 'dataUpdatedAt')
      .addSelect('COUNT(*)', 'rowCount')
      .where('s.stat_date = :statDate', { statDate })
      .andWhere('s.connection_id IN (:...connectionIds)', { connectionIds })
      .getRawOne<{
        gmv: string;
        grossProfit: string;
        dataUpdatedAt: Date | string | null;
        rowCount: string;
      }>();

    return {
      gmv: toNumber(raw?.gmv),
      grossProfit: toNumber(raw?.grossProfit),
      dataUpdatedAt: raw?.dataUpdatedAt ? new Date(raw.dataUpdatedAt) : null,
      hasRow: toNumber(raw?.rowCount) > 0,
    };
  }

  private async sumOrders(
    connectionIds: string[],
    statDate: string,
  ): Promise<{ orderCount: number; dataUpdatedAt: Date | null; hasRow: boolean }> {
    const raw = await this.orderRepository
      .createQueryBuilder('o')
      .select('COALESCE(SUM(o.order_count), 0)', 'orderCount')
      .addSelect('MAX(o.data_updated_at)', 'dataUpdatedAt')
      .addSelect('COUNT(*)', 'rowCount')
      .where('o.stat_date = :statDate', { statDate })
      .andWhere('o.connection_id IN (:...connectionIds)', { connectionIds })
      .getRawOne<{
        orderCount: string;
        dataUpdatedAt: Date | string | null;
        rowCount: string;
      }>();

    return {
      orderCount: toNumber(raw?.orderCount),
      dataUpdatedAt: raw?.dataUpdatedAt ? new Date(raw.dataUpdatedAt) : null,
      hasRow: toNumber(raw?.rowCount) > 0,
    };
  }

  private async hasAnyStatRow(connectionIds: string[], statDate: string): Promise<boolean> {
    const [salesCount, orderCount] = await Promise.all([
      this.salesRepository.count({
        where: { connectionId: In(connectionIds), statDate },
      }),
      this.orderRepository.count({
        where: { connectionId: In(connectionIds), statDate },
      }),
    ]);
    return salesCount + orderCount > 0;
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

export function overviewCacheKey(
  compareType: OverviewCompareType,
  connectionId?: number,
): string {
  const base =
    compareType === 'wow' ? DASHBOARD_CACHE_KEY : `${DASHBOARD_CACHE_KEY}:${compareType}`;
  if (connectionId == null) {
    return `${base}:all`;
  }
  return `${base}:c:${connectionId}`;
}

function emptyOverview(
  compareType: OverviewCompareType,
  connectionId: number | null,
): DailyOverviewMetrics {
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
    connectionId,
    connectionScope: connectionId == null ? 'all' : 'single',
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

function toNumber(value: string | number | null | undefined): number {
  if (value == null || value === '') return 0;
  return typeof value === 'number' ? value : Number(value);
}

function changeRate(current: number, previous: number | null): number | null {
  if (previous == null || previous === 0) {
    return null;
  }
  return (current - previous) / previous;
}

function summarizeJsonList(value: unknown): string {
  if (!Array.isArray(value) || value.length === 0) {
    return '';
  }
  const texts = value
    .map((item) => (typeof item === 'string' ? item.trim() : String(item)))
    .filter((item) => item.length > 0);
  return texts.slice(0, 2).join('；');
}

function asStringList(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.map((item) => String(item).trim()).filter((item) => item.length > 0);
}

function normalizePriority(value: unknown): 'high' | 'medium' | 'low' {
  const priority = String(value ?? 'medium').toLowerCase();
  if (priority === 'high' || priority === 'low') {
    return priority;
  }
  return 'medium';
}
