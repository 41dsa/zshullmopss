import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AgentMarketModule } from '../agent-market/agent-market.module';
import { SettingsModule } from '../settings/settings.module';
import { AuditLog } from '../task/entities/audit-log.entity';
import { AgentCollabController } from './agent-collab.controller';
import { AgentCollabService } from './agent-collab.service';
import { AgentCollabMessage } from './entities/agent-collab-message.entity';
import { AgentCollabRun } from './entities/agent-collab-run.entity';

@Module({
  imports: [
    SettingsModule,
    AgentMarketModule,
    TypeOrmModule.forFeature([AgentCollabRun, AgentCollabMessage, AuditLog]),
  ],
  controllers: [AgentCollabController],
  providers: [AgentCollabService],
  exports: [AgentCollabService],
})
export class AgentCollabModule {}
