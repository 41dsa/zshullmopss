import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditLog } from '../task/entities/audit-log.entity';
import { TaskModule } from '../task/task.module';
import { AssistantController } from './assistant.controller';
import { AssistantService } from './assistant.service';
import { AiMessage } from './entities/ai-message.entity';
import { AiSession } from './entities/ai-session.entity';

@Module({
  imports: [TaskModule, TypeOrmModule.forFeature([AiSession, AiMessage, AuditLog])],
  controllers: [AssistantController],
  providers: [AssistantService],
  exports: [AssistantService],
})
export class AssistantModule {}
