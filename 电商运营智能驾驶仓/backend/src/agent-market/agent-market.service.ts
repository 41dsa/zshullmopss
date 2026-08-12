import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { RequestUser } from '../auth/jwt.strategy';
import { AgentWorkerClient } from '../common/agent/agent-worker.client';
import {
  ExternalWorkflowPolicy,
  SettingsService,
} from '../settings/settings.service';
import { AuditLog } from '../task/entities/audit-log.entity';
import { AgentCatalog } from './entities/agent-catalog.entity';
import { AgentUsageDaily } from './entities/agent-usage-daily.entity';

export type AgentProviderCode = 'local' | 'coze' | 'dify';

export interface AgentCatalogView {
  id: number;
  agentCode: string;
  name: string;
  description: string | null;
  tools: string[];
  keywords: string[];
  enabled: boolean;
  quotaDaily: number;
  sortOrder: number;
  provider: AgentProviderCode;
  providerConfig: Record<string, unknown>;
  credentialRef: string | null;
  /** 全局或专家级任一 Key 可用 */
  hasProviderApiKey: boolean;
  /** 专家 providerConfig 内是否存了独立 Key */
  hasLocalProviderApiKey: boolean;
  todayUsage: number;
  remainingQuota: number | null;
  updatedAt: string;
}

export interface EnabledAgentSpec {
  agentCode: string;
  name: string;
  tools: string[];
  keywords: string[];
  provider: AgentProviderCode;
  /** Worker 用：可含 apiKey；勿直接返回前端 listCatalog */
  providerConfig: Record<string, unknown>;
  credentialRef: string | null;
}

export interface ProviderProbeResult {
  ok: boolean;
  provider: AgentProviderCode | string;
  agentCode: string;
  latencyMs: number | null;
  message: string;
  mocked: boolean;
  providerEnabled: boolean;
  /** 探测实际指向的工作流/Bot（无密钥） */
  target: {
    mode: string | null;
    botId: string | null;
    workflowId: string | null;
    runPath: string | null;
    summary: string;
  };
}

@Injectable()
export class AgentMarketService {
  constructor(
    @InjectRepository(AgentCatalog)
    private readonly catalogRepository: Repository<AgentCatalog>,
    @InjectRepository(AgentUsageDaily)
    private readonly usageRepository: Repository<AgentUsageDaily>,
    @InjectRepository(AuditLog)
    private readonly auditLogRepository: Repository<AuditLog>,
    private readonly settingsService: SettingsService,
    private readonly agentWorkerClient: AgentWorkerClient,
  ) {}

  async listCatalog(): Promise<{ list: AgentCatalogView[] }> {
    const rows = await this.catalogRepository.find({
      order: { sortOrder: 'ASC', agentCode: 'ASC' },
    });
    const today = todayDateString();
    const usageRows = await this.usageRepository.find({
      where: { usageDate: today },
    });
    const usageMap = new Map(
      usageRows.map((row) => [row.agentCode, row.callCount]),
    );
    const externalPolicy =
      await this.settingsService.getExternalWorkflowPolicy();
    return {
      list: rows.map((row) =>
        toView(row, usageMap.get(row.agentCode) ?? 0, externalPolicy),
      ),
    };
  }

  /**
   * 多 Agent 协作：仅本地专家（T4-01 波次 E：外部与协作解耦）。
   */
  async listEnabledForCollab(
    _externalPolicy?: ExternalWorkflowPolicy,
  ): Promise<{ list: EnabledAgentSpec[] }> {
    const rows = await this.catalogRepository.find({
      order: { sortOrder: 'ASC', agentCode: 'ASC' },
    });
    const today = todayDateString();
    const usageRows = await this.usageRepository.find({
      where: { usageDate: today },
    });
    const usageMap = new Map(
      usageRows.map((row) => [row.agentCode, row.callCount]),
    );

    const list: EnabledAgentSpec[] = [];
    for (const row of rows) {
      if (!row.enabled) continue;
      const todayUsage = usageMap.get(row.agentCode) ?? 0;
      if (row.quotaDaily > 0 && todayUsage >= row.quotaDaily) continue;
      const provider = normalizeProvider(row.provider);
      if (provider !== 'local') continue;
      list.push({
        agentCode: row.agentCode,
        name: row.name,
        tools: (Array.isArray(row.toolsJson) ? row.toolsJson : []).map(String),
        keywords: (Array.isArray(row.keywordsJson) ? row.keywordsJson : []).map(
          String,
        ),
        provider: 'local',
        providerConfig: {},
        credentialRef: row.credentialRef ?? null,
      });
    }
    return { list };
  }

