import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AdWriteService } from '../ads/ad-write.service';
import { RequestUser } from '../auth/jwt.strategy';
import { ProductWriteService } from '../product/product-write.service';
import { DiagnosisReport } from '../platform/entities/diagnosis-report.entity';
import { Product } from '../platform/entities/product.entity';
import { AutoExecMode, SettingsService } from '../settings/settings.service';
import { AuditLog } from '../task/entities/audit-log.entity';
import { TaskService } from '../task/task.service';
import { AutoExecRun } from './entities/auto-exec-run.entity';

export type AutoExecWriteKind =
  | 'product_title'
  | 'product_price'
  | 'ad_create_plan';

export interface AutoExecPolicyView {
  mode: AutoExecMode;
  allowActions: string[];
  allowConnectionIds: string[] | '*';
  note: string;
}

export interface AutoExecRunView {
  id: number;
  mode: string;
  status: string;
  writeKind: string;
  productId: number | null;
  connectionId: number | null;
  diagnosisReportId: number | null;
  taskId: number | null;
  writeRequestId: number | null;
  errorMessage: string | null;
  input: Record<string, unknown> | null;
  result: Record<string, unknown> | null;
  createdBy: number | null;
  confirmedBy: number | null;
  confirmedAt: string | null;
  createdAt: string;
}

@Injectable()
export class AutoExecService {
  constructor(
    @InjectRepository(AutoExecRun)
    private readonly runRepository: Repository<AutoExecRun>,
    @InjectRepository(Product)
    private readonly productRepository: Repository<Product>,
    @InjectRepository(DiagnosisReport)
    private readonly diagnosisRepository: Repository<DiagnosisReport>,
    @InjectRepository(AuditLog)
    private readonly auditLogRepository: Repository<AuditLog>,
    private readonly settingsService: SettingsService,
    private readonly taskService: TaskService,
    private readonly productWriteService: ProductWriteService,
    private readonly adWriteService: AdWriteService,
  ) {}

  async getPolicy(): Promise<AutoExecPolicyView> {
    const policy = await this.settingsService.getAutoExecPolicy();
    return {
      mode: policy.mode,
      allowActions: policy.allowActions,
      allowConnectionIds: policy.allowConnectionIds,
      note: '默认仅建议；半自动需确认后写；自动在白名单内预览并应用 Mock 写',
    };
  }

  async listRuns(take = 30): Promise<{
    policy: AutoExecPolicyView;
    list: AutoExecRunView[];
  }> {
    const rows = await this.runRepository.find({
      order: { createdAt: 'DESC' },
      take: Math.min(50, Math.max(1, take)),
    });
    return {
      policy: await this.getPolicy(),
      list: rows.map(toView),
    };
  }

