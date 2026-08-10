import { BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { Repository } from 'typeorm';
import { decryptCredential } from '../common/crypto/credential-crypto';
import { ContentItem } from '../content/entities/content-item.entity';
import { DiagnosisReport } from '../platform/entities/diagnosis-report.entity';
import { OptimizationPlan } from '../platform/entities/optimization-plan.entity';
import { Product } from '../platform/entities/product.entity';
import { AuditLog } from '../task/entities/audit-log.entity';
import { OpsTask } from '../task/entities/ops-task.entity';
import { SysUser } from '../users/entities/sys-user.entity';
import { AiConfig } from './entities/ai-config.entity';
import { SettingsService } from './settings.service';

describe('SettingsService', () => {
  const KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
  const store: AiConfig[] = [];

  const aiConfigRepository = {
    find: jest.fn(async () => [...store]),
    create: jest.fn((value: Partial<AiConfig>) => value as AiConfig),
    save: jest.fn(async (value: AiConfig) => {
      const index = store.findIndex((row) => row.configKey === value.configKey);
      const saved = {
        ...value,
        id: value.id ?? String(store.length + 1),
      } as AiConfig;
      if (index >= 0) {
        store[index] = saved;
      } else {
        store.push(saved);
      }
      return saved;
    }),
  };

  const auditLogRepository = {
    create: jest.fn((value: Partial<AuditLog>) => value as AuditLog),
    save: jest.fn(async (value: AuditLog) => value),
    createQueryBuilder: jest.fn(),
  };

  const userRepository = {
    find: jest.fn(async () => [] as SysUser[]),
  };

  const opsTaskRepository = {
    find: jest.fn(async () => [] as OpsTask[]),
  };

  const contentItemRepository = {
    find: jest.fn(async () => [] as ContentItem[]),
  };

  const productRepository = {
    find: jest.fn(async () => [] as Product[]),
  };

  const diagnosisReportRepository = {
    find: jest.fn(async () => [] as DiagnosisReport[]),
  };

  const optimizationPlanRepository = {
    find: jest.fn(async () => [] as OptimizationPlan[]),
  };

  const configService = {
    getOrThrow: jest.fn().mockReturnValue(KEY),
  };

  let service: SettingsService;

  beforeEach(() => {
    jest.clearAllMocks();
    store.length = 0;
    service = new SettingsService(
      aiConfigRepository as unknown as Repository<AiConfig>,
      auditLogRepository as unknown as Repository<AuditLog>,
      userRepository as unknown as Repository<SysUser>,
      opsTaskRepository as unknown as Repository<OpsTask>,
      contentItemRepository as unknown as Repository<ContentItem>,
      productRepository as unknown as Repository<Product>,
      diagnosisReportRepository as unknown as Repository<DiagnosisReport>,
      optimizationPlanRepository as unknown as Repository<OptimizationPlan>,
      configService as unknown as ConfigService,
    );
  });

  it('lists masked api key and never returns plaintext secret', async () => {
    await service.upsertAiConfig(
      {
        items: [
          { configKey: 'llm.model', configValue: 'deepseek-chat' },
          { configKey: 'llm.api_key', configValue: 'sk-secret-abcdef' },
        ],
      },
      1,
    );

    const listed = await service.listAiConfig();
    const apiKeyItem = listed.list.find((item) => item.configKey === 'llm.api_key');
    expect(apiKeyItem?.hasValue).toBe(true);
    expect(apiKeyItem?.configValueMasked).toContain('****');
    expect(JSON.stringify(listed)).not.toContain('sk-secret-abcdef');

    const runtime = await service.getAiRuntime();
    expect(runtime.apiKey).toBe('sk-secret-abcdef');
    expect(runtime.model).toBe('deepseek-chat');
    expect(auditLogRepository.save).toHaveBeenCalled();
  });

  it('keeps encrypted api key when update omits new key', async () => {
    await service.upsertAiConfig(
      { items: [{ configKey: 'llm.api_key', configValue: 'sk-keep-me' }] },
      1,
    );
    const encBefore = store.find((row) => row.configKey === 'llm.api_key')!.configValue;

    await service.upsertAiConfig(
      {
        items: [
          { configKey: 'llm.temperature', configValue: '0.5' },
          { configKey: 'llm.api_key', configValue: '' },
        ],
      },
      1,
    );

    const encAfter = store.find((row) => row.configKey === 'llm.api_key')!.configValue;
    expect(encAfter).toBe(encBefore);
    expect(decryptCredential(encAfter, KEY)).toBe('sk-keep-me');
    expect((await service.getAiRuntime()).temperature).toBe(0.5);
  });

  it('rejects invalid temperature', async () => {
    await expect(
      service.upsertAiConfig(
        { items: [{ configKey: 'llm.temperature', configValue: '9' }] },
        1,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('lists audit logs with redacted summaries and subject names', async () => {
    const qb = {
      andWhere: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      addOrderBy: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      take: jest.fn().mockReturnThis(),
      getManyAndCount: jest.fn(async () => [
        [
          {
            id: '9',
            userId: '1',
            action: 'approve_task',
            module: 'task',
            traceId: null,
            inputSummary: 'taskId=16;api_key=sk-leak-should-hide',
            toolResultSummary: null,
            outputSummary: 'taskId=16;status=done',
            success: true,
            createdAt: new Date('2026-08-10T08:00:00.000Z'),
          } as AuditLog,
        ],
        1,
      ]),
    };
    auditLogRepository.createQueryBuilder.mockReturnValue(qb);
    userRepository.find.mockResolvedValue([
      {
        id: '1',
        username: 'admin',
        displayName: '管理员',
      } as SysUser,
    ]);
    opsTaskRepository.find.mockResolvedValue([
      {
        id: '16',
        title: '优化商品主图文案',
      } as OpsTask,
    ]);

    const result = await service.listAuditLogs({ page: 1, pageSize: 20 });
    expect(result.total).toBe(1);
    expect(result.list[0].username).toBe('admin');
    expect(result.list[0].inputSummary).not.toContain('sk-leak-should-hide');
    expect(result.list[0].inputSummary).toContain('****');
    expect(result.list[0].subjects.taskTitle).toBe('优化商品主图文案');
  });
});
