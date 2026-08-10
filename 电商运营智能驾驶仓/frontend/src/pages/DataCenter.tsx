import { useEffect, useState } from 'react'
import { fetchMetricDefinitions, type MetricDefinitionView } from '@/lib/api'
import { formatCentsToYuan, formatDateTime, formatPercent } from '@/lib/format'

const salesRows = [
  { date: '2026-08-09', gmvCent: 19840000, orderCount: 490, grossProfitCent: 5952000, conversionRate: 0.0384 },
  { date: '2026-08-08', gmvCent: 24500000, orderCount: 610, grossProfitCent: 7350000, conversionRate: 0.0412 },
  { date: '2026-08-07', gmvCent: 21200000, orderCount: 520, grossProfitCent: 6360000, conversionRate: 0.0398 },
  { date: '2026-08-06', gmvCent: 18900000, orderCount: 460, grossProfitCent: 5670000, conversionRate: 0.0371 },
  { date: '2026-08-05', gmvCent: 15500000, orderCount: 395, grossProfitCent: 4650000, conversionRate: 0.0355 },
]

const trafficRows = [
  { date: '2026-08-09', uv: 12840, searchUv: 4320, clickRate: 0.086, payRate: 0.0384 },
  { date: '2026-08-08', uv: 15220, searchUv: 5180, clickRate: 0.091, payRate: 0.0412 },
  { date: '2026-08-07', uv: 14110, searchUv: 4760, clickRate: 0.088, payRate: 0.0398 },
]

const dataUpdatedAt = '2026-08-09T23:40:00+08:00'

type TabId = 'sales' | 'orders' | 'traffic' | 'metrics'

