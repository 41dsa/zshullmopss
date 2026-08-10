import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { ForbiddenException } from '@nestjs/common';
import { Repository } from 'typeorm';
import { ContentItem } from '../content/entities/content-item.entity';
import { MockPlatformWriteAdapter } from '../platform/adapters/mock-write.adapter';
import { CompetitorSnapshot } from '../platform/entities/competitor-snapshot.entity';
import { ProductOperationLog } from '../platform/entities/product-operation-log.entity';
import { ProductWriteRequest } from '../platform/entities/product-write-request.entity';
import { Product } from '../platform/entities/product.entity';
import { SettingsService } from '../settings/settings.service';
import { AuditLog } from '../task/entities/audit-log.entity';
import { ProductWriteService } from './product-write.service';

describe('ProductWriteService', () => {
  const productRepository = {
    findOne: jest.fn<(...args: unknown[]) => Promise<Product | null>>(),
  };
  const writeRequestRepository = {
    create: jest.fn((value: Partial<ProductWriteRequest>) => ({ ...value })),
    save: jest.fn<(...args: unknown[]) => Promise<ProductWriteRequest>>(),
    find: jest.fn<(...args: unknown[]) => Promise<ProductWriteRequest[]>>(),
    findOne: jest.fn<(...args: unknown[]) => Promise<ProductWriteRequest | null>>(),
  };
  const contentItemRepository = {
    findOne: jest.fn<(...args: unknown[]) => Promise<ContentItem | null>>(),
  };
  const operationLogRepository = {
    create: jest.fn((value: Partial<ProductOperationLog>) => ({ ...value })),
    save: jest.fn<(...args: unknown[]) => Promise<ProductOperationLog>>(),
  };
  const auditLogRepository = {
    create: jest.fn((value: Partial<AuditLog>) => ({ ...value })),
    save: jest.fn<(...args: unknown[]) => Promise<AuditLog>>(),
  };
  const competitorRepository = {
    find: jest.fn<(...args: unknown[]) => Promise<CompetitorSnapshot[]>>(),
  };
  const settingsService = {
    getPlatformWritePolicy: jest.fn<() => Promise<{
      enabled: boolean;
      allowActions: string[];
      allowConnectionIds: string[] | '*';
      envKillSwitch: boolean;
      priceFloorCent: number | null;
      priceCeilingCent: number | null;
    }>>(),
  };
  const writeAdapter = {
    name: 'mock_write',
    applyLocal: jest.fn<(...args: unknown[]) => Promise<unknown>>(),
    rollbackLocal: jest.fn<(...args: unknown[]) => Promise<unknown>>(),
  };

  let service: ProductWriteService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new ProductWriteService(
      productRepository as unknown as Repository<Product>,
      writeRequestRepository as unknown as Repository<ProductWriteRequest>,
      contentItemRepository as unknown as Repository<ContentItem>,
      operationLogRepository as unknown as Repository<ProductOperationLog>,
      auditLogRepository as unknown as Repository<AuditLog>,
      competitorRepository as unknown as Repository<CompetitorSnapshot>,
      settingsService as unknown as SettingsService,
      writeAdapter as unknown as MockPlatformWriteAdapter,
    );
    productRepository.findOne.mockResolvedValue({
      id: '3',
      connectionId: '1',
      productName: '旧标题',
      priceCent: '8900',
      rawJson: null,
    } as unknown as Product);
    settingsService.getPlatformWritePolicy.mockResolvedValue({
      enabled: true,
      allowActions: ['title', 'price'],
      allowConnectionIds: '*',
      envKillSwitch: false,
      priceFloorCent: 100,
      priceCeilingCent: 50000,
    });
    competitorRepository.find.mockResolvedValue([]);
  });

  it('rejects apply when kill switch / disabled', async () => {
    settingsService.getPlatformWritePolicy.mockResolvedValue({
      enabled: false,
      allowActions: ['title'],
      allowConnectionIds: '*',
      envKillSwitch: false,
      priceFloorCent: 100,
      priceCeilingCent: null,
    });
    writeRequestRepository.findOne.mockResolvedValue({
      id: '9',
      productId: '3',
      connectionId: '1',
      actionType: 'title',
      status: 'preview',
      beforeJson: {
        productName: '旧标题',
        mainImageUrl: null,
        detailHtml: null,
        priceCent: 8900,
        rawJson: null,
      },
      afterJson: {
        productName: '新标题',
        mainImageUrl: null,
        detailHtml: null,
        priceCent: 8900,
        rawJson: null,
      },
    } as unknown as ProductWriteRequest);

    await expect(
      service.apply(3, 9, { id: 2, username: 'lead', roleCodes: ['ops_lead'] } as never),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(writeAdapter.applyLocal).not.toHaveBeenCalled();
  });

  it('creates preview and applies mock write', async () => {
    writeRequestRepository.save.mockImplementation(async (row) => ({
      ...(row as ProductWriteRequest),
      id: '11',
      createdAt: new Date('2026-08-10T12:00:00.000Z'),
      appliedAt: null,
      rolledBackAt: null,
      contentItemId: null,
      adapterName: 'mock_write',
      createdBy: '2',
    }));

    const preview = await service.createPreview(
      3,
      { id: 2, username: 'lead', roleCodes: ['ops_lead'] } as never,
      { actionType: 'title', proposedValue: '新标题·羽绒服' },
    );
    expect(preview.status).toBe('preview');
    expect(preview.after).toEqual(
      expect.objectContaining({ productName: '新标题·羽绒服' }),
    );

    writeRequestRepository.findOne.mockResolvedValue({
      id: '11',
      productId: '3',
      connectionId: '1',
      actionType: 'title',
      status: 'preview',
      beforeJson: preview.before,
      afterJson: preview.after,
      adapterName: 'mock_write',
      createdAt: new Date('2026-08-10T12:00:00.000Z'),
      appliedAt: null,
      rolledBackAt: null,
      contentItemId: null,
      createdBy: '2',
    } as unknown as ProductWriteRequest);
    writeRequestRepository.save.mockImplementation(async (row) => row as ProductWriteRequest);
    writeAdapter.applyLocal.mockResolvedValue({
      adapter: 'mock_write',
      mode: 'mock_local',
      snapshot: {
        productName: '新标题·羽绒服',
        mainImageUrl: null,
        detailHtml: null,
        priceCent: 8900,
        rawJson: null,
      },
    });

    const applied = await service.apply(3, 11, {
      id: 2,
      username: 'lead',
      roleCodes: ['ops_lead'],
    } as never);
    expect(applied.status).toBe('applied');
    expect(writeAdapter.applyLocal).toHaveBeenCalled();
    expect(auditLogRepository.save).toHaveBeenCalled();
  });

  it('creates price preview with competitor align and clamp', async () => {
    competitorRepository.find.mockResolvedValue([
      { competitorPriceCent: '80' } as CompetitorSnapshot,
      { competitorPriceCent: '200' } as CompetitorSnapshot,
    ]);
    writeRequestRepository.save.mockImplementation(async (row) => ({
      ...(row as ProductWriteRequest),
      id: '21',
      createdAt: new Date('2026-08-10T12:00:00.000Z'),
      appliedAt: null,
      rolledBackAt: null,
      contentItemId: null,
      adapterName: 'mock_write',
      createdBy: '2',
    }));

    const preview = await service.createPreview(
      3,
      { id: 2, username: 'lead', roleCodes: ['ops_lead'] } as never,
      { actionType: 'price', pricingStrategy: 'align_competitor_min' },
    );
    expect(preview.after).toEqual(
      expect.objectContaining({
        priceCent: 100,
        pricing: expect.objectContaining({
          strategy: 'align_competitor_min',
          sourcePriceCent: 80,
          clamped: true,
        }),
      }),
    );
  });
});
