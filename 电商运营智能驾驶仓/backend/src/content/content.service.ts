import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AgentWorkerClient } from '../common/agent/agent-worker.client';
import { DiagnosisReport } from '../platform/entities/diagnosis-report.entity';
import { ProductOperationLog } from '../platform/entities/product-operation-log.entity';
import { Product } from '../platform/entities/product.entity';
import { AuditLog } from '../task/entities/audit-log.entity';
import { ContentItem } from './entities/content-item.entity';

/** 标题候选约定数量 */
export const TITLE_CANDIDATE_COUNT = 3;
/** 卖点列表约定数量（PRD 核心卖点列表） */
export const SELLING_POINT_COUNT = 5;
/** 15 秒短视频分镜时间轴（验收：三段齐全） */
export const VIDEO_SCRIPT_SEGMENTS = [
  { timeRange: '0-3', label: '开场钩子' },
  { timeRange: '3-10', label: '卖点展示' },
  { timeRange: '10-15', label: '转化收口' },
] as const;

export type SupportedContentType = 'title' | 'selling_point' | 'video_script';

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
}

export interface GenerateContentResult {
  items: ContentItemView[];
  llmMode: string | null;
}

interface AgentContentPayload {
  status?: string;
  message?: string;
  contentType?: string;
  titles?: unknown;
  sellingPoints?: unknown;
  segments?: unknown;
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

  /**
   * 生成内容并落库。支持 title / selling_point / video_script；不调用任何平台发布接口。
   */
  async generate(
    userId: number,
    body: {
      productId: number;
      contentType: string;
      diagnosisReportId?: number;
    },
  ): Promise<GenerateContentResult> {
    const contentType = body.contentType as SupportedContentType;
    if (
      contentType !== 'title' &&
      contentType !== 'selling_point' &&
      contentType !== 'video_script'
    ) {
      throw new BadRequestException(
        `暂不支持 contentType=${body.contentType}，当前支持 title / selling_point / video_script`,
      );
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
        }`,
        outputSummary: `error=${errorMessage.slice(0, 400)}`,
        refId: null,
      });
      throw new BadRequestException(`${label}生成失败：${errorMessage}`);
    }

    const saved = await this.contentRepository.save(
      texts.map((text, index) =>
        this.contentRepository.create({
          productId: product.id,
          contentType,
          contentText: text.slice(0, 2000),
          variantNo: index + 1,
          source,
          diagnosisReportId,
          createdBy: String(userId),
        }),
      ),
    );

    const items = saved.map(toContentView);
    const firstId = items[0]?.id ?? null;
    await this.writeSideEffects({
      userId,
      productId: product.id,
      contentType,
      success: true,
      inputSummary: `productId=${body.productId};contentType=${contentType};diagnosisReportId=${
        body.diagnosisReportId ?? 'n/a'
      }`,
      outputSummary: `count=${items.length};firstId=${firstId};source=${source};llm=${llmMode ?? 'n/a'}`,
      refId: firstId != null ? String(firstId) : null,
    });

    return { items, llmMode };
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
  };
}
