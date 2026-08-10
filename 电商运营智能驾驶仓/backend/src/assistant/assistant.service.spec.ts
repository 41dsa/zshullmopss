import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Repository } from 'typeorm';
import { AgentWorkerClient } from '../common/agent/agent-worker.client';
import { AuditLog } from '../task/entities/audit-log.entity';
import { AssistantService } from './assistant.service';
import { AiMessage } from './entities/ai-message.entity';
import { AiSession } from './entities/ai-session.entity';

describe('AssistantService', () => {
  const sessionRepository = {
    create: jest.fn((value: Partial<AiSession>) => ({ ...value })),
    save: jest.fn<(...args: unknown[]) => Promise<AiSession>>(),
    findOne: jest.fn<(...args: unknown[]) => Promise<AiSession | null>>(),
  };
  const messageRepository = {
    create: jest.fn((value: Partial<AiMessage>) => ({ ...value })),
    save: jest.fn<(...args: unknown[]) => Promise<AiMessage>>(),
    find: jest.fn<(...args: unknown[]) => Promise<AiMessage[]>>(),
  };
  const auditLogRepository = {
    create: jest.fn((value: Partial<AuditLog>) => ({ ...value })),
    save: jest.fn<(...args: unknown[]) => Promise<AuditLog>>(),
  };
  const agentWorkerClient = {
    invoke: jest.fn<(...args: unknown[]) => Promise<unknown>>(),
  };

  let service: AssistantService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new AssistantService(
      sessionRepository as unknown as Repository<AiSession>,
      messageRepository as unknown as Repository<AiMessage>,
      auditLogRepository as unknown as Repository<AuditLog>,
      agentWorkerClient as unknown as AgentWorkerClient,
    );
  });

  it('creates session with sceneCode and default title from question', async () => {
    sessionRepository.save.mockImplementation(async (row) => ({
      ...(row as AiSession),
      id: '42',
    }));

    const result = await service.createSession(3, {
      sceneCode: 'analyze_sales',
      question: '为什么昨天销售下降？',
    });

    expect(result).toEqual({
      sessionId: 42,
      sceneCode: 'analyze_sales',
      title: '为什么昨天销售下降？',
    });
    expect(auditLogRepository.save).toHaveBeenCalled();
  });

  it('lists messages for own session', async () => {
    sessionRepository.findOne.mockResolvedValue({
      id: '5',
      userId: '3',
      sceneCode: 'analyze_sales',
    } as AiSession);
    messageRepository.find.mockResolvedValue([
      {
        id: '1',
        sessionId: '5',
        role: 'user',
        content: '你好',
        structuredJson: null,
        createdAt: new Date('2026-08-10T01:00:00.000Z'),
      } as AiMessage,
    ]);

    const result = await service.listMessages(3, 5);
    expect(result.list).toHaveLength(1);
    expect(result.list[0]?.content).toBe('你好');
  });

  it('forbids listing others session', async () => {
    sessionRepository.findOne.mockResolvedValue({
      id: '5',
      userId: '9',
      sceneCode: 'free_text',
    } as AiSession);
    await expect(service.listMessages(3, 5)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('posts message, calls agent, persists assistant reply with trace', async () => {
    sessionRepository.findOne.mockResolvedValue({
      id: '5',
      userId: '3',
      sceneCode: 'analyze_sales',
      updatedAt: new Date(),
    } as AiSession);
    sessionRepository.save.mockImplementation(async (row) => row as AiSession);

    let saveCount = 0;
    messageRepository.save.mockImplementation(async (row) => {
      saveCount += 1;
      return {
        ...(row as AiMessage),
        id: String(saveCount),
        createdAt: new Date('2026-08-10T02:00:00.000Z'),
      };
    });

    agentWorkerClient.invoke.mockResolvedValue({
      status: 'ok',
      content: '销售有波动',
      structuredResult: {
        mainReasons: ['流量下降'],
        gmvImpact: '-5%',
        attribution: '流量下滑导致',
        suggestions: ['加投'],
        evidence: [{ metricName: 'gmvCent', value: '100' }],
        canCreateTask: true,
      },
      toolResults: { get_sales: { status: 'ok' } },
      llm: { mode: 'mock' },
    });

    const result = await service.postMessage(3, 5, '为什么销售下降？');
    expect(result.role).toBe('assistant');
    expect(result.content).toBe('销售有波动');
    expect(result.structureStatus).toBe('ok');
    expect(result.structuredResult?.mainReasons).toEqual(['流量下降']);
    expect(result.structuredResult?.evidence?.[0]?.metricName).toBe('成交额（GMV）');
    expect(result.traceId).toMatch(/^tr_/);
    expect(result.canRetry).toBe(false);
    expect(agentWorkerClient.invoke).toHaveBeenCalledWith(
      'assistant',
      expect.objectContaining({ sceneCode: 'analyze_sales' }),
    );
    expect(auditLogRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'assistant.message',
        success: true,
        traceId: result.traceId,
      }),
    );
  });

  it('returns retryable assistant message when agent fails', async () => {
    sessionRepository.findOne.mockResolvedValue({
      id: '5',
      userId: '3',
      sceneCode: 'daily_report',
      updatedAt: new Date(),
    } as AiSession);
    sessionRepository.save.mockImplementation(async (row) => row as AiSession);
    let saveCount = 0;
    messageRepository.save.mockImplementation(async (row) => {
      saveCount += 1;
      return {
        ...(row as AiMessage),
        id: String(saveCount),
        createdAt: new Date(),
      };
    });
    agentWorkerClient.invoke.mockRejectedValue(new Error('worker down'));

    const result = await service.postMessage(3, 5, '生成日报');
    expect(result.canRetry).toBe(true);
    expect(result.content).toContain('无法完成分析');
    expect(result.structuredResult).toBeNull();
    expect(result.structureStatus).toBe('none');
  });

  it('degrades structuredResult when agent omits evidence', async () => {
    sessionRepository.findOne.mockResolvedValue({
      id: '5',
      userId: '3',
      sceneCode: 'analyze_sales',
      updatedAt: new Date(),
    } as AiSession);
    sessionRepository.save.mockImplementation(async (row) => row as AiSession);
    let saveCount = 0;
    messageRepository.save.mockImplementation(async (row) => {
      saveCount += 1;
      return {
        ...(row as AiMessage),
        id: String(saveCount),
        createdAt: new Date(),
      };
    });
    agentWorkerClient.invoke.mockResolvedValue({
      status: 'ok',
      content: '猜测结论',
      structuredResult: {
        mainReasons: ['无依据'],
        attribution: '胡编',
        suggestions: ['试试'],
        evidence: [],
      },
      llm: { mode: 'http' },
    });

    const result = await service.postMessage(3, 5, '为什么下降？');
    expect(result.structureStatus).toBe('degraded');
    expect(result.structuredResult).toBeNull();
    expect(result.content).toContain('降级');
    expect(messageRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({
        role: 'assistant',
        structuredJson: null,
      }),
    );
  });

  it('throws when session missing', async () => {
    sessionRepository.findOne.mockResolvedValue(null);
    await expect(service.postMessage(1, 99, 'hi')).rejects.toBeInstanceOf(NotFoundException);
  });
});
