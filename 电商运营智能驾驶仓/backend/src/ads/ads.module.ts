import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PlatformConnection } from '../platform/entities/platform-connection.entity';
import { Product } from '../platform/entities/product.entity';
import { SettingsModule } from '../settings/settings.module';
import { AuditLog } from '../task/entities/audit-log.entity';
import { AdWriteService } from './ad-write.service';
import { MockAdWriteAdapter } from './adapters/mock-ad-write.adapter';
import { AdsController } from './ads.controller';
import { AdCampaign } from './entities/ad-campaign.entity';
import { AdWriteRequest } from './entities/ad-write-request.entity';

@Module({
  imports: [
    SettingsModule,
    TypeOrmModule.forFeature([
      AdCampaign,
      AdWriteRequest,
      PlatformConnection,
      Product,
      AuditLog,
    ]),
  ],
  controllers: [AdsController],
  providers: [AdWriteService, MockAdWriteAdapter],
  exports: [AdWriteService],
})
export class AdsModule {}
