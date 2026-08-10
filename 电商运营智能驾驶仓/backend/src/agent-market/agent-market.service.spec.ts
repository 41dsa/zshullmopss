import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { NotFoundException } from '@nestjs/common';
import { Repository } from 'typeorm';
import { SettingsService } from '../settings/settings.service';
import { AuditLog } from '../task/entities/audit-log.entity';
import { AgentMarketService } from './agent-market.service';
import { AgentCatalog } from './entities/agent-catalog.entity';
import { AgentUsageDaily } from './entities/agent-usage-daily.entity';

describe('AgentMarketService', () => {
  const catalogRepository = {
    find: jest.fn<(...args: unknown[]) => Promise<AgentCatalog[]>>(),
    findOne: jest.fn<(...args: unknown[]) => Promise<AgentCatalog | null>>(),
    save: jest.fn<(...args: unknown[]) => Promise<AgentCatalog>>(),
  };
  const usageRepository = {
    find: jest.fn<(...args: unknown[]) => Promise<AgentUsageDaily[]>>(),
    findOne: jest.fn<(...args: unknown[]) => Promise<AgentUsageDaily | null>>(),
    save: jest.fn<(...args: unknown[]) => Promise<AgentUsageDaily>>(),
    create: jest.fn((value: Partial<AgentUsageDaily>) => ({ ...value })),
  };
  const auditLogRepository = {
    create: jest.fn((value: Partial<AuditLog>) => ({ ...value })),
    save: jest.fn<(...args: unknown[]) => Promise<AuditLog>>(),
  };
  const settingsService = {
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

  let service: AgentMarketService;

  beforeEach(() => {
    jest.clearAllMocks();
    settingsService.getExternalWorkflowPolicy.mockResolvedValue({
      cozeEnabled: false,
      difyEnabled: false,
      onError: 'skip',
      difyApiBase: 'https://api.dify.ai/v1',
      difyApiKey: '',
      cozeApiBase: 'https://api.coze.cn',
      cozeApiKey: '',
    });
    service = new AgentMarketService(
      catalogRepository as unknown as Repository<AgentCatalog>,
      usageRepository as unknown as Repository<AgentUsageDaily>,
      auditLogRepository as unknown as Repository<AuditLog>,
      settingsService as unknown as SettingsService,
      agentWorkerClient as unknown as import('../common/agent/agent-worker.client').AgentWorkerClient,
    );
  });

  it('filters disabled and over-quota agents for collab', async () => {
    catalogRepository.find.mockResolvedValue([
      {
        id: '1',
        agentCode: 'sales_analyst',
        name: '销售',
        description: null,
        toolsJson: ['get_sales'],
        keywordsJson: ['销售'],
        enabled: true,
        quotaDaily: 10,
        sortOrder: 1,
        provider: 'local',
        providerConfig: {},
        credentialRef: null,
        updatedAt: new Date(),
        createdAt: new Date(),
      },
      {
        id: '2',
        agentCode: 'content_advisor',
        name: '内容',
        description: null,
        toolsJson: ['get_product'],
        keywordsJson: ['标题'],
        enabled: false,
        quotaDaily: 10,
        sortOrder: 2,
        provider: 'local',
        providerConfig: {},
        credentialRef: null,
        updatedAt: new Date(),
        createdAt: new Date(),
      },
      {
        id: '3',
        agentCode: 'product_analyst',
        name: '商品',
        description: null,
        toolsJson: ['get_product'],
        keywordsJson: ['商品'],
        enabled: true,
        quotaDaily: 1,
        sortOrder: 3,
        provider: 'local',
        providerConfig: {},
        credentialRef: null,
        updatedAt: new Date(),
        createdAt: new Date(),
      },
      {
        id: '4',
        agentCode: 'dify_ops',
        name: 'Dify 专家',
        description: null,
        toolsJson: [],
        keywordsJson: ['dify'],
        enabled: true,
        quotaDaily: 10,
        sortOrder: 4,
        provider: 'dify',
        providerConfig: { runPath: '/workflows/run', apiKey: 'secret' },
        credentialRef: 'external_workflow.dify.api_key',
        updatedAt: new Date(),
        createdAt: new Date(),
      },
    ] as AgentCatalog[]);
    usageRepository.find.mockResolvedValue([
      {
        id: '9',
        agentCode: 'product_analyst',
        usageDate: new Date().toISOString().slice(0, 10),
        callCount: 1,
        updatedAt: new Date(),
      },
    ] as AgentUsageDaily[]);

    const result = await service.listEnabledForCollab();
    expect(result.list.map((item) => item.agentCode)).toEqual(['sales_analyst']);
    expect(result.list[0].provider).toBe('local');
  });

  it('excludes external agents from collab; lists them for scene chat', async () => {
    catalogRepository.find.mockResolvedValue([
      {
        id: '1',
        agentCode: 'sales_analyst',
        name: '销售',
        description: null,
        toolsJson: ['get_sales'],
        keywordsJson: ['销售'],
        enabled: true,
        quotaDaily: 10,
        sortOrder: 1,
        provider: 'local',
        providerConfig: {},
        credentialRef: null,
        updatedAt: new Date(),
        createdAt: new Date(),
      },
      {
        id: '4',
        agentCode: 'dify_ops',
        name: 'Dify 专家',
        description: null,
        toolsJson: [],
        keywordsJson: ['dify'],
        enabled: true,
        quotaDaily: 10,
        sortOrder: 4,
        provider: 'dify',
        providerConfig: { mode: 'chat', apiKey: 'secret' },
        credentialRef: null,
        updatedAt: new Date(),
        createdAt: new Date(),
      },
    ] as AgentCatalog[]);
    usageRepository.find.mockResolvedValue([]);

    const collab = await service.listEnabledForCollab({
      cozeEnabled: false,
      difyEnabled: true,
      onError: 'skip',
      difyApiBase: 'https://api.dify.ai/v1',
      difyApiKey: 'global-key',
      cozeApiBase: 'https://api.coze.cn',
      cozeApiKey: '',
    });
    expect(collab.list.map((item) => item.agentCode)).toEqual(['sales_analyst']);

    const closed = await service.listEnabledExternalForChat({
      cozeEnabled: false,
      difyEnabled: false,
      onError: 'skip',
      difyApiBase: 'https://api.dify.ai/v1',
      difyApiKey: '',
      cozeApiBase: 'https://api.coze.cn',
      cozeApiKey: '',
    });
    expect(closed.list).toEqual([]);

    const opened = await service.listEnabledExternalForChat({
      cozeEnabled: false,
      difyEnabled: true,
      onError: 'skip',
      difyApiBase: 'https://api.dify.ai/v1',
      difyApiKey: 'global-key',
      cozeApiBase: 'https://api.coze.cn',
      cozeApiKey: '',
    });
    expect(opened.list.map((item) => item.agentCode)).toEqual(['dify_ops']);
    expect(opened.list[0].providerConfig).toEqual({
      mode: 'chat',
      apiKey: 'secret',
      apiBase: 'https://api.dify.ai/v1',
    });
  });

  it('updates enabled flag', async () => {
    const row = {
      id: '1',
      agentCode: 'sales_analyst',
      name: '销售',
      description: null,
      toolsJson: ['get_sales'],
      keywordsJson: ['销售'],
      enabled: true,
      quotaDaily: 100,
      sortOrder: 10,
      provider: 'local',
      providerConfig: {},
      credentialRef: null,
      updatedAt: new Date(),
      createdAt: new Date(),
    } as AgentCatalog;
    catalogRepository.findOne.mockResolvedValue(row);
    catalogRepository.save.mockImplementation(async (value) => value as AgentCatalog);
    usageRepository.findOne.mockResolvedValue(null);

    const view = await service.updateAgent(
      'sales_analyst',
      { enabled: false },
      { id: 1, username: 'admin', roleCodes: ['admin'] } as never,
    );
    expect(view.enabled).toBe(false);
    expect(auditLogRepository.save).toHaveBeenCalled();
  });

  it('throws when agent missing', async () => {
    catalogRepository.findOne.mockResolvedValue(null);
    await expect(
      service.updateAgent(
        'missing',
        { enabled: true },
        { id: 1, username: 'admin', roleCodes: ['admin'] } as never,
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('probes external agent via worker and writes audit', async () => {
    catalogRepository.findOne.mockResolvedValue({
      id: '4',
      agentCode: 'dify_ops',
      name: 'Dify 专家',
      description: null,
      toolsJson: [],
      keywordsJson: ['dify'],
      enabled: true,
      quotaDaily: 10,
      sortOrder: 4,
      provider: 'dify',
      providerConfig: { mode: 'chat' },
      credentialRef: 'external_workflow.dify.api_key',
      updatedAt: new Date(),
      createdAt: new Date(),
    } as AgentCatalog);
    settingsService.getExternalWorkflowPolicy.mockResolvedValue({
      cozeEnabled: false,
      difyEnabled: true,
      onError: 'skip',
      difyApiBase: 'https://api.dify.ai/v1',
      difyApiKey: 'k',
      cozeApiBase: 'https://api.coze.cn',
      cozeApiKey: '',
    });
    agentWorkerClient.invoke.mockResolvedValue({
      status: 'ok',
      ok: true,
      latencyMs: 12,
      message: '[mock] ok',
      providerMeta: { mock: true },
    });

    const result = await service.probeAgent(
      'dify_ops',
      { id: 1, username: 'admin', roleCodes: ['admin'] } as never,
      true,
    );
    expect(result.ok).toBe(true);
    expect(result.mocked).toBe(true);
    expect(result.latencyMs).toBe(12);
    expect(result.target.summary).toContain('mode=chat');
    expect(agentWorkerClient.invoke).toHaveBeenCalledWith(
      'provider-probe',
      expect.objectContaining({
        payload: expect.objectContaining({ forceMock: true, provider: 'dify' }),
      }),
    );
    expect(auditLogRepository.save).toHaveBeenCalled();
  });
});
