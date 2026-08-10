import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  fetchProductDetail,
  fetchProducts,
  type ProductDetailView,
  type ProductListItemView,
} from '@/lib/api'
import { formatCentsToYuan, formatDateTime } from '@/lib/format'

type SortBy = 'salesAmount' | 'salesQty' | 'aiScore'

function scoreStatus(score: number | null): { label: string; color: string; bg: string } {
  if (score == null) return { label: '未评分', color: '#6b7280', bg: '#f4f5f7' }
  if (score >= 80) return { label: '优秀', color: '#059669', bg: '#f0fdf4' }
  if (score >= 60) return { label: '良好', color: '#2563eb', bg: '#eff6ff' }
  if (score >= 40) return { label: '待优化', color: '#f59e0b', bg: '#fffbeb' }
  return { label: '危险', color: '#dc2626', bg: '#fff1f2' }
}

function trendLabel(flag: string | null): string {
  if (flag === 'up') return '↑'
  if (flag === 'down') return '↓'
  if (flag === 'flat') return '→'
  return '—'
}

function AIScoreBar({ score }: { score: number | null }) {
  if (score == null) {
    return <span className="text-[12px] text-[#9ca3af]">—</span>
  }
  const color = score >= 80 ? '#059669' : score >= 60 ? '#f59e0b' : '#dc2626'
  return (
    <div className="flex items-center gap-2">
      <div className="flex-1 h-1.5 bg-[#f3f4f6] rounded-full overflow-hidden">
        <div className="h-full rounded-full transition-all" style={{ width: `${Math.min(100, score)}%`, background: color }}/>
      </div>
      <span className="text-[12px] font-mono font-semibold w-6 text-right" style={{ color }}>{Math.round(score)}</span>
    </div>
  )
}

function EmptyBlock({ text }: { text: string }) {
  return <div className="text-[12px] text-[#9ca3af] py-3">{text}</div>
}

function ModuleCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="bg-white border border-[#e5e7eb] rounded-xl p-4">
      <h3 className="text-[13px] font-semibold text-[#0f1117] mb-3">{title}</h3>
      {children}
    </div>
  )
}