  async createRun(
    user: RequestUser,
    body: {
      writeKind: AutoExecWriteKind;
      productId?: number;
      diagnosisReportId?: number;
      connectionId?: number;
      proposedValue?: string;
      name?: string;
      dailyBudgetCent?: number;
      targetRoas?: number;
    },
  ): Promise<AutoExecRunView> {
    const policy = await this.settingsService.getAutoExecPolicy();
    if (policy.mode === 'suggest_only') {
      throw new ForbiddenException(
        '当前为仅建议模式；请在设置将 auto_exec.mode 改为 semi 或 auto',
      );
    }
    if (!policy.allowActions.includes(body.writeKind)) {
      throw new ForbiddenException(
        `动作 ${body.writeKind} 不在 auto_exec.allow_actions 白名单`,
      );
    }

    const context = await this.resolveContext(body);
    if (
      policy.allowConnectionIds !== '*' &&
      !policy.allowConnectionIds.includes(String(context.connectionId))
    ) {
      throw new ForbiddenException('连接不在 auto_exec.allow_connection_ids 白名单');
    }

    await this.assertUnderlyingWritePolicy(body.writeKind, policy.mode);

    const inputJson: Record<string, unknown> = {
      writeKind: body.writeKind,
      productId: context.productId,
      connectionId: context.connectionId,
      diagnosisReportId: body.diagnosisReportId ?? null,
      proposedValue: body.proposedValue ?? null,
      name: body.name ?? null,
      dailyBudgetCent: body.dailyBudgetCent ?? null,
      targetRoas: body.targetRoas ?? null,
    };

    let run = await this.runRepository.save(
      this.runRepository.create({
        mode: policy.mode,
        status: 'pending',
        writeKind: body.writeKind,
        productId: context.productId != null ? String(context.productId) : null,
        connectionId: String(context.connectionId),
        diagnosisReportId:
          body.diagnosisReportId != null ? String(body.diagnosisReportId) : null,
        createdBy: String(user.id),
        inputJson,
      }),
    );

    await this.audit(user, 'auto_exec.run.create', {
      runId: run.id,
      mode: policy.mode,
      writeKind: body.writeKind,
    });

    try {
      const task = await this.taskService.createManualTask(user, {
        title: buildTaskTitle(body.writeKind, context.productName),
        description: `自动执行闭环 · 模式 ${policy.mode} · ${body.writeKind}`,
        priority: 'medium',
        source: 'ai_auto',
        productId: context.productId ?? undefined,
        diagnosisReportId: body.diagnosisReportId,
        steps: buildTaskSteps(body, policy.mode),
      });

      run.taskId = String(task.taskId);
      run.updatedAt = new Date();
      run = await this.runRepository.save(run);

      await this.audit(user, 'auto_exec.task.create', {
        runId: run.id,
        taskId: task.taskId,
      });

      const writeResult = await this.createWritePreview(user, body, context);
      run.writeRequestId = String(writeResult.id);
      run.resultJson = {
        previewId: writeResult.id,
        writeKind: body.writeKind,
        applied: false,
      };
      run.status = policy.mode === 'auto' ? 'previewed' : 'pending_confirm';
      run.updatedAt = new Date();
      run = await this.runRepository.save(run);

      if (policy.mode === 'auto') {
        return this.applyWriteAndFinalize(user, run, 'system_auto');
      }

      return toView(run);
    } catch (error) {
      return this.markFailed(user, run, error);
    }
  }

  async confirmRun(
    runId: number,
    user: RequestUser,
  ): Promise<AutoExecRunView> {
    const run = await this.requireRun(runId);
    if (run.status !== 'pending_confirm' && run.status !== 'previewed') {
      throw new BadRequestException('仅待确认或已预览的运行可确认应用');
    }
    if (run.writeRequestId == null) {
      throw new BadRequestException('缺少写入预览，无法确认');
    }
    return this.applyWriteAndFinalize(user, run, 'human_confirm');
  }

  private async applyWriteAndFinalize(
    user: RequestUser,
    run: AutoExecRun,
    via: 'system_auto' | 'human_confirm',
  ): Promise<AutoExecRunView> {
    try {
      if (run.writeRequestId == null) {
        throw new BadRequestException('缺少写入预览');
      }

      if (run.writeKind === 'product_title' || run.writeKind === 'product_price') {
        if (run.productId == null) {
          throw new BadRequestException('商品写缺少 productId');
        }
        await this.productWriteService.apply(
          Number(run.productId),
          Number(run.writeRequestId),
          user,
        );
      } else {
        await this.adWriteService.apply(Number(run.writeRequestId), user);
      }

      run.status = 'applied';
      run.confirmedBy = String(user.id);
      run.confirmedAt = new Date();
      run.resultJson = {
        ...(run.resultJson ?? {}),
        applied: true,
        via,
      };
      run.errorMessage = null;
      run.updatedAt = new Date();
      const saved = await this.runRepository.save(run);

      await this.audit(user, 'auto_exec.write.apply', {
        runId: saved.id,
        writeRequestId: saved.writeRequestId,
        via,
      });

      return toView(saved);
    } catch (error) {
      return this.markFailed(user, run, error, via);
    }
  }

  private async markFailed(
    user: RequestUser,
    run: AutoExecRun,
    error: unknown,
    via?: string,
  ): Promise<AutoExecRunView> {
    const message =
      error instanceof Error ? error.message.slice(0, 512) : '自动执行失败';
    run.status = 'failed';
    run.errorMessage = message;
    run.resultJson = {
      ...(run.resultJson ?? {}),
      applied: false,
      fallback: 'human',
      via: via ?? null,
    };
    run.updatedAt = new Date();
    const saved = await this.runRepository.save(run);

    await this.audit(user, 'auto_exec.fallback', {
      runId: saved.id,
      error: message,
      via: via ?? null,
    });

    return toView(saved);
  }