  /**
   * 助手场景入口：已上架、未超配额、总开关开的外部专家（直聊）。
   */
  async listEnabledExternalForChat(
    externalPolicy?: ExternalWorkflowPolicy,
  ): Promise<{ list: EnabledAgentSpec[] }> {
    const rows = await this.catalogRepository.find({
      order: { sortOrder: 'ASC', agentCode: 'ASC' },
    });
    const today = todayDateString();
    const usageRows = await this.usageRepository.find({
      where: { usageDate: today },
    });
    const usageMap = new Map(
      usageRows.map((row) => [row.agentCode, row.callCount]),
    );
    const policy =
      externalPolicy ?? (await this.settingsService.getExternalWorkflowPolicy());

    const list: EnabledAgentSpec[] = [];
    for (const row of rows) {
      if (!row.enabled) continue;
      const todayUsage = usageMap.get(row.agentCode) ?? 0;
      if (row.quotaDaily > 0 && todayUsage >= row.quotaDaily) continue;
      const provider = normalizeProvider(row.provider);
      if (provider === 'local') continue;
      if (!isProviderAllowed(provider, policy)) continue;
      const rawConfig =
        row.providerConfig && typeof row.providerConfig === 'object'
          ? ({ ...(row.providerConfig as Record<string, unknown>) } as Record<
              string,
              unknown
            >)
          : {};
      list.push({
        agentCode: row.agentCode,
        name: row.name,
        tools: [],
        keywords: (Array.isArray(row.keywordsJson) ? row.keywordsJson : []).map(
          String,
        ),
        provider,
        providerConfig: mergeWorkerProviderConfig(provider, rawConfig, policy),
        credentialRef: row.credentialRef ?? null,
      });
    }
    return { list };
  }

  /** 直聊：解析单个外部专家（含合并后的 providerConfig） */
  async resolveExternalAgentForChat(agentCode: string): Promise<EnabledAgentSpec> {
    const row = await this.catalogRepository.findOne({ where: { agentCode } });
    if (!row || !row.enabled) {
      throw new NotFoundException(`外部专家不可用: ${agentCode}`);
    }
    const provider = normalizeProvider(row.provider);
    if (provider === 'local') {
      throw new BadRequestException('本地专家不走外部直聊通道');
    }
    const policy = await this.settingsService.getExternalWorkflowPolicy();
    if (!isProviderAllowed(provider, policy)) {
      throw new ForbiddenException(
        `外部 Provider「${provider}」未开启；请在 AI 配置中打开总开关`,
      );
    }
    const today = todayDateString();
    const usage = await this.usageRepository.findOne({
      where: { agentCode, usageDate: today },
    });
    const todayUsage = usage?.callCount ?? 0;
    if (row.quotaDaily > 0 && todayUsage >= row.quotaDaily) {
      throw new ForbiddenException(`外部专家「${row.name}」今日配额已用尽`);
    }
    const rawConfig =
      row.providerConfig && typeof row.providerConfig === 'object'
        ? ({ ...(row.providerConfig as Record<string, unknown>) } as Record<
            string,
            unknown
          >)
        : {};
    return {
      agentCode: row.agentCode,
      name: row.name,
      tools: [],
      keywords: (Array.isArray(row.keywordsJson) ? row.keywordsJson : []).map(
        String,
      ),
      provider,
      providerConfig: mergeWorkerProviderConfig(provider, rawConfig, policy),
      credentialRef: row.credentialRef ?? null,
    };
  }

