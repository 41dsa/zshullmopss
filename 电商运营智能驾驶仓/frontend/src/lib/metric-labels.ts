import { formatCentsToYuan } from '@/lib/format'

/**
 * 指标编码 → 中文业务名。
 * 展示禁止直接露出 conversionRate / gmvCent 等原始字段名。
 */
export const METRIC_LABELS: Record<string, string> = {
  gmvCent: '成交额（GMV）',
  gmv: '成交额（GMV）',
  GMV: '成交额（GMV）',
  salesAmountCent: '销售额',
  sales_amount_cent: '销售额',
  sales_rows: '销售日数据条数',
  orderCount: '订单量',
  order_count: '订单量',
  avgOrderValueCent: '客单价',
  aov: '客单价',
  uv: '访客数（UV）',
  pv: '浏览量（PV）',
  searchTraffic: '搜索流量',
  search_traffic: '搜索流量',
  clickCount: '点击量',
  click_rate: '点击率',
  clickRate: '点击率',
  conversion_rate: '转化率',
  conversionRate: '转化率',
  grossProfitCent: '毛利',
  productSalesQty: '销量',
  sales_qty: '销量',
  salesQty: '销量',
  metricsMissing: '指标缺失',
  metrics_missing: '指标缺失',
  trendFlag: '趋势',
  trend_flag: '趋势',
  aiScore: 'AI 评分',
  ai_score: 'AI 评分',
  priceCent: '价格',
  price_cent: '价格',
}

const CENT_METRICS = new Set([
  'gmvCent',
  'gmv',
  'GMV',
  'salesAmountCent',
  'avgOrderValueCent',
  'aov',
  'grossProfitCent',
  'priceCent',
  'price_cent',
])

export function metricLabel(metricName: string): string {
  const key = metricName.trim()
  if (!key) return '指标'
  if (METRIC_LABELS[key]) return METRIC_LABELS[key]
  if (/[\u4e00-\u9fff]/.test(key)) return key
  if (/^[a-z][a-zA-Z0-9_]*$/.test(key)) {
    const withoutCent = key.replace(/Cent$/i, '').replace(/_cent$/i, '')
    return withoutCent
      .replace(/_/g, ' ')
      .replace(/([a-z])([A-Z])/g, '$1 $2')
      .replace(/\b\w/g, (ch) => ch.toUpperCase())
  }
  return key
}

export function formatEvidenceValue(metricName: string, rawValue: unknown): string {
  const name = metricName.trim()
  const raw = String(rawValue ?? '').trim()
  if (!raw) return '—'

  const label = metricLabel(name)
  if (
    name === 'conversion_rate' ||
    name === 'conversionRate' ||
    label.includes('转化率') ||
    label.includes('点击率')
  ) {
    const num = Number(raw)
    if (Number.isFinite(num) && Math.abs(num) <= 1) {
      return `${(num * 100).toFixed(2)}%`
    }
    if (Number.isFinite(num) && raw.includes('%') === false && Math.abs(num) <= 100) {
      // 已是百分数数值时保留一位
      if (Math.abs(num) > 1) return `${num}%`
    }
  }

  if (
    CENT_METRICS.has(name) ||
    /Cent$/i.test(name) ||
    label.includes('客单价') ||
    label.includes('成交额') ||
    label.includes('GMV') ||
    label.includes('毛利') ||
    label.includes('销售额') ||
    label.includes('价格')
  ) {
    const num = Number(raw)
    if (Number.isFinite(num) && Number.isInteger(num) && Math.abs(num) >= 100) {
      return formatCentsToYuan(num)
    }
  }

  const num = Number(raw)
  if (Number.isFinite(num) && /^-?\d+(\.\d+)?$/.test(raw)) {
    return num.toLocaleString('zh-CN')
  }
  return raw
}

export function formatEvidenceChangeDesc(metricName: string, changeDesc: unknown): string {
  const desc = String(changeDesc ?? '').trim()
  if (!desc) return ''
  const name = metricName.trim()
  const label = metricLabel(name)
  const isMoney =
    CENT_METRICS.has(name) ||
    /Cent$/i.test(name) ||
    label.includes('客单价') ||
    label.includes('成交额') ||
    label.includes('GMV') ||
    label.includes('毛利') ||
    label.includes('销售额') ||
    label.includes('价格')
  if (!isMoney) return desc
  return desc.replace(/(\d{4,})/g, (match) => {
    const num = Number(match)
    if (!Number.isFinite(num) || !Number.isInteger(num)) return match
    return formatCentsToYuan(num)
  })
}
