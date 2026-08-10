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
import { AgentWorkerClient } from '../common/agent/agent-worker.client';
import { AuditLog } from '../task/entities/audit-log.entity';
import { AiMessage } from './entities/ai-message.entity';
import { AiSession } from './entities/ai-session.entity';
import {
  isAssistantSceneCode,
  sceneTitle,
  type AssistantSceneCode,
} from './scene-codes';

export interface CreateSessionResult {
  sessionId: number;
  sceneCode: AssistantSceneCode;
  title: string | null;
}

export interface AssistantStructuredResult {
  mainReasons: string[];
  gmvImpact: string;
  attribution: string;
  suggestions: string[];
  evidence: Array<Record<string, unknown>>;
  canCreateTask: boolean;
}

export interface AiMessageView {
  id: number;
  sessionId: number;
  role: string;
  content: string;
  structuredResult: AssistantStructuredResult | null;
  createdAt: string;
}

export interface PostMessageResult {
  messageId: number;
  role: 'assistant';
  content: string;
  structuredResult: AssistantStructuredResult | null;
  traceId: string;
  canRetry: boolean;
}

interface AgentAssistantPayload {
  status?: string;
  message?: string;
  content?: string;
  structuredResult?: unknown;
  llm?: { mode?: string };
  toolResults?: Record<string, unknown>;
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
  ) {}

  async createSession(
    userId: number,
    body: { sceneCode: string; question?: string },
  ): Promise<CreateSessionResult> {
    if (!isAssistantSceneCode(body.sceneCode)) {
      throw new BadRequestException(
        `非法 sceneCode：${body.sceneCode}。允许值：analyze_sales / analyze_product / daily_report / optimize_product / analyze_competitor / free_text`,
      );
    }

    const sceneCode = body.sceneCode;
    const title = sceneTitle(sceneCode, body.question);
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
    let canRetry = false;
    let toolSummary: string | null = null;

    try {
      agentRaw = (await this.agentWorkerClient.invoke('assistant', {
        sceneCode,
        payload: {
          question: text,
          sessionId,
          productId: null,
        },
      })) as AgentAssistantPayload;

      if (agentRaw.status === 'error') {
        throw new Error(agentRaw.message || '助手编排失败');
      }

      structured = normalizeStructured(agentRaw.structuredResult);
      assistantContent =
        String(agentRaw.content || '').trim() ||
        buildFallbackContent(structured) ||
        '已完成分析，但未返回可读结论。';
      toolSummary = summarizeTools(agentRaw.toolResults);
      success = true;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(`assistant message failed session=${sessionId}: ${message}`);
      assistantContent = `助手暂时无法完成分析：${message}。可点击重试，或稍后再问。`;
      structured = null;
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
        outputSummary: `messageId=${assistantMsg.id};status=${success ? 'ok' : 'error'};llm=${
          agentRaw?.llm?.mode ?? 'n/a'
        }`,
        success,
      }),
    );

    return {
      messageId: Number(assistantMsg.id),
      role: 'assistant',
      content: assistantMsg.content,
      structuredResult: structured,
      traceId,
      canRetry,
    };
  }

  private async requireOwnSession(userId: number, sessionId: number): Promise<AiSession> {
    const session = await this.sessionRepository.findOne({
      where: { id: String(sessionId) },
    });
    if (!session) {
      throw new NotFoundException('会话不存在');
    }
    if (Number(session.userId) !== userId) {
      throw new ForbiddenException('只能访问本人会话');
    }
    return session;
  }
}

function toMessageView(row: AiMessage): AiMessageView {
  return {
    id: Number(row.id),
    sessionId: Number(row.sessionId),
    role: row.role,
    content: row.content,
    structuredResult: normalizeStructured(row.structuredJson),
    createdAt: row.createdAt.toISOString(),
  };
}

function normalizeStructured(value: unknown): AssistantStructuredResult | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Record<string, unknown>;
  const mainReasons = asStringList(raw.mainReasons);
  const suggestions = asStringList(raw.suggestions);
  const evidence = Array.isArray(raw.evidence)
    ? (raw.evidence as Array<Record<string, unknown>>)
    : [];
  const gmvImpact = String(raw.gmvImpact ?? '').trim();
  const attribution = String(raw.attribution ?? '').trim();
  if (
    mainReasons.length === 0 &&
    suggestions.length === 0 &&
    !gmvImpact &&
    !attribution &&
    evidence.length === 0
  ) {
    return null;
  }
  return {
    mainReasons,
    gmvImpact: gmvImpact || '暂无量化影响',
    attribution: attribution || '暂无归因说明',
    suggestions,
    evidence,
    canCreateTask: Boolean(raw.canCreateTask ?? suggestions.length > 0),
  };
}

function asStringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => String(item).trim()).filter(Boolean);
}

function buildFallbackContent(structured: AssistantStructuredResult | null): string {
  if (!structured) return '';
  const parts = [
    structured.attribution,
    structured.gmvImpact ? `影响：${structured.gmvImpact}` : '',
    structured.mainReasons.length > 0
      ? `主要原因：${structured.mainReasons.join('；')}`
      : '',
    structured.suggestions.length > 0
      ? `建议：${structured.suggestions.join('；')}`
      : '',
  ].filter(Boolean);
  return parts.join('\n');
}

function summarizeTools(toolResults: Record<string, unknown> | undefined): string | null {
  if (!toolResults || typeof toolResults !== 'object') return null;
  const parts = Object.entries(toolResults).map(([name, value]) => {
    const status =
      value && typeof value === 'object' && 'status' in value
        ? String((value as { status?: unknown }).status)
        : 'ok';
    return `${name}:${status}`;
  });
  return parts.join(';').slice(0, 1000) || null;
}
