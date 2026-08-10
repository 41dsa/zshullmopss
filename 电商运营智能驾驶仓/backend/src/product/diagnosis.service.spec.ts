import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { ConfigService } from '@nestjs/config';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Repository } from 'typeorm';
import { RequestUser } from '../auth/jwt.strategy';
import { AgentWorkerClient } from '../common/agent/agent-worker.client';
import { DiagnosisReport } from '../platform/entities/diagnosis-report.entity';
import { ProductOperationLog } from '../platform/entities/product-operation-log.entity';
import { Product } from '../platform/entities/product.entity';
import { AuditLog } from '../task/entities/audit-log.entity';
import { TaskService } from '../task/task.service';
import { DiagnosisService } from './diagnosis.service';

describe('DiagnosisService', () => {
  const productRepository = {
    findOne: jest.fn<(...args: unknown[]) => Promise<Product | null>>(),
  };
  const diagnosisRepository = {
    findOne: jest.fn<(...args: unknown[]) => Promise<DiagnosisReport | null>>(),
    findAndCount: jest.fn<(...args: unknown[]) => Promise<[DiagnosisReport[], number]>>(),
    create: jest.fn((value: Partial<DiagnosisReport>) => ({ ...value })),
    save: jest.fn<(...args: unknown[]) => Promise<DiagnosisReport>>(),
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
  const configService = {
    get: jest.fn((key: string, fallback?: string) => {
      if (key === 'DIAGNOSIS_REUSE_HOURS') return '6';
      return fallback;
    }),
  };
  const taskService = {
    createManualTask: jest.fn<(...args: unknown[]) => Promise<{ taskId: number }>>(),
  };

  let service: DiagnosisService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new DiagnosisService(
      productRepository as unknown as Repository<Product>,
      diagnosisRepository as unknown as Repository<DiagnosisReport>,
      operationLogRepository as unknown as Repository<ProductOperationLog>,
      auditLogRepository as unknown as Repository<AuditLog>,
      agentWorkerClient as unknown as AgentWorkerClient,
      configService as unknown as ConfigService,
      taskService as unknown as TaskService,
    );
  });

  it('throws when product missing', async () => {
    productRepository.findOne.mockResolvedValue(null);
    await expect(service.createDiagnosis(9, 1, {})).rejects.toBeInstanceOf(NotFoundException);
  });

  it('reuses recent succeeded report without calling agent', async () => {
    productRepository.findOne.mockResolvedValue({ id: '2' } as Product);
    const source = {
      id: '11',
      productId: '2',
      rangeStart: '2026-08-04',
      rangeEnd: '2026-08-10',
      problem: '转化偏低',
      reasonJson: ['卖点弱'],
      suggestionsJson: ['改主图'],
      priority: 'high',
      evidenceJson: [{ metricName: 'conversion_rate' }],
      status: 'succeeded',
      reuseOfReportId: null,
      createdBy: '1',
      createdAt: new Date('2026-08-10T02:00:00.000Z'),
    } as DiagnosisReport;
    diagnosisRepository.findOne.mockResolvedValue(source);
    diagnosisRepository.save.mockImplementation(async (row) => ({
      ...(row as DiagnosisReport),
      id: '12',
      createdAt: new Date('2026-08-10T03:00:00.000Z'),
    }));

    const result = await service.createDiagnosis(2, 3, { forceRefresh: false });

    expect(agentWorkerClient.invoke).not.toHaveBeenCalled();
    expect(result.jobStatus).toBe('reused');
    expect(result.reportId).toBe(12);
    expect(result.report.reuseOfReportId).toBe(11);
    expect(result.report.problem).toBe('转化偏低');
    expect(operationLogRepository.save).toHaveBeenCalled();
    expect(auditLogRepository.save).toHaveBeenCalled();
  });

  it('creates succeeded report via agent when no reuse', async () => {
    productRepository.findOne.mockResolvedValue({ id: '2' } as Product);
    diagnosisRepository.findOne.mockResolvedValue(null);
    let saveCount = 0;
    diagnosisRepository.save.mockImplementation(async (row) => {
      saveCount += 1;
      const base = row as DiagnosisReport;
      return {
        ...base,
        id: String(100 + saveCount),
        createdAt: new Date('2026-08-10T04:00:00.000Z'),
      };
    });
    agentWorkerClient.invoke.mockResolvedValue({
      status: 'ok',
      llm: { mode: 'mock' },
      diagnosis: {
        problem: '流量转化效率待提升',
        reasons: ['标题错位'],
        suggestions: ['对齐高搜词'],
        priority: 'high',
        evidence: [{ metricName: 'search_traffic', value: '1200' }],
      },
    });

    const result = await service.createDiagnosis(2, 3, { forceRefresh: true });

    expect(agentWorkerClient.invoke).toHaveBeenCalledWith('diagnose', {
      sceneCode: 'diagnose',
      payload: { productId: 2 },
    });
    expect(result.jobStatus).toBe('succeeded');
    expect(result.llmMode).toBe('mock');
    expect(result.report.problem).toBe('流量转化效率待提升');
    expect(result.report.priority).toBe('high');
    expect(result.report.status).toBe('succeeded');
  });

  it('marks failed and allows retry when agent errors', async () => {
    productRepository.findOne.mockResolvedValue({ id: '2' } as Product);
    diagnosisRepository.findOne.mockResolvedValue(null);
    let saveCount = 0;
    diagnosisRepository.save.mockImplementation(async (row) => {
      saveCount += 1;
      return {
        ...(row as DiagnosisReport),
        id: String(200 + saveCount),
        createdAt: new Date('2026-08-10T05:00:00.000Z'),
      };
    });
    agentWorkerClient.invoke.mockRejectedValue(new Error('worker down'));

    const result = await service.createDiagnosis(2, 3, { forceRefresh: true });

    expect(result.jobStatus).toBe('failed');
    expect(result.report.status).toBe('failed');
    expect(result.report.problem).toContain('worker down');
  });

  it('lists diagnoses for product', async () => {
    productRepository.findOne.mockResolvedValue({ id: '2' } as Product);
    diagnosisRepository.findAndCount.mockResolvedValue([
      [
        {
          id: '5',
          productId: '2',
          rangeStart: null,
          rangeEnd: null,
          problem: 'p',
          reasonJson: [],
          suggestionsJson: [],
          priority: 'medium',
          evidenceJson: null,
          status: 'succeeded',
          reuseOfReportId: null,
          createdBy: null,
          createdAt: new Date('2026-08-10T01:00:00.000Z'),
        } as DiagnosisReport,
      ],
      1,
    ]);

    const result = await service.listDiagnoses(2, 1, 20);
    expect(result.total).toBe(1);
    expect(result.list[0]?.id).toBe(5);
  });

  it('gets diagnosis by id', async () => {
    diagnosisRepository.findOne.mockResolvedValue({
      id: '8',
      productId: '2',
      rangeStart: '2026-08-01',
      rangeEnd: '2026-08-07',
      problem: '问题',
      reasonJson: ['a'],
      suggestionsJson: ['b'],
      priority: 'low',
      evidenceJson: [],
      status: 'succeeded',
      reuseOfReportId: null,
      createdBy: '1',
      createdAt: new Date('2026-08-10T01:00:00.000Z'),
    } as DiagnosisReport);

    const report = await service.getDiagnosis(8);
    expect(report.id).toBe(8);
    expect(report.reasons).toEqual(['a']);
  });

  it('patches diagnosis texts and keeps evidence', async () => {
    const row = {
      id: '8',
      productId: '2',
      rangeStart: '2026-08-01',
      rangeEnd: '2026-08-07',
      problem: '旧问题',
      reasonJson: ['旧原因'],
      suggestionsJson: ['旧建议'],
      priority: 'high',
      evidenceJson: [{ metricName: 'conversion_rate', value: 0.02 }],
      status: 'succeeded',
      reuseOfReportId: null,
      createdBy: '1',
      createdAt: new Date('2026-08-10T01:00:00.000Z'),
    } as DiagnosisReport;
    diagnosisRepository.findOne.mockResolvedValue(row);
    diagnosisRepository.save.mockImplementation(async (value) => value as DiagnosisReport);

    const patched = await service.patchDiagnosis(8, 3, {
      problem: '人工修正问题',
      suggestions: ['新建议 A', '新建议 B'],
    });
    expect(patched.problem).toBe('人工修正问题');
    expect(patched.suggestions).toEqual(['新建议 A', '新建议 B']);
    expect(patched.reasons).toEqual(['旧原因']);
    expect(patched.evidence).toEqual([{ metricName: 'conversion_rate', value: 0.02 }]);
    expect(operationLogRepository.save).toHaveBeenCalled();
    expect(auditLogRepository.save).toHaveBeenCalled();
  });

  it('rejects empty patch body', async () => {
    diagnosisRepository.findOne.mockResolvedValue({
      id: '8',
      status: 'succeeded',
      problem: 'x',
      reasonJson: [],
      suggestionsJson: [],
      evidenceJson: [],
      productId: '2',
      priority: 'medium',
      rangeStart: null,
      rangeEnd: null,
      reuseOfReportId: null,
      createdBy: null,
      createdAt: new Date(),
    } as DiagnosisReport);
    await expect(service.patchDiagnosis(8, 1, {})).rejects.toBeInstanceOf(BadRequestException);
  });

  it('creates task from diagnosis with ai_suggestion source', async () => {
    diagnosisRepository.findOne.mockResolvedValue({
      id: '8',
      productId: '2',
      problem: '转化偏低',
      reasonJson: ['卖点弱'],
      suggestionsJson: ['改主图', '补促销'],
      priority: 'high',
      status: 'succeeded',
      evidenceJson: [],
      rangeStart: null,
      rangeEnd: null,
      reuseOfReportId: null,
      createdBy: null,
      createdAt: new Date(),
    } as DiagnosisReport);
    taskService.createManualTask.mockResolvedValue({ taskId: 501 });

    const user: RequestUser = {
      id: 3,
      username: 'operator1',
      displayName: '运营小王',
      roleCodes: ['operator'],
    };
    const result = await service.createTaskFromDiagnosis(8, user, {});
    expect(result).toEqual({ taskId: 501 });
    expect(taskService.createManualTask).toHaveBeenCalledWith(
      user,
      expect.objectContaining({
        title: '转化偏低',
        priority: 'high',
        steps: ['改主图', '补促销'],
        productId: 2,
        source: 'ai_suggestion',
        diagnosisReportId: 8,
      }),
    );
    expect(operationLogRepository.save).toHaveBeenCalled();
  });
});
