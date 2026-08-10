import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'crypto';
import { Repository } from 'typeorm';
import { AgentMarketService } from '../agent-market/agent-market.service';
import { RequestUser } from '../auth/jwt.strategy';
import { AgentWorkerClient } from '../common/agent/agent-worker.client';
import { AuditLog } from '../task/entities/audit-log.entity';
import { TaskService } from '../task/task.service';
import { AiMessage } from './entities/ai-message.entity';
import { AiSession } from './entities/ai-session.entity';
import {
  externalAgentCodeFromScene,
  isAssistantSceneCode,
  isExternalSceneCode,
  sceneTitle,
  type AssistantSceneCode,
} from './scene-codes';
import {
  structuredToPlainText,
  validateStructuredResult,
  type AssistantStructuredResult,
  type StructureStatus,
} from './structured-result';

export type { AssistantStructuredResult, StructureStatus };

export interface CreateSessionResult {
  sessionId: number;
  sceneCode: AssistantSceneCode;
  title: string | null;
}

export interface ExternalSceneView {
  sceneCode: string;
  agentCode: string;
  label: string;
  provider: string;
  description: string | null;
}

export interface AiMessageView {
  id: number;
  sessionId: number;
  role: string;
  content: string;
  /** 仅含有效 evidence 的已验证结构；否则 null */
  structuredResult: AssistantStructuredResult | null;
  /** ok=可卡片展示；degraded/none=仅文本 */
  structureStatus: StructureStatus;
  createdAt: string;
}

export interface PostMessageResult {
  messageId: number;
  role: 'assistant';
  content: string;
  structuredResult: AssistantStructuredResult | null;
  structureStatus: StructureStatus;
  traceId: string;
  canRetry: boolean;
}

interface AgentAssistantPayload {
  status?: string;
  message?: string;
  content?: string;
  structuredResult?: unknown;
  structureStatus?: string;
  llm?: { mode?: string };
  toolResults?: Record<string, unknown>;
  providerMeta?: Record<string, unknown>;
}

@Injectable()
export class AssistantService {
  private readonly logger = new Logger(AssistantService.name);

  constructor(
    @InjectRepository(AiSession)
    private readonly sessionRepository: Repository<AiSession>,
    @InjectRepository(AiMessage)
    private readonly messageRepository: Repository<AiMessage>,
    @InjectRepository(AuditLog)
    private readonly auditLogRepository: Repository<AuditLog>,
    private readonly agentWorkerClient: AgentWorkerClient,
    private readonly taskService: TaskService,
    private readonly agentMarketService: AgentMarketService,
  ) {}

  /** 场景快捷入口：可聊的外部专家（已上架 + Provider 总开关） */
  async listExternalScenes(): Promise<{ list: ExternalSceneView[] }> {
    const { list } = await this.agentMarketService.listEnabledExternalForChat();
    return {
      list: list.map((item) => ({
        sceneCode: `ext_${item.agentCode}`,
        agentCode: item.agentCode,
        label: item.name,
        provider: item.provider,
        description: null,
      })),
    };
  }

  async createSession(
    userId: number,
    body: { sceneCode: string; question?: string },
  ): Promise<CreateSessionResult> {
    if (!isAssistantSceneCode(body.sceneCode)) {
      throw new BadRequestException(
        `非法 sceneCode：${body.sceneCode}。允许值：analyze_sales / analyze_product / daily_report / optimize_product / analyze_competitor / free_text / ext_<agentCode>`,
      );
    }

    const sceneCode = body.sceneCode;
    let externalLabel: string | undefined;
    if (isExternalSceneCode(sceneCode)) {
      const agentCode = externalAgentCodeFromScene(sceneCode);
      if (!agentCode) {
        throw new BadRequestException(`非法外部场景：${sceneCode}`);
      }
      const agent =
        await this.agentMarketService.resolveExternalAgentForChat(agentCode);
      externalLabel = agent.name;
    }

    const title = sceneTitle(sceneCode, body.question, externalLabel);
    const now = new Date();
    const saved = await this.sessionRepository.save(
      this.sessionRepository.create({
        userId: String(userId),
        sceneCode,
        title,
        status: 'active',
        createdAt: now,
        updatedAt: now,
      }),
    );

    await this.auditLogRepository.save(
      this.auditLogRepository.create({
        userId: String(userId),
        action: 'assistant.session.create',
        module: 'assistant',
        traceId: null,
        inputSummary: `sceneCode=${sceneCode};hasQuestion=${Boolean(body.question?.trim())}`,
        toolResultSummary: null,
        outputSummary: `sessionId=${saved.id};sceneCode=${sceneCode}`,
        success: true,
      }),
    );

    return {
      sessionId: Number(saved.id),
      sceneCode,
      title: saved.title,
    };
  }

