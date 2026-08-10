import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DiagnosisReport } from '../platform/entities/diagnosis-report.entity';
import { OptimizationPlan } from '../platform/entities/optimization-plan.entity';
import { ProductDailyStat } from '../platform/entities/product-daily-stat.entity';
import { ProductOperationLog } from '../platform/entities/product-operation-log.entity';
import { ProductReviewSummary } from '../platform/entities/product-review-summary.entity';
import { Product } from '../platform/entities/product.entity';
import { AuditLog } from '../task/entities/audit-log.entity';
import { TaskModule } from '../task/task.module';
import { DiagnosisController } from './diagnosis.controller';
import { DiagnosisService } from './diagnosis.service';
import { OptimizationPlanService } from './optimization-plan.service';
import { ProductController } from './product.controller';
import { ProductService } from './product.service';

@Module({
  imports: [
    TaskModule,
    TypeOrmModule.forFeature([
      Product,
      ProductDailyStat,
      ProductReviewSummary,
      DiagnosisReport,
      OptimizationPlan,
      ProductOperationLog,
      AuditLog,
    ]),
  ],
  controllers: [ProductController, DiagnosisController],
  providers: [ProductService, DiagnosisService, OptimizationPlanService],
  exports: [ProductService, DiagnosisService, OptimizationPlanService],
})
export class ProductModule {}
