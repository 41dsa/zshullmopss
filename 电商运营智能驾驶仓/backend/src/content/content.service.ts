import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, In, Repository } from 'typeorm';
import { AgentWorkerClient } from '../common/agent/agent-worker.client';
import { DiagnosisReport } from '../platform/entities/diagnosis-report.entity';
import { ProductOperationLog } from '../platform/entities/product-operation-log.entity';
import { Product } from '../platform/entities/product.entity';
import { AuditLog } from '../task/entities/audit-log.entity';
import {
  buildBatchContentText,
  formatBatchPreview,
  parseBatchTexts,
} from './content-batch.util';
import {
  CONTENT_TEMPLATE_OPTIONS,
  CONTENT_TONE_OPTIONS,
  isContentTemplateCode,
  isContentToneCode,
} from './content-options';
import { ContentItem } from './entities/content-item.entity';

/** 标题候选约定数量 */
export const TITLE_CANDIDATE_COUNT = 3;
/** 卖点列表约定数量（PRD 核心卖点列表） */
export const SELLING_POINT_COUNT = 5;
/** 详情文案段落数 */
export const DESCRIPTION_SECTION_COUNT = 3;
/** 15 秒短视频分镜时间轴（验收：三段齐全） */
export const VIDEO_SCRIPT_SEGMENTS = [
  { timeRange: '0-3', label: '开场钩子' },
  { timeRange: '3-10', label: '卖点展示' },
  { timeRange: '10-15', label: '转化收口' },
] as const;

export type SupportedContentType =
  | 'title'
  | 'selling_point'
  | 'video_script'
  | 'description';

export interface ContentItemView {
  id: number;
  productId: number;
  contentType: string;
  contentText: string;
  variantNo: number;
  source: string;
  diagnosisReportId: number | null;
  createdBy: number | null;
  createdAt: string;
  versionNo: number;
  adoptionStatus: string;
  templateCode: string | null;
  toneCode: string | null;
  adoptedAt: string | null;
  adoptedBy: number | null;
}

/** 列表/详情：附带关联商品名；previewText 为可读摘要（一次生成多条合并） */
export interface ContentListItemView extends ContentItemView {
  productName: string | null;
  categoryName: string | null;
  /** 一次生成任务内的条目数 */
  pieceCount: number;
  /** 列表展示用摘要（非原始 JSON） */
  previewText: string;
}

export interface GenerateContentResult {
  /** 一次生成对应一条落库记录 */
  items: ContentItemView[];
  /** 本次生成的文案条目（便于前端分条展示） */
  candidates: string[];
  llmMode: string | null;
}

export interface ListContentsResult {
  list: ContentListItemView[];
  total: number;
}

export interface ContentAdoptionStatsView {
  generated: number;
  adopted: number;
  rejected: number;
  pending: number;
  adoptionRate: number;
}

interface AgentContentPayload {
  status?: string;
  message?: string;
  contentType?: string;
  titles?: unknown;
  sellingPoints?: unknown;
  segments?: unknown;
  descriptions?: unknown;
  llm?: { mode?: string };
}

@Injectable()
export class ContentService {
  private readonly logger = new Logger(ContentService.name);

  constructor(
    @InjectRepository(ContentItem)
    private readonly contentRepository: Repository<ContentItem>,
    @InjectRepository(Product)
    private readonly productRepository: Repository<Product>,
    @InjectRepository(DiagnosisReport)
    private readonly diagnosisRepository: Repository<DiagnosisReport>,
    @InjectRepository(ProductOperationLog)
    private readonly operationLogRepository: Repository<ProductOperationLog>,
    @InjectRepository(AuditLog)
    private readonly auditLogRepository: Repository<AuditLog>,
    private readonly agentWorkerClient: AgentWorkerClient,
  ) {}

  listOptions(): {
    tones: Array<{ code: string; label: string }>;
    templates: Array<{ code: string; label: string }>;
  } {
    return {
      tones: CONTENT_TONE_OPTIONS.map((item) => ({ ...item })),
      templates: CONTENT_TEMPLATE_OPTIONS.map((item) => ({ ...item })),
    };
  }

