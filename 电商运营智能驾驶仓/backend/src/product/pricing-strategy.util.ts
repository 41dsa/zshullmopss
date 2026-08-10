/** 调价策略：人工指定或竞品对齐（最低 / 中位），再经上下限钳制。 */

export type PricingStrategy =
  | 'manual'
  | 'align_competitor_min'
  | 'align_competitor_median';

export const PRICING_STRATEGIES: PricingStrategy[] = [
  'manual',
  'align_competitor_min',
  'align_competitor_median',
];

export interface PriceBounds {
  /** null 表示不限制下限 */
  floorCent: number | null;
  /** null 表示不限制上限 */
  ceilingCent: number | null;
}

export interface PricingResolveResult {
  priceCent: number;
  strategy: PricingStrategy;
  sourcePriceCent: number | null;
  clamped: boolean;
  floorCent: number | null;
  ceilingCent: number | null;
}

export function isPricingStrategy(value: string): value is PricingStrategy {
  return (PRICING_STRATEGIES as string[]).includes(value);
}

/** 解析拟调价：纯整数视为「分」；带小数视为「元」。 */
export function parseProposedPriceCent(raw: string): number {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new Error('拟调价不能为空');
  }
  if (/^\d+\.\d{1,2}$/.test(trimmed)) {
    const yuan = Number(trimmed);
    if (!Number.isFinite(yuan) || yuan < 0) {
      throw new Error('拟调价元金额无效');
    }
    return Math.round(yuan * 100);
  }
  if (/^\d+$/.test(trimmed)) {
    const cents = Number(trimmed);
    if (!Number.isSafeInteger(cents) || cents < 0) {
      throw new Error('拟调价分金额无效');
    }
    return cents;
  }
  throw new Error('拟调价须为整数分或最多两位小数的元');
}

export function clampPriceCent(
  priceCent: number,
  bounds: PriceBounds,
): { priceCent: number; clamped: boolean } {
  let next = priceCent;
  let clamped = false;
  if (bounds.floorCent != null && next < bounds.floorCent) {
    next = bounds.floorCent;
    clamped = true;
  }
  if (bounds.ceilingCent != null && next > bounds.ceilingCent) {
    next = bounds.ceilingCent;
    clamped = true;
  }
  return { priceCent: next, clamped };
}

export function resolveCompetitorAlignedCent(
  competitorPricesCent: number[],
  strategy: 'align_competitor_min' | 'align_competitor_median',
): number | null {
  const prices = competitorPricesCent
    .filter((value) => Number.isFinite(value) && value >= 0)
    .sort((a, b) => a - b);
  if (prices.length === 0) return null;
  if (strategy === 'align_competitor_min') {
    return prices[0]!;
  }
  const mid = Math.floor((prices.length - 1) / 2);
  if (prices.length % 2 === 1) {
    return prices[mid]!;
  }
  return Math.round((prices[mid]! + prices[mid + 1]!) / 2);
}

export function applyPricingStrategy(input: {
  strategy: PricingStrategy;
  proposedRaw?: string;
  competitorPricesCent: number[];
  bounds: PriceBounds;
}): PricingResolveResult {
  let sourcePriceCent: number | null = null;
  let rawCent: number;

  if (input.strategy === 'manual') {
    if (!input.proposedRaw?.trim()) {
      throw new Error('人工调价需提供 proposedValue');
    }
    rawCent = parseProposedPriceCent(input.proposedRaw);
    sourcePriceCent = rawCent;
  } else {
    const aligned = resolveCompetitorAlignedCent(
      input.competitorPricesCent,
      input.strategy,
    );
    if (aligned == null) {
      throw new Error('无可用竞品价格，无法对齐调价');
    }
    rawCent = aligned;
    sourcePriceCent = aligned;
  }

  const { priceCent, clamped } = clampPriceCent(rawCent, input.bounds);
  return {
    priceCent,
    strategy: input.strategy,
    sourcePriceCent,
    clamped,
    floorCent: input.bounds.floorCent,
    ceilingCent: input.bounds.ceilingCent,
  };
}
