import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Repository } from 'typeorm';
import { AgentWorkerClient } from '../common/agent/agent-worker.client';
import { DiagnosisReport } from '../platform/entities/diagnosis-report.entity';
import { ProductOperationLog } from '../platform/entities/product-operation-log.entity';
import { Product } from '../platform/entities/product.entity';
import { AuditLog } from '../task/entities/audit-log.entity';
import {
  ContentService,
  SELLING_POINT_COUNT,
  TITLE_CANDIDATE_COUNT,
  VIDEO_SCRIPT_SEGMENTS,
} from './content.service';
import { ContentItem } from './entities/content-item.entity';

describe('ContentService', () => {
  const contentRepository = {
    create: jest.fn((value: Partial<ContentItem>) => ({ ...value })),
    save: jest.fn<(...args: unknown[]) => Promise<ContentItem[]>>(),
    findAndCount: jest.fn<(...args: unknown[]) => Promise<[ContentItem[], number]>>(),
    findOne: jest.fn<(...args: unknown[]) => Promise<ContentItem | null>>(),
    createQueryBuilder: jest.fn(),
  };
  const productRepository = {
    findOne: jest.fn<(...args: unknown[]) => Promise<Product | null>>(),
    find: jest.fn<(...args: unknown[]) => Promise<Product[]>>(),
  };
  const diagnosisRepository = {
    findOne: jest.fn<(...args: unknown[]) => Promise<DiagnosisReport | null>>(),
  };
  const operationLogRepository = {
    create: jest.fn((value: Partial<ProductOperationLog>) => ({ ...value })),
    save: jest.fn<(...args: unknown[]) => Promise<ProductOperationLog>>(),
  };
  const auditLogRepository = {
    create: jest.fn((value: Partial<AuditLog>) => ({ ...value })),
    save: jest.fn<(...args: unknown[]) => Promise<AuditLog>>(),
  };
  const agentWorkerClient = {
    invoke: jest.fn<(...args: unknown[]) => Promise<unknown>>(),
  };

  let service: ContentService;

  beforeEach(() => {
    jest.clearAllMocks();
    const versionQb = {
      select: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getRawOne: jest.fn<() => Promise<{ maxVersion: string }>>().mockResolvedValue({
        maxVersion: '0',
      }),
    };
    contentRepository.createQueryBuilder.mockReturnValue(versionQb);
    service = new ContentService(
      contentRepository as unknown as Repository<ContentItem>,
      productRepository as unknown as Repository<Product>,
      diagnosisRepository as unknown as Repository<DiagnosisReport>,
      operationLogRepository as unknown as Repository<ProductOperationLog>,
      auditLogRepository as unknown as Repository<AuditLog>,
      agentWorkerClient as unknown as AgentWorkerClient,
    );
    contentRepository.save.mockImplementation(async (rows) => {
      const list = rows as ContentItem[];
      return list.map((row, index) => ({
        ...row,
        id: String(100 + index),
        versionNo: row.versionNo ?? 1,
        adoptionStatus: row.adoptionStatus ?? 'pending',
        createdAt: new Date('2026-08-10T04:00:00.000Z'),
      }));
    });
  });

  it('generates and persists 3 title candidates linked to product', async () => {
    productRepository.findOne.mockResolvedValue({
      id: '7',
      productName: '测试耳机',
    } as Product);
    agentWorkerClient.invoke.mockResolvedValue({
      status: 'ok',
      contentType: 'title',
      titles: ['标题A', '标题B', '标题C', '多余'],
      llm: { mode: 'mock' },
    });

    const result = await service.generate(3, {
      productId: 7,
      contentType: 'title',
    });

    expect(result.items).toHaveLength(1);
    expect(result.candidates).toEqual(['标题A', '标题B', '标题C']);
    expect(result.items[0]?.productId).toBe(7);
    expect(result.items[0]?.variantNo).toBe(TITLE_CANDIDATE_COUNT);
    expect(contentRepository.save).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({
          contentType: 'title',
          variantNo: TITLE_CANDIDATE_COUNT,
        }),
      ]),
    );
    expect(auditLogRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'content.generate.title',
        success: true,
      }),
    );
  });

  it('generates and persists selling point list', async () => {
    productRepository.findOne.mockResolvedValue({
      id: '7',
      productName: '冰丝防晒衣',
    } as Product);
    agentWorkerClient.invoke.mockResolvedValue({
      status: 'ok',
      contentType: 'selling_point',
      sellingPoints: ['UPF50+ 防晒', '冰感透气', '轻薄不闷热', '速干易打理', '多色可选'],
      llm: { mode: 'mock' },
    });

    const result = await service.generate(3, {
      productId: 7,
      contentType: 'selling_point',
    });

    expect(result.items).toHaveLength(1);
    expect(result.candidates).toHaveLength(SELLING_POINT_COUNT);
    expect(result.items[0]?.contentType).toBe('selling_point');
    expect(result.candidates).toEqual([
      'UPF50+ 防晒',
      '冰感透气',
      '轻薄不闷热',
      '速干易打理',
      '多色可选',
    ]);
    expect(agentWorkerClient.invoke).toHaveBeenCalledWith(
      'content',
      expect.objectContaining({
        payload: expect.objectContaining({
          productId: 7,
          contentType: 'selling_point',
        }),
      }),
    );
    expect(auditLogRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'content.generate.selling_point',
        success: true,
      }),
    );
  });

  it('generates and persists video script timeline segments', async () => {
    productRepository.findOne.mockResolvedValue({
      id: '7',
      productName: '冰丝防晒衣',
    } as Product);
    agentWorkerClient.invoke.mockResolvedValue({
      status: 'ok',
      contentType: 'video_script',
      segments: [
        { timeRange: '10-15', script: '收口：点击下方下单' },
        { timeRange: '0-3', script: '开场：夏天出门还怕晒吗？' },
        { timeRange: '3-10', script: '展示：UPF50+ 冰感透气' },
      ],
      llm: { mode: 'mock' },
    });

    const result = await service.generate(3, {
      productId: 7,
      contentType: 'video_script',
    });

    expect(result.items).toHaveLength(1);
    expect(result.candidates).toEqual([
      '开场：夏天出门还怕晒吗？',
      '展示：UPF50+ 冰感透气',
      '收口：点击下方下单',
    ]);
    expect(result.items[0]?.contentType).toBe('video_script');
    expect(result.items[0]?.variantNo).toBe(VIDEO_SCRIPT_SEGMENTS.length);
    expect(auditLogRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'content.generate.video_script',
        success: true,
      }),
    );
  });

  it('rejects unsupported contentType', async () => {
    await expect(
      service.generate(1, { productId: 1, contentType: 'banner' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(agentWorkerClient.invoke).not.toHaveBeenCalled();
  });

  it('generates description sections with tone and template', async () => {
    productRepository.findOne.mockResolvedValue({
      id: '7',
      productName: '测试杯',
    } as Product);
    agentWorkerClient.invoke.mockResolvedValue({
      status: 'ok',
      contentType: 'description',
      descriptions: ['段1', '段2', '段3'],
      llm: { mode: 'mock' },
    });

    const result = await service.generate(3, {
      productId: 7,
      contentType: 'description',
      toneCode: 'professional',
      templateCode: 'detail_standard',
    });

    expect(result.candidates).toEqual(['段1', '段2', '段3']);
    expect(result.items[0]?.versionNo).toBe(1);
    expect(result.items[0]?.toneCode).toBe('professional');
    expect(result.items[0]?.templateCode).toBe('detail_standard');
    expect(agentWorkerClient.invoke).toHaveBeenCalledWith(
      'content',
      expect.objectContaining({
        payload: expect.objectContaining({
          contentType: 'description',
          toneCode: 'professional',
          templateCode: 'detail_standard',
        }),
      }),
    );
  });

  it('throws when product missing', async () => {
    productRepository.findOne.mockResolvedValue(null);
    await expect(
      service.generate(1, { productId: 99, contentType: 'title' }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('rejects empty product path for selling_point when agent fails count', async () => {
    productRepository.findOne.mockResolvedValue({
      id: '7',
      productName: '测试',
    } as Product);
    agentWorkerClient.invoke.mockResolvedValue({
      status: 'ok',
      sellingPoints: ['只有一条'],
      llm: { mode: 'http' },
    });

    await expect(
      service.generate(3, { productId: 7, contentType: 'selling_point' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(contentRepository.save).not.toHaveBeenCalled();
  });

  it('rejects video_script when a timeline segment is missing', async () => {
    productRepository.findOne.mockResolvedValue({
      id: '7',
      productName: '测试',
    } as Product);
    agentWorkerClient.invoke.mockResolvedValue({
      status: 'ok',
      segments: [
        { timeRange: '0-3', script: '只有开场' },
        { timeRange: '3-10', script: '只有中段' },
      ],
      llm: { mode: 'http' },
    });

    await expect(
      service.generate(3, { productId: 7, contentType: 'video_script' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(contentRepository.save).not.toHaveBeenCalled();
  });

  it('lists contents filtered by productId with product name', async () => {
    contentRepository.findAndCount.mockResolvedValue([
      [
        {
          id: '11',
          productId: '7',
          contentType: 'title',
          contentText: '标题A',
          variantNo: 1,
          source: 'content_center',
          diagnosisReportId: null,
          createdBy: '3',
          createdAt: new Date('2026-08-10T05:00:00.000Z'),
        } as ContentItem,
      ],
      1,
    ]);
    productRepository.find.mockResolvedValue([
      { id: '7', productName: '冰丝防晒衣', categoryName: '服装' } as Product,
    ]);

    const result = await service.list({
      productId: 7,
      page: 1,
      pageSize: 20,
    });

    expect(result.total).toBe(1);
    expect(result.list[0]?.productId).toBe(7);
    expect(result.list[0]?.productName).toBe('冰丝防晒衣');
    expect(result.list[0]?.previewText).toBe('标题A');
    expect(result.list[0]?.pieceCount).toBe(1);
    expect(contentRepository.findAndCount).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ productId: '7' }),
      }),
    );
  });

  it('gets content detail by id', async () => {
    contentRepository.findOne.mockResolvedValue({
      id: '22',
      productId: '7',
      contentType: 'selling_point',
      contentText: '冰感透气',
      variantNo: 2,
      source: 'content_center',
      diagnosisReportId: '9',
      createdBy: '3',
      createdAt: new Date('2026-08-10T05:00:00.000Z'),
    } as ContentItem);
    productRepository.find.mockResolvedValue([
      { id: '7', productName: '冰丝防晒衣', categoryName: '服装' } as Product,
    ]);

    const detail = await service.getById(22);
    expect(detail.id).toBe(22);
    expect(detail.productName).toBe('冰丝防晒衣');
    expect(detail.diagnosisReportId).toBe(9);
  });

  it('throws when content detail missing', async () => {
    contentRepository.findOne.mockResolvedValue(null);
    await expect(service.getById(404)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('lists batch json content as one preview item', async () => {
    contentRepository.findAndCount.mockResolvedValue([
      [
        {
          id: '30',
          productId: '7',
          contentType: 'video_script',
          contentText: JSON.stringify({
            v: 1,
            texts: ['开场', '卖点', '收口'],
          }),
          variantNo: 3,
          source: 'content_center',
          diagnosisReportId: null,
          createdBy: '3',
          createdAt: new Date('2026-08-10T05:00:00.000Z'),
        } as ContentItem,
      ],
      1,
    ]);
    productRepository.find.mockResolvedValue([
      { id: '7', productName: '羽绒服', categoryName: '服饰' } as Product,
    ]);

    const result = await service.list({ page: 1, pageSize: 20 });
    expect(result.list).toHaveLength(1);
    expect(result.list[0]?.pieceCount).toBe(3);
    expect(result.list[0]?.previewText).toContain('0–3秒');
    expect(result.list[0]?.previewText).toContain('开场');
  });
});
