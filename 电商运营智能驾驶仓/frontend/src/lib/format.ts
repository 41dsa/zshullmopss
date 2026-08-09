/** 金额：接口「分」→ UI「元」 */
export function formatCentsToYuan(cents: number): string {
  const yuan = cents / 100
  return `¥${yuan.toLocaleString('zh-CN', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`
}

export function formatPercent(rate: number): string {
  return `${(rate * 100).toFixed(2)}%`
}

export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString('zh-CN')
}
