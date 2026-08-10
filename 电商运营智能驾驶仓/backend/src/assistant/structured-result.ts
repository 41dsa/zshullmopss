/**
 * 助手结构化结论（对齐详细设计 AssistantStructuredResult / EvidenceItem）。
 *
 * 业务规则：
 * - 有结论展示时必须带 evidence（指标名 + 数值），否则不得以「已验证」结构化卡片落库；
 * - 校验失败时降级为纯文本（structuredResult=null），并由调用方写入审计。
 */

export interface EvidenceItem {
  /** 指标中文业务名（展示用，禁止直接暴露 gmvCent 等字段名） */
  metricName: string;
  /** 数值（统一字符串，便于展示） */
  value: string;
  /** 对比周期，如 7d / 2026-08-10 vs 2026-08-09 */
  comparePeriod: string;
  /** 变化描述 */
  changeDesc: string;
}

/** 技术字段名 → 中文业务名 */
const METRIC_LABELS: Record<string, string> = {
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
};

/** 将 metricName 规范为可读中文；已是中文则原样返回 */
export function toMetricLabel(metricName: string): string {
  const key = metricName.trim();
  if (!key) return key;
  if (METRIC_LABELS[key]) return METRIC_LABELS[key];
  // 含中文视为已是业务名
  if (/[\u4e00-\u9fff]/.test(key)) return key;
  return key;
}

/** 规范化诊断/助手 evidence：metricName 全量换成中文业务名 */
export function normalizeEvidenceList(
  raw: unknown,
): Array<Record<string, unknown>> {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => !!item && typeof item === 'object')
    .map((item) => ({
      ...item,
      metricName: toMetricLabel(String(item.metricName ?? '')),
    }));
}

export interface AssistantStructuredResult {
  /** 主要原因（按影响排序） */
  mainReasons: string[];
  /** 对 GMV 的影响描述 */
  gmvImpact: string;
  /** 归因解释（结论正文） */
  attribution: string;
  /** 可执行建议 */
  suggestions: string[];
  /** 数据依据；验收要求销售归因必须含此项 */
  evidence: EvidenceItem[];
  /** 是否可转任务（下一功能使用） */
  canCreateTask: boolean;
}

/** 结构校验结果状态 */
export type StructureStatus = 'ok' | 'degraded' | 'none';

export interface StructureValidationResult {
  status: StructureStatus;
  /** 仅 status=ok 时非空；degraded/none 时为 null，禁止前端当已验证卡片渲染 */
  structuredResult: AssistantStructuredResult | null;
  /** 降级原因（写入审计 / 可选拼进 content） */
  degradeReason: string | null;
}

/**
 * 校验并规范化 Agent 返回的 structuredResult。
 * - 缺 evidence 或 evidence 项无效 → degraded（返回 null，避免无依据结论冒充已验证）
 * - 完全空对象 → none
 */
export function validateStructuredResult(value: unknown): StructureValidationResult {
  if (value == null || typeof value !== 'object') {
    return { status: 'none', structuredResult: null, degradeReason: null };
  }

  const raw = value as Record<string, unknown>;
  const mainReasons = asStringList(raw.mainReasons);
  const suggestions = asStringList(raw.suggestions);
  const gmvImpact = String(raw.gmvImpact ?? '').trim();
  const attribution = String(raw.attribution ?? '').trim();
  const evidence = normalizeEvidence(raw.evidence);

  const hasText =
    mainReasons.length > 0 ||
    suggestions.length > 0 ||
    gmvImpact.length > 0 ||
    attribution.length > 0;

  if (!hasText && evidence.length === 0) {
    return { status: 'none', structuredResult: null, degradeReason: null };
  }

  // 关键规则：有结构化结论就必须有至少一条有效 evidence
  if (evidence.length === 0) {
    return {
      status: 'degraded',
      structuredResult: null,
      degradeReason: '缺少数据依据(evidence)，已降级为纯文本，禁止无依据结论冒充已验证',
    };
  }

  return {
    status: 'ok',
    structuredResult: {
      mainReasons,
      gmvImpact: gmvImpact || '暂无量化影响',
      attribution: attribution || '暂无归因说明',
      suggestions,
      evidence,
      canCreateTask: Boolean(raw.canCreateTask ?? suggestions.length > 0),
    },
    degradeReason: null,
  };
}

/** 将结构化字段拼成可读纯文本（降级展示用） */
export function structuredToPlainText(value: unknown): string {
  if (!value || typeof value !== 'object') return '';
  const raw = value as Record<string, unknown>;
  const parts = [
    String(raw.attribution ?? '').trim(),
    String(raw.gmvImpact ?? '').trim()
      ? `影响：${String(raw.gmvImpact).trim()}`
      : '',
    asStringList(raw.mainReasons).length > 0
      ? `主要原因：${asStringList(raw.mainReasons).join('；')}`
      : '',
    asStringList(raw.suggestions).length > 0
      ? `建议：${asStringList(raw.suggestions).join('；')}`
      : '',
  ].filter(Boolean);
  return parts.join('\n');
}

function normalizeEvidence(value: unknown): EvidenceItem[] {
  if (!Array.isArray(value)) return [];
  const items: EvidenceItem[] = [];
  for (const row of value) {
    if (!row || typeof row !== 'object') continue;
    const record = row as Record<string, unknown>;
    const metricName = String(record.metricName ?? '').trim();
    const rawValue = record.value;
    // metricName + value 为最低完备条件（对齐 EvidenceItem）
    if (!metricName || rawValue == null || String(rawValue).trim() === '') {
      continue;
    }
    items.push({
      metricName: toMetricLabel(metricName),
      value: String(rawValue),
      comparePeriod: String(record.comparePeriod ?? '').trim() || 'n/a',
      changeDesc: String(record.changeDesc ?? '').trim() || '',
    });
  }
  return items;
}

function asStringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => String(item).trim()).filter(Boolean);
}