  /**
   * 内容列表：按类型 / 商品筛选，分页，附带关联商品名称。
   */
  async list(params: {
    contentType?: string;
    productId?: number;
    page: number;
    pageSize: number;
  }): Promise<ListContentsResult> {
    const page = Math.max(1, params.page);
    const pageSize = Math.min(100, Math.max(1, params.pageSize));

    const where: FindOptionsWhere<ContentItem> = {};
    if (params.contentType) {
      where.contentType = params.contentType;
    }
    if (params.productId != null) {
      where.productId = String(params.productId);
    }

    const [rows, total] = await this.contentRepository.findAndCount({
      where,
      order: { createdAt: 'DESC', id: 'DESC' },
      skip: (page - 1) * pageSize,
      take: pageSize,
    });

    const productMap = await this.loadProductMap(
      rows.map((row) => row.productId),
    );
    return {
      list: rows.map((row) => toListItemView(row, productMap.get(row.productId))),
      total,
    };
  }

  /**
   * 内容详情：校验存在并返回关联商品信息。
   */
  async getById(id: number): Promise<ContentListItemView> {
    const row = await this.contentRepository.findOne({
      where: { id: String(id) },
    });
    if (!row) {
      throw new NotFoundException('内容不存在');
    }
    const productMap = await this.loadProductMap([row.productId]);
    return toListItemView(row, productMap.get(row.productId));
  }

  /**
   * 采用率统计：可按商品/类型筛选。
   */
  async getAdoptionStats(params: {
    contentType?: string;
    productId?: number;
  }): Promise<ContentAdoptionStatsView> {
    const qb = this.contentRepository.createQueryBuilder('c');
    if (params.contentType) {
      qb.andWhere('c.content_type = :contentType', {
        contentType: params.contentType,
      });
    }
    if (params.productId != null) {
      qb.andWhere('c.product_id = :productId', { productId: params.productId });
    }
    const rows = await qb
      .select('c.adoption_status', 'status')
      .addSelect('COUNT(*)', 'cnt')
      .groupBy('c.adoption_status')
      .getRawMany<{ status: string; cnt: string }>();

    let generated = 0;
    let adopted = 0;
    let rejected = 0;
    let pending = 0;
    for (const row of rows) {
      const count = Number(row.cnt) || 0;
      generated += count;
      if (row.status === 'adopted') adopted = count;
      else if (row.status === 'rejected') rejected = count;
      else pending += count;
    }
    const adoptionRate =
      generated === 0 ? 0 : Math.round((adopted / generated) * 1000) / 10;
    return { generated, adopted, rejected, pending, adoptionRate };
  }

  /**
   * 标记采用 / 弃用 / 重置待定。
   */
  async updateAdoption(
    userId: number,
    contentId: number,
    status: 'adopted' | 'rejected' | 'pending',
  ): Promise<ContentListItemView> {
    const row = await this.contentRepository.findOne({
      where: { id: String(contentId) },
    });
    if (!row) {
      throw new NotFoundException('内容不存在');
    }

    row.adoptionStatus = status;
    if (status === 'adopted') {
      row.adoptedAt = new Date();
      row.adoptedBy = String(userId);
    } else {
      row.adoptedAt = null;
      row.adoptedBy = null;
    }
    await this.contentRepository.save(row);

    const action = `content.adoption.${status}`;
    await this.operationLogRepository.save(
      this.operationLogRepository.create({
        productId: row.productId,
        operatorId: String(userId),
        actionType: action,
        actionDetail: `contentId=${contentId};status=${status};version=${row.versionNo}`.slice(
          0,
          512,
        ),
        refId: row.id,
      }),
    );
    await this.auditLogRepository.save(
      this.auditLogRepository.create({
        userId: String(userId),
        action,
        module: 'content',
        traceId: null,
        inputSummary: `contentId=${contentId};status=${status}`,
        toolResultSummary: null,
        outputSummary: `versionNo=${row.versionNo};productId=${row.productId}`,
        success: true,
      }),
    );

    const productMap = await this.loadProductMap([row.productId]);
    return toListItemView(row, productMap.get(row.productId));
  }

  private async loadProductMap(
    productIds: string[],
  ): Promise<Map<string, Product>> {
    const uniqueIds = [...new Set(productIds.filter(Boolean))];
    if (uniqueIds.length === 0) {
      return new Map();
    }
    const products = await this.productRepository.find({
      where: { id: In(uniqueIds) },
    });
    return new Map(products.map((product) => [product.id, product]));
  }

  private async nextVersionNo(
    productId: string,
    contentType: string,
  ): Promise<number> {
    const result = await this.contentRepository
      .createQueryBuilder('c')
      .select('MAX(c.version_no)', 'maxVersion')
      .where('c.product_id = :productId', { productId })
      .andWhere('c.content_type = :contentType', { contentType })
      .getRawOne<{ maxVersion: string | null }>();
    const current = Number(result?.maxVersion ?? 0);
    return (Number.isFinite(current) ? current : 0) + 1;
  }

