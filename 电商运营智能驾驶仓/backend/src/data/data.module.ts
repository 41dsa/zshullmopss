import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CompetitorSnapshot } from '../platform/entities/competitor-snapshot.entity';
import { OrderDailyStat } from '../platform/entities/order-daily-stat.entity';
import { PlatformConnection } from '../platform/entities/platform-connection.entity';
import { ProductDailyStat } from '../platform/entities/product-daily-stat.entity';
import { ProductReviewSummary } from '../platform/entities/product-review-summary.entity';
import { Product } from '../platform/entities/product.entity';
import { SalesDailyStat } from '../platform/entities/sales-daily-stat.entity';
import { TrafficDailyStat } from '../platform/entities/traffic-daily-stat.entity';
import { DataController } from './data.controller';
import { DataService } from './data.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      PlatformConnection,
      SalesDailyStat,
      OrderDailyStat,
      TrafficDailyStat,
      Product,
      ProductDailyStat,
      ProductReviewSummary,
      CompetitorSnapshot,
    ]),
  ],
  controllers: [DataController],
  providers: [DataService],
  exports: [DataService],
})
export class DataModule {}
