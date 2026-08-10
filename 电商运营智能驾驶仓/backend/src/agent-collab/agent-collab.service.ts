import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AgentMarketService } from '../agent-market/agent-market.service';
import { RequestUser } from '../auth/jwt.strategy';
import { AgentWorkerClient } from '../common/agent/agent-worker.client';
import { SettingsService } from '../settings/settings.service';
import { AuditLog } from '../task/entities/audit-log.entity';
import { AgentCollabMessage } from './entities/agent-collab-message.entity';
import { AgentCollabRun } from './entities/agent-collab-run.entity';

export interface AgentCollabPolicyView {
  enabled: boolean;
  maxRounds: number;
  note: string;
}

export interface AgentCollabMessageView {
  id: number;
  runId: number;
  roundNo: number;
  agentCode: string;
  role: string;
  content: string;
  payload: Record<string, unknown> | null;
  createdAt: string;
}

export interface AgentCollabRunView {
  id: number;
  status: string;
  question: string;
  productId: number | null;
  sessionId: number | null;
  plan: Record<string, unknown> | null;
  result: Record<string, unknown> | null;
  consensus: Record<string, unknown> | null;
  errorMessage: string | null;
  messages: AgentCollabMessageView[];
  createdBy: number | null;
  createdAt: string;
}

interface CollaborateWorkerResult {
  status?: string;
  message?: string;
  plan?: Record<string, unknown>;
  messages?: Array<{
    roundNo?: number;
    agentCode?: string;
    role?: string;
    content?: string;
    payload?: Record<string, unknown>;
  }>;
  consensus?: Record<string, unknown>;
  content?: string;
  structuredResult?: Record<string, unknown>;
  result?: Record<string, unknown>;
}

@Injectable()
export class AgentCollabService {
  constructor(
    @InjectRepository(AgentCollabRun)
    private readonly runRepository: Repository<AgentCollabRun>,
    @InjectRepository(AgentCollabMessage)
    private readonly messageRepository: Repository<AgentCollabMessage>,
    @InjectRepository(AuditLog)
    private readonly auditLogRepository: Repository<AuditLog>,
    private readonly settingsService: SettingsService,
    private readonly agentWorkerClient: AgentWorkerClient,
    private readonly agentMarketService: AgentMarketService,
  ) {}

  async getPolicy(): Promise<AgentCollabPolicyView> {
    const policy = await this.settingsService.getAgentCollabPolicy();
    return {
      enabled: policy.enabled,
      maxRounds: policy.maxRounds,
      note: '固定五场景仍走原路由；协作路径动态规划专家 Agent 并消解冲突；不含平台写 Tool',
    };
  }

  async listRuns(take = 20): Promise<{
    policy: AgentCollabPolicyView;
    list: AgentCollabRunView[];
  }> {
    const rows = await this.runRepository.find({
      order: { createdAt: 'DESC' },
      take: Math.min(50, Math.max(1, take)),
    });
    const views: AgentCollabRunView[] = [];
    for (const row of rows) {
      views.push(await this.toView(row, false));
    }
    return { policy: await this.getPolicy(), list: views };
  }

  async getRun(runId: number): Promise<AgentCollabRunView> {
    const run = await this.runRepository.findOne({ where: { id: String(runId) } });
    if (!run) throw new NotFoundException('协作运行不存在');
    return this.toView(run, true);
  }

