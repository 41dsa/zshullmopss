import { useEffect, useMemo, useState } from 'react'
import {
  fetchMetricDefinitions,
  fetchOrdersData,
  fetchSalesData,
  fetchTrafficData,
  type MetricDefinitionView,
  type OrderDailyRow,
  type SalesDailyRow,
  type TrafficDailyRow,
} from '@/lib/api'
import { formatCentsToYuan, formatDateTime } from '@/lib/format'

type TabId = 'sales' | 'orders' | 'traffic' | 'metrics'

function defaultDateRange(): { startDate: string; endDate: string } {
  const end = new Date()
  const start = new Date()
  start.setUTCDate(end.getUTCDate() - 6)
  return {
    startDate: start.toISOString().slice(0, 10),
    endDate: end.toISOString().slice(0, 10),
  }
}

export default function DataCenter() {
  const initialRange = useMemo(() => defaultDateRange(), [])
  const [activeTab, setActiveTab] = useState<TabId>('sales')
  const [startDate, setStartDate] = useState(initialRange.startDate)
  const [endDate, setEndDate] = useState(initialRange.endDate)

  const [metrics, setMetrics] = useState<MetricDefinitionView[]>([])
  const [metricsLoading, setMetricsLoading] = useState(false)
  const [metricsError, setMetricsError] = useState('')

  const [salesRows, setSalesRows] = useState<SalesDailyRow[]>([])
  const [orderRows, setOrderRows] = useState<OrderDailyRow[]>([])
  const [trafficRows, setTrafficRows] = useState<TrafficDailyRow[]>([])
  const [dataUpdatedAt, setDataUpdatedAt] = useState<string | null>(null)
  const [dataLoading, setDataLoading] = useState(false)
  const [dataError, setDataError] = useState('')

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

  useEffect(() => {
    if (activeTab === 'metrics') return
    let cancelled = false
    async function loadDataTab() {
      setDataLoading(true)
      setDataError('')
      try {
        if (activeTab === 'sales') {
          const result = await fetchSalesData({ startDate, endDate })
          if (cancelled) return
          setSalesRows(result.list)
          setDataUpdatedAt(result.dataUpdatedAt)
        } else if (activeTab === 'orders') {
          const result = await fetchOrdersData({ startDate, endDate })
          if (cancelled) return
          setOrderRows(result.list)
          setDataUpdatedAt(result.dataUpdatedAt)
        } else {
          const result = await fetchTrafficData({ startDate, endDate })
          if (cancelled) return
          setTrafficRows(result.list)
          setDataUpdatedAt(result.dataUpdatedAt)
        }
      } catch (error) {
        if (!cancelled) {
          setDataError(error instanceof Error ? error.message : '加载数据失败')
        }
      } finally {
        if (!cancelled) setDataLoading(false)
      }
    }
    void loadDataTab()
    return () => {
      cancelled = true
    }
  }, [activeTab, startDate, endDate])

  return (
    <div className="space-y-4 max-w-[1400px]">
      <div className="bg-white border border-[#e5e7eb] rounded-xl p-5 flex items-center justify-between gap-4">
        <div>
          <h2 className="text-[14px] font-semibold text-[#0f1117]">数据中心</h2>
          <p className="text-[12px] text-[#6b7280] mt-1">首页、AI 分析与商品诊断共用同一数据源</p>
        </div>
        <div className="flex items-end gap-3">
          {activeTab !== 'metrics' ? (
            <div className="flex items-center gap-2">
              <label className="text-[11px] text-[#6b7280]">
                开始
                <input
                  type="date"
                  value={startDate}
                  onChange={(event) => setStartDate(event.target.value)}
                  className="ml-1 text-[12px] px-2 py-1.5 bg-[#f8f9fa] border border-[#e5e7eb] rounded-md"
                />
              </label>
              <label className="text-[11px] text-[#6b7280]">
                结束
                <input
                  type="date"
                  value={endDate}
                  onChange={(event) => setEndDate(event.target.value)}
                  className="ml-1 text-[12px] px-2 py-1.5 bg-[#f8f9fa] border border-[#e5e7eb] rounded-md"
                />
              </label>
            </div>
          ) : null}
          <div className="text-right min-w-[140px]">
            <div className="text-[11px] text-[#9ca3af]">数据更新时间</div>
            <div className="text-[13px] font-medium text-[#0f1117]">
              {activeTab === 'metrics'
                ? '—'
                : dataUpdatedAt
                  ? formatDateTime(dataUpdatedAt)
                  : '暂无数据'}
            </div>
          </div>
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

      {activeTab === 'sales' || activeTab === 'orders' || activeTab === 'traffic' ? (
        <div className="space-y-3">
          {dataError ? (
            <div className="text-[12px] text-[#dc2626] bg-[#fff1f2] border border-[#fecdd3] rounded-lg px-3 py-2">
              {dataError}
            </div>
          ) : null}
          <div className="bg-white border border-[#e5e7eb] rounded-xl overflow-hidden">
            {dataLoading ? (
              <div className="px-4 py-8 text-[12px] text-[#6b7280] text-center">加载中…</div>
            ) : activeTab === 'sales' ? (
              <table className="w-full">
                <thead>
                  <tr className="border-b border-[#e5e7eb] bg-[#fafafa]">
                    {['日期', 'GMV', '毛利', '销量'].map((header) => (
                      <th key={header} className="text-left text-[11px] font-semibold text-[#6b7280] px-4 py-3">
                        {header}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {salesRows.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-4 py-8 text-[12px] text-[#6b7280] text-center">
                        所选日期暂无销售数据，请先在设置中触发同步
                      </td>
                    </tr>
                  ) : (
                    salesRows.map((row) => (
                      <tr key={row.statDate} className="border-b border-[#f3f4f6]">
                        <td className="px-4 py-3 text-[12px] text-[#374151]">{row.statDate}</td>
                        <td className="px-4 py-3 text-[13px] font-mono font-medium text-[#0f1117]">
                          {formatCentsToYuan(row.gmvCent)}
                        </td>
                        <td className="px-4 py-3 text-[13px] font-mono text-[#374151]">
                          {formatCentsToYuan(row.grossProfitCent)}
                        </td>
                        <td className="px-4 py-3 text-[13px] font-mono text-[#374151]">{row.productSalesQty}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            ) : activeTab === 'orders' ? (
              <table className="w-full">
                <thead>
                  <tr className="border-b border-[#e5e7eb] bg-[#fafafa]">
                    {['日期', '订单数', '客单价'].map((header) => (
                      <th key={header} className="text-left text-[11px] font-semibold text-[#6b7280] px-4 py-3">
                        {header}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {orderRows.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="px-4 py-8 text-[12px] text-[#6b7280] text-center">
                        所选日期暂无订单数据，请先在设置中触发同步
                      </td>
                    </tr>
                  ) : (
                    orderRows.map((row) => (
                      <tr key={row.statDate} className="border-b border-[#f3f4f6]">
                        <td className="px-4 py-3 text-[12px] text-[#374151]">{row.statDate}</td>
                        <td className="px-4 py-3 text-[13px] font-mono text-[#374151]">{row.orderCount}</td>
                        <td className="px-4 py-3 text-[13px] font-mono text-[#374151]">
                          {row.avgOrderValueCent == null ? '—' : formatCentsToYuan(row.avgOrderValueCent)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            ) : (
              <table className="w-full">
                <thead>
                  <tr className="border-b border-[#e5e7eb] bg-[#fafafa]">
                    {['日期', 'PV', 'UV', '搜索流量', '点击量'].map((header) => (
                      <th key={header} className="text-left text-[11px] font-semibold text-[#6b7280] px-4 py-3">
                        {header}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {trafficRows.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-[12px] text-[#6b7280] text-center">
                        所选日期暂无流量数据，请先在设置中触发同步
                      </td>
                    </tr>
                  ) : (
                    trafficRows.map((row) => (
                      <tr key={row.statDate} className="border-b border-[#f3f4f6]">
                        <td className="px-4 py-3 text-[12px] text-[#374151]">{row.statDate}</td>
                        <td className="px-4 py-3 text-[13px] font-mono text-[#374151]">{row.pv.toLocaleString()}</td>
                        <td className="px-4 py-3 text-[13px] font-mono text-[#374151]">
                          {row.uv == null ? '—' : row.uv.toLocaleString()}
                        </td>
                        <td className="px-4 py-3 text-[13px] font-mono text-[#374151]">
                          {row.searchTraffic == null ? '—' : row.searchTraffic.toLocaleString()}
                        </td>
                        <td className="px-4 py-3 text-[13px] font-mono text-[#374151]">
                          {row.clickCount == null ? '—' : row.clickCount.toLocaleString()}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}
          </div>
        </div>
      ) : null}
    </div>
  )
}