  /**
   * 生成内容并落库。支持 title / selling_point / video_script / description；不发布平台。
   */
  async generate(
    userId: number,
    body: {
      productId: number;
      contentType: string;
      diagnosisReportId?: number;
      toneCode?: string;
      templateCode?: string;
    },
  ): Promise<GenerateContentResult> {
    const contentType = body.contentType as SupportedContentType;
    if (
      contentType !== 'title' &&
      contentType !== 'selling_point' &&
      contentType !== 'video_script' &&
      contentType !== 'description'
    ) {
      throw new BadRequestException(
        `暂不支持 contentType=${body.contentType}，当前支持 title / selling_point / video_script / description`,
      );
    }

    const toneCode =
      body.toneCode && isContentToneCode(body.toneCode) ? body.toneCode : null;
    const templateCode =
      body.templateCode && isContentTemplateCode(body.templateCode)
        ? body.templateCode
        : null;
    if (body.toneCode && !toneCode) {
      throw new BadRequestException(`无效语气 toneCode=${body.toneCode}`);
    }
    if (body.templateCode && !templateCode) {
      throw new BadRequestException(`无效模板 templateCode=${body.templateCode}`);
    }

    const product = await this.productRepository.findOne({
      where: { id: String(body.productId) },
    });
    if (!product) {
      throw new NotFoundException('商品不存在');
    }

    let diagnosisReportId: string | null = null;
    if (body.diagnosisReportId != null) {
      const report = await this.diagnosisRepository.findOne({
        where: { id: String(body.diagnosisReportId) },
      });
      if (!report) {
        throw new NotFoundException('诊断报告不存在');
      }
      if (Number(report.productId) !== Number(product.id)) {
        throw new BadRequestException('诊断报告与商品不匹配');
      }
      diagnosisReportId = report.id;
    }

    const source = diagnosisReportId ? 'diagnosis_plan' : 'content_center';
    let texts: string[] = [];
    let llmMode: string | null = null;
    const label =
      contentType === 'title'
        ? '标题'
        : contentType === 'selling_point'
          ? '卖点'
          : contentType === 'description'
            ? '详情文案'
            : '短视频脚本';

    try {
      const raw = (await this.agentWorkerClient.invoke('content', {
        sceneCode: 'content',
        payload: {
          productId: Number(product.id),
          contentType,
          diagnosisReportId: diagnosisReportId
            ? Number(diagnosisReportId)
            : null,
          toneCode,
          templateCode,
        },
      })) as AgentContentPayload;

      if (raw.status !== 'ok') {
        throw new Error(raw.message || '内容生成失败');
      }

      if (contentType === 'title') {
        texts = takeStringList(
          normalizeStringList(raw.titles),
          TITLE_CANDIDATE_COUNT,
          label,
        );
      } else if (contentType === 'selling_point') {
        texts = takeStringList(
          normalizeStringList(raw.sellingPoints),
          SELLING_POINT_COUNT,
          label,
        );
      } else if (contentType === 'description') {
        texts = takeStringList(
          normalizeStringList(raw.descriptions),
          DESCRIPTION_SECTION_COUNT,
          label,
        );
      } else {
        texts = normalizeVideoScripts(raw.segments);
      }
      llmMode = raw.llm?.mode ?? null;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        `content generate failed product=${product.id} type=${contentType}: ${errorMessage}`,
      );
      await this.writeSideEffects({
        userId,
        productId: product.id,
        contentType,
        success: false,
        inputSummary: `productId=${body.productId};contentType=${contentType};diagnosisReportId=${
          body.diagnosisReportId ?? 'n/a'
        };tone=${toneCode ?? 'n/a'};template=${templateCode ?? 'n/a'}`,
        outputSummary: `error=${errorMessage.slice(0, 400)}`,
        refId: null,
      });
      throw new BadRequestException(`${label}生成失败：${errorMessage}`);
    }

    const versionNo = await this.nextVersionNo(product.id, contentType);
    const savedRows = await this.contentRepository.save([
      this.contentRepository.create({
        productId: product.id,
        contentType,
        contentText: buildBatchContentText(texts).slice(0, 16000),
        variantNo: texts.length,
        source,
        diagnosisReportId,
        createdBy: String(userId),
        versionNo,
        adoptionStatus: 'pending',
        templateCode,
        toneCode,
        adoptedAt: null,
        adoptedBy: null,
      }),
    ]);
    const saved = savedRows[0];
    if (!saved) {
      throw new BadRequestException(`${label}落库失败`);
    }

