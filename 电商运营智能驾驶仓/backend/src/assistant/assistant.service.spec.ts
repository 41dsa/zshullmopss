import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { BadRequestException } from '@nestjs/common';
import { Repository } from 'typeorm';
import { AuditLog } from '../task/entities/audit-log.entity';
import { AssistantService } from './assistant.service';
import { AiSession } from './entities/ai-session.entity';

describe('AssistantService', () => {
  const sessionRepository = {
    create: jest.fn((value: Partial<AiSession>) => ({ ...value })),
    save: jest.fn<(...args: unknown[]) => Promise<AiSession>>(),
  };
  const auditLogRepository = {
    create: jest.fn((value: Partial<AuditLog>) => ({ ...value })),
    save: jest.fn<(...args: unknown[]) => Promise<AuditLog>>(),
  };

  let service: AssistantService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new AssistantService(
      sessionRepository as unknown as Repository<AiSession>,
      auditLogRepository as unknown as Repository<AuditLog>,
    );
  });

  it('creates session with sceneCode and default title from question', async () => {
    sessionRepository.save.mockImplementation(async (row) => ({
      ...(row as AiSession),
      id: '42',
    }));

    const result = await service.createSession(3, {
      sceneCode: 'analyze_sales',
      question: '为什么昨天销售下降？',
    });

    expect(result).toEqual({
      sessionId: 42,
      sceneCode: 'analyze_sales',
      title: '为什么昨天销售下降？',
    });
    expect(sessionRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: '3',
        sceneCode: 'analyze_sales',
        title: '为什么昨天销售下降？',
        status: 'active',
      }),
    );
    expect(auditLogRepository.save).toHaveBeenCalled();
  });

  it('uses scene label as title when question omitted', async () => {
    sessionRepository.save.mockImplementation(async (row) => ({
      ...(row as AiSession),
      id: '7',
    }));

    const result = await service.createSession(1, { sceneCode: 'daily_report' });
    expect(result.sessionId).toBe(7);
    expect(result.sceneCode).toBe('daily_report');
    expect(result.title).toBe('生成日报');
  });

  it('rejects illegal sceneCode', async () => {
    await expect(
      service.createSession(1, { sceneCode: 'hack_scene' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(sessionRepository.save).not.toHaveBeenCalled();
  });

  it.each([
    'analyze_sales',
    'analyze_product',
    'daily_report',
    'optimize_product',
    'analyze_competitor',
  ] as const)('creates quick scene %s', async (sceneCode) => {
    sessionRepository.save.mockImplementation(async (row) => ({
      ...(row as AiSession),
      id: '100',
    }));
    const result = await service.createSession(2, { sceneCode });
    expect(result.sceneCode).toBe(sceneCode);
    expect(result.sessionId).toBe(100);
  });
});
