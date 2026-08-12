import { BadRequestException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import {
  decryptCredential,
  encryptCredential,
} from '../common/crypto/credential-crypto';
import { parseBatchTexts } from '../content/content-batch.util';
import { ContentItem } from '../content/entities/content-item.entity';
import { DiagnosisReport } from '../platform/entities/diagnosis-report.entity';
import { OptimizationPlan } from '../platform/entities/optimization-plan.entity';
import { Product } from '../platform/entities/product.entity';
import { AuditLog } from '../task/entities/audit-log.entity';
import { OpsTask } from '../task/entities/ops-task.entity';
import { SysUser } from '../users/entities/sys-user.entity';
import {
  AI_CONFIG_ALLOWED_KEYS,
  AI_CONFIG_DEFS,
  AI_CONFIG_SECRET_KEYS,
} from './ai-config.constants';
import { redactAuditText } from './audit-redact.util';
import { collectAuditSummaryIds } from './audit-summary-ids.util';
import { ListAuditLogsQueryDto } from './dto/list-audit-logs.query.dto';
import { UpsertAiConfigDto } from './dto/upsert-ai-config.dto';
import { AiConfig } from './entities/ai-config.entity';

export interface AiConfigListItem {
  configKey: string;
  configValueMasked: string;
  description: string | null;
  hasValue: boolean;
}

export interface AiConfigRuntime {
  mode: string;
  model: string;
  temperature: number;
  baseUrl: string;
  apiKey: string;
  timeoutSeconds: number;
}

export interface PlatformWritePolicy {
  enabled: boolean;
  allowActions: string[];
  allowConnectionIds: string[] | '*';
  envKillSwitch: boolean;
  priceFloorCent: number | null;
  priceCeilingCent: number | null;
}

export interface AdWritePolicy {
  enabled: boolean;
  allowActions: string[];
  allowConnectionIds: string[] | '*';
  maxDailyBudgetCent: number | null;
  minTargetRoas: number | null;
  envKillSwitch: boolean;
}

export type AutoExecMode = 'suggest_only' | 'semi' | 'auto';

export interface AutoExecPolicy {
  mode: AutoExecMode;
  allowActions: string[];
  allowConnectionIds: string[] | '*';
}

export interface AgentCollabPolicy {
  enabled: boolean;
  maxRounds: number;
}

export type ExternalWorkflowOnError = 'skip' | 'fallback_local' | 'fail_run';

export interface ExternalWorkflowPolicy {
  cozeEnabled: boolean;
  difyEnabled: boolean;
  onError: ExternalWorkflowOnError;
  /** 仅 Nest→Worker 透传；前端 list 不暴露 */
  difyApiBase: string;
  difyApiKey: string;
  cozeApiBase: string;
  cozeApiKey: string;
}

export interface AuditLogSubjectRefs {
  taskTitle: string | null;
  contentPreview: string | null;
  contentType: string | null;
  productName: string | null;
  reportProblem: string | null;
  planTitle: string | null;
}

export interface AuditLogListItem {
  id: number;
  userId: number | null;
  username: string | null;
  displayName: string | null;
  action: string;
  module: string;
  traceId: string | null;
  inputSummary: string | null;
  toolResultSummary: string | null;
  outputSummary: string | null;
  success: boolean;
  createdAt: string;
  subjects: AuditLogSubjectRefs;
}

@Injectable()
export class SettingsService {
  constructor(
    @InjectRepository(AiConfig)
    private readonly aiConfigRepository: Repository<AiConfig>,
    @InjectRepository(AuditLog)
    private readonly auditLogRepository: Repository<AuditLog>,
    @InjectRepository(SysUser)
    private readonly userRepository: Repository<SysUser>,
    @InjectRepository(OpsTask)
    private readonly opsTaskRepository: Repository<OpsTask>,
    @InjectRepository(ContentItem)
    private readonly contentItemRepository: Repository<ContentItem>,
    @InjectRepository(Product)
    private readonly productRepository: Repository<Product>,
    @InjectRepository(DiagnosisReport)
    private readonly diagnosisReportRepository: Repository<DiagnosisReport>,
    @InjectRepository(OptimizationPlan)
    private readonly optimizationPlanRepository: Repository<OptimizationPlan>,
    private readonly configService: ConfigService,
  ) {}

  async listAiConfig(): Promise<{ list: AiConfigListItem[] }> {
    await this.ensureDefaults();
    const rows = await this.aiConfigRepository.find({ order: { configKey: 'ASC' } });
    const byKey = new Map(rows.map((row) => [row.configKey, row]));

    return {
      list: AI_CONFIG_DEFS.map((def) => {
        const row = byKey.get(def.key);
        const raw = row?.configValue ?? def.defaultValue;
        const isSecret = AI_CONFIG_SECRET_KEYS.has(def.key);
        const plain = isSecret ? this.safeDecrypt(raw) : raw;
        const hasValue = Boolean(plain);
        return {
          configKey: def.key,
          description: row?.description ?? def.description,
          hasValue,
          configValueMasked: isSecret
            ? hasValue
              ? this.maskSecret(plain)
              : ''
            : plain,
        };
      }),
    };
  }

  async getAiRuntime(): Promise<AiConfigRuntime> {
    await this.ensureDefaults();
    const map = await this.loadPlainMap();
    const temperature = Number(map.get('llm.temperature') ?? '0.3');
    const timeoutSeconds = Number(map.get('llm.timeout_seconds') ?? '30');
    return {
      mode: (map.get('llm.mode') || 'http').trim() || 'http',
      model: (map.get('llm.model') || 'deepseek-chat').trim() || 'deepseek-chat',
      temperature: Number.isFinite(temperature) ? temperature : 0.3,
      baseUrl: (map.get('llm.base_url') || '').trim(),
      apiKey: (map.get('llm.api_key') || '').trim(),
      timeoutSeconds: Number.isFinite(timeoutSeconds) ? timeoutSeconds : 30,
    };
  }

  /** Phase 3A：平台写入策略（默认关闭；环境变量可硬熔断） */
  async getPlatformWritePolicy(): Promise<PlatformWritePolicy> {
    await this.ensureDefaults();
    const map = await this.loadPlainMap();
    const enabledRaw = (map.get('platform_write.enabled') || '0').trim();
    const actionsRaw = (map.get('platform_write.allow_actions') || 'title').trim();
    const connectionsRaw = (map.get('platform_write.allow_connection_ids') || '*').trim();
    const floorRaw = (map.get('platform_write.price_floor_cent') || '100').trim();
    const ceilingRaw = (map.get('platform_write.price_ceiling_cent') || '').trim();
    const envKill =
      String(this.configService.get<string>('PLATFORM_WRITE_DISABLED') || '')
        .trim()
        .toLowerCase() === '1' ||
      String(this.configService.get<string>('PLATFORM_WRITE_DISABLED') || '')
        .trim()
        .toLowerCase() === 'true';

    const allowActions = actionsRaw
      .split(',')
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean);

    let allowConnectionIds: string[] | '*' = '*';
    if (connectionsRaw && connectionsRaw !== '*') {
      allowConnectionIds = connectionsRaw.split(',').map((item) => item.trim()).filter(Boolean);
    }

    return {
      enabled: enabledRaw === '1' || enabledRaw.toLowerCase() === 'true',
      allowActions,
      allowConnectionIds,
      envKillSwitch: envKill,
      priceFloorCent: parseOptionalCentBound(floorRaw),
      priceCeilingCent: parseOptionalCentBound(ceilingRaw),
    };
  }

  /** Phase 3A：广告写入策略（默认关闭；环境变量可硬熔断） */
  async getAdWritePolicy(): Promise<AdWritePolicy> {
    await this.ensureDefaults();
    const map = await this.loadPlainMap();
    const enabledRaw = (map.get('ad_write.enabled') || '0').trim();
    const actionsRaw = (
      map.get('ad_write.allow_actions') || 'create_plan,adjust_budget'
    ).trim();
    const connectionsRaw = (map.get('ad_write.allow_connection_ids') || '*').trim();
    const maxBudgetRaw = (map.get('ad_write.max_daily_budget_cent') || '500000').trim();
    const minRoasRaw = (map.get('ad_write.min_target_roas') || '2').trim();
    const envKill =
      isTruthyEnv(this.configService.get<string>('AD_WRITE_DISABLED')) ||
      isTruthyEnv(this.configService.get<string>('PLATFORM_WRITE_DISABLED'));

    const allowActions = actionsRaw
      .split(',')
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean);

    let allowConnectionIds: string[] | '*' = '*';
    if (connectionsRaw && connectionsRaw !== '*') {
      allowConnectionIds = connectionsRaw
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean);
    }

    return {
      enabled: enabledRaw === '1' || enabledRaw.toLowerCase() === 'true',
      allowActions,
      allowConnectionIds,
      maxDailyBudgetCent: parseOptionalCentBound(maxBudgetRaw),
      minTargetRoas: parseOptionalRoasBound(minRoasRaw),
      envKillSwitch: envKill,
    };
  }

  /** Phase 3B：自动执行策略（默认仅建议） */
  async getAutoExecPolicy(): Promise<AutoExecPolicy> {
    await this.ensureDefaults();
    const map = await this.loadPlainMap();
    const modeRaw = (map.get('auto_exec.mode') || 'suggest_only').trim().toLowerCase();
    const actionsRaw = (map.get('auto_exec.allow_actions') || 'product_title').trim();
    const connectionsRaw = (map.get('auto_exec.allow_connection_ids') || '*').trim();

    const mode: AutoExecMode =
      modeRaw === 'semi' || modeRaw === 'auto' || modeRaw === 'suggest_only'
        ? modeRaw
        : 'suggest_only';

    const allowActions = actionsRaw
      .split(',')
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean);

    let allowConnectionIds: string[] | '*' = '*';
    if (connectionsRaw && connectionsRaw !== '*') {
      allowConnectionIds = connectionsRaw
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean);
    }

    return { mode, allowActions, allowConnectionIds };
  }

  /** Phase 3C：多 Agent 协作策略（默认开启；仅读 Tool） */
  async getAgentCollabPolicy(): Promise<AgentCollabPolicy> {
    await this.ensureDefaults();
    const map = await this.loadPlainMap();
    const enabledRaw = (map.get('agent_collab.enabled') || '1').trim();
    const roundsRaw = (map.get('agent_collab.max_rounds') || '4').trim();
    const rounds = Number(roundsRaw);
    return {
      enabled: enabledRaw === '1' || enabledRaw.toLowerCase() === 'true',
      maxRounds: Number.isFinite(rounds)
        ? Math.min(8, Math.max(2, Math.trunc(rounds)))
        : 4,
    };
  }

  /** Phase 4A：外部工作流总开关（默认全关，零出站） */
  async getExternalWorkflowPolicy(): Promise<ExternalWorkflowPolicy> {
    await this.ensureDefaults();
    const map = await this.loadPlainMap();
    const cozeRaw = (map.get('external_workflow.coze.enabled') || '0').trim();
    const difyRaw = (map.get('external_workflow.dify.enabled') || '0').trim();
    const onErrorRaw = (
      map.get('external_workflow.on_error') || 'skip'
    )
      .trim()
      .toLowerCase();
    const onError: ExternalWorkflowOnError =
      onErrorRaw === 'fallback_local' || onErrorRaw === 'fail_run'
        ? onErrorRaw
        : 'skip';
    return {
      cozeEnabled: cozeRaw === '1' || cozeRaw.toLowerCase() === 'true',
      difyEnabled: difyRaw === '1' || difyRaw.toLowerCase() === 'true',
      onError,
      difyApiBase: (map.get('external_workflow.dify.api_base') || 'https://api.dify.ai/v1').trim(),
      difyApiKey: (map.get('external_workflow.dify.api_key') || '').trim(),
      cozeApiBase: (map.get('external_workflow.coze.api_base') || 'https://api.coze.cn').trim(),
      cozeApiKey: (map.get('external_workflow.coze.api_key') || '').trim(),
    };
  }

  async upsertAiConfig(
    dto: UpsertAiConfigDto,
    actorUserId: number,
  ): Promise<{ success: true }> {
    await this.ensureDefaults();
    const now = new Date();
    const existing = await this.aiConfigRepository.find();
    const byKey = new Map(existing.map((row) => [row.configKey, row]));
    const changedKeys: string[] = [];

    for (const item of dto.items) {
      const key = item.configKey.trim();
      if (!AI_CONFIG_ALLOWED_KEYS.has(key)) {
        throw new BadRequestException(`不支持的配置键: ${key}`);
      }
      const nextValue = this.normalizeValue(key, item.configValue, byKey.get(key));
      const def = AI_CONFIG_DEFS.find((entry) => entry.key === key)!;
      const row = byKey.get(key);
      if (row) {
        row.configValue = nextValue;
        row.description = def.description;
        row.updatedBy = String(actorUserId);
        row.updatedAt = now;
        await this.aiConfigRepository.save(row);
      } else {
        await this.aiConfigRepository.save(
          this.aiConfigRepository.create({
            configKey: key,
            configValue: nextValue,
            description: def.description,
            updatedBy: String(actorUserId),
            updatedAt: now,
          }),
        );
      }
      changedKeys.push(key);
    }

    const syncedKeys = await this.syncWriteAllowlistsForAutoExec(
      byKey,
      actorUserId,
      now,
    );
    changedKeys.push(...syncedKeys);

    await this.auditLogRepository.save(
      this.auditLogRepository.create({
        userId: String(actorUserId),
        action: 'ai_config.update',
        module: 'settings',
        traceId: null,
        inputSummary: redactAuditText(`keys=${changedKeys.join(',')}`),
        toolResultSummary: null,
        outputSummary: 'success=true',
        success: true,
      }),
    );

    return { success: true };
  }

  /**
   * 闭环允许的动作依赖底层 Mock 写白名单：保存 auto_exec 时自动补齐，
   * 避免仅配置 product_title 却漏掉 platform_write title。
   */
  private async syncWriteAllowlistsForAutoExec(
    byKey: Map<string, AiConfig>,
    actorUserId: number,
    now: Date,
  ): Promise<string[]> {
    const autoRaw = (byKey.get('auto_exec.allow_actions')?.configValue || '').trim();
    if (!autoRaw) return [];

    const autoActions = new Set(
      autoRaw
        .split(',')
        .map((item) => item.trim().toLowerCase())
        .filter(Boolean),
    );
    const changed: string[] = [];

    if (autoActions.has('product_title') || autoActions.has('product_price')) {
      const platformKey = 'platform_write.allow_actions';
      const current = (byKey.get(platformKey)?.configValue || 'title')
        .split(',')
        .map((item) => item.trim().toLowerCase())
        .filter(Boolean);
      const next = new Set(current);
      if (autoActions.has('product_title')) next.add('title');
      if (autoActions.has('product_price')) next.add('price');
      const nextValue = [...next].join(',');
      if (nextValue !== current.join(',')) {
        await this.persistConfigValue(byKey, platformKey, nextValue, actorUserId, now);
        changed.push(platformKey);
      }
    }

    if (autoActions.has('ad_create_plan')) {
      const adKey = 'ad_write.allow_actions';
      const current = (
        byKey.get(adKey)?.configValue || 'create_plan,adjust_budget'
      )
        .split(',')
        .map((item) => item.trim().toLowerCase())
        .filter(Boolean);
      const next = new Set(current);
      next.add('create_plan');
      const nextValue = [...next].join(',');
      if (nextValue !== current.join(',')) {
        await this.persistConfigValue(byKey, adKey, nextValue, actorUserId, now);
        changed.push(adKey);
      }
    }

    return changed;
  }

  private async persistConfigValue(
    byKey: Map<string, AiConfig>,
    key: string,
    nextValue: string,
    actorUserId: number,
    now: Date,
  ): Promise<void> {
    const def = AI_CONFIG_DEFS.find((entry) => entry.key === key)!;
    const row = byKey.get(key);
    if (row) {
      row.configValue = nextValue;
      row.description = def.description;
      row.updatedBy = String(actorUserId);
      row.updatedAt = now;
      await this.aiConfigRepository.save(row);
      return;
    }
    const created = await this.aiConfigRepository.save(
      this.aiConfigRepository.create({
        configKey: key,
        configValue: nextValue,
        description: def.description,
        updatedBy: String(actorUserId),
        updatedAt: now,
      }),
    );
    byKey.set(key, created);
  }

  async listAuditLogs(
    query: ListAuditLogsQueryDto,
  ): Promise<{ list: AuditLogListItem[]; total: number }> {
    const page = Math.max(1, query.page || 1);
    const pageSize = Math.min(100, Math.max(1, query.pageSize || 20));

    const qb = this.auditLogRepository.createQueryBuilder('a');

    if (query.module?.trim()) {
      qb.andWhere('a.module = :module', { module: query.module.trim() });
    }
    if (query.userId != null) {
      qb.andWhere('a.user_id = :userId', { userId: String(query.userId) });
    }
    if (query.startAt) {
      qb.andWhere('a.created_at >= :startAt', { startAt: new Date(query.startAt) });
    }
    if (query.endAt) {
      qb.andWhere('a.created_at <= :endAt', { endAt: new Date(query.endAt) });
    }

    qb.orderBy('a.created_at', 'DESC').addOrderBy('a.id', 'DESC');
    qb.skip((page - 1) * pageSize).take(pageSize);

    const [rows, total] = await qb.getManyAndCount();
    const userIds = [
      ...new Set(rows.map((row) => row.userId).filter((id): id is string => Boolean(id))),
    ];
    const users =
      userIds.length === 0
        ? []
        : await this.userRepository.find({ where: { id: In(userIds) } });
    const userById = new Map(users.map((user) => [user.id, user]));

    const idBuckets = collectAuditSummaryIds(rows);
    const contents =
      idBuckets.contentIds.size === 0
        ? ([] as ContentItem[])
        : await this.contentItemRepository.find({
            where: { id: In([...idBuckets.contentIds]) },
            select: ['id', 'contentType', 'contentText', 'productId'],
          });
    for (const item of contents) {
      if (item.productId) idBuckets.productIds.add(item.productId);
    }

    const [tasks, products, reports, plans] = await Promise.all([
      idBuckets.taskIds.size === 0
        ? Promise.resolve([] as OpsTask[])
        : this.opsTaskRepository.find({
            where: { id: In([...idBuckets.taskIds]) },
            select: ['id', 'title'],
          }),
      idBuckets.productIds.size === 0
        ? Promise.resolve([] as Product[])
        : this.productRepository.find({
            where: { id: In([...idBuckets.productIds]) },
            select: ['id', 'productName'],
          }),
      idBuckets.reportIds.size === 0
        ? Promise.resolve([] as DiagnosisReport[])
        : this.diagnosisReportRepository.find({
            where: { id: In([...idBuckets.reportIds]) },
            select: ['id', 'problem'],
          }),
      idBuckets.planIds.size === 0
        ? Promise.resolve([] as OptimizationPlan[])
        : this.optimizationPlanRepository.find({
            where: { id: In([...idBuckets.planIds]) },
            select: ['id', 'planTitle'],
          }),
    ]);

    const taskTitleById = new Map(tasks.map((item) => [item.id, item.title]));
    const contentById = new Map(contents.map((item) => [item.id, item]));
    const productNameById = new Map(products.map((item) => [item.id, item.productName]));
    const reportProblemById = new Map(reports.map((item) => [item.id, item.problem]));
    const planTitleById = new Map(plans.map((item) => [item.id, item.planTitle]));

    return {
      total,
      list: rows.map((row) => {
        const user = row.userId ? userById.get(row.userId) : undefined;
        const fields = {
          ...this.parseAuditSummaryFields(row.inputSummary),
          ...this.parseAuditSummaryFields(row.outputSummary),
        };
        const content =
          row.action.startsWith('content.') && fields.id
            ? contentById.get(fields.id)
            : undefined;
        const productId = fields.productId || content?.productId;
        const subjects: AuditLogSubjectRefs = {
          taskTitle: fields.taskId ? taskTitleById.get(fields.taskId) ?? null : null,
          contentPreview: content
            ? this.contentPreviewLabel(content.contentText)
            : null,
          contentType: content?.contentType ?? fields.contentType ?? null,
          productName: productId ? productNameById.get(productId) ?? null : null,
          reportProblem:
            fields.reportId || fields.reuseOf
              ? reportProblemById.get(fields.reportId || fields.reuseOf) ?? null
              : null,
          planTitle: fields.planId ? planTitleById.get(fields.planId) ?? null : null,
        };
        return {
          id: Number(row.id),
          userId: row.userId == null ? null : Number(row.userId),
          username: user?.username ?? null,
          displayName: user?.displayName ?? null,
          action: row.action,
          module: row.module,
          traceId: row.traceId,
          inputSummary: redactAuditText(row.inputSummary),
          toolResultSummary: redactAuditText(row.toolResultSummary),
          outputSummary: redactAuditText(row.outputSummary),
          success: row.success,
          createdAt: row.createdAt.toISOString(),
          subjects,
        };
      }),
    };
  }

  private parseAuditSummaryFields(
    text: string | null | undefined,
  ): Record<string, string> {
    if (!text?.trim()) return {};
    const trimmed = text.trim();
    if (trimmed.startsWith('{')) {
      try {
        const parsed = JSON.parse(trimmed) as Record<string, unknown>;
        const out: Record<string, string> = {};
        for (const [key, value] of Object.entries(parsed)) {
          if (value == null) continue;
          out[key] = String(value);
        }
        return out;
      } catch {
        return {};
      }
    }
    const out: Record<string, string> = {};
    for (const part of trimmed.split(';')) {
      const index = part.indexOf('=');
      if (index <= 0) continue;
      out[part.slice(0, index).trim()] = part.slice(index + 1).trim();
    }
    return out;
  }

  private contentPreviewLabel(contentText: string): string {
    const texts = parseBatchTexts(contentText);
    const first = (texts[0] || contentText || '').replace(/\s+/g, ' ').trim();
    if (!first) return '（空内容）';
    return first.length > 36 ? `${first.slice(0, 36)}…` : first;
  }

  private async ensureDefaults(): Promise<void> {
    const existing = await this.aiConfigRepository.find();
    const existingKeys = new Set(existing.map((row) => row.configKey));
    const now = new Date();
    for (const def of AI_CONFIG_DEFS) {
      if (existingKeys.has(def.key)) continue;
      await this.aiConfigRepository.save(
        this.aiConfigRepository.create({
          configKey: def.key,
          configValue: def.defaultValue,
          description: def.description,
          updatedBy: null,
          updatedAt: now,
        }),
      );
    }
  }

  private async loadPlainMap(): Promise<Map<string, string>> {
    const rows = await this.aiConfigRepository.find();
    const map = new Map<string, string>();
    for (const def of AI_CONFIG_DEFS) {
      map.set(def.key, def.defaultValue);
    }
    for (const row of rows) {
      if (!AI_CONFIG_ALLOWED_KEYS.has(row.configKey)) continue;
      const isSecret = AI_CONFIG_SECRET_KEYS.has(row.configKey);
      map.set(row.configKey, isSecret ? this.safeDecrypt(row.configValue) : row.configValue);
    }
    return map;
  }

  private normalizeValue(
    key: string,
    rawInput: string,
    existing: AiConfig | undefined,
  ): string {
    const trimmed = rawInput.trim();

    if (key === 'llm.mode') {
      const mode = trimmed.toLowerCase();
      if (mode !== 'mock' && mode !== 'http') {
        throw new BadRequestException('llm.mode 仅支持 mock 或 http');
      }
      return mode;
    }

    if (key === 'llm.temperature') {
      const value = Number(trimmed);
      if (!Number.isFinite(value) || value < 0 || value > 2) {
        throw new BadRequestException('llm.temperature 需在 0–2 之间');
      }
      return String(value);
    }

    if (key === 'llm.timeout_seconds') {
      const value = Number(trimmed);
      if (!Number.isFinite(value) || value < 1 || value > 300) {
        throw new BadRequestException('llm.timeout_seconds 需在 1–300 之间');
      }
      return String(Math.round(value));
    }

    if (key === 'llm.model') {
      if (!trimmed) {
        throw new BadRequestException('llm.model 不能为空');
      }
      if (trimmed.length > 128) {
        throw new BadRequestException('llm.model 过长');
      }
      return trimmed;
    }

    if (key === 'llm.base_url') {
      if (trimmed.length > 512) {
        throw new BadRequestException('llm.base_url 过长');
      }
      return trimmed;
    }

    if (key === 'llm.api_key') {
      if (!trimmed) {
        if (existing?.configValue) {
          return existing.configValue;
        }
        return '';
      }
      const credentialsKey = this.configService.getOrThrow<string>('CREDENTIALS_KEY');
      return encryptCredential(trimmed, credentialsKey);
    }

    if (key === 'external_workflow.dify.api_key') {
      if (!trimmed) {
        if (existing?.configValue) {
          return existing.configValue;
        }
        return '';
      }
      const credentialsKey = this.configService.getOrThrow<string>('CREDENTIALS_KEY');
      return encryptCredential(trimmed, credentialsKey);
    }

    if (key === 'external_workflow.coze.api_key') {
      if (!trimmed) {
        if (existing?.configValue) {
          return existing.configValue;
        }
        return '';
      }
      const credentialsKey = this.configService.getOrThrow<string>('CREDENTIALS_KEY');
      return encryptCredential(trimmed, credentialsKey);
    }

    if (key === 'platform_write.enabled') {
      const value = trimmed === '1' || trimmed.toLowerCase() === 'true' ? '1' : '0';
      return value;
    }

    if (key === 'ad_write.enabled') {
      return trimmed === '1' || trimmed.toLowerCase() === 'true' ? '1' : '0';
    }

    if (key === 'auto_exec.mode') {
      const mode = trimmed.toLowerCase();
      if (mode !== 'suggest_only' && mode !== 'semi' && mode !== 'auto') {
        throw new BadRequestException(
          'auto_exec.mode 须为 suggest_only | semi | auto',
        );
      }
      return mode;
    }

    if (key === 'agent_collab.enabled') {
      return trimmed === '1' || trimmed.toLowerCase() === 'true' ? '1' : '0';
    }

    if (key === 'agent_collab.max_rounds') {
      const n = Number(trimmed);
      if (!Number.isFinite(n) || n < 2 || n > 8) {
        throw new BadRequestException('agent_collab.max_rounds 须为 2–8 整数');
      }
      return String(Math.trunc(n));
    }

    if (
      key === 'external_workflow.coze.enabled' ||
      key === 'external_workflow.dify.enabled'
    ) {
      return trimmed === '1' || trimmed.toLowerCase() === 'true' ? '1' : '0';
    }

    if (key === 'external_workflow.on_error') {
      const mode = trimmed.toLowerCase();
      if (mode !== 'skip' && mode !== 'fallback_local' && mode !== 'fail_run') {
        throw new BadRequestException(
          'external_workflow.on_error 须为 skip | fallback_local | fail_run',
        );
      }
      return mode;
    }

    if (key === 'platform_write.allow_actions') {
      const allowed = new Set(['title', 'main_image', 'detail', 'price']);
      const parts = trimmed
        .split(',')
        .map((item) => item.trim().toLowerCase())
        .filter(Boolean);
      if (parts.length === 0) {
        throw new BadRequestException('platform_write.allow_actions 至少一项');
      }
      for (const part of parts) {
        if (!allowed.has(part)) {
          throw new BadRequestException(`不支持的写入动作: ${part}`);
        }
      }
      return [...new Set(parts)].join(',');
    }

    if (key === 'ad_write.allow_actions') {
      const allowed = new Set(['create_plan', 'adjust_budget']);
      const parts = trimmed
        .split(',')
        .map((item) => item.trim().toLowerCase())
        .filter(Boolean);
      if (parts.length === 0) {
        throw new BadRequestException('ad_write.allow_actions 至少一项');
      }
      for (const part of parts) {
        if (!allowed.has(part)) {
          throw new BadRequestException(`不支持的广告写入动作: ${part}`);
        }
      }
      return [...new Set(parts)].join(',');
    }

    if (key === 'auto_exec.allow_actions') {
      const allowed = new Set(['product_title', 'product_price', 'ad_create_plan']);
      const parts = trimmed
        .split(',')
        .map((item) => item.trim().toLowerCase())
        .filter(Boolean);
      if (parts.length === 0) {
        throw new BadRequestException('auto_exec.allow_actions 至少一项');
      }
      for (const part of parts) {
        if (!allowed.has(part)) {
          throw new BadRequestException(`不支持的自动执行动作: ${part}`);
        }
      }
      return [...new Set(parts)].join(',');
    }

    if (
      key === 'platform_write.price_floor_cent' ||
      key === 'platform_write.price_ceiling_cent' ||
      key === 'ad_write.max_daily_budget_cent'
    ) {
      if (!trimmed || trimmed === '0') return '';
      if (!/^\d+$/.test(trimmed)) {
        throw new BadRequestException(`${key} 须为非负整数（分）或空`);
      }
      return trimmed;
    }

    if (key === 'ad_write.min_target_roas') {
      if (!trimmed || trimmed === '0') return '';
      const value = Number(trimmed);
      if (!Number.isFinite(value) || value < 0) {
        throw new BadRequestException('ad_write.min_target_roas 须为非负数或空');
      }
      return String(Math.round(value * 100) / 100);
    }

    if (
      key === 'platform_write.allow_connection_ids' ||
      key === 'ad_write.allow_connection_ids' ||
      key === 'auto_exec.allow_connection_ids'
    ) {
      if (!trimmed || trimmed === '*') return '*';
      const parts = trimmed.split(',').map((item) => item.trim()).filter(Boolean);
      for (const part of parts) {
        if (!/^\d+$/.test(part)) {
          throw new BadRequestException(`${key} 须为数字或 *`);
        }
      }
      return [...new Set(parts)].join(',');
    }

    return trimmed;
  }

  private safeDecrypt(stored: string): string {
    if (!stored) return '';
    try {
      const credentialsKey = this.configService.getOrThrow<string>('CREDENTIALS_KEY');
      return decryptCredential(stored, credentialsKey);
    } catch {
      // CREDENTIALS_KEY 轮换后旧密文解不开时，禁止把密文当 Token 外发（否则 Coze/Dify 报 401）
      const trimmed = stored.trim();
      if (/^(pat_|sat_|app-)/i.test(trimmed)) {
        return trimmed;
      }
      return '';
    }
  }

  private maskSecret(plain: string): string {
    if (plain.length <= 4) return '****';
    return `${plain.slice(0, 2)}****${plain.slice(-2)}`;
  }
}

/** 空或 0 → 不限制；正整数为分 */
function parseOptionalCentBound(raw: string): number | null {
  if (!raw || raw === '0') return null;
  if (!/^\d+$/.test(raw)) return null;
  const value = Number(raw);
  return Number.isSafeInteger(value) && value > 0 ? value : null;
}

/** 空或 0 → 不限制；正数为 ROAS */
function parseOptionalRoasBound(raw: string): number | null {
  if (!raw || raw === '0') return null;
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? value : null;
}

function isTruthyEnv(raw: string | undefined): boolean {
  const value = String(raw || '')
    .trim()
    .toLowerCase();
  return value === '1' || value === 'true';
}
