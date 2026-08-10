import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { MetricDefinition } from './entities/metric-definition.entity';

export interface MetricDefinitionView {
  metricCode: string;
  metricName: string;
  definitionText: string;
  unit: string | null;
  updatedAt: string;
}

/** 验收要求的核心指标编码（与 database/seed.sql 对齐） */
export const CORE_METRIC_CODES = [
  'gmv',
  'order_count',
  'gross_profit',
  'conversion_rate',
] as const;

@Injectable()
export class MetricsService {
  constructor(
    @InjectRepository(MetricDefinition)
    private readonly metricRepository: Repository<MetricDefinition>,
  ) {}

  async listDefinitions(): Promise<{ list: MetricDefinitionView[] }> {
    const rows = await this.metricRepository.find({
      order: { metricCode: 'ASC' },
    });
    return {
      list: rows.map((row) => ({
        metricCode: row.metricCode,
        metricName: row.metricName,
        definitionText: row.definitionText,
        unit: row.unit,
        updatedAt: row.updatedAt.toISOString(),
      })),
    };
  }
}
