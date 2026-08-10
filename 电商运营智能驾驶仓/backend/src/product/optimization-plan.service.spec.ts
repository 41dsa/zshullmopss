import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Repository } from 'typeorm';
import { AgentWorkerClient } from '../common/agent/agent-worker.client';
import { DiagnosisReport } from '../platform/entities/diagnosis-report.entity';
import { OptimizationPlan } from '../platform/entities/optimization-plan.entity';
import { ProductOperationLog } from '../platform/entities/product-operation-log.entity';
import { Product } from '../platform/entities/product.entity';
import { AuditLog } from '../task/entities/audit-log.entity';
import { TaskService } from '../task/task.service';
import { OptimizationPlanService } from './optimization-plan.service';

describe('OptimizationPlanService', () => {
  const diagnosisRepository = {
    findOne: jest.fn<(...args: unknown[]) => Promise<DiagnosisReport | null>>(),
  };
  const planRepository = {
    create: jest.fn((value: Partial<OptimizationPlan>) => ({ ...value })),
    save: jest.fn<(...args: unknown[]) => Promise<OptimizationPlan>>(),
    find: jest.fn<(...args: unknown[]) => Promise<OptimizationPlan[]>>(),
  };
  const productRepository = {
    findOne: jest.fn<(...args: unknown[]) => Promise<Product | null>>(),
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
  const taskService = {
    createManualTask: jest.fn<(...args: unknown[]) => Promise<{ taskId: number }>>(),
  };

  let service: OptimizationPlanService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new OptimizationPlanService(
      diagnosisRepository as unknown as Repository<DiagnosisReport>,
      planRepository as unknown as Repository<OptimizationPlan>,
      productRepository as unknown as Repository<Product>,
      operationLogRepository as unknown as Repository<ProductOperationLog>,
      auditLogRepository as unknown as Repository<AuditLog>,
      agentWorkerClient as unknown as AgentWorkerClient,
      taskService as unknown as TaskService,
    );
  });

  it('throws when report missing', async () => {
    diagnosisRepository.findOne.mockResolvedValue(null);
    await expect(service.createFromDiagnosis(1, 2)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('rejects non-usable diagnosis status', async () => {
    diagnosisRepository.findOne.mockResolvedValue({
      id: '1',
      productId: '9',
      status: 'failed',
      problem: 'x',
      reasonJson: [],
      suggestionsJson: [],
      priority: 'high',
      evidenceJson: null,
    } as unknown as DiagnosisReport);
    await expect(service.createFromDiagnosis(1, 2)).rejects.toBeInstanceOf(BadRequestException);
    expect(agentWorkerClient.invoke).not.toHaveBeenCalled();
  });

  it('creates plan from agent optimize result', async () => {
    diagnosisRepository.findOne.mockResolvedValue({
      id: '11',
      productId: '9',
      status: 'succeeded',
      problem: '转化偏低',
      reasonJson: ['卖点弱'],
      suggestionsJson: ['改主图'],
      priority: 'high',
      evidenceJson: [],
    } as unknown as DiagnosisReport);
    productRepository.findOne.mockResolvedValue({
      id: '9',
      productName: '智能保温杯',
    } as unknown as Product);
    agentWorkerClient.invoke.mockResolvedValue({
      status: 'ok',
      llm: { mode: 'mock' },
      plan: {
        planTitle: '智能保温杯 优化方案',
        summary: '提升转化',
        actions: [
          {
            title: '优化主图',
            detail: '突出卖点',
            ownerHint: '运营',
            priority: 'high',
          },
        ],
        expectedEffect: '转化提升',
        sourceSuggestions: ['改主图'],
      },
    });
    planRepository.save.mockImplementation(async (row) => ({
      ...(row as OptimizationPlan),
      id: '55',
      createdAt: new Date('2026-08-10T06:00:00.000Z'),
    }));

    const result = await service.createFromDiagnosis(11, 3);

    expect(agentWorkerClient.invoke).toHaveBeenCalledWith('optimize', {
      sceneCode: 'optimize',
      payload: {
        productId: 9,
        diagnosisReportId: 11,
        diagnosis: {
          problem: '转化偏低',
          reasons: ['卖点弱'],
          suggestions: ['改主图'],
          priority: 'high',
          evidence: [],
        },
      },
    });
    expect(result.planId).toBe(55);
    expect(result.plan.planTitle).toContain('优化方案');
    expect(result.llmMode).toBe('mock');
    expect(operationLogRepository.save).toHaveBeenCalled();
    expect(auditLogRepository.save).toHaveBeenCalled();
  });

  it('falls back to template when agent fails', async () => {
    diagnosisRepository.findOne.mockResolvedValue({
      id: '11',
      productId: '9',
      status: 'reused',
      problem: '转化偏低',
      reasonJson: [],
      suggestionsJson: ['改标题'],
      priority: 'medium',
      evidenceJson: null,
    } as unknown as DiagnosisReport);
    productRepository.findOne.mockResolvedValue({
      id: '9',
      productName: '智能保温杯',
    } as unknown as Product);
    agentWorkerClient.invoke.mockRejectedValue(new Error('worker down'));
    planRepository.save.mockImplementation(async (row) => ({
      ...(row as OptimizationPlan),
      id: '66',
      createdAt: new Date('2026-08-10T06:10:00.000Z'),
    }));

    const result = await service.createFromDiagnosis(11, 3);
    expect(result.llmMode).toBe('template_fallback');
    expect(result.plan.planContent.actions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ detail: '改标题' }),
      ]),
    );
  });

  it('rejects package for non-high priority without allowNonHigh', async () => {
    diagnosisRepository.findOne.mockResolvedValue({
      id: '11',
      productId: '9',
      status: 'succeeded',
      problem: '转化偏低',
      reasonJson: [],
      suggestionsJson: [],
      priority: 'medium',
      evidenceJson: null,
    } as unknown as DiagnosisReport);
    await expect(
      service.createPackageFromDiagnosis(
        11,
        { id: 3, username: 'op', roleCodes: ['operator'] } as never,
        {},
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(taskService.createManualTask).not.toHaveBeenCalled();
  });

  it('creates package with plan and task steps for high priority', async () => {
    const report = {
      id: '11',
      productId: '9',
      status: 'succeeded',
      problem: '转化偏低',
      reasonJson: ['卖点弱'],
      suggestionsJson: ['改主图'],
      priority: 'high',
      evidenceJson: [],
    } as unknown as DiagnosisReport;
    diagnosisRepository.findOne.mockResolvedValue(report);
    productRepository.findOne.mockResolvedValue({
      id: '9',
      productName: '智能保温杯',
    } as unknown as Product);
    agentWorkerClient.invoke.mockResolvedValue({
      status: 'ok',
      llm: { mode: 'mock' },
      plan: {
        planTitle: '智能保温杯 优化方案',
        summary: '提升转化',
        actions: [
          {
            title: '优化主图',
            detail: '突出卖点',
            ownerHint: '运营',
            priority: 'high',
            requiresConfirm: true,
            stepTemplateCode: 'main_image',
          },
          {
            title: '复盘转化',
            detail: '对比上周',
            ownerHint: '运营',
            priority: 'low',
          },
        ],
        expectedEffect: '转化提升',
        sourceSuggestions: ['改主图'],
      },
    });
    planRepository.save.mockImplementation(async (row) => ({
      ...(row as OptimizationPlan),
      id: '77',
      createdAt: new Date('2026-08-10T06:20:00.000Z'),
    }));
    taskService.createManualTask.mockResolvedValue({ taskId: 901 });

    const result = await service.createPackageFromDiagnosis(
      11,
      { id: 3, username: 'op', roleCodes: ['operator'] } as never,
      {},
    );

    expect(result.planId).toBe(77);
    expect(result.taskId).toBe(901);
    expect(result.stepCount).toBeGreaterThanOrEqual(2);
    expect(result.criticalStepCount).toBeGreaterThanOrEqual(1);
    expect(taskService.createManualTask).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        optimizationPlanId: 77,
        diagnosisReportId: 11,
        productId: 9,
        source: 'ai_suggestion',
        steps: expect.arrayContaining([
          expect.stringContaining('不自动写平台'),
          expect.stringContaining('【需人工确认】'),
        ]),
      }),
    );
  });
});
