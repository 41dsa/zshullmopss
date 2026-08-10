import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { OrderDailyStat } from '../platform/entities/order-daily-stat.entity';
import { PlatformConnection } from '../platform/entities/platform-connection.entity';
import { SalesDailyStat } from '../platform/entities/sales-daily-stat.entity';
import { DashboardController } from './dashboard.controller';
import { DashboardService } from './dashboard.service';

@Module({
  imports: [TypeOrmModule.forFeature([PlatformConnection, SalesDailyStat, OrderDailyStat])],
  controllers: [DashboardController],
  providers: [DashboardService],
})
export class DashboardModule {}
