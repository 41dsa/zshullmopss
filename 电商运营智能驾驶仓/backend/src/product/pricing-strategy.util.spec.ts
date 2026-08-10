import { describe, expect, it } from '@jest/globals';
import {
  applyPricingStrategy,
  clampPriceCent,
  parseProposedPriceCent,
  resolveCompetitorAlignedCent,
} from './pricing-strategy.util';

describe('pricing-strategy.util', () => {
  it('parses yuan with decimals and integer cents', () => {
    expect(parseProposedPriceCent('99.90')).toBe(9990);
    expect(parseProposedPriceCent('100')).toBe(100);
  });

  it('clamps to floor and ceiling', () => {
    expect(clampPriceCent(50, { floorCent: 100, ceilingCent: 500 })).toEqual({
      priceCent: 100,
      clamped: true,
    });
    expect(clampPriceCent(800, { floorCent: 100, ceilingCent: 500 })).toEqual({
      priceCent: 500,
      clamped: true,
    });
  });

  it('aligns competitor min and median', () => {
    expect(resolveCompetitorAlignedCent([300, 100, 200], 'align_competitor_min')).toBe(
      100,
    );
    expect(
      resolveCompetitorAlignedCent([100, 200, 300, 400], 'align_competitor_median'),
    ).toBe(250);
  });

  it('applies manual strategy with clamp metadata', () => {
    const result = applyPricingStrategy({
      strategy: 'manual',
      proposedRaw: '9.50',
      competitorPricesCent: [],
      bounds: { floorCent: 1000, ceilingCent: 50000 },
    });
    expect(result.priceCent).toBe(1000);
    expect(result.clamped).toBe(true);
    expect(result.sourcePriceCent).toBe(950);
  });
});
