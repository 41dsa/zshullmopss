import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Repository } from 'typeorm';
import { RequestUser } from '../auth/jwt.strategy';
import { AgentWorkerClient } from '../common/agent/agent-worker.client';
import { AuditLog } from '../task/entities/audit-log.entity';
import { TaskService } from '../task/task.service';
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
    findOne: jest.fn<(...args: unknown[]) => Promise<AiMessage | null>>(),
  };
  const auditLogRepository = {
    create: jest.fn((value: Partial<AuditLog>) => ({ ...value })),
    save: jest.fn<(...args: unknown[]) => Promise<AuditLog>>(),
  };
  const agentWorkerClient = {
    invoke: jest.fn<(...args: unknown[]) => Promise<unknown>>(),
  };
  const taskService = {
    createManualTask: jest.fn<(...args: unknown[]) => Promise<{ taskId: number }>>(),
  };
  const agentMarketService = {
    listEnabledExternalForChat: jest.fn<() => Promise<{ list: unknown[] }>>(),
    resolveExternalAgentForChat: jest.fn<(...args: unknown[]) => Promise<unknown>>(),
    recordUsage: jest.fn<(...args: unknown[]) => Promise<void>>(),
  };

  const operatorUser: RequestUser = {
    id: 3,
    username: 'operator1',
    displayName: '运营',
    roleCodes: ['operator'],
  };

  let service: AssistantService;

  beforeEach(() => {
    jest.clearAllMocks();
    agentMarketService.listEnabledExternalForChat.mockResolvedValue({ list: [] });
    service = new AssistantService(
      sessionRepository as unknown as Repository<AiSession>,
      messageRepository as unknown as Repository<AiMessage>,
      auditLogRepository as unknown as Repository<AuditLog>,
      agentWorkerClient as unknown as AgentWorkerClient,
      taskService as unknown as TaskService,
      agentMarketService as unknown as import('../agent-market/agent-market.service').AgentMarketService,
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

  it('creates task from assistant message with suggestions', async () => {
    messageRepository.findOne.mockResolvedValue({
      id: '11',
      sessionId: '5',
      role: 'assistant',
      content: '销售下滑',
      structuredJson: {
        mainReasons: ['流量下降'],
        gmvImpact: '-10%',
        attribution: '流量下滑导致成交下降',
        suggestions: ['复盘主推商品', '检查促销'],
        evidence: [{ metricName: '成交额（GMV）', value: '100' }],
        canCreateTask: true,
      },
      createdAt: new Date('2026-08-10T03:00:00.000Z'),
    } as AiMessage);
    sessionRepository.findOne.mockResolvedValue({
      id: '5',
      userId: '3',
      sceneCode: 'analyze_sales',
    } as AiSession);
    taskService.createManualTask.mockResolvedValue({ taskId: 88 });

    const result = await service.createTaskFromMessage(operatorUser, 11, {});
    expect(result).toEqual({ taskId: 88 });
    expect(taskService.createManualTask).toHaveBeenCalledWith(
      operatorUser,
      expect.objectContaining({
        source: 'ai_suggestion',
        aiSessionId: 5,
        priority: 'medium',
        steps: ['复盘主推商品', '检查促销'],
        title: '流量下滑导致成交下降',
      }),
    );
    expect(auditLogRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'assistant.message.create_task',
        success: true,
        outputSummary: expect.stringContaining('taskId=88'),
      }),
    );
  });

  it('rejects create-task when suggestions empty', async () => {
    messageRepository.findOne.mockResolvedValue({
      id: '12',
      sessionId: '5',
      role: 'assistant',
      content: '无建议',
      structuredJson: {
        mainReasons: ['暂无'],
        gmvImpact: 'n/a',
        attribution: '暂无',
        suggestions: [],
        evidence: [{ metricName: '订单量', value: '1' }],
        canCreateTask: false,
      },
      createdAt: new Date('2026-08-10T03:00:00.000Z'),
    } as AiMessage);
    sessionRepository.findOne.mockResolvedValue({
      id: '5',
      userId: '3',
      sceneCode: 'free_text',
    } as AiSession);

    await expect(service.createTaskFromMessage(operatorUser, 12, {})).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(taskService.createManualTask).not.toHaveBeenCalled();
  });
});