  async listMessages(userId: number, sessionId: number): Promise<{ list: AiMessageView[] }> {
    await this.requireOwnSession(userId, sessionId);
    const rows = await this.messageRepository.find({
      where: { sessionId: String(sessionId) },
      order: { createdAt: 'ASC', id: 'ASC' },
    });
    return { list: rows.map(toMessageView) };
  }

  async postMessage(
    userId: number,
    sessionId: number,
    content: string,
  ): Promise<PostMessageResult> {
    const text = content.trim();
    if (!text) {
      throw new BadRequestException('消息内容不能为空');
    }

    const session = await this.requireOwnSession(userId, sessionId);
    const sceneCode = (session.sceneCode || 'free_text') as AssistantSceneCode;

    await this.messageRepository.save(
      this.messageRepository.create({
        sessionId: session.id,
        role: 'user',
        content: text.slice(0, 4000),
        structuredJson: null,
      }),
    );

    const traceId = `tr_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
    let agentRaw: AgentAssistantPayload | null = null;
    let success = false;
    let assistantContent = '';
    let structured: AssistantStructuredResult | null = null;
    let structureStatus: StructureStatus = 'none';
    let canRetry = false;
    let toolSummary: string | null = null;

    try {
      if (isExternalSceneCode(sceneCode)) {
        agentRaw = await this.invokeExternalChat(sceneCode, text, sessionId);
      } else {
        agentRaw = (await this.agentWorkerClient.invoke('assistant', {
          sceneCode,
          payload: {
            question: text,
            sessionId,
            productId: null,
          },
        })) as AgentAssistantPayload;
      }

      if (agentRaw.status === 'error') {
        throw new Error(agentRaw.message || '助手编排失败');
      }

      const validated = validateStructuredResult(agentRaw.structuredResult);
      structureStatus = validated.status;
      structured = validated.structuredResult;

      assistantContent =
        String(agentRaw.content || '').trim() ||
        structuredToPlainText(agentRaw.structuredResult) ||
        '已完成分析，但未返回可读结论。';

      if (validated.status === 'degraded' && validated.degradeReason) {
        assistantContent = `${assistantContent}\n\n（${validated.degradeReason}）`;
        this.logger.warn(
          `structure degraded session=${sessionId} trace=${traceId}: ${validated.degradeReason}`,
        );
      }

      toolSummary = isExternalSceneCode(sceneCode)
        ? summarizeExternalMeta(agentRaw.providerMeta)
        : summarizeTools(agentRaw.toolResults);
      success = true;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(`assistant message failed session=${sessionId}: ${message}`);
      assistantContent = `助手暂时无法完成分析：${message}。可点击重试，或稍后再问。`;
      structured = null;
      structureStatus = 'none';
      canRetry = true;
      success = false;
    }

    const assistantMsg = await this.messageRepository.save(
      this.messageRepository.create({
        sessionId: session.id,
        role: 'assistant',
        content: assistantContent.slice(0, 8000),
        structuredJson: structured as Record<string, unknown> | null,
      }),
    );

    session.updatedAt = new Date();
    await this.sessionRepository.save(session);

    await this.auditLogRepository.save(
      this.auditLogRepository.create({
        userId: String(userId),
        action: 'assistant.message',
        module: 'assistant',
        traceId,
        inputSummary: `sessionId=${sessionId};sceneCode=${sceneCode};contentLen=${text.length}`,
        toolResultSummary: toolSummary,
        outputSummary: `messageId=${assistantMsg.id};status=${success ? 'ok' : 'error'};structure=${structureStatus};llm=${
          agentRaw?.llm?.mode ?? (isExternalSceneCode(sceneCode) ? 'external' : 'n/a')
        }`,
        success,
      }),
    );

    return {
      messageId: Number(assistantMsg.id),
      role: 'assistant',
      content: assistantMsg.content,
      structuredResult: structured,
      structureStatus,
      traceId,
      canRetry,
    };
  }

  private async invokeExternalChat(
    sceneCode: string,
    question: string,
    sessionId: number,
  ): Promise<AgentAssistantPayload> {
    const agentCode = externalAgentCodeFromScene(sceneCode);
    if (!agentCode) {
      throw new BadRequestException(`非法外部场景：${sceneCode}`);
    }
    const agent =
      await this.agentMarketService.resolveExternalAgentForChat(agentCode);
    const raw = (await this.agentWorkerClient.invoke('external-chat', {
      sceneCode,
      payload: {
        question,
        sessionId,
        agentCode: agent.agentCode,
        label: agent.name,
        provider: agent.provider,
        providerConfig: agent.providerConfig,
        credentialRef: agent.credentialRef,
      },
    })) as AgentAssistantPayload & { status?: string; message?: string };

    if (raw.status === 'error') {
      throw new Error(raw.message || '外部工作流调用失败');
    }

    await this.agentMarketService.recordUsage([agent.agentCode]);
    return {
      status: 'ok',
      content: String(raw.content || '').trim(),
      structuredResult: raw.structuredResult,
      providerMeta: raw.providerMeta,
      llm: { mode: 'external' },
    };
  }

  async createTaskFromMessage(
    user: RequestUser,
    messageId: number,
    body: {
      assigneeId?: number;
      dueAt?: string;
      title?: string;
      steps?: string[];
    },
  ): Promise<{ taskId: number }> {
    const message = await this.messageRepository.findOne({
      where: { id: String(messageId) },
    });
    if (!message) {
      throw new NotFoundException('消息不存在');
    }
    if (message.role !== 'assistant') {
      throw new BadRequestException('仅可将助手回复转为任务');
    }

    const session = await this.requireOwnSession(Number(user.id), Number(message.sessionId));
    const validated = validateStructuredResult(message.structuredJson);
    if (validated.status !== 'ok' || !validated.structuredResult) {
      throw new BadRequestException('该消息缺少已验证的结构化建议，无法转任务');
    }

    const structured = validated.structuredResult;
    const overrideSteps = (body.steps ?? [])
      .map((item) => item.trim())
      .filter((item) => item.length > 0);
    const suggestionSteps = structured.suggestions
      .map((item) => item.trim())
      .filter((item) => item.length > 0);

    if (!structured.canCreateTask && overrideSteps.length === 0) {
      throw new BadRequestException('当前结论不可转任务');
    }
    const steps = overrideSteps.length > 0 ? overrideSteps : suggestionSteps;
    if (steps.length === 0) {
      throw new BadRequestException('无可执行建议，无法创建任务');
    }

    const title = (
      body.title?.trim() ||
      structured.attribution ||
      steps[0] ||
      message.content
    ).slice(0, 256);

    const descriptionParts = [
      `助手消息编号 ${message.id}`,
      `会话编号 ${session.id}`,
      structured.attribution ? `结论：${structured.attribution}` : null,
      structured.gmvImpact ? `GMV 影响：${structured.gmvImpact}` : null,
      structured.mainReasons.length > 0
        ? `原因：${structured.mainReasons.join('；')}`
        : null,
    ].filter(Boolean);

    const { taskId } = await this.taskService.createManualTask(user, {
      title,
      description: descriptionParts.join('\n'),
      priority: 'medium',
      assigneeId: body.assigneeId,
      dueAt: body.dueAt,
      steps,
      source: 'ai_suggestion',
      aiSessionId: Number(session.id),
    });

    await this.auditLogRepository.save(
      this.auditLogRepository.create({
        userId: String(user.id),
        action: 'assistant.message.create_task',
        module: 'assistant',
        traceId: null,
        inputSummary: `messageId=${messageId};sessionId=${session.id};assigneeId=${
          body.assigneeId ?? user.id
        }`,
        toolResultSummary: null,
        outputSummary: `taskId=${taskId};source=ai_suggestion;messageId=${messageId};sessionId=${session.id}`,
        success: true,
      }),
    );

    return { taskId };
  }

  private async requireOwnSession(userId: number, sessionId: number): Promise<AiSession> {
    const session = await this.sessionRepository.findOne({
      where: { id: String(sessionId) },
    });
    if (!session) {
      throw new NotFoundException('会话不存在');
    }
    if (Number(session.userId) !== userId) {
      throw new ForbiddenException('无权访问该会话');
    }
    return session;
  }
}

function toMessageView(row: AiMessage): AiMessageView {
  const validated = validateStructuredResult(row.structuredJson);
  return {
    id: Number(row.id),
    sessionId: Number(row.sessionId),
    role: row.role,
    content: row.content,
    structuredResult: validated.structuredResult,
    structureStatus: validated.status,
    createdAt: row.createdAt.toISOString(),
  };
}

function summarizeTools(
  toolResults: Record<string, unknown> | undefined,
): string | null {
  if (!toolResults || typeof toolResults !== 'object') return null;
  const names = Object.keys(toolResults);
  if (names.length === 0) return null;
  return `tools=${names.join(',')}`;
}

function summarizeExternalMeta(
  meta: Record<string, unknown> | undefined,
): string | null {
  if (!meta || typeof meta !== 'object') return 'provider=external';
  const provider = meta.provider != null ? String(meta.provider) : 'external';
  const latency =
    typeof meta.latencyMs === 'number' ? `;latencyMs=${meta.latencyMs}` : '';
  return `provider=${provider}${latency}`;
}