export default function ProductCenter() {
  const [searchParams] = useSearchParams()
  const [list, setList] = useState<ProductListItemView[]>([])
  const [total, setTotal] = useState(0)
  const [dataUpdatedAt, setDataUpdatedAt] = useState<string | null>(null)
  const [selected, setSelected] = useState<ProductListItemView | null>(null)
  const [keyword, setKeyword] = useState('')
  const [sortBy, setSortBy] = useState<SortBy>('salesAmount')
  const [order, setOrder] = useState<'asc' | 'desc'>('desc')
  const [listLoading, setListLoading] = useState(true)
  const [listError, setListError] = useState('')
  const [detail, setDetail] = useState<ProductDetailView | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [detailError, setDetailError] = useState('')
  const reportIdFromQuery = searchParams.get('reportId')

  const reloadList = useCallback(async () => {
    setListLoading(true)
    setListError('')
    try {
      const result = await fetchProducts({
        keyword: keyword.trim() || undefined,
        sortBy,
        order,
        page: 1,
        pageSize: 50,
      })
      setList(result.list)
      setTotal(result.total)
      setDataUpdatedAt(result.dataUpdatedAt)
      setSelected((prev) => {
        if (prev == null) return result.list[0] ?? null
        return result.list.find((item) => item.id === prev.id) ?? result.list[0] ?? null
      })
    } catch (error) {
      setListError(error instanceof Error ? error.message : '加载商品列表失败')
      setList([])
      setTotal(0)
    } finally {
      setListLoading(false)
    }
  }, [keyword, sortBy, order])

  useEffect(() => {
    void reloadList()
  }, [reloadList])

  const loadDetail = useCallback(async (productId: number) => {
    if (!Number.isInteger(productId) || productId <= 0) return
    setDetailLoading(true)
    setDetailError('')
    try {
      const result = await fetchProductDetail(productId)
      setDetail(result)
      setSelected(result.basicInfo)
    } catch (error) {
      setDetail(null)
      setDetailError(error instanceof Error ? error.message : '加载详情失败')
    } finally {
      setDetailLoading(false)
    }
  }, [])

  useEffect(() => {
    const productId = Number(searchParams.get('productId') || 0)
    if (productId > 0) {
      void loadDetail(productId)
      return
    }
    if (selected?.id) {
      void loadDetail(selected.id)
    }
    // 列表首次选中后加载详情；路由 productId 优先
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, selected?.id])

  const basic = detail?.basicInfo ?? selected
  const selectedStatus = scoreStatus(basic?.aiScore ?? null)

  return (
    <div className="space-y-4 max-w-[1400px]">
      <div className="bg-white border border-[#e5e7eb] rounded-xl p-4">
        <div className="text-[12px] font-semibold text-[#0f1117]">商品中心</div>
        <p className="text-[11px] text-[#6b7280] mt-0.5">
          列表排序 + 详情七大模块（基础 / 销售 / 流量 / 评价 / 诊断 / 方案 / 操作记录）
          {reportIdFromQuery ? ` · 来自诊断报告 #${reportIdFromQuery}` : ''}
          {dataUpdatedAt ? ` · 列表更新于 ${formatDateTime(dataUpdatedAt)}` : ''}
        </p>
      </div>

      <div className="flex items-center gap-3 flex-wrap">
        <div className="relative flex-1 max-w-xs min-w-[180px]">
          <svg className="absolute left-2.5 top-2.5 text-[#9ca3af]" width="12" height="12" viewBox="0 0 12 12" fill="none">
            <circle cx="5" cy="5" r="4" stroke="currentColor" strokeWidth="1.2"/>
            <path d="M8 8L11 11" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round"/>
          </svg>
          <input
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
            placeholder="搜索商品名称 / 编码 / 类目"
            className="w-full pl-7 pr-3 py-2 text-[12px] bg-white border border-[#e5e7eb] rounded-md focus:outline-none focus:ring-2 focus:ring-[#2563eb]/20 focus:border-[#2563eb]"
          />
        </div>
        <select
          value={sortBy}
          onChange={(event) => setSortBy(event.target.value as SortBy)}
          className="text-[12px] px-3 py-2 bg-white border border-[#e5e7eb] rounded-md text-[#374151] focus:outline-none cursor-pointer"
        >
          <option value="salesAmount">按销售额</option>
          <option value="salesQty">按销量</option>
          <option value="aiScore">按 AI 评分</option>
        </select>
        <select
          value={order}
          onChange={(event) => setOrder(event.target.value as 'asc' | 'desc')}
          className="text-[12px] px-3 py-2 bg-white border border-[#e5e7eb] rounded-md text-[#374151] focus:outline-none cursor-pointer"
        >
          <option value="desc">降序</option>
          <option value="asc">升序</option>
        </select>
        <div className="ml-auto text-[12px] text-[#6b7280]">
          {listLoading ? '加载中…' : `${total} 个商品`}
        </div>
      </div>

      {listError ? (
        <div className="text-[12px] text-[#dc2626] bg-[#fff1f2] border border-[#fecaca] rounded-lg px-3 py-2">{listError}</div>
      ) : null}

      <div className="bg-white border border-[#e5e7eb] rounded-xl overflow-hidden">
        <table className="w-full">
          <thead>
            <tr className="border-b border-[#e5e7eb] bg-[#fafafa]">
              {['商品', '价格', '销量', '销售额', '转化率', '趋势', 'AI 评分', '状态', ''].map((h) => (
                <th key={h} className="text-left text-[11px] font-semibold text-[#6b7280] px-4 py-3 whitespace-nowrap">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {!listLoading && list.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-4 py-8 text-center text-[12px] text-[#9ca3af]">暂无商品</td>
              </tr>
            ) : null}
            {list.map((product) => {
              const status = scoreStatus(product.aiScore)
              return (
                <tr
                  key={product.id}
                  onClick={() => setSelected(product)}
                  className={`border-b border-[#f3f4f6] cursor-pointer transition-colors hover:bg-[#f8f9fa] ${
                    selected?.id === product.id ? 'bg-[#eff6ff]' : ''
                  }`}
                >
                  <td className="px-4 py-3">
                    <div className="text-[13px] font-medium text-[#0f1117]">{product.productName}</div>
                    <div className="text-[10px] text-[#9ca3af] font-mono">
                      #{product.id} · {product.externalProductId}
                      {product.categoryName ? ` · ${product.categoryName}` : ''}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-[13px] font-mono text-[#374151]">
                    {product.price == null ? '—' : formatCentsToYuan(product.price)}
                  </td>
                  <td className="px-4 py-3 text-[13px] font-mono text-[#374151]">
                    {product.salesQty.toLocaleString()}
                  </td>
                  <td className="px-4 py-3 text-[13px] font-mono font-medium text-[#0f1117]">
                    {formatCentsToYuan(product.salesAmount)}
                  </td>
                  <td className="px-4 py-3 text-[12px] font-mono text-[#374151]">
                    {product.conversionRate == null
                      ? '—'
                      : `${(product.conversionRate * 100).toFixed(2)}%`}
                  </td>
                  <td className="px-4 py-3 text-[13px] text-[#374151]">{trendLabel(product.trendFlag)}</td>
                  <td className="px-4 py-3 w-28"><AIScoreBar score={product.aiScore}/></td>
                  <td className="px-4 py-3">
                    <span
                      className="text-[11px] font-medium px-2 py-0.5 rounded-full"
                      style={{ color: status.color, background: status.bg }}
                    >
                      {status.label}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      onClick={(event) => {
                        event.stopPropagation()
                        setSelected(product)
                        void loadDetail(product.id)
                      }}
                      className="text-[11px] text-[#2563eb] hover:underline"
                    >
                      分析 →
                    </button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {detailError ? (
        <div className="text-[12px] text-[#dc2626] bg-[#fff1f2] border border-[#fecaca] rounded-lg px-3 py-2">{detailError}</div>
      ) : null}
      {detailLoading ? (
        <div className="text-[12px] text-[#9ca3af] py-4 text-center">加载商品详情…</div>
      ) : null}

      {detail && basic ? (
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <h2 className="text-[14px] font-semibold text-[#0f1117]">商品详情</h2>
            <span className="text-[11px] text-[#9ca3af] font-mono">
              #{basic.id} · {basic.externalProductId}
            </span>
            <span
              className="text-[11px] font-medium px-2 py-0.5 rounded-full"
              style={{ color: selectedStatus.color, background: selectedStatus.bg }}
            >
              {selectedStatus.label}
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            <ModuleCard title="1. 基础信息">
              <div className="space-y-2 text-[12px] text-[#374151]">
                <div className="text-[13px] font-semibold text-[#0f1117]">{basic.productName}</div>
                <div className="flex justify-between"><span className="text-[#9ca3af]">类目</span><span>{basic.categoryName ?? '—'}</span></div>
                <div className="flex justify-between"><span className="text-[#9ca3af]">价格</span><span className="font-mono">{basic.price == null ? '—' : formatCentsToYuan(basic.price)}</span></div>
                <div className="flex justify-between"><span className="text-[#9ca3af]">状态</span><span>{basic.status}</span></div>
                <div className="pt-1"><AIScoreBar score={basic.aiScore}/></div>
              </div>
            </ModuleCard>

            <ModuleCard title="2. 销售表现">
              {detail.salesPerformance.metricsMissing ? (
                <EmptyBlock text="所选周期暂无销售指标" />
              ) : (
                <div className="space-y-2 text-[12px] text-[#374151]">
                  <div className="text-[11px] text-[#9ca3af]">
                    {detail.salesPerformance.rangeStart} ~ {detail.salesPerformance.rangeEnd}
                  </div>
                  <div className="flex justify-between"><span className="text-[#9ca3af]">销售额</span><span className="font-mono">{formatCentsToYuan(detail.salesPerformance.salesAmount)}</span></div>
                  <div className="flex justify-between"><span className="text-[#9ca3af]">销量</span><span className="font-mono">{detail.salesPerformance.salesQty.toLocaleString()}</span></div>
                  <div className="flex justify-between"><span className="text-[#9ca3af]">转化率</span><span className="font-mono">{detail.salesPerformance.conversionRate == null ? '—' : `${(detail.salesPerformance.conversionRate * 100).toFixed(2)}%`}</span></div>
                  <div className="flex justify-between"><span className="text-[#9ca3af]">趋势</span><span>{trendLabel(basic.trendFlag)}</span></div>
                  <div className="text-[11px] text-[#9ca3af]">日明细 {detail.salesPerformance.daily.length} 天</div>
                </div>
              )}
            </ModuleCard>

            <ModuleCard title="3. 流量分析">
              {detail.trafficAnalysis.metricsMissing ? (
                <EmptyBlock text="所选周期暂无流量指标" />
              ) : (
                <div className="space-y-2 text-[12px] text-[#374151]">
                  <div className="text-[11px] text-[#9ca3af]">
                    {detail.trafficAnalysis.rangeStart} ~ {detail.trafficAnalysis.rangeEnd}
                  </div>
                  <div className="flex justify-between"><span className="text-[#9ca3af]">搜索流量</span><span className="font-mono">{detail.trafficAnalysis.searchTraffic?.toLocaleString() ?? '—'}</span></div>
                  <div className="flex justify-between"><span className="text-[#9ca3af]">点击率均值</span><span className="font-mono">{detail.trafficAnalysis.clickRateAvg == null ? '—' : `${(detail.trafficAnalysis.clickRateAvg * 100).toFixed(2)}%`}</span></div>
                  <div className="text-[11px] text-[#9ca3af]">日明细 {detail.trafficAnalysis.daily.length} 天</div>
                </div>
              )}
            </ModuleCard>

            <ModuleCard title="4. 评价摘要">
              {detail.reviewSummary == null ? (
                <EmptyBlock text="暂无评价摘要" />
              ) : (
                <div className="space-y-2 text-[12px] text-[#374151]">
                  <div className="flex justify-between"><span className="text-[#9ca3af]">评分</span><span className="font-mono">{detail.reviewSummary.ratingAvg ?? '—'}</span></div>
                  <div className="flex justify-between"><span className="text-[#9ca3af]">评价数</span><span className="font-mono">{detail.reviewSummary.reviewCount ?? '—'}</span></div>
                  <p className="text-[#6b7280] leading-relaxed">{detail.reviewSummary.summaryText || '—'}</p>
                  <div className="text-[11px] text-[#9ca3af]">更新于 {formatDateTime(detail.reviewSummary.updatedAt)}</div>
                </div>
              )}
            </ModuleCard>

            <ModuleCard title="5. AI 诊断">
              {detail.latestDiagnosis == null ? (
                <EmptyBlock text="暂无诊断报告（可在后续「AI 商品诊断」生成）" />
              ) : (
                <div className="space-y-2 text-[12px] text-[#374151]">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-semibold text-[#dc2626] bg-[#fff1f2] px-1.5 py-0.5 rounded">
                      {detail.latestDiagnosis.priority}
                    </span>
                    <span className="text-[11px] text-[#9ca3af]">#{detail.latestDiagnosis.id}</span>
                  </div>
                  <div className="font-medium text-[#0f1117]">{detail.latestDiagnosis.problem}</div>
                  <div>
                    <div className="text-[11px] text-[#9ca3af] mb-1">原因</div>
                    <ul className="list-disc pl-4 space-y-0.5 text-[#6b7280]">
                      {detail.latestDiagnosis.reasons.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <div className="text-[11px] text-[#9ca3af] mb-1">建议</div>
                    <ul className="list-disc pl-4 space-y-0.5 text-[#6b7280]">
                      {detail.latestDiagnosis.suggestions.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="text-[11px] text-[#9ca3af]">
                    {formatDateTime(detail.latestDiagnosis.createdAt)}
                  </div>
                </div>
              )}
            </ModuleCard>

            <ModuleCard title="6. 优化方案">
              {detail.optimizationPlans.length === 0 ? (
                <EmptyBlock text="暂无优化方案" />
              ) : (
                <div className="space-y-2">
                  {detail.optimizationPlans.map((plan) => (
                    <div key={plan.id} className="border border-[#e5e7eb] rounded-lg p-3">
                      <div className="text-[12px] font-medium text-[#0f1117]">{plan.planTitle}</div>
                      <div className="text-[11px] text-[#9ca3af] mt-1">
                        关联诊断 #{plan.diagnosisReportId} · {formatDateTime(plan.createdAt)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </ModuleCard>

            <ModuleCard title="7. 操作记录">
              {detail.operationLogs.length === 0 ? (
                <EmptyBlock text="暂无操作记录" />
              ) : (
                <div className="space-y-2">
                  {detail.operationLogs.map((log) => (
                    <div key={log.id} className="flex items-start justify-between gap-3 text-[12px]">
                      <div>
                        <div className="font-medium text-[#374151]">{log.actionType}</div>
                        <div className="text-[#6b7280]">{log.actionDetail || '—'}</div>
                      </div>
                      <div className="text-[11px] text-[#9ca3af] shrink-0">{formatDateTime(log.createdAt)}</div>
                    </div>
                  ))}
                </div>
              )}
            </ModuleCard>
          </div>
        </div>
      ) : null}
    </div>
  )
}