  private async createWritePreview(
    user: RequestUser,
    body: {
      writeKind: AutoExecWriteKind;
      proposedValue?: string;
      name?: string;
      dailyBudgetCent?: number;
      targetRoas?: number;
      productId?: number;
    },
    context: { productId: number | null; connectionId: number; productName: string },
  ): Promise<{ id: number }> {
    if (body.writeKind === 'product_title') {
      if (context.productId == null || !body.proposedValue?.trim()) {
        throw new BadRequestException('标题闭环需 productId 与 proposedValue');
      }
      const preview = await this.productWriteService.createPreview(
        context.productId,
        user,
        { actionType: 'title', proposedValue: body.proposedValue.trim() },
      );
      return { id: preview.id };
    }

    if (body.writeKind === 'product_price') {
      if (context.productId == null || !body.proposedValue?.trim()) {
        throw new BadRequestException('调价闭环需 productId 与 proposedValue');
      }
      const preview = await this.productWriteService.createPreview(
        context.productId,
        user,
        {
          actionType: 'price',
          pricingStrategy: 'manual',
          proposedValue: Number(body.proposedValue).toFixed(2),
        },
      );
      return { id: preview.id };
    }

    if (!body.name?.trim() || body.dailyBudgetCent == null) {
      throw new BadRequestException('广告闭环需 name 与 dailyBudgetCent');
    }
    const preview = await this.adWriteService.createPreview(user, {
      actionType: 'create_plan',
      connectionId: context.connectionId,
      productId: context.productId ?? undefined,
      name: body.name.trim(),
      dailyBudgetCent: body.dailyBudgetCent,
      targetRoas: body.targetRoas,
    });
    return { id: preview.id };
  }

  /** 闭环仍受 platform/ad 写白名单与熔断约束；创建任务前先预检，避免空任务 */
  private async assertUnderlyingWritePolicy(
    writeKind: AutoExecWriteKind,
    mode: AutoExecMode,
  ): Promise<void> {
    if (writeKind === 'product_title' || writeKind === 'product_price') {
      const platform = await this.settingsService.getPlatformWritePolicy();
      if (platform.envKillSwitch) {
        throw new ForbiddenException(
          '环境变量 PLATFORM_WRITE_DISABLED 已硬熔断平台写入',
        );
      }
      const requiredAction = writeKind === 'product_title' ? 'title' : 'price';
      if (!platform.allowActions.includes(requiredAction)) {
        throw new ForbiddenException(
          `动作 ${requiredAction} 不在白名单 platform_write.allow_actions；请在设置中开放该动作（保存自动执行策略时会自动补齐）`,
        );
      }
      if (mode === 'auto' && !platform.enabled) {
        throw new ForbiddenException(
          '自动模式需开启平台写入总开关 platform_write.enabled',
        );
      }
      return;
    }

    const ad = await this.settingsService.getAdWritePolicy();
    if (ad.envKillSwitch) {
      throw new ForbiddenException(
        '环境变量 AD_WRITE_DISABLED / PLATFORM_WRITE_DISABLED 已硬熔断广告写入',
      );
    }
    if (!ad.allowActions.includes('create_plan')) {
      throw new ForbiddenException(
        '动作 create_plan 不在白名单 ad_write.allow_actions；请在设置中开放该动作',
      );
    }
    if (mode === 'auto' && !ad.enabled) {
      throw new ForbiddenException(
        '自动模式需开启广告写入总开关 ad_write.enabled',
      );
    }
  }

