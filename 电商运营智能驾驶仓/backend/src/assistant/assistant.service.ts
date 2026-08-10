import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AuditLog } from '../task/entities/audit-log.entity';
import { AiSession } from './entities/ai-session.entity';
import {
  isAssistantSceneCode,
  sceneTitle,
  type AssistantSceneCode,
} from './scene-codes';

export interface CreateSessionResult {
  sessionId: number;
  sceneCode: AssistantSceneCode;
  title: string | null;
}

@Injectable()
export class AssistantService {
  constructor(
    @InjectRepository(AiSession)
    private readonly sessionRepository: Repository<AiSession>,
    @InjectRepository(AuditLog)
    private readonly auditLogRepository: Repository<AuditLog>,
  ) {}

  async createSession(
    userId: number,
    body: { sceneCode: string; question?: string },
  ): Promise<CreateSessionResult> {
    if (!isAssistantSceneCode(body.sceneCode)) {
      throw new BadRequestException(
        `非法 sceneCode：${body.sceneCode}。允许值：analyze_sales / analyze_product / daily_report / optimize_product / analyze_competitor / free_text`,
      );
    }

    const sceneCode = body.sceneCode;
    const title = sceneTitle(sceneCode, body.question);
    const now = new Date();
    const saved = await this.sessionRepository.save(
      this.sessionRepository.create({
        userId: String(userId),
        sceneCode,
        title,
        status: 'active',
        createdAt: now,
        updatedAt: now,
      }),
    );

    await this.auditLogRepository.save(
      this.auditLogRepository.create({
        userId: String(userId),
        action: 'assistant.session.create',
        module: 'assistant',
        traceId: null,
        inputSummary: `sceneCode=${sceneCode};hasQuestion=${Boolean(body.question?.trim())}`,
        toolResultSummary: null,
        outputSummary: `sessionId=${saved.id};sceneCode=${sceneCode}`,
        success: true,
      }),
    );

    return {
      sessionId: Number(saved.id),
      sceneCode,
      title: saved.title,
    };
  }
}
