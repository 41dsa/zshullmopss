import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MetricDefinition } from './entities/metric-definition.entity';
import { MetricsController } from './metrics.controller';
import { MetricsService } from './metrics.service';

@Module({
  imports: [TypeOrmModule.forFeature([MetricDefinition])],
  controllers: [MetricsController],
  providers: [MetricsService],
  exports: [MetricsService, TypeOrmModule],
})
export class MetricsModule {}
