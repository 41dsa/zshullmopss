import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { ForbiddenException } from '@nestjs/common';
import { Repository } from 'typeorm';
import { AdWriteService } from '../ads/ad-write.service';
import { DiagnosisReport } from '../platform/entities/diagnosis-report.entity';
import { Product } from '../platform/entities/product.entity';
import { ProductWriteService } from '../product/product-write.service';
import { SettingsService } from '../settings/settings.service';
import { AuditLog } from '../task/entities/audit-log.entity';
import { TaskService } from '../task/task.service';
import { AutoExecService } from './auto-exec.service';
import { AutoExecRun } from './entities/auto-exec-run.entity';

describe('AutoExecService', () => {
  const runRepository = {
    create: jest.fn((value: Partial<AutoExecRun>) => ({ ...value })),
    save: jest.fn<(...args: unknown[]) => Promise<AutoExecRun>>(),
    find: jest.fn<(...args: unknown[]) => Promise<AutoExecRun[]>>(),
    findOne: jest.fn<(...args: unknown[]) => Promise<AutoExecRun | null>>(),
  };
  const productRepository = {
    findOne: jest.fn<(...args: unknown[]) => Promise<Product | null>>(),
  };
  const diagnosisRepository = {
    findOne: jest.fn<(...args: unknown[]) => Promise<DiagnosisReport | null>>(),
  };
  const auditLogRepository = {
    create: jest.fn((value: Partial<AuditLog>) => ({ ...value })),
    save: jest.fn<(...args: unknown[]) => Promise<AuditLog>>(),
  };
  const settingsService = {
    getAutoExecPolicy: jest.fn<() => Promise<{
      mode: 'suggest_only' | 'semi' | 'auto';
      allowActions: string[];
      allowConnectionIds: string[] | '*';
    }>>(),
    getPlatformWritePolicy: jest.fn<() => Promise<{
      enabled: boolean;
      allowActions: string[];
      allowConnectionIds: string[] | '*';
      envKillSwitch: boolean;
      priceFloorCent: number | null;
      priceCeilingCent: number | null;
    }>>(),
    getAdWritePolicy: jest.fn<() => Promise<{
      enabled: boolean;
      allowActions: string[];
      allowConnectionIds: string[] | '*';
      envKillSwitch: boolean;
      maxDailyBudgetCent: number | null;
      minTargetRoas: number | null;
    }>>(),
  };
  const taskService = {
    createManualTask: jest.fn<(...args: unknown[]) => Promise<{ taskId: number }>>(),
  };
  const productWriteService = {
    createPreview: jest.fn<(...args: unknown[]) => Promise<{ id: number }>>(),
    apply: jest.fn<(...args: unknown[]) => Promise<unknown>>(),
  };
  const adWriteService = {
    createPreview: jest.fn<(...args: unknown[]) => Promise<{ id: number }>>(),
    apply: jest.fn<(...args: unknown[]) => Promise<unknown>>(),
  };

  let service: AutoExecService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new AutoExecService(
      runRepository as unknown as Repository<AutoExecRun>,
      productRepository as unknown as Repository<Product>,
      diagnosisRepository as unknown as Repository<DiagnosisReport>,
      auditLogRepository as unknown as Repository<AuditLog>,
      settingsService as unknown as SettingsService,
      taskService as unknown as TaskService,
      productWriteService as unknown as ProductWriteService,
      adWriteService as unknown as AdWriteService,
    );
    productRepository.findOne.mockResolvedValue({
      id: '3',
      connectionId: '1',
      productName: '测试商品',
    } as Product);
    settingsService.getAutoExecPolicy.mockResolvedValue({
      mode: 'semi',
      allowActions: ['product_title'],
      allowConnectionIds: '*',
    });
    settingsService.getPlatformWritePolicy.mockResolvedValue({
      enabled: true,
      allowActions: ['title', 'price'],
      allowConnectionIds: '*',
      envKillSwitch: false,
      priceFloorCent: 100,
      priceCeilingCent: null,
    });
    settingsService.getAdWritePolicy.mockResolvedValue({
      enabled: true,
      allowActions: ['create_plan', 'adjust_budget'],
      allowConnectionIds: '*',
      envKillSwitch: false,
      maxDailyBudgetCent: 500000,
      minTargetRoas: 2,
    });
  });

  it('rejects create when mode is suggest_only', async () => {
    settingsService.getAutoExecPolicy.mockResolvedValue({
      mode: 'suggest_only',
      allowActions: ['product_title'],
      allowConnectionIds: '*',
    });
    await expect(
      service.createRun(
        { id: 2, username: 'lead', roleCodes: ['ops_lead'] } as never,
        {
          writeKind: 'product_title',
          productId: 3,
          proposedValue: '新标题',
        },
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('creates semi run with task and preview pending confirm', async () => {
    runRepository.save.mockImplementation(async (row) => ({
      ...(row as AutoExecRun),
      id: (row as AutoExecRun).id ?? '41',
      createdAt: new Date('2026-08-10T12:00:00.000Z'),
      updatedAt: new Date('2026-08-10T12:00:00.000Z'),
      confirmedAt: null,
      confirmedBy: null,
      errorMessage: null,
      resultJson: (row as AutoExecRun).resultJson ?? null,
      taskId: (row as AutoExecRun).taskId ?? null,
      writeRequestId: (row as AutoExecRun).writeRequestId ?? null,
    }));
    taskService.createManualTask.mockResolvedValue({ taskId: 8801 });
    productWriteService.createPreview.mockResolvedValue({ id: 9001 });

    const run = await service.createRun(
      { id: 2, username: 'lead', roleCodes: ['ops_lead'] } as never,
      {
        writeKind: 'product_title',
        productId: 3,
        proposedValue: '新标题·羽绒服',
      },
    );
    expect(run.status).toBe('pending_confirm');
    expect(run.taskId).toBe(8801);
    expect(run.writeRequestId).toBe(9001);
    expect(productWriteService.apply).not.toHaveBeenCalled();
  });

  it('auto mode applies write after preview', async () => {
    settingsService.getAutoExecPolicy.mockResolvedValue({
      mode: 'auto',
      allowActions: ['product_title'],
      allowConnectionIds: '*',
    });
    runRepository.save.mockImplementation(async (row) => ({
      ...(row as AutoExecRun),
      id: (row as AutoExecRun).id ?? '42',
      createdAt: new Date('2026-08-10T12:00:00.000Z'),
      updatedAt: new Date('2026-08-10T12:00:00.000Z'),
      confirmedAt: null,
      confirmedBy: null,
      errorMessage: null,
      resultJson: (row as AutoExecRun).resultJson ?? null,
      taskId: (row as AutoExecRun).taskId ?? null,
      writeRequestId: (row as AutoExecRun).writeRequestId ?? null,
      productId: (row as AutoExecRun).productId ?? '3',
      writeKind: (row as AutoExecRun).writeKind ?? 'product_title',
    }));
    taskService.createManualTask.mockResolvedValue({ taskId: 8802 });
    productWriteService.createPreview.mockResolvedValue({ id: 9002 });
    productWriteService.apply.mockResolvedValue({});

    const run = await service.createRun(
      { id: 2, username: 'lead', roleCodes: ['ops_lead'] } as never,
      {
        writeKind: 'product_title',
        productId: 3,
        proposedValue: '自动标题',
      },
    );
    expect(run.status).toBe('applied');
    expect(productWriteService.apply).toHaveBeenCalled();
  });
});
