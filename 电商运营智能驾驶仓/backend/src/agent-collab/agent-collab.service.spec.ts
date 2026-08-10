import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { ForbiddenException } from '@nestjs/common';
import { Repository } from 'typeorm';
import { AgentMarketService } from '../agent-market/agent-market.service';
import { AgentWorkerClient } from '../common/agent/agent-worker.client';
import { SettingsService } from '../settings/settings.service';
import { AuditLog } from '../task/entities/audit-log.entity';
import { AgentCollabService } from './agent-collab.service';
import { AgentCollabMessage } from './entities/agent-collab-message.entity';
import { AgentCollabRun } from './entities/agent-collab-run.entity';

describe('AgentCollabService', () => {
  const runRepository = {
    create: jest.fn((value: Partial<AgentCollabRun>) => ({ ...value })),
    save: jest.fn<(...args: unknown[]) => Promise<AgentCollabRun>>(),
    find: jest.fn<(...args: unknown[]) => Promise<AgentCollabRun[]>>(),
    findOne: jest.fn<(...args: unknown[]) => Promise<AgentCollabRun | null>>(),
  };
  const messageRepository = {
    create: jest.fn((value: Partial<AgentCollabMessage>) => ({ ...value })),
    save: jest.fn<(...args: unknown[]) => Promise<AgentCollabMessage>>(),
    find: jest.fn<(...args: unknown[]) => Promise<AgentCollabMessage[]>>(),
  };
  const auditLogRepository = {
    create: jest.fn((value: Partial<AuditLog>) => ({ ...value })),
    save: jest.fn<(...args: unknown[]) => Promise<AuditLog>>(),
  };
  const settingsService = {
    getAgentCollabPolicy: jest.fn<() => Promise<{ enabled: boolean; maxRounds: number }>>(),
    getExternalWorkflowPolicy: jest.fn<
      () => Promise<{
        cozeEnabled: boolean;
        difyEnabled: boolean;
        onError: 'skip' | 'fallback_local' | 'fail_run';
        difyApiBase: string;
        difyApiKey: string;
        cozeApiBase: string;
        cozeApiKey: string;
      }>
    >(),
  };
  const agentWorkerClient = {
    invoke: jest.fn<(...args: unknown[]) => Promise<unknown>>(),
  };
  const agentMarketService = {
    listEnabledForCollab: jest.fn<(...args: unknown[]) => Promise<{ list: Array<{ agentCode: string; name: string; tools: string[]; keywords: string[]; provider: string; providerConfig: Record<string, unknown>; credentialRef: string | null }> }>>(),
    recordUsage: jest.fn<(...args: unknown[]) => Promise<void>>(),
  };

  let service: AgentCollabService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new AgentCollabService(
      runRepository as unknown as Repository<AgentCollabRun>,
      messageRepository as unknown as Repository<AgentCollabMessage>,
      auditLogRepository as unknown as Repository<AuditLog>,
      settingsService as unknown as SettingsService,
      agentWorkerClient as unknown as AgentWorkerClient,
      agentMarketService as unknown as AgentMarketService,
    );
    settingsService.getAgentCollabPolicy.mockResolvedValue({
      enabled: true,
      maxRounds: 4,
    });
    settingsService.getExternalWorkflowPolicy.mockResolvedValue({
      cozeEnabled: false,
      difyEnabled: false,
      onError: 'skip',
      difyApiBase: 'https://api.dify.ai/v1',
      difyApiKey: '',
      cozeApiBase: 'https://api.coze.cn',
      cozeApiKey: '',
    });
    agentMarketService.listEnabledForCollab.mockResolvedValue({
      list: [
        {
          agentCode: 'sales_analyst',
          name: '销售分析 Agent',
          tools: ['get_sales'],
          keywords: ['销售'],
          provider: 'local',
          providerConfig: {},
          credentialRef: null,
        },
      ],
    });
    agentMarketService.recordUsage.mockResolvedValue(undefined);
    messageRepository.find.mockResolvedValue([]);
  });

  it('rejects when collaboration disabled', async () => {
    settingsService.getAgentCollabPolicy.mockResolvedValue({
      enabled: false,
      maxRounds: 4,
    });
    await expect(
      service.createRun(
        { id: 1, username: 'op', roleCodes: ['operator'] } as never,
        { question: '分析销售与标题怎么优化' },
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('creates completed run with planner and agents', async () => {
    runRepository.save.mockImplementation(async (row) => ({
      ...(row as AgentCollabRun),
      id: (row as AgentCollabRun).id ?? '11',
      createdAt: new Date('2026-08-10T12:00:00.000Z'),
      updatedAt: new Date('2026-08-10T12:00:00.000Z'),
      errorMessage: null,
      planJson: (row as AgentCollabRun).planJson ?? null,
      resultJson: (row as AgentCollabRun).resultJson ?? null,
      consensusJson: (row as AgentCollabRun).consensusJson ?? null,
      status: (row as AgentCollabRun).status ?? 'running',
      question: (row as AgentCollabRun).question ?? '',
      productId: null,
      sessionId: null,
      createdBy: '1',
    }));
    agentWorkerClient.invoke.mockResolvedValue({
      status: 'ok',
      plan: { agents: ['sales_analyst', 'content_advisor'] },
      messages: [
        {
          roundNo: 0,
          agentCode: 'planner',
          role: 'planner',
          content: '已规划',
          payload: {},
        },
        {
          roundNo: 1,
          agentCode: 'sales_analyst',
          role: 'agent',
          content: '销售结论',
          payload: {},
        },
      ],
      consensus: { conflict: true, chosenAction: '复盘 GMV', summary: '已消解' },
      content: '已消解',
      structuredResult: { evidence: [{ metricName: 'GMV', value: '1' }] },
    });

    const run = await service.createRun(
      { id: 1, username: 'op', roleCodes: ['operator'] } as never,
      { question: '销售下滑，标题怎么改' },
    );

    expect(run.status).toBe('completed');
    expect(agentWorkerClient.invoke).toHaveBeenCalledWith(
      'collaborate',
      expect.objectContaining({
        payload: expect.objectContaining({ question: '销售下滑，标题怎么改' }),
      }),
    );
    expect(messageRepository.save).toHaveBeenCalled();
  });
});