  async updateAgent(
    agentCode: string,
    body: {
      enabled?: boolean;
      quotaDaily?: number;
      sortOrder?: number;
      provider?: 'local' | 'coze' | 'dify';
      providerConfig?: Record<string, unknown>;
      credentialRef?: string | null;
    },
    user: RequestUser,
  ): Promise<AgentCatalogView> {
    const row = await this.catalogRepository.findOne({
      where: { agentCode },
    });
    if (!row) throw new NotFoundException(`Agent 不存在: ${agentCode}`);

    if (body.enabled !== undefined) row.enabled = body.enabled;
    if (body.quotaDaily !== undefined) {
      if (!Number.isFinite(body.quotaDaily) || body.quotaDaily < 0) {
        throw new BadRequestException('quotaDaily 须为 >= 0 的整数；0 表示不限');
      }
      row.quotaDaily = Math.trunc(body.quotaDaily);
    }
    if (body.sortOrder !== undefined) {
      row.sortOrder = Math.trunc(body.sortOrder);
    }
    if (body.provider !== undefined) {
      row.provider = normalizeProvider(body.provider);
    }
    if (body.providerConfig !== undefined) {
      if (
        !body.providerConfig ||
        typeof body.providerConfig !== 'object' ||
        Array.isArray(body.providerConfig)
      ) {
        throw new BadRequestException('providerConfig 须为对象');
      }
      const existing =
        row.providerConfig && typeof row.providerConfig === 'object'
          ? ({ ...(row.providerConfig as Record<string, unknown>) } as Record<
              string,
              unknown
            >)
          : {};
      const next = { ...existing, ...body.providerConfig };
      // 空字符串表示清除专家级密钥，回退全局配置
      if (next.apiKey === '' || next.api_key === '') {
        delete next.apiKey;
        delete next.api_key;
      }
      // 空 workflowId 表示清除
      if (next.workflowId === '' || next.workflow_id === '') {
        delete next.workflowId;
        delete next.workflow_id;
      }
      // 兼容：仅传 botId 时升迁为 workflowId（Coze 工作流）
      const providerNow = normalizeProvider(
        body.provider !== undefined ? body.provider : row.provider,
      );
      if (providerNow === 'coze') {
        const hasWorkflow =
          (typeof next.workflowId === 'string' && next.workflowId.trim()) ||
          (typeof next.workflow_id === 'string' &&
            String(next.workflow_id).trim());
        const legacyBot =
          (typeof next.botId === 'string' && next.botId.trim()) ||
          (typeof next.bot_id === 'string' && String(next.bot_id).trim());
        if (!hasWorkflow && legacyBot) {
          next.workflowId = String(legacyBot).trim();
          delete next.botId;
          delete next.bot_id;
        }
      }
      // Dify 无感接入：清理旧映射字段，避免继续透传（勿删 Coze 的 workflowId）
      delete next.queryInputKey;
      delete next.query_input_key;
      delete next.inputs;
      delete next.runPath;
      delete next.run_path;
      delete next.url;
      delete next.workflowPath;
      delete next.workflow_path;
      row.providerConfig = next;
    }
    if (body.credentialRef !== undefined) {
      row.credentialRef = body.credentialRef;
    }
    row.updatedAt = new Date();
    const saved = await this.catalogRepository.save(row);

    await this.auditLogRepository.save(
      this.auditLogRepository.create({
        userId: String(user.id),
        action: 'agent_market.catalog.update',
        module: 'agent_market',
        traceId: null,
        inputSummary: JSON.stringify({
          agentCode,
          enabled: saved.enabled,
          quotaDaily: saved.quotaDaily,
          sortOrder: saved.sortOrder,
          provider: normalizeProvider(saved.provider),
          providerConfigKeys: Object.keys(
            sanitizeProviderConfig(
              saved.providerConfig as Record<string, unknown>,
            ),
          ),
          hasProviderApiKey: hasApiKeyInConfig(
            saved.providerConfig as Record<string, unknown>,
          ),
        }).slice(0, 512),
        toolResultSummary: null,
        outputSummary: 'success=true',
        success: true,
      }),
    );

    const today = todayDateString();
    const usage = await this.usageRepository.findOne({
      where: { agentCode, usageDate: today },
    });
    const externalPolicy =
      await this.settingsService.getExternalWorkflowPolicy();
    return toView(saved, usage?.callCount ?? 0, externalPolicy);
  }

