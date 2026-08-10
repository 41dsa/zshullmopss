import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AdsModule } from '../ads/ads.module';
import { DiagnosisReport } from '../platform/entities/diagnosis-report.entity';
import { Product } from '../platform/entities/product.entity';
import { ProductModule } from '../product/product.module';
import { SettingsModule } from '../settings/settings.module';
import { AuditLog } from '../task/entities/audit-log.entity';
import { TaskModule } from '../task/task.module';
import { AutoExecController } from './auto-exec.controller';
import { AutoExecService } from './auto-exec.service';
import { AutoExecRun } from './entities/auto-exec-run.entity';

@Module({
  imports: [
    SettingsModule,
    TaskModule,
    ProductModule,
    AdsModule,
    TypeOrmModule.forFeature([AutoExecRun, Product, DiagnosisReport, AuditLog]),
  ],
  controllers: [AutoExecController],
  providers: [AutoExecService],
  exports: [AutoExecService],
})
export class AutoExecModule {}