  private async resolveContext(body: {
    writeKind: AutoExecWriteKind;
    productId?: number;
    diagnosisReportId?: number;
    connectionId?: number;
  }): Promise<{
    productId: number | null;
    connectionId: number;
    productName: string;
  }> {
    let productId = body.productId ?? null;
    if (body.diagnosisReportId != null) {
      const report = await this.diagnosisRepository.findOne({
        where: { id: String(body.diagnosisReportId) },
      });
      if (!report) throw new NotFoundException('诊断报告不存在');
      if (productId != null && String(productId) !== report.productId) {
        throw new BadRequestException('诊断报告与商品不匹配');
      }
      productId = Number(report.productId);
    }

    if (body.writeKind === 'ad_create_plan') {
      if (productId != null) {
        const product = await this.requireProduct(productId);
        return {
          productId: Number(product.id),
          connectionId: body.connectionId ?? Number(product.connectionId),
          productName: product.productName,
        };
      }
      if (body.connectionId == null) {
        throw new BadRequestException('广告闭环需 connectionId 或 productId');
      }
      return {
        productId: null,
        connectionId: body.connectionId,
        productName: '广告计划',
      };
    }

    if (productId == null) {
      throw new BadRequestException('商品写闭环需 productId');
    }
    const product = await this.requireProduct(productId);
    return {
      productId: Number(product.id),
      connectionId: Number(product.connectionId),
      productName: product.productName,
    };
  }

  private async requireProduct(productId: number): Promise<Product> {
    const product = await this.productRepository.findOne({
      where: { id: String(productId) },
    });
    if (!product) throw new NotFoundException('商品不存在');
    return product;
  }

  private async requireRun(runId: number): Promise<AutoExecRun> {
    const run = await this.runRepository.findOne({ where: { id: String(runId) } });
    if (!run) throw new NotFoundException('自动执行记录不存在');
    return run;
  }

  private async audit(
    user: RequestUser,
    action: string,
    detail: Record<string, unknown>,
  ): Promise<void> {
    const summary = Object.entries(detail)
      .map(([key, value]) => `${key}=${value}`)
      .join(';')
      .slice(0, 512);
    await this.auditLogRepository.save(
      this.auditLogRepository.create({
        userId: String(user.id),
        action,
        module: 'auto_exec',
        traceId: null,
        inputSummary: summary,
        toolResultSummary: null,
        outputSummary: null,
        success: !action.includes('fallback'),
      }),
    );
  }
}

function toView(row: AutoExecRun): AutoExecRunView {
  return {
    id: Number(row.id),
    mode: row.mode,
    status: row.status,
    writeKind: row.writeKind,
    productId: row.productId == null ? null : Number(row.productId),
    connectionId: row.connectionId == null ? null : Number(row.connectionId),
    diagnosisReportId:
      row.diagnosisReportId == null ? null : Number(row.diagnosisReportId),
    taskId: row.taskId == null ? null : Number(row.taskId),
    writeRequestId: row.writeRequestId == null ? null : Number(row.writeRequestId),
    errorMessage: row.errorMessage,
    input: row.inputJson,
    result: row.resultJson,
    createdBy: row.createdBy == null ? null : Number(row.createdBy),
    confirmedBy: row.confirmedBy == null ? null : Number(row.confirmedBy),
    confirmedAt: row.confirmedAt ? row.confirmedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

function buildTaskTitle(writeKind: AutoExecWriteKind, productName: string): string {
  if (writeKind === 'product_title') return `【自动】更新标题 · ${productName}`.slice(0, 256);
  if (writeKind === 'product_price') return `【自动】调整价格 · ${productName}`.slice(0, 256);
  return `【自动】创建广告计划 · ${productName}`.slice(0, 256);
}

function buildTaskSteps(
  body: {
    writeKind: AutoExecWriteKind;
    proposedValue?: string;
    name?: string;
    dailyBudgetCent?: number;
  },
  mode: AutoExecMode,
): string[] {
  const modeLabel =
    mode === 'auto' ? '自动应用 Mock 写' : '半自动：待确认后应用 Mock 写';
  if (body.writeKind === 'product_title') {
    return [`拟写标题：${body.proposedValue}`, modeLabel, '失败则回退人工处理'];
  }
  if (body.writeKind === 'product_price') {
    return [`拟调价：${body.proposedValue} 元`, modeLabel, '失败则回退人工处理'];
  }
  return [
    `拟建计划：${body.name} · 日预算 ${body.dailyBudgetCent} 分`,
    modeLabel,
    '失败则回退人工处理',
  ];
}
