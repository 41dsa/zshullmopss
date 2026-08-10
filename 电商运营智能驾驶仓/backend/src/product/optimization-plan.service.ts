import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { RequestUser } from '../auth/jwt.strategy';
import { AgentWorkerClient } from '../common/agent/agent-worker.client';
import { DiagnosisReport } from '../platform/entities/diagnosis-report.entity';
import { OptimizationPlan } from '../platform/entities/optimization-plan.entity';
import { ProductOperationLog } from '../platform/entities/product-operation-log.entity';
import { Product } from '../platform/entities/product.entity';
import { AuditLog } from '../task/entities/audit-log.entity';
import { TaskService } from '../task/task.service';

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

export interface CreateOptimizationPackageResult {
  planId: number;
  taskId: number;
  stepCount: number;
  criticalStepCount: number;
  plan: OptimizationPlanView;
  llmMode: string | null;
}

interface PlanAction {
  title: string;
  detail: string;
  ownerHint: string;
  priority: string;
  requiresConfirm: boolean;
  stepTemplateCode: string | null;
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
    private readonly taskService: TaskService,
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

  /**
   * 一键优化包：生成方案 + 按行动项创建任务步骤模板。不写平台。
   * 默认仅高优诊断；allowNonHigh 可放开。
   */
  async createPackageFromDiagnosis(
    reportId: number,
    user: RequestUser,
    body: {
      assigneeId?: number;
      dueAt?: string;
      title?: string;
      allowNonHigh?: boolean;
    },
  ): Promise<CreateOptimizationPackageResult> {
    const report = await this.diagnosisRepository.findOne({
      where: { id: String(reportId) },
    });
    if (!report) {
      throw new NotFoundException('诊断报告不存在');
    }
    if (!['succeeded', 'reused'].includes(report.status)) {
      throw new BadRequestException('仅成功或复用的诊断可生成优化包');
    }
    if (report.priority !== 'high' && !body.allowNonHigh) {
      throw new BadRequestException(
        '一键优化包默认仅支持高优先级诊断；如需继续请传 allowNonHigh=true',
      );
    }

    const product = await this.productRepository.findOne({
      where: { id: report.productId },
    });
    if (!product) {
      throw new NotFoundException('关联商品不存在');
    }

    const planResult = await this.createFromDiagnosis(reportId, Number(user.id));
    const actions = extractPlanActions(planResult.plan.planContent);
    const criticalStepCount = actions.filter((item) => item.requiresConfirm).length;

    const steps: string[] = [
      '确认优化包范围：核对方案行动项；关键改动不自动写平台，须人工确认后再执行',
      ...actions.map((action) => formatActionStep(action)),
    ];
    if (steps.length === 1) {
      steps.push('按方案摘要推进并复盘转化/流量核心指标');
    }

    const summary = String(planResult.plan.planContent.summary ?? '');
    const description = [
      `优化包 · 方案编号 ${planResult.planId} · 诊断编号 ${report.id}`,
      `商品：${product.productName}`,
      `问题：${report.problem}`,
      summary ? `方案摘要：${summary}` : null,
      '说明：本任务为半自动执行包，不会自动修改平台商品。',
    ]
      .filter(Boolean)
      .join('\n');

    const priority = normalizePriority(report.priority);
    const title = (
      body.title?.trim() || `【优化包】${planResult.plan.planTitle}`
    ).slice(0, 256);

    const { taskId } = await this.taskService.createManualTask(user, {
      title,
      description,
      priority,
      assigneeId: body.assigneeId,
      dueAt: body.dueAt,
      steps,
      productId: Number(report.productId),
      source: 'ai_suggestion',
      diagnosisReportId: Number(report.id),
      optimizationPlanId: planResult.planId,
    });

    await this.operationLogRepository.save(
      this.operationLogRepository.create({
        productId: report.productId,
        operatorId: String(user.id),
        actionType: 'product.package.create',
        actionDetail:
          `planId=${planResult.planId};taskId=${taskId};steps=${steps.length};critical=${criticalStepCount}`.slice(
            0,
            512,
          ),
        refId: String(taskId),
      }),
    );
    await this.auditLogRepository.save(
      this.auditLogRepository.create({
        userId: String(user.id),
        action: 'product.package.create',
        module: 'product',
        traceId: null,
        inputSummary: `reportId=${reportId};allowNonHigh=${Boolean(body.allowNonHigh)}`,
        toolResultSummary: null,
        outputSummary: `planId=${planResult.planId};taskId=${taskId};steps=${steps.length}`,
        success: true,
      }),
    );

    return {
      planId: planResult.planId,
      taskId,
      stepCount: steps.length,
      criticalStepCount,
      plan: planResult.plan,
      llmMode: planResult.llmMode,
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

function normalizePriority(value: string): 'high' | 'medium' | 'low' {
  if (value === 'high' || value === 'low') return value;
  return 'medium';
}

function extractPlanActions(planContent: Record<string, unknown>): PlanAction[] {
  const raw = planContent.actions;
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => !!item && typeof item === 'object')
    .map((item, index) => normalizeAction(item, index));
}

function normalizeAction(item: Record<string, unknown>, index: number): PlanAction {
  const title = String(item.title ?? `行动 ${index + 1}`).slice(0, 128);
  const detail = String(item.detail ?? '').slice(0, 512);
  const priority = ['high', 'medium', 'low'].includes(String(item.priority))
    ? String(item.priority)
    : 'medium';
  const template = String(item.stepTemplateCode ?? item.templateCode ?? '').trim();
  const requiresConfirm =
    item.requiresConfirm === true ||
    item.requiresConfirm === 'true' ||
    priority === 'high' ||
    /标题|主图|价格|调价|详情|上架|下架/.test(`${title}${detail}${template}`);
  return {
    title,
    detail,
    ownerHint: String(item.ownerHint ?? '运营').slice(0, 64),
    priority,
    requiresConfirm,
    stepTemplateCode: template ? template.slice(0, 64) : null,
  };
}

function formatActionStep(action: PlanAction): string {
  const confirmTag = action.requiresConfirm ? '【需人工确认】' : '';
  const templateTag = action.stepTemplateCode ? `[${action.stepTemplateCode}] ` : '';
  return `${confirmTag}${templateTag}${action.title}：${action.detail || '按方案执行'}`.slice(
    0,
    512,
  );
}

function normalizePlanContent(
  plan: NonNullable<AgentOptimizePayload['plan']>,
  fallbackSuggestions: string[],
): Record<string, unknown> {
  const actions = Array.isArray(plan.actions)
    ? plan.actions
        .filter((item): item is Record<string, unknown> => !!item && typeof item === 'object')
        .map((item, index) => normalizeAction(item, index))
    : [];

  return {
    summary: String(plan.summary ?? ''),
    actions:
      actions.length > 0
        ? actions
        : fallbackSuggestions.map((suggestion, index) =>
            normalizeAction(
              {
                title: `行动 ${index + 1}`,
                detail: suggestion,
                ownerHint: '运营',
                priority: index === 0 ? 'high' : 'medium',
              },
              index,
            ),
          ),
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
      actions: suggestions.map((suggestion, index) =>
        normalizeAction(
          {
            title: `行动 ${index + 1}`,
            detail: suggestion,
            ownerHint: '运营',
            priority: index === 0 ? diagnosis.priority || 'medium' : 'medium',
          },
          index,
        ),
      ),
      expectedEffect: '落地诊断建议并跟踪转化/流量核心指标',
      sourceSuggestions: suggestions,
    },
  };
}
