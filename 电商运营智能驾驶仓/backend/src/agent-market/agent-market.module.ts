import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AgentWorkerModule } from '../common/agent/agent-worker.module';
import { SettingsModule } from '../settings/settings.module';
import { AuditLog } from '../task/entities/audit-log.entity';
import { AgentMarketController } from './agent-market.controller';
import { AgentMarketService } from './agent-market.service';
import { AgentCatalog } from './entities/agent-catalog.entity';
import { AgentUsageDaily } from './entities/agent-usage-daily.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([AgentCatalog, AgentUsageDaily, AuditLog]),
    SettingsModule,
    AgentWorkerModule,
  ],
  controllers: [AgentMarketController],
  providers: [AgentMarketService],
  exports: [AgentMarketService],
})
export class AgentMarketModule {}