    const item = toContentView(saved);
    await this.writeSideEffects({
      userId,
      productId: product.id,
      contentType,
      success: true,
      inputSummary: `productId=${body.productId};contentType=${contentType};diagnosisReportId=${
        body.diagnosisReportId ?? 'n/a'
      };tone=${toneCode ?? 'n/a'};template=${templateCode ?? 'n/a'}`,
      outputSummary: `count=1;pieces=${texts.length};id=${item.id};version=${versionNo};source=${source};llm=${llmMode ?? 'n/a'}`,
      refId: String(item.id),
    });

    return { items: [item], candidates: texts, llmMode };
  }

  private async writeSideEffects(params: {
    userId: number;
    productId: string;
    contentType: SupportedContentType;
    success: boolean;
    inputSummary: string;
    outputSummary: string;
    refId: string | null;
  }): Promise<void> {
    const action = `content.generate.${params.contentType}`;
    await this.operationLogRepository.save(
      this.operationLogRepository.create({
        productId: params.productId,
        operatorId: String(params.userId),
        actionType: action,
        actionDetail: params.outputSummary.slice(0, 512),
        refId: params.refId,
      }),
    );
    await this.auditLogRepository.save(
      this.auditLogRepository.create({
        userId: String(params.userId),
        action,
        module: 'content',
        traceId: null,
        inputSummary: params.inputSummary,
        toolResultSummary: null,
        outputSummary: params.outputSummary,
        success: params.success,
      }),
    );
  }
}

function takeStringList(
  values: string[],
  expectedCount: number,
  label: string,
): string[] {
  if (values.length < expectedCount) {
    throw new Error(`${label}不足 ${expectedCount} 条（实际 ${values.length}）`);
  }
  return values.slice(0, expectedCount);
}

function normalizeStringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => String(item ?? '').trim())
    .filter((item) => item.length > 0);
}

/**
 * 校验 Agent 返回的三段分镜：必须覆盖 0-3 / 3-10 / 10-15，按时间轴顺序落库文案。
 */
function normalizeVideoScripts(value: unknown): string[] {
  if (!Array.isArray(value)) {
    throw new Error('短视频脚本缺少 segments 数组');
  }

  const byRange = new Map<string, string>();
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const row = item as { timeRange?: unknown; script?: unknown; text?: unknown };
    const timeRange = normalizeTimeRange(row.timeRange);
    const script = String(row.script ?? row.text ?? '').trim();
    if (!timeRange || !script) continue;
    byRange.set(timeRange, script);
  }

  const scripts: string[] = [];
  for (const segment of VIDEO_SCRIPT_SEGMENTS) {
    const script = byRange.get(segment.timeRange);
    if (!script) {
      throw new Error(
        `短视频脚本缺少分镜 ${segment.timeRange}（${segment.label}）`,
      );
    }
    scripts.push(script);
  }
  return scripts;
}

function normalizeTimeRange(value: unknown): string | null {
  const raw = String(value ?? '')
    .trim()
    .replace(/秒/g, '')
    .replace(/–/g, '-')
    .replace(/—/g, '-')
    .replace(/\s+/g, '');
  if (raw === '0-3' || raw === '0~3') return '0-3';
  if (raw === '3-10' || raw === '3~10') return '3-10';
  if (raw === '10-15' || raw === '10~15') return '10-15';
  return null;
}

function toContentView(row: ContentItem): ContentItemView {
  return {
    id: Number(row.id),
    productId: Number(row.productId),
    contentType: row.contentType,
    contentText: row.contentText,
    variantNo: row.variantNo,
    source: row.source,
    diagnosisReportId:
      row.diagnosisReportId == null ? null : Number(row.diagnosisReportId),
    createdBy: row.createdBy == null ? null : Number(row.createdBy),
    createdAt: (row.createdAt ?? new Date()).toISOString(),
    versionNo: row.versionNo ?? 1,
    adoptionStatus: row.adoptionStatus ?? 'pending',
    templateCode: row.templateCode ?? null,
    toneCode: row.toneCode ?? null,
    adoptedAt: row.adoptedAt ? row.adoptedAt.toISOString() : null,
    adoptedBy: row.adoptedBy == null ? null : Number(row.adoptedBy),
  };
}

function toListItemView(
  row: ContentItem,
  product: Product | undefined,
): ContentListItemView {
  const texts = parseBatchTexts(row.contentText);
  return {
    ...toContentView(row),
    productName: product?.productName ?? null,
    categoryName: product?.categoryName ?? null,
    pieceCount: texts.length,
    previewText: formatBatchPreview(row.contentText, row.contentType),
  };
}
