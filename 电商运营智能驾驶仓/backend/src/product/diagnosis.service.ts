import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { In, MoreThan, Repository } from 'typeorm';
import { AgentWorkerClient } from '../common/agent/agent-worker.client';
import { PRODUCT_METRICS_LOOKBACK_DAYS } from '../data/data.service';
import { DiagnosisReport } from '../platform/entities/diagnosis-report.entity';
import { ProductOperationLog } from '../platform/entities/product-operation-log.entity';
import { Product } from '../platform/entities/product.entity';
import { AuditLog } from '../task/entities/audit-log.entity';

/** 短时窗复用默认小时数 */
export const DEFAULT_DIAGNOSIS_REUSE_HOURS = 6;

export interface DiagnosisReportView {
  id: number;
  productId: number;
  rangeStart: string | null;
  rangeEnd: string | null;
  problem: string;
  reasons: string[];
  suggestions: string[];
  priority: string;
  evidence: Array<Record<string, unknown>>;
  status: string;
  reuseOfReportId: number | null;
  createdBy: number | null;
  createdAt: string;
}

export interface CreateDiagnosisResult {
  reportId: number;
  jobStatus: 'succeeded' | 'running' | 'reused' | 'failed';
  report: DiagnosisReportView;
  llmMode: string | null;
}

interface AgentDiagnosisPayload {
  status?: string;
  message?: string;
  diagnosis?: {
    problem?: string;
    reasons?: unknown;
    suggestions?: unknown;
    priority?: string;
    evidence?: unknown;
  };
  llm?: { mode?: string };
}

@Injectable()
export class DiagnosisService {
  private readonly logger = new Logger(DiagnosisService.name);

  constructor(
    @InjectRepository(Product)
    private readonly productRepository: Repository<Product>,
    @InjectRepository(DiagnosisReport)
    private readonly diagnosisRepository: Repository<DiagnosisReport>,
    @InjectRepository(ProductOperationLog)
    private readonly operationLogRepository: Repository<ProductOperationLog>,
    @InjectRepository(AuditLog)
    private readonly auditLogRepository: Repository<AuditLog>,
    private readonly agentWorkerClient: AgentWorkerClient,
    private readonly configService: ConfigService,
  ) {}

  async createDiagnosis(
    productId: number,
    userId: number,
    params: {
      rangeStart?: string;
      rangeEnd?: string;
      forceRefresh?: boolean;
    },
  ): Promise<CreateDiagnosisResult> {
    const product = await this.productRepository.findOne({
      where: { id: String(productId) },
    });
    if (!product) {
      throw new NotFoundException('商品不存在');
    }

    const { rangeStart, rangeEnd } = resolveRange(params.rangeStart, params.rangeEnd);
    assertDateOrder(rangeStart, rangeEnd);

    if (!params.forceRefresh) {
      const reusable = await this.findReusableReport(product.id);
      if (reusable) {
        const reused = await this.diagnosisRepository.save(
          this.diagnosisRepository.create({
            productId: product.id,
            rangeStart: reusable.rangeStart ?? rangeStart,
            rangeEnd: reusable.rangeEnd ?? rangeEnd,
            problem: reusable.problem,
            reasonJson: Array.isArray(reusable.reasonJson) ? reusable.reasonJson : [],
            suggestionsJson: Array.isArray(reusable.suggestionsJson)
              ? reusable.suggestionsJson
              : [],
            priority: reusable.priority,
            evidenceJson: Array.isArray(reusable.evidenceJson) ? reusable.evidenceJson : null,
            status: 'reused',
            reuseOfReportId: reusable.id,
            createdBy: String(userId),
          }),
        );
        await this.writeSideEffects({
          productId: product.id,
          userId,
          report: reused,
          success: true,
          action: 'product.diagnose.reuse',
          inputSummary: `productId=${productId};forceRefresh=false;reuseOf=${reusable.id}`,
          outputSummary: `reportId=${reused.id};status=reused;priority=${reused.priority}`,
        });
        return {
          reportId: Number(reused.id),
          jobStatus: 'reused',
          report: toDiagnosisView(reused),
          llmMode: null,
        };
      }
    }

    const running = await this.diagnosisRepository.save(
      this.diagnosisRepository.create({
        productId: product.id,
        rangeStart,
        rangeEnd,
        problem: '诊断进行中',
        reasonJson: [],
        suggestionsJson: [],
        priority: 'medium',
        evidenceJson: null,
        status: 'running',
        reuseOfReportId: null,
        createdBy: String(userId),
      }),
    );

    const finalized = await this.finalizeDiagnosis(running, productId, userId);
    return finalized;
  }

  async listDiagnoses(
    productId: number,
    page: number,
    pageSize: number,
  ): Promise<{ list: DiagnosisReportView[]; total: number }> {
    const product = await this.productRepository.findOne({
      where: { id: String(productId) },
    });
    if (!product) {
      throw new NotFoundException('商品不存在');
    }

    const safePage = Math.max(1, page);
    const safePageSize = Math.min(100, Math.max(1, pageSize));
    const [rows, total] = await this.diagnosisRepository.findAndCount({
      where: { productId: product.id },
      order: { createdAt: 'DESC' },
      skip: (safePage - 1) * safePageSize,
      take: safePageSize,
    });

    return {
      list: rows.map(toDiagnosisView),
      total,
    };
  }

  async getDiagnosis(reportId: number): Promise<DiagnosisReportView> {
    const report = await this.diagnosisRepository.findOne({
      where: { id: String(reportId) },
    });
    if (!report) {
      throw new NotFoundException('诊断报告不存在');
    }
    return toDiagnosisView(report);
  }

