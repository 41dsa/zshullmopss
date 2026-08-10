/** 金额：接口「分」→ UI「元」 */
export function formatCentsToYuan(cents: number): string {
  const yuan = cents / 100
  return `¥${yuan.toLocaleString('zh-CN', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`
}

export function formatPercent(rate: number): string {
  return `${(rate * 100).toFixed(2)}%`
}

/** 环比变化：0.184 → +18.4% */
export function formatChangeRate(rate: number | null): string {
  if (rate == null || Number.isNaN(rate)) {
    return '—'
  }
  const percent = rate * 100
  const sign = percent > 0 ? '+' : ''
  return `${sign}${percent.toFixed(1)}%`
}

export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString('zh-CN')
}
