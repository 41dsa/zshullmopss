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
import { OptimizationPlan } from '../platform/entities/optimization-plan.entity';
import { ProductOperationLog } from '../platform/entities/product-operation-log.entity';
import { Product } from '../platform/entities/product.entity';
import { AuditLog } from '../task/entities/audit-log.entity';

export interface OptimizationPlanView {
  id: number;
  diagnosisReportId: number;
  productId: number;
  planTitle: string;
  planContent: Record<string, unknown>;
  createdBy: number | null;
  createdAt: string;
}

export interface CreateOptimizationPlanResult {
  planId: number;
  plan: OptimizationPlanView;
  llmMode: string | null;
}

interface AgentOptimizePayload {
  status?: string;
  message?: string;
  plan?: {
    planTitle?: string;
    summary?: string;
    actions?: unknown;
    expectedEffect?: string;
    sourceSuggestions?: unknown;
  };
  llm?: { mode?: string };
}

@Injectable()
export class OptimizationPlanService {
  private readonly logger = new Logger(OptimizationPlanService.name);

  constructor(
    @InjectRepository(DiagnosisReport)
    private readonly diagnosisRepository: Repository<DiagnosisReport>,
    @InjectRepository(OptimizationPlan)
    private readonly planRepository: Repository<OptimizationPlan>,
    @InjectRepository(Product)
    private readonly productRepository: Repository<Product>,
    @InjectRepository(ProductOperationLog)
    private readonly operationLogRepository: Repository<ProductOperationLog>,
    @InjectRepository(AuditLog)
    private readonly auditLogRepository: Repository<AuditLog>,
    private readonly agentWorkerClient: AgentWorkerClient,
  ) {}

  async createFromDiagnosis(
    reportId: number,
    userId: number,
  ): Promise<CreateOptimizationPlanResult> {
    const report = await this.diagnosisRepository.findOne({
      where: { id: String(reportId) },
    });
    if (!report) {
      throw new NotFoundException('诊断报告不存在');
    }
    if (!['succeeded', 'reused'].includes(report.status)) {
      throw new BadRequestException('仅成功或复用的诊断可生成方案');
    }

    const product = await this.productRepository.findOne({
      where: { id: report.productId },
    });
    if (!product) {
      throw new NotFoundException('关联商品不存在');
    }

    const diagnosisPayload = {
      problem: report.problem,
      reasons: Array.isArray(report.reasonJson) ? report.reasonJson : [],
      suggestions: Array.isArray(report.suggestionsJson) ? report.suggestionsJson : [],
      priority: report.priority,
      evidence: Array.isArray(report.evidenceJson) ? report.evidenceJson : [],
    };

    let llmMode: string | null = null;
    let planTitle: string;
    let planContent: Record<string, unknown>;

    try {
      const raw = (await this.agentWorkerClient.invoke('optimize', {
        sceneCode: 'optimize',
        payload: {
          productId: Number(report.productId),
          diagnosisReportId: Number(report.id),
          diagnosis: diagnosisPayload,
        },
      })) as AgentOptimizePayload;

      if (raw.status !== 'ok' || !raw.plan?.planTitle) {
        throw new Error(raw.message ?? 'Agent 方案结果无效');
      }
      llmMode = raw.llm?.mode ?? null;
      planTitle = String(raw.plan.planTitle).slice(0, 256);
      planContent = normalizePlanContent(raw.plan, diagnosisPayload.suggestions);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(`optimize via agent failed report=${reportId}: ${message}; fallback template`);
      const fallback = buildFallbackPlan(product.productName, diagnosisPayload);
      planTitle = fallback.planTitle;
      planContent = fallback.planContent;
      llmMode = 'template_fallback';
    }

    const saved = await this.planRepository.save(
      this.planRepository.create({
        diagnosisReportId: report.id,
        productId: report.productId,
        planTitle,
        planContentJson: planContent,
        createdBy: String(userId),
      }),
    );

    await this.operationLogRepository.save(
      this.operationLogRepository.create({
        productId: report.productId,
        operatorId: String(userId),
        actionType: 'product.plan.create',
        actionDetail: `planId=${saved.id};reportId=${report.id};title=${planTitle}`.slice(0, 512),
        refId: saved.id,
      }),
    );
    await this.auditLogRepository.save(
      this.auditLogRepository.create({
        userId: String(userId),
        action: 'product.plan.create',
        module: 'product',
        traceId: null,
        inputSummary: `reportId=${reportId};productId=${report.productId}`,
        toolResultSummary: null,
        outputSummary: `planId=${saved.id};llm=${llmMode ?? 'n/a'}`,
        success: true,
      }),
    );

    return {
      planId: Number(saved.id),
      plan: toPlanView(saved),
      llmMode,
    };
  }

