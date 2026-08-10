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
  };
  const productRepository = {
    findOne: jest.fn<(...args: unknown[]) => Promise<Product | null>>(),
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

    expect(result.items).toHaveLength(TITLE_CANDIDATE_COUNT);
    expect(result.items.map((item) => item.contentText)).toEqual([
      '标题A',
      '标题B',
      '标题C',
    ]);
    expect(result.items[0]?.productId).toBe(7);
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

    expect(result.items).toHaveLength(SELLING_POINT_COUNT);
    expect(result.items[0]?.contentType).toBe('selling_point');
    expect(result.items.map((item) => item.contentText)).toEqual([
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

    expect(result.items).toHaveLength(VIDEO_SCRIPT_SEGMENTS.length);
    expect(result.items[0]?.contentType).toBe('video_script');
    expect(result.items.map((item) => item.contentText)).toEqual([
      '开场：夏天出门还怕晒吗？',
      '展示：UPF50+ 冰感透气',
      '收口：点击下方下单',
    ]);
    expect(result.items.map((item) => item.variantNo)).toEqual([1, 2, 3]);
    expect(auditLogRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'content.generate.video_script',
        success: true,
      }),
    );
  });

  it('rejects unsupported contentType', async () => {
    await expect(
      service.generate(1, { productId: 1, contentType: 'description' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(agentWorkerClient.invoke).not.toHaveBeenCalled();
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
});
