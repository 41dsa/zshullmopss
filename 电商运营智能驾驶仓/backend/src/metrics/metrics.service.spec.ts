import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { Repository } from 'typeorm';
import { MetricDefinition } from './entities/metric-definition.entity';
import { CORE_METRIC_CODES, MetricsService } from './metrics.service';

describe('MetricsService', () => {
  const metricRepository = {
    find: jest.fn<(...args: unknown[]) => Promise<MetricDefinition[]>>(),
  };

  let service: MetricsService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new MetricsService(metricRepository as unknown as Repository<MetricDefinition>);
  });

  it('returns seeded core metric definitions with readable text', async () => {
    const now = new Date('2026-08-10T01:00:00.000Z');
    metricRepository.find.mockResolvedValue(
      CORE_METRIC_CODES.map(
        (code, index) =>
          ({
            id: String(index + 1),
            metricCode: code,
            metricName: code,
            definitionText: `${code} 口径说明`,
            unit: code === 'conversion_rate' ? '%' : '元',
            updatedAt: now,
          }) as MetricDefinition,
      ),
    );

    const result = await service.listDefinitions();
    const codes = result.list.map((item) => item.metricCode);
    for (const code of CORE_METRIC_CODES) {
      expect(codes).toContain(code);
    }
    expect(result.list.every((item) => item.definitionText.trim().length > 0)).toBe(true);
    expect(result.list[0].updatedAt).toBe(now.toISOString());
  });
});