  private async findReusableReport(productId: string): Promise<DiagnosisReport | null> {
    const reuseHours = Number(
      this.configService.get<string>(
        'DIAGNOSIS_REUSE_HOURS',
        String(DEFAULT_DIAGNOSIS_REUSE_HOURS),
      ),
    );
    const hours =
      Number.isFinite(reuseHours) && reuseHours > 0
        ? reuseHours
        : DEFAULT_DIAGNOSIS_REUSE_HOURS;
    const since = new Date(Date.now() - hours * 3_600_000);

    return this.diagnosisRepository.findOne({
      where: {
        productId,
        status: In(['succeeded', 'reused']),
        createdAt: MoreThan(since),
      },
      order: { createdAt: 'DESC' },
    });
  }

  private async finalizeDiagnosis(
    running: DiagnosisReport,
    productId: number,
    userId: number,
  ): Promise<CreateDiagnosisResult> {
    let llmMode: string | null = null;
    try {
      const raw = (await this.agentWorkerClient.invoke('diagnose', {
        sceneCode: 'diagnose',
        payload: { productId },
      })) as AgentDiagnosisPayload;

      if (raw.status !== 'ok' || !raw.diagnosis?.problem) {
        throw new Error(raw.message ?? 'Agent 诊断结果无效');
      }

      llmMode = raw.llm?.mode ?? null;
      running.problem = String(raw.diagnosis.problem).slice(0, 512);
      running.reasonJson = asStringList(raw.diagnosis.reasons);
      running.suggestionsJson = asStringList(raw.diagnosis.suggestions);
      running.priority = normalizePriority(raw.diagnosis.priority);
      running.evidenceJson = Array.isArray(raw.diagnosis.evidence)
        ? (raw.diagnosis.evidence as Array<Record<string, unknown>>)
        : null;
      running.status = 'succeeded';
      const saved = await this.diagnosisRepository.save(running);

      await this.writeSideEffects({
        productId: running.productId,
        userId,
        report: saved,
        success: true,
        action: 'product.diagnose.create',
        inputSummary: `productId=${productId};forceRefresh=true|new`,
        outputSummary: `reportId=${saved.id};status=succeeded;priority=${saved.priority};llm=${llmMode ?? 'n/a'}`,
      });

      return {
        reportId: Number(saved.id),
        jobStatus: 'succeeded',
        report: toDiagnosisView(saved),
        llmMode,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(`diagnose failed product=${productId}: ${message}`);
      running.problem = `诊断失败：${message}`.slice(0, 512);
      running.status = 'failed';
      const saved = await this.diagnosisRepository.save(running);

      await this.writeSideEffects({
        productId: running.productId,
        userId,
        report: saved,
        success: false,
        action: 'product.diagnose.create',
        inputSummary: `productId=${productId}`,
        outputSummary: `reportId=${saved.id};status=failed;error=${message}`,
      });

      return {
        reportId: Number(saved.id),
        jobStatus: 'failed',
        report: toDiagnosisView(saved),
        llmMode,
      };
    }
  }

  private async writeSideEffects(params: {
    productId: string;
    userId: number;
    report: DiagnosisReport;
    success: boolean;
    action: string;
    inputSummary: string;
    outputSummary: string;
  }): Promise<void> {
    await this.operationLogRepository.save(
      this.operationLogRepository.create({
        productId: params.productId,
        operatorId: String(params.userId),
        actionType: params.action,
        actionDetail: params.outputSummary.slice(0, 512),
        refId: params.report.id,
      }),
    );
    await this.auditLogRepository.save(
      this.auditLogRepository.create({
        userId: String(params.userId),
        action: params.action,
        module: 'product',
        traceId: null,
        inputSummary: params.inputSummary,
        toolResultSummary: null,
        outputSummary: params.outputSummary,
        success: params.success,
      }),
    );
  }
}

export function toDiagnosisView(report: DiagnosisReport): DiagnosisReportView {
  return {
    id: Number(report.id),
    productId: Number(report.productId),
    rangeStart: report.rangeStart,
    rangeEnd: report.rangeEnd,
    problem: report.problem,
    reasons: Array.isArray(report.reasonJson) ? report.reasonJson : [],
    suggestions: Array.isArray(report.suggestionsJson) ? report.suggestionsJson : [],
    priority: report.priority,
    evidence: Array.isArray(report.evidenceJson) ? report.evidenceJson : [],
    status: report.status,
    reuseOfReportId: report.reuseOfReportId == null ? null : Number(report.reuseOfReportId),
    createdBy: report.createdBy == null ? null : Number(report.createdBy),
    createdAt: report.createdAt.toISOString(),
  };
}

function resolveRange(startDate?: string, endDate?: string): { rangeStart: string; rangeEnd: string } {
  if (startDate && endDate) {
    return { rangeStart: startDate, rangeEnd: endDate };
  }
  if (startDate || endDate) {
    throw new BadRequestException('rangeStart 与 rangeEnd 需同时提供');
  }
  const end = new Date();
  end.setUTCHours(0, 0, 0, 0);
  const start = new Date(end);
  start.setUTCDate(end.getUTCDate() - (PRODUCT_METRICS_LOOKBACK_DAYS - 1));
  return {
    rangeStart: start.toISOString().slice(0, 10),
    rangeEnd: end.toISOString().slice(0, 10),
  };
}

function assertDateOrder(startDate: string, endDate: string): void {
  if (startDate > endDate) {
    throw new BadRequestException('rangeStart 不能晚于 rangeEnd');
  }
}

function asStringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => String(item).trim()).filter(Boolean);
}

function normalizePriority(value: unknown): 'high' | 'medium' | 'low' {
  const normalized = String(value ?? 'medium').toLowerCase();
  if (normalized === 'high' || normalized === 'low') return normalized;
  return 'medium';
}
