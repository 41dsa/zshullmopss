import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { ForbiddenException } from '@nestjs/common';
import { Repository } from 'typeorm';
import { PlatformConnection } from '../platform/entities/platform-connection.entity';
import { Product } from '../platform/entities/product.entity';
import { SettingsService } from '../settings/settings.service';
import { AuditLog } from '../task/entities/audit-log.entity';
import { MockAdWriteAdapter } from './adapters/mock-ad-write.adapter';
import { AdWriteService } from './ad-write.service';
import { AdCampaign } from './entities/ad-campaign.entity';
import { AdWriteRequest } from './entities/ad-write-request.entity';

describe('AdWriteService', () => {
  const campaignRepository = {
    find: jest.fn<(...args: unknown[]) => Promise<AdCampaign[]>>(),
    findOne: jest.fn<(...args: unknown[]) => Promise<AdCampaign | null>>(),
  };
  const writeRequestRepository = {
    create: jest.fn((value: Partial<AdWriteRequest>) => ({ ...value })),
    save: jest.fn<(...args: unknown[]) => Promise<AdWriteRequest>>(),
    find: jest.fn<(...args: unknown[]) => Promise<AdWriteRequest[]>>(),
    findOne: jest.fn<(...args: unknown[]) => Promise<AdWriteRequest | null>>(),
  };
  const connectionRepository = {
    findOne: jest.fn<(...args: unknown[]) => Promise<PlatformConnection | null>>(),
  };
  const productRepository = {
    findOne: jest.fn<(...args: unknown[]) => Promise<Product | null>>(),
  };
  const auditLogRepository = {
    create: jest.fn((value: Partial<AuditLog>) => ({ ...value })),
    save: jest.fn<(...args: unknown[]) => Promise<AuditLog>>(),
  };
  const settingsService = {
    getAdWritePolicy: jest.fn<() => Promise<{
      enabled: boolean;
      allowActions: string[];
      allowConnectionIds: string[] | '*';
      maxDailyBudgetCent: number | null;
      minTargetRoas: number | null;
      envKillSwitch: boolean;
    }>>(),
  };
  const writeAdapter = {
    name: 'mock_ad_write',
    applyLocal: jest.fn<(...args: unknown[]) => Promise<unknown>>(),
    rollbackLocal: jest.fn<(...args: unknown[]) => Promise<unknown>>(),
  };

  let service: AdWriteService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new AdWriteService(
      campaignRepository as unknown as Repository<AdCampaign>,
      writeRequestRepository as unknown as Repository<AdWriteRequest>,
      connectionRepository as unknown as Repository<PlatformConnection>,
      productRepository as unknown as Repository<Product>,
      auditLogRepository as unknown as Repository<AuditLog>,
      settingsService as unknown as SettingsService,
      writeAdapter as unknown as MockAdWriteAdapter,
    );
    settingsService.getAdWritePolicy.mockResolvedValue({
      enabled: true,
      allowActions: ['create_plan', 'adjust_budget'],
      allowConnectionIds: '*',
      maxDailyBudgetCent: 100000,
      minTargetRoas: 2,
      envKillSwitch: false,
    });
    connectionRepository.findOne.mockResolvedValue({ id: '1' } as PlatformConnection);
  });

  it('rejects preview when budget exceeds max', async () => {
    await expect(
      service.createPreview(
        { id: 2, username: 'lead', roleCodes: ['ops_lead'] } as never,
        {
          actionType: 'create_plan',
          connectionId: 1,
          name: '测试计划',
          dailyBudgetCent: 200000,
          targetRoas: 3,
        },
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('rejects preview when target ROAS below min', async () => {
    await expect(
      service.createPreview(
        { id: 2, username: 'lead', roleCodes: ['ops_lead'] } as never,
        {
          actionType: 'create_plan',
          connectionId: 1,
          name: '测试计划',
          dailyBudgetCent: 5000,
          targetRoas: 1.2,
        },
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('creates preview and applies mock campaign', async () => {
    writeRequestRepository.save.mockImplementation(async (row) => ({
      ...(row as AdWriteRequest),
      id: '31',
      createdAt: new Date('2026-08-10T12:00:00.000Z'),
      appliedAt: null,
      rolledBackAt: null,
      campaignId: null,
      adapterName: 'mock_ad_write',
      createdBy: '2',
    }));

    const preview = await service.createPreview(
      { id: 2, username: 'lead', roleCodes: ['ops_lead'] } as never,
      {
        actionType: 'create_plan',
        connectionId: 1,
        name: '羽绒服加投',
        dailyBudgetCent: 8000,
        targetRoas: 3.5,
      },
    );
    expect(preview.status).toBe('preview');
    expect(preview.after).toEqual(
      expect.objectContaining({
        name: '羽绒服加投',
        dailyBudgetCent: 8000,
        targetRoas: 3.5,
      }),
    );

    writeRequestRepository.findOne.mockResolvedValue({
      id: '31',
      connectionId: '1',
      productId: null,
      campaignId: null,
      actionType: 'create_plan',
      status: 'preview',
      beforeJson: {},
      afterJson: preview.after,
      adapterName: 'mock_ad_write',
      createdAt: new Date('2026-08-10T12:00:00.000Z'),
      appliedAt: null,
      rolledBackAt: null,
      createdBy: '2',
    } as unknown as AdWriteRequest);
    writeRequestRepository.save.mockImplementation(async (row) => row as AdWriteRequest);
    writeAdapter.applyLocal.mockResolvedValue({
      adapter: 'mock_ad_write',
      mode: 'mock_local',
      campaign: {
        id: 101,
        connectionId: 1,
        productId: null,
        name: '羽绒服加投',
        status: 'active',
        dailyBudgetCent: 8000,
        targetRoas: 3.5,
        mockRealizedRoas: 3.22,
        externalRef: 'mock_ad_1',
      },
    });

    const applied = await service.apply(31, {
      id: 2,
      username: 'lead',
      roleCodes: ['ops_lead'],
    } as never);
    expect(applied.status).toBe('applied');
    expect(applied.campaignId).toBe(101);
    expect(writeAdapter.applyLocal).toHaveBeenCalled();
    expect(auditLogRepository.save).toHaveBeenCalled();
  });
});