  async listByProduct(
    productId: number,
    take = 20,
  ): Promise<OptimizationPlanView[]> {
    const rows = await this.planRepository.find({
      where: { productId: String(productId) },
      order: { createdAt: 'DESC' },
      take: Math.min(50, Math.max(1, take)),
    });
    return rows.map(toPlanView);
  }
}

export function toPlanView(plan: OptimizationPlan): OptimizationPlanView {
  const content =
    plan.planContentJson && typeof plan.planContentJson === 'object' && !Array.isArray(plan.planContentJson)
      ? (plan.planContentJson as Record<string, unknown>)
      : { raw: plan.planContentJson };
  return {
    id: Number(plan.id),
    diagnosisReportId: Number(plan.diagnosisReportId),
    productId: Number(plan.productId),
    planTitle: plan.planTitle,
    planContent: content,
    createdBy: plan.createdBy == null ? null : Number(plan.createdBy),
    createdAt: plan.createdAt.toISOString(),
  };
}

function normalizePlanContent(
  plan: NonNullable<AgentOptimizePayload['plan']>,
  fallbackSuggestions: string[],
): Record<string, unknown> {
  const actions = Array.isArray(plan.actions)
    ? plan.actions
        .filter((item): item is Record<string, unknown> => !!item && typeof item === 'object')
        .map((item, index) => ({
          title: String(item.title ?? `行动 ${index + 1}`).slice(0, 128),
          detail: String(item.detail ?? '').slice(0, 512),
          ownerHint: String(item.ownerHint ?? '运营').slice(0, 64),
          priority: ['high', 'medium', 'low'].includes(String(item.priority))
            ? String(item.priority)
            : 'medium',
        }))
    : [];

  return {
    summary: String(plan.summary ?? ''),
    actions:
      actions.length > 0
        ? actions
        : fallbackSuggestions.map((suggestion, index) => ({
            title: `行动 ${index + 1}`,
            detail: suggestion,
            ownerHint: '运营',
            priority: index === 0 ? 'high' : 'medium',
          })),
    expectedEffect: String(plan.expectedEffect ?? ''),
    sourceSuggestions: Array.isArray(plan.sourceSuggestions)
      ? plan.sourceSuggestions.map((item) => String(item))
      : fallbackSuggestions,
  };
}

function buildFallbackPlan(
  productName: string,
  diagnosis: {
    problem: string;
    suggestions: string[];
    reasons: string[];
    priority: string;
  },
): { planTitle: string; planContent: Record<string, unknown> } {
  const suggestions =
    diagnosis.suggestions.length > 0
      ? diagnosis.suggestions
      : ['复核近 7 日指标', '围绕诊断问题制定一周动作并复盘'];
  return {
    planTitle: `${productName} 优化方案`,
    planContent: {
      summary: `针对「${diagnosis.problem.slice(0, 80)}」的模板方案（Agent 不可用时回退）。`,
      actions: suggestions.map((suggestion, index) => ({
        title: `行动 ${index + 1}`,
        detail: suggestion,
        ownerHint: '运营',
        priority: index === 0 ? diagnosis.priority || 'medium' : 'medium',
      })),
      expectedEffect: '落地诊断建议并跟踪转化/流量核心指标',
      sourceSuggestions: suggestions,
    },
  };
}