  async createRun(
    user: RequestUser,
    body: { question: string; productId?: number; sessionId?: number },
  ): Promise<AgentCollabRunView> {
    const policy = await this.settingsService.getAgentCollabPolicy();
    if (!policy.enabled) {
      throw new ForbiddenException(
        '多 Agent 协作已关闭；请在设置开启 agent_collab.enabled',
      );
    }

    const externalPolicy = await this.settingsService.getExternalWorkflowPolicy();
    const enabledCatalog = await this.agentMarketService.listEnabledForCollab(
      externalPolicy,
    );
    if (enabledCatalog.list.length === 0) {
      throw new ForbiddenException(
        '当前无可用专家 Agent（均已下架、超日配额或外部 Provider 未开启）；请在 Agent 市场/AI 配置中检查',
      );
    }

    const question = body.question.trim();
    let run = await this.runRepository.save(
      this.runRepository.create({
        status: 'running',
        question,
        productId: body.productId != null ? String(body.productId) : null,
        sessionId: body.sessionId != null ? String(body.sessionId) : null,
        createdBy: String(user.id),
      }),
    );

    await this.audit(user, 'agent_collab.run.create', {
      runId: run.id,
      productId: body.productId ?? null,
    });

    try {
      const workerResult = (await this.agentWorkerClient.invoke('collaborate', {
        sceneCode: 'collaborate',
        payload: {
          question,
          productId: body.productId ?? null,
          maxRounds: policy.maxRounds,
          allowedAgents: enabledCatalog.list,
          externalWorkflow: externalPolicy,
        },
      })) as CollaborateWorkerResult;

      if (workerResult.status === 'error') {
        throw new Error(workerResult.message || '协作失败');
      }

      const workerMessages = Array.isArray(workerResult.messages)
        ? workerResult.messages
        : [];

      for (const item of workerMessages) {
        await this.messageRepository.save(
          this.messageRepository.create({
            runId: run.id,
            roundNo: Number(item.roundNo ?? 0),
            agentCode: String(item.agentCode || 'unknown'),
            role: String(item.role || 'agent'),
            content: String(item.content || '').slice(0, 8000),
            payloadJson: item.payload ?? null,
          }),
        );
      }

      const usedAgents = workerMessages
        .filter((item) => item.role === 'agent' && item.agentCode)
        .map((item) => String(item.agentCode));
      await this.agentMarketService.recordUsage(usedAgents);

      run.status = 'completed';
      run.planJson = workerResult.plan ?? null;
      run.consensusJson = workerResult.consensus ?? null;
      run.resultJson = {
        content: workerResult.content ?? null,
        structuredResult: workerResult.structuredResult ?? null,
        message: workerResult.message ?? null,
      };
      run.errorMessage = null;
      run.updatedAt = new Date();
      run = await this.runRepository.save(run);

      await this.audit(user, 'agent_collab.run.complete', {
        runId: run.id,
        agents: (workerResult.plan as { agents?: string[] } | null)?.agents ?? [],
        conflict: Boolean(
          (workerResult.consensus as { conflict?: boolean } | null)?.conflict,
        ),
        externalProviders: summarizeExternalProviderStats(workerMessages),
      });

      return this.toView(run, true);
    } catch (error) {
      const message =
        error instanceof Error ? error.message.slice(0, 512) : '协作失败';
      run.status = 'failed';
      run.errorMessage = message;
      run.updatedAt = new Date();
      run = await this.runRepository.save(run);

      await this.audit(user, 'agent_collab.run.fail', {
        runId: run.id,
        error: message,
      });

      return this.toView(run, true);
    }
  }

  private async toView(
    run: AgentCollabRun,
    withMessages: boolean,
  ): Promise<AgentCollabRunView> {
    let messages: AgentCollabMessageView[] = [];
    if (withMessages) {
      const rows = await this.messageRepository.find({
        where: { runId: run.id },
        order: { roundNo: 'ASC', id: 'ASC' },
      });
      messages = rows.map((row) => ({
        id: Number(row.id),
        runId: Number(row.runId),
        roundNo: row.roundNo,
        agentCode: row.agentCode,
        role: row.role,
        content: row.content,
        payload: row.payloadJson,
        createdAt: row.createdAt.toISOString(),
      }));
    }

    return {
      id: Number(run.id),
      status: run.status,
      question: run.question,
      productId: run.productId != null ? Number(run.productId) : null,
      sessionId: run.sessionId != null ? Number(run.sessionId) : null,
      plan: run.planJson,
      result: run.resultJson,
      consensus: run.consensusJson,
      errorMessage: run.errorMessage,
      messages,
      createdBy: run.createdBy != null ? Number(run.createdBy) : null,
      createdAt: run.createdAt.toISOString(),
    };
  }

  private async audit(
    user: RequestUser,
    action: string,
    detail: Record<string, unknown>,
  ): Promise<void> {
    await this.auditLogRepository.save(
      this.auditLogRepository.create({
        userId: String(user.id),
        action,
        module: 'agent_collab',
        traceId: null,
        inputSummary: JSON.stringify(detail).slice(0, 512),
        toolResultSummary: null,
        outputSummary: action,
        success: !action.endsWith('.fail'),
      }),
    );
  }
}

/** 从协作轨迹提取外部 Provider 耗时摘要（审计用，无密钥） */
function summarizeExternalProviderStats(
  messages: Array<{
    role?: string;
    agentCode?: string;
    payload?: Record<string, unknown> | null;
  }>,
): Array<{
  agentCode: string;
  provider: string;
  latencyMs: number | null;
  via: string | null;
}> {
  const stats: Array<{
    agentCode: string;
    provider: string;
    latencyMs: number | null;
    via: string | null;
  }> = [];
  for (const item of messages) {
    if (item.role !== 'agent') continue;
    const payload = item.payload;
    if (!payload || typeof payload !== 'object') continue;
    const provider = String(payload.provider || '').trim().toLowerCase();
    if (!provider || provider === 'local') continue;
    const meta =
      payload.providerMeta && typeof payload.providerMeta === 'object'
        ? (payload.providerMeta as Record<string, unknown>)
        : {};
    const latencyRaw = meta.latencyMs;
    const latencyMs =
      typeof latencyRaw === 'number' && Number.isFinite(latencyRaw)
        ? Math.trunc(latencyRaw)
        : null;
    stats.push({
      agentCode: String(item.agentCode || 'unknown'),
      provider,
      latencyMs,
      via: meta.via != null ? String(meta.via) : null,
    });
  }
  return stats;
}
