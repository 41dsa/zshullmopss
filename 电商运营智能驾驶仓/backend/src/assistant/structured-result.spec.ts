import { describe, expect, it } from '@jest/globals';
import { validateStructuredResult } from './structured-result';

describe('validateStructuredResult', () => {
  it('accepts sales attribution with evidence', () => {
    const result = validateStructuredResult({
      mainReasons: ['流量下降'],
      gmvImpact: '近 7 日 GMV -8%',
      attribution: '搜索流量下滑导致成交承压',
      suggestions: ['复盘主推词'],
      evidence: [
        {
          metricName: 'gmvCent',
          value: '1280000',
          comparePeriod: '7d',
          changeDesc: '区间合计',
        },
      ],
      canCreateTask: true,
    });
    expect(result.status).toBe('ok');
    expect(result.structuredResult?.evidence).toHaveLength(1);
    expect(result.structuredResult?.evidence?.[0]?.metricName).toBe('成交额（GMV）');
    expect(result.structuredResult?.suggestions).toEqual(['复盘主推词']);
  });

  it('degrades when evidence missing', () => {
    const result = validateStructuredResult({
      mainReasons: ['猜测原因'],
      attribution: '无依据结论',
      suggestions: ['随便做点什么'],
      evidence: [],
    });
    expect(result.status).toBe('degraded');
    expect(result.structuredResult).toBeNull();
    expect(result.degradeReason).toContain('evidence');
  });

  it('rejects evidence items without metricName or value', () => {
    const result = validateStructuredResult({
      attribution: '有空 evidence',
      evidence: [{ metricName: '', value: '1' }, { metricName: 'gmv', value: '' }],
    });
    expect(result.status).toBe('degraded');
    expect(result.structuredResult).toBeNull();
  });

  it('returns none for empty payload', () => {
    expect(validateStructuredResult(null).status).toBe('none');
    expect(validateStructuredResult({}).status).toBe('none');
  });
});
