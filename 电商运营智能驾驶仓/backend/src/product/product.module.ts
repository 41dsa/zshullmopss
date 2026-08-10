import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ContentItem } from '../content/entities/content-item.entity';
import { MockPlatformWriteAdapter } from '../platform/adapters/mock-write.adapter';
import { CompetitorSnapshot } from '../platform/entities/competitor-snapshot.entity';
import { DiagnosisReport } from '../platform/entities/diagnosis-report.entity';
import { OptimizationPlan } from '../platform/entities/optimization-plan.entity';
import { ProductDailyStat } from '../platform/entities/product-daily-stat.entity';
import { ProductOperationLog } from '../platform/entities/product-operation-log.entity';
import { ProductReviewSummary } from '../platform/entities/product-review-summary.entity';
import { ProductWriteRequest } from '../platform/entities/product-write-request.entity';
import { Product } from '../platform/entities/product.entity';
import { SettingsModule } from '../settings/settings.module';
import { AuditLog } from '../task/entities/audit-log.entity';
import { TaskModule } from '../task/task.module';
import { DiagnosisController } from './diagnosis.controller';
import { DiagnosisService } from './diagnosis.service';
import { OptimizationPlanService } from './optimization-plan.service';
import { ProductWriteService } from './product-write.service';
import { ProductController } from './product.controller';
import { ProductService } from './product.service';

@Module({
  imports: [
    TaskModule,
    SettingsModule,
    TypeOrmModule.forFeature([
      Product,
      ProductDailyStat,
      ProductReviewSummary,
      DiagnosisReport,
      OptimizationPlan,
      ProductOperationLog,
      ProductWriteRequest,
      CompetitorSnapshot,
      ContentItem,
      AuditLog,
    ]),
  ],
  controllers: [ProductController, DiagnosisController],
  providers: [
    ProductService,
    DiagnosisService,
    OptimizationPlanService,
    ProductWriteService,
    MockPlatformWriteAdapter,
  ],
  exports: [ProductService, DiagnosisService, OptimizationPlanService, ProductWriteService],
})
export class ProductModule {}