export default function DataCenter() {
  const [activeTab, setActiveTab] = useState<TabId>('sales')
  const [metrics, setMetrics] = useState<MetricDefinitionView[]>([])
  const [metricsLoading, setMetricsLoading] = useState(false)
  const [metricsError, setMetricsError] = useState('')

  const tabs: { id: TabId; label: string }[] = [
    { id: 'sales', label: '销售数据' },
    { id: 'orders', label: '订单数据' },
    { id: 'traffic', label: '流量数据' },
    { id: 'metrics', label: '指标口径' },
  ]

  useEffect(() => {
    if (activeTab !== 'metrics') return
    let cancelled = false
    async function loadMetrics() {
      setMetricsLoading(true)
      setMetricsError('')
      try {
        const result = await fetchMetricDefinitions()
        if (!cancelled) setMetrics(result.list)
      } catch (error) {
        if (!cancelled) {
          setMetricsError(error instanceof Error ? error.message : '加载指标口径失败')
        }
      } finally {
        if (!cancelled) setMetricsLoading(false)
      }
    }
    void loadMetrics()
    return () => {
      cancelled = true
    }
  }, [activeTab])

  return (
    <div className="space-y-4 max-w-[1400px]">
      <div className="bg-white border border-[#e5e7eb] rounded-xl p-5 flex items-center justify-between">
        <div>
          <h2 className="text-[14px] font-semibold text-[#0f1117]">数据中心</h2>
          <p className="text-[12px] text-[#6b7280] mt-1">首页、AI 分析与商品诊断共用同一数据源</p>
        </div>
        <div className="text-right">
          <div className="text-[11px] text-[#9ca3af]">数据更新时间</div>
          <div className="text-[13px] font-medium text-[#0f1117]">{formatDateTime(dataUpdatedAt)}</div>
        </div>
      </div>

      <div className="flex items-center gap-1 bg-white border border-[#e5e7eb] rounded-xl p-1">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`flex-1 py-2 rounded-lg text-[12px] font-medium transition-all ${
              activeTab === tab.id
                ? 'bg-[#2563eb] text-white shadow-sm'
                : 'text-[#6b7280] hover:text-[#374151] hover:bg-[#f4f5f7]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === 'metrics' ? (
        <div className="space-y-3">
          {metricsError ? (
            <div className="text-[12px] text-[#dc2626] bg-[#fff1f2] border border-[#fecdd3] rounded-lg px-3 py-2">
              {metricsError}
            </div>
          ) : null}
          <div className="bg-white border border-[#e5e7eb] rounded-xl overflow-hidden">
            {metricsLoading ? (
              <div className="px-4 py-8 text-[12px] text-[#6b7280] text-center">加载指标口径…</div>
            ) : (
              <table className="w-full">
                <thead>
                  <tr className="border-b border-[#e5e7eb] bg-[#fafafa]">
                    {['指标编码', '指标名称', '口径说明', '单位'].map((header) => (
                      <th key={header} className="text-left text-[11px] font-semibold text-[#6b7280] px-4 py-3">
                        {header}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {metrics.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-4 py-8 text-[12px] text-[#6b7280] text-center">
                        暂无指标口径，请确认已执行 database/seed.sql
                      </td>
                    </tr>
                  ) : (
                    metrics.map((metric) => (
                      <tr key={metric.metricCode} className="border-b border-[#f3f4f6]">
                        <td className="px-4 py-3 text-[12px] font-mono text-[#374151]">{metric.metricCode}</td>
                        <td className="px-4 py-3 text-[13px] font-medium text-[#0f1117]">{metric.metricName}</td>
                        <td className="px-4 py-3 text-[12px] text-[#6b7280]">{metric.definitionText}</td>
                        <td className="px-4 py-3 text-[12px] text-[#374151]">{metric.unit || '—'}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}
          </div>
        </div>
      ) : null}

      {activeTab === 'sales' || activeTab === 'orders' ? (
        <div className="bg-white border border-[#e5e7eb] rounded-xl overflow-hidden">
          <table className="w-full">
            <thead>
              <tr className="border-b border-[#e5e7eb] bg-[#fafafa]">
                {['日期', 'GMV', '订单数', '毛利', '转化率'].map((header) => (
                  <th key={header} className="text-left text-[11px] font-semibold text-[#6b7280] px-4 py-3">{header}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {salesRows.map((row) => (
                <tr key={row.date} className="border-b border-[#f3f4f6]">
                  <td className="px-4 py-3 text-[12px] text-[#374151]">{row.date}</td>
                  <td className="px-4 py-3 text-[13px] font-mono font-medium text-[#0f1117]">{formatCentsToYuan(row.gmvCent)}</td>
                  <td className="px-4 py-3 text-[13px] font-mono text-[#374151]">{row.orderCount}</td>
                  <td className="px-4 py-3 text-[13px] font-mono text-[#374151]">{formatCentsToYuan(row.grossProfitCent)}</td>
                  <td className="px-4 py-3 text-[13px] font-mono text-[#374151]">{formatPercent(row.conversionRate)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {activeTab === 'traffic' ? (
        <div className="bg-white border border-[#e5e7eb] rounded-xl overflow-hidden">
          <table className="w-full">
            <thead>
              <tr className="border-b border-[#e5e7eb] bg-[#fafafa]">
                {['日期', '访客 UV', '搜索 UV', '点击率', '支付转化率'].map((header) => (
                  <th key={header} className="text-left text-[11px] font-semibold text-[#6b7280] px-4 py-3">{header}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {trafficRows.map((row) => (
                <tr key={row.date} className="border-b border-[#f3f4f6]">
                  <td className="px-4 py-3 text-[12px] text-[#374151]">{row.date}</td>
                  <td className="px-4 py-3 text-[13px] font-mono text-[#374151]">{row.uv.toLocaleString()}</td>
                  <td className="px-4 py-3 text-[13px] font-mono text-[#374151]">{row.searchUv.toLocaleString()}</td>
                  <td className="px-4 py-3 text-[13px] font-mono text-[#374151]">{formatPercent(row.clickRate)}</td>
                  <td className="px-4 py-3 text-[13px] font-mono text-[#374151]">{formatPercent(row.payRate)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  )
}
