import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { NotFoundException } from '@nestjs/common';
import { Repository } from 'typeorm';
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

  let service: AgentMarketService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new AgentMarketService(
      catalogRepository as unknown as Repository<AgentCatalog>,
      usageRepository as unknown as Repository<AgentUsageDaily>,
      auditLogRepository as unknown as Repository<AuditLog>,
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
});
