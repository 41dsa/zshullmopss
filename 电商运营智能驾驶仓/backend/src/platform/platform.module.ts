import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PlatformConnection } from './entities/platform-connection.entity';
import { PlatformController } from './platform.controller';
import { PlatformService } from './platform.service';

@Module({
  imports: [TypeOrmModule.forFeature([PlatformConnection])],
  controllers: [PlatformController],
  providers: [PlatformService],
  exports: [PlatformService, TypeOrmModule],
})
export class PlatformModule {}
