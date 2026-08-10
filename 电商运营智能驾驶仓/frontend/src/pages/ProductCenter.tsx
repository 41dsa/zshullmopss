import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { RadarChart, Radar, PolarGrid, PolarAngleAxis, ResponsiveContainer, Tooltip } from 'recharts'
import {
  fetchProductData,
  fetchProducts,
  type ProductDataView,
  type ProductListItemView,
} from '@/lib/api'
import { formatCentsToYuan, formatDateTime } from '@/lib/format'

const suggestions = [
  { product: '无线耳机 Pro X1', type: '定价', suggestion: '建议降至 ¥189 对齐竞品，预计转化率可恢复约 +22%。', priority: '高' },
  { product: '智能保温杯 1L', type: '内容', suggestion: '补充场景化主图。当前白底图点击率低于类目均值约 31%。', priority: '高' },
  { product: '便携充电宝 20000mAh', type: '库存', suggestion: '库存将在 7.1 天后耗尽，建议立即补货 300 件。', priority: '中' },
  { product: '竹制桌面收纳套装', type: 'SEO', suggestion: '标题增加「居家办公桌」等词，本月相关搜索量 +340%。', priority: '中' },
]

const radarData = [
  { subject: '定价', A: 62 },
  { subject: '内容', A: 78 },
  { subject: '流量', A: 55 },
  { subject: '评价', A: 90 },
  { subject: '库存', A: 72 },
  { subject: 'SEO', A: 48 },
]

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
        <div className="h-full rounded-full transition-all" style={{ width: `${score}%`, background: color }}/>
      </div>
      <span className="text-[12px] font-mono font-semibold w-6 text-right" style={{ color }}>{Math.round(score)}</span>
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
  const [liveProduct, setLiveProduct] = useState<ProductDataView | null>(null)
  const [lookupLoading, setLookupLoading] = useState(false)
  const [lookupError, setLookupError] = useState('')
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

  async function loadLiveProduct(productId: number) {
    if (!Number.isInteger(productId) || productId <= 0) {
      setLookupError('请选择有效商品')
      setLiveProduct(null)
      return
    }
    setLookupLoading(true)
    setLookupError('')
    try {
      const result = await fetchProductData(productId)
      setLiveProduct(result)
    } catch (error) {
      setLiveProduct(null)
      setLookupError(error instanceof Error ? error.message : '查询失败')
    } finally {
      setLookupLoading(false)
    }
  }

  useEffect(() => {
    const productId = Number(searchParams.get('productId') || 0)
    if (!productId) return
    void loadLiveProduct(productId)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams])

  const selectedStatus = scoreStatus(selected?.aiScore ?? null)

  return (
    <div className="flex gap-4 max-w-[1400px]">
      <div className="flex-1 min-w-0 space-y-4">
        <div className="bg-white border border-[#e5e7eb] rounded-xl p-4 flex flex-wrap items-end gap-3">
          <div>
            <div className="text-[12px] font-semibold text-[#0f1117]">商品列表</div>
            <p className="text-[11px] text-[#6b7280] mt-0.5">
              近 7 日销售额/销量/转化率聚合；支持排序与分析入口
              {reportIdFromQuery ? ` · 来自诊断报告 #${reportIdFromQuery}` : ''}
              {dataUpdatedAt ? ` · 更新于 ${formatDateTime(dataUpdatedAt)}` : ''}
            </p>
          </div>
          {lookupError ? <span className="text-[12px] text-[#dc2626]">{lookupError}</span> : null}
          {liveProduct ? (
            <div className="w-full text-[12px] text-[#374151] border-t border-[#f3f4f6] pt-3 mt-1">
              <div className="font-medium text-[#0f1117]">
                {liveProduct.productName}
                <span className="ml-2 font-mono text-[11px] text-[#9ca3af]">
                  #{liveProduct.id} · {liveProduct.externalProductId}
                </span>
              </div>
              <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[#6b7280]">
                <span>类目 {liveProduct.categoryName ?? '—'}</span>
                <span>
                  价格{' '}
                  {liveProduct.priceCent == null ? '—' : formatCentsToYuan(liveProduct.priceCent)}
                </span>
                <span>
                  近7日销量 {liveProduct.metricsSummary.metricsMissing ? '暂无指标' : liveProduct.metricsSummary.salesQty}
                </span>
                <span>
                  近7日销售额{' '}
                  {liveProduct.metricsSummary.metricsMissing
                    ? '—'
                    : formatCentsToYuan(liveProduct.metricsSummary.salesAmountCent)}
                </span>
              </div>
            </div>
          ) : null}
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
                          void loadLiveProduct(product.id)
                        }}
                        className="text-[11px] text-[#2563eb] hover:underline"
                      >
                        {lookupLoading && selected?.id === product.id ? '加载…' : '分析 →'}
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>

        <div className="bg-white border border-[#e5e7eb] rounded-xl p-5">
          <div className="flex items-center gap-2 mb-4">
            <div className="w-4 h-4 rounded bg-[#7c3aed]"/>
            <h2 className="text-[14px] font-semibold text-[#0f1117]">AI 优化建议</h2>
            <span className="ml-auto text-[11px] text-[#9ca3af]">示意数据，诊断功能后续接入</span>
          </div>
          <div className="space-y-2">
            {suggestions.map((s, i) => (
              <div key={i} className="flex items-start gap-3 p-3 rounded-lg border border-[#e5e7eb] hover:border-[#bfdbfe] transition-colors">
                <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded mt-0.5 shrink-0 ${s.priority === '高' ? 'bg-[#fee2e2] text-[#dc2626]' : 'bg-[#fef9c3] text-[#854d0e]'}`}>
                  {s.priority}
                </span>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-0.5">
                    <span className="text-[11px] font-semibold text-[#374151]">{s.product}</span>
                    <span className="text-[10px] text-[#9ca3af]">· {s.type}</span>
                  </div>
                  <p className="text-[12px] text-[#6b7280]">{s.suggestion}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="w-72 shrink-0 space-y-4">
        <div className="bg-white border border-[#e5e7eb] rounded-xl p-4">
          {selected ? (
            <>
              <div className="mb-3">
                <div className="text-[10px] text-[#9ca3af] font-mono mb-1">
                  #{selected.id} · {selected.externalProductId}
                </div>
                <h3 className="text-[13px] font-semibold text-[#0f1117] leading-snug">{selected.productName}</h3>
                <div className="mt-2 flex items-center gap-2">
                  <span
                    className="text-[11px] font-medium px-2 py-0.5 rounded-full"
                    style={{ color: selectedStatus.color, background: selectedStatus.bg }}
                  >
                    {selectedStatus.label}
                  </span>
                  <span className="text-[11px] text-[#6b7280]">{selected.categoryName ?? '—'}</span>
                </div>
              </div>
              <div className="space-y-2 text-[12px] text-[#374151]">
                <div className="flex justify-between"><span className="text-[#9ca3af]">价格</span><span className="font-mono">{selected.price == null ? '—' : formatCentsToYuan(selected.price)}</span></div>
                <div className="flex justify-between"><span className="text-[#9ca3af]">销量</span><span className="font-mono">{selected.salesQty.toLocaleString()}</span></div>
                <div className="flex justify-between"><span className="text-[#9ca3af]">销售额</span><span className="font-mono">{formatCentsToYuan(selected.salesAmount)}</span></div>
                <div className="flex justify-between"><span className="text-[#9ca3af]">转化率</span><span className="font-mono">{selected.conversionRate == null ? '—' : `${(selected.conversionRate * 100).toFixed(2)}%`}</span></div>
                <div className="flex justify-between"><span className="text-[#9ca3af]">趋势</span><span>{trendLabel(selected.trendFlag)}</span></div>
                <div className="pt-1"><AIScoreBar score={selected.aiScore}/></div>
              </div>
              <button
                type="button"
                onClick={() => void loadLiveProduct(selected.id)}
                className="mt-4 w-full text-[12px] font-medium text-white bg-[#2563eb] hover:bg-[#1d4ed8] rounded-md py-2"
              >
                分析详情
              </button>
            </>
          ) : (
            <div className="text-[12px] text-[#9ca3af] py-6 text-center">选择商品查看摘要</div>
          )}
        </div>

        <div className="bg-white border border-[#e5e7eb] rounded-xl p-4">
          <h3 className="text-[12px] font-semibold text-[#0f1117] mb-3">能力雷达（示意）</h3>
          <div className="h-48">
            <ResponsiveContainer width="100%" height="100%">
              <RadarChart data={radarData}>
                <PolarGrid stroke="#e5e7eb" />
                <PolarAngleAxis dataKey="subject" tick={{ fill: '#9ca3af', fontSize: 10 }} />
                <Tooltip />
                <Radar dataKey="A" stroke="#2563eb" fill="#2563eb" fillOpacity={0.25} />
              </RadarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  )
}
