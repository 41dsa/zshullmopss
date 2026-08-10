import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PLATFORM_ADAPTER } from './adapters/platform-adapter';
import { MockPlatformAdapter } from './adapters/mock.adapter';
import { OrderDailyStat } from './entities/order-daily-stat.entity';
import { PlatformConnection } from './entities/platform-connection.entity';
import { PlatformSyncJob } from './entities/platform-sync-job.entity';
import { ProductDailyStat } from './entities/product-daily-stat.entity';
import { Product } from './entities/product.entity';
import { SalesDailyStat } from './entities/sales-daily-stat.entity';
import { SiteNotification } from './entities/site-notification.entity';
import { TrafficDailyStat } from './entities/traffic-daily-stat.entity';
import { PlatformController } from './platform.controller';
import { PlatformService } from './platform.service';
import { PlatformSyncService } from './sync/platform-sync.service';
import { SyncWorkerService } from './sync/sync-worker.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      PlatformConnection,
      PlatformSyncJob,
      SalesDailyStat,
      OrderDailyStat,
      TrafficDailyStat,
      Product,
      ProductDailyStat,
      SiteNotification,
    ]),
  ],
  controllers: [PlatformController],
  providers: [
    PlatformService,
    PlatformSyncService,
    SyncWorkerService,
    MockPlatformAdapter,
    {
      provide: PLATFORM_ADAPTER,
      useExisting: MockPlatformAdapter,
    },
  ],
  exports: [PlatformService, PlatformSyncService, TypeOrmModule],
})
export class PlatformModule {}
