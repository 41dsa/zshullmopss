import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ContentItem } from '../content/entities/content-item.entity';
import { DiagnosisReport } from '../platform/entities/diagnosis-report.entity';
import { OptimizationPlan } from '../platform/entities/optimization-plan.entity';
import { Product } from '../platform/entities/product.entity';
import { AuditLog } from '../task/entities/audit-log.entity';
import { OpsTask } from '../task/entities/ops-task.entity';
import { SysUser } from '../users/entities/sys-user.entity';
import { AiConfig } from './entities/ai-config.entity';
import { SettingsController } from './settings.controller';
import { SettingsService } from './settings.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      AiConfig,
      AuditLog,
      SysUser,
      OpsTask,
      ContentItem,
      Product,
      DiagnosisReport,
      OptimizationPlan,
    ]),
  ],
  controllers: [SettingsController],
  providers: [SettingsService],
  exports: [SettingsService],
})
export class SettingsModule {}