  /** T4-01 波次 D：探测外部专家连通；审计不含密钥 */
  async probeAgent(
    agentCode: string,
    user: RequestUser,
    forceMock = false,
  ): Promise<ProviderProbeResult> {
    const row = await this.catalogRepository.findOne({ where: { agentCode } });
    if (!row) throw new NotFoundException(`Agent 不存在: ${agentCode}`);
    const provider = normalizeProvider(row.provider);
    if (provider === 'local') {
      throw new BadRequestException('本地专家无需探测连通');
    }

    const policy = await this.settingsService.getExternalWorkflowPolicy();
    const providerEnabled = isProviderAllowed(provider, policy);
    const rawConfig =
      row.providerConfig && typeof row.providerConfig === 'object'
        ? ({ ...(row.providerConfig as Record<string, unknown>) } as Record<
            string,
            unknown
          >)
        : {};
    const merged = mergeWorkerProviderConfig(provider, rawConfig, policy);
    const hasKey = hasApiKeyInConfig(merged);
    const target = describeExternalTarget(provider, merged);

    let ok = false;
    let latencyMs: number | null = null;
    let message = '';
    let mocked = forceMock;
    try {
      const raw = (await this.agentWorkerClient.invoke('provider-probe', {
        payload: {
          provider,
          agentCode,
          label: row.name,
          providerConfig: merged,
          externalWorkflow: policy,
          forceMock,
        },
      })) as {
        status?: string;
        ok?: boolean;
        latencyMs?: number;
        message?: string;
        providerMeta?: { mock?: boolean };
        target?: {
          mode?: string | null;
          botId?: string | null;
          workflowId?: string | null;
          runPath?: string | null;
          summary?: string;
        };
      };
      ok = raw.status === 'ok' && raw.ok !== false;
      latencyMs =
        typeof raw.latencyMs === 'number' && Number.isFinite(raw.latencyMs)
          ? Math.trunc(raw.latencyMs)
          : null;
      message = String(raw.message || (ok ? 'ok' : 'probe failed')).slice(0, 300);
      mocked = Boolean(forceMock || raw.providerMeta?.mock);
      if (raw.target?.summary) {
        target.summary = String(raw.target.summary).slice(0, 200);
        if (raw.target.mode != null) target.mode = String(raw.target.mode);
        if (raw.target.botId != null) target.botId = String(raw.target.botId);
        if (raw.target.workflowId != null) {
          target.workflowId = String(raw.target.workflowId);
        }
        if (raw.target.runPath != null) {
          target.runPath = String(raw.target.runPath);
        }
      }
    } catch (error) {
      ok = false;
      message =
        error instanceof Error ? error.message.slice(0, 300) : 'probe failed';
    }

    await this.auditLogRepository.save(
      this.auditLogRepository.create({
        userId: String(user.id),
        action: 'agent_market.provider.probe',
        module: 'agent_market',
        traceId: null,
        inputSummary: JSON.stringify({
          agentCode,
          provider,
          forceMock,
          hasKey,
          providerEnabled,
          target: {
            mode: target.mode,
            botId: target.botId,
            workflowId: target.workflowId,
            runPath: target.runPath,
          },
        }).slice(0, 512),
        toolResultSummary: null,
        outputSummary: JSON.stringify({
          ok,
          latencyMs,
          mocked,
          targetSummary: target.summary,
        }).slice(0, 512),
        success: ok,
      }),
    );

    return {
      ok,
      provider,
      agentCode,
      latencyMs,
      message,
      mocked,
      providerEnabled,
      target,
    };
  }

  async recordUsage(agentCodes: string[]): Promise<void> {
    const unique = [...new Set(agentCodes.map((c) => c.trim()).filter(Boolean))];
    if (unique.length === 0) return;
    const today = todayDateString();
    for (const code of unique) {
      const existing = await this.usageRepository.findOne({
        where: { agentCode: code, usageDate: today },
      });
      if (existing) {
        existing.callCount += 1;
        existing.updatedAt = new Date();
        await this.usageRepository.save(existing);
      } else {
        await this.usageRepository.save(
          this.usageRepository.create({
            agentCode: code,
            usageDate: today,
            callCount: 1,
          }),
        );
      }
    }
  }
}

function todayDateString(): string {
  return new Date().toISOString().slice(0, 10);
}

function normalizeProvider(raw: string | null | undefined): AgentProviderCode {
  const value = String(raw || 'local').trim().toLowerCase();
  if (value === 'coze' || value === 'dify') return value;
  return 'local';
}

function isProviderAllowed(
  provider: AgentProviderCode,
  policy: ExternalWorkflowPolicy,
): boolean {
  if (provider === 'local') return true;
  if (provider === 'coze') return policy.cozeEnabled;
  if (provider === 'dify') return policy.difyEnabled;
  return false;
}

/** 去掉可能误写入的密钥字段，避免透出给前端 */
function sanitizeProviderConfig(
  raw: Record<string, unknown> | null | undefined,
): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const blocked = new Set([
    'apiKey',
    'api_key',
    'token',
    'secret',
    'password',
    'authorization',
  ]);
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (blocked.has(key) || blocked.has(key.toLowerCase())) continue;
    out[key] = value;
  }
  return out;
}

function hasApiKeyInConfig(
  raw: Record<string, unknown> | null | undefined,
): boolean {
  if (!raw || typeof raw !== 'object') return false;
  const key = raw.apiKey ?? raw.api_key;
  return typeof key === 'string' && key.trim().length > 0;
}

