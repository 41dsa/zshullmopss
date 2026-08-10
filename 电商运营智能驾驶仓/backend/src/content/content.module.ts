import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DiagnosisReport } from '../platform/entities/diagnosis-report.entity';
import { ProductOperationLog } from '../platform/entities/product-operation-log.entity';
import { Product } from '../platform/entities/product.entity';
import { AuditLog } from '../task/entities/audit-log.entity';
import { ContentController } from './content.controller';
import { ContentService } from './content.service';
import { ContentItem } from './entities/content-item.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      ContentItem,
      Product,
      DiagnosisReport,
      ProductOperationLog,
      AuditLog,
    ]),
  ],
  controllers: [ContentController],
  providers: [ContentService],
  exports: [ContentService],
})
export class ContentModule {}
