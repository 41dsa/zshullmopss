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

/** 标题候选约定数量（验收：返回约定数量候选） */
export const TITLE_CANDIDATE_COUNT = 3;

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
   * 生成内容并落库。MVP：仅 title，写入 TITLE_CANDIDATE_COUNT 条候选。
   * 不调用任何平台发布接口。
   */
  async generate(
    userId: number,
    body: {
      productId: number;
      contentType: string;
      diagnosisReportId?: number;
    },
  ): Promise<GenerateContentResult> {
    if (body.contentType !== 'title') {
      throw new BadRequestException(
        `暂不支持 contentType=${body.contentType}，当前仅支持 title`,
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
    let titles: string[] = [];
    let llmMode: string | null = null;

    try {
      const raw = (await this.agentWorkerClient.invoke('content', {
        sceneCode: 'content',
        payload: {
          productId: Number(product.id),
          contentType: 'title',
          diagnosisReportId: diagnosisReportId
            ? Number(diagnosisReportId)
            : null,
        },
      })) as AgentContentPayload;

      if (raw.status !== 'ok') {
        throw new Error(raw.message || '内容生成失败');
      }

      titles = normalizeTitles(raw.titles);
      if (titles.length < TITLE_CANDIDATE_COUNT) {
        throw new Error(
          `标题候选不足 ${TITLE_CANDIDATE_COUNT} 条（实际 ${titles.length}）`,
        );
      }
      titles = titles.slice(0, TITLE_CANDIDATE_COUNT);
      llmMode = raw.llm?.mode ?? null;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        `content generate failed product=${product.id}: ${errorMessage}`,
      );
      await this.writeSideEffects({
        userId,
        productId: product.id,
        success: false,
        inputSummary: `productId=${body.productId};contentType=title;diagnosisReportId=${
          body.diagnosisReportId ?? 'n/a'
        }`,
        outputSummary: `error=${errorMessage.slice(0, 400)}`,
        refId: null,
      });
      throw new BadRequestException(`标题生成失败：${errorMessage}`);
    }

    const saved = await this.contentRepository.save(
      titles.map((text, index) =>
        this.contentRepository.create({
          productId: product.id,
          contentType: 'title',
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
      success: true,
      inputSummary: `productId=${body.productId};contentType=title;diagnosisReportId=${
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
    success: boolean;
    inputSummary: string;
    outputSummary: string;
    refId: string | null;
  }): Promise<void> {
    await this.operationLogRepository.save(
      this.operationLogRepository.create({
        productId: params.productId,
        operatorId: String(params.userId),
        actionType: 'content.generate.title',
        actionDetail: params.outputSummary.slice(0, 512),
        refId: params.refId,
      }),
    );
    await this.auditLogRepository.save(
      this.auditLogRepository.create({
        userId: String(params.userId),
        action: 'content.generate.title',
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

function normalizeTitles(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => String(item ?? '').trim())
    .filter((item) => item.length > 0);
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