/** 从专家配置提取「连的是谁」（无密钥） */
function describeExternalTarget(
  provider: AgentProviderCode,
  cfg: Record<string, unknown>,
): ProviderProbeResult['target'] {
  const modeRaw = String(cfg.mode || '').trim().toLowerCase() || null;
  const botId = String(cfg.botId || cfg.bot_id || '').trim() || null;
  let workflowId =
    String(cfg.workflowId || cfg.workflow_id || '').trim() || null;
  if (!workflowId && provider === 'coze' && botId) {
    workflowId = botId;
  }
  const parts: string[] = [];
  let runPath: string | null = null;
  if (provider === 'coze') {
    parts.push(workflowId ? `workflowId=${workflowId}` : 'workflowId=未配置');
    runPath = '/v1/workflow/run';
    parts.push(`path=${runPath}`);
  } else if (provider === 'dify') {
    const mode = modeRaw || 'chat';
    parts.push(`mode=${mode}`);
    if (mode === 'workflow') {
      runPath = '/workflows/run';
      parts.push('约定信封自动填 query/question/input 等');
      parts.push(`path=${runPath}`);
    } else {
      parts.push('目标=App API Key 绑定的 Chat 应用 · query=协作问题');
    }
  } else {
    parts.push(provider);
  }
  return {
    mode:
      modeRaw ||
      (provider === 'coze' ? 'workflow_run' : provider === 'dify' ? 'chat' : null),
    botId: provider === 'coze' && botId && botId !== workflowId ? botId : null,
    workflowId,
    runPath,
    summary: parts.join(' · '),
  };
}

function mergeWorkerProviderConfig(
  provider: AgentProviderCode,
  rawConfig: Record<string, unknown>,
  policy: ExternalWorkflowPolicy,
): Record<string, unknown> {
  const cfg = { ...rawConfig };
  if (provider === 'dify') {
    if (!hasApiKeyInConfig(cfg) && policy.difyApiKey) {
      cfg.apiKey = policy.difyApiKey;
    }
    if (!cfg.apiBase && !cfg.api_base && policy.difyApiBase) {
      cfg.apiBase = policy.difyApiBase;
    }
  }
  if (provider === 'coze') {
    if (!hasApiKeyInConfig(cfg) && policy.cozeApiKey) {
      cfg.apiKey = policy.cozeApiKey;
    }
    if (!cfg.apiBase && !cfg.api_base && policy.cozeApiBase) {
      cfg.apiBase = policy.cozeApiBase;
    }
    const hasWorkflow =
      (typeof cfg.workflowId === 'string' && cfg.workflowId.trim()) ||
      (typeof cfg.workflow_id === 'string' && String(cfg.workflow_id).trim());
    const legacyBot =
      (typeof cfg.botId === 'string' && cfg.botId.trim()) ||
      (typeof cfg.bot_id === 'string' && String(cfg.bot_id).trim());
    if (!hasWorkflow && legacyBot) {
      cfg.workflowId = String(legacyBot).trim();
    }
  }
  return cfg;
}

function toView(
  row: AgentCatalog,
  todayUsage: number,
  externalPolicy?: ExternalWorkflowPolicy,
): AgentCatalogView {
  const tools = Array.isArray(row.toolsJson) ? row.toolsJson : [];
  const keywords = Array.isArray(row.keywordsJson) ? row.keywordsJson : [];
  const remaining =
    row.quotaDaily <= 0
      ? null
      : Math.max(0, row.quotaDaily - todayUsage);
  const providerConfig =
    row.providerConfig && typeof row.providerConfig === 'object'
      ? (row.providerConfig as Record<string, unknown>)
      : {};
  const provider = normalizeProvider(row.provider);
  const hasLocalKey = hasApiKeyInConfig(providerConfig);
  const hasGlobalDifyKey = Boolean(externalPolicy?.difyApiKey?.trim());
  const hasGlobalCozeKey = Boolean(externalPolicy?.cozeApiKey?.trim());
  const hasProviderApiKey =
    hasLocalKey ||
    (provider === 'dify' &&
      (row.credentialRef === 'external_workflow.dify.api_key' ||
        !row.credentialRef) &&
      hasGlobalDifyKey) ||
    (provider === 'coze' &&
      (row.credentialRef === 'external_workflow.coze.api_key' ||
        !row.credentialRef) &&
      hasGlobalCozeKey);
  return {
    id: Number(row.id),
    agentCode: row.agentCode,
    name: row.name,
    description: row.description,
    tools: tools.map(String),
    keywords: keywords.map(String),
    enabled: row.enabled,
    quotaDaily: row.quotaDaily,
    sortOrder: row.sortOrder,
    provider,
    providerConfig: sanitizeProviderConfig(providerConfig),
    credentialRef: row.credentialRef ?? null,
    hasProviderApiKey,
    hasLocalProviderApiKey: hasLocalKey,
    todayUsage,
    remainingQuota: remaining,
    updatedAt: row.updatedAt.toISOString(),
  };
}
