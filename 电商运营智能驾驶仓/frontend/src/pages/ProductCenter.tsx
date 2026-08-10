import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { RadarChart, Radar, PolarGrid, PolarAngleAxis, ResponsiveContainer, Tooltip } from 'recharts'
import { fetchProductData, type ProductDataView } from '@/lib/api'
import { formatCentsToYuan, formatDateTime } from '@/lib/format'

const products = [
  { id: 'DY-2847', name: '无线耳机 Pro X1', category: '数码', price: 205, sales: 1240, gmv: 254200, aiScore: 62, status: 'warning', platform: '抖音' },
  { id: 'PDD-5521', name: '护肤套装焕亮系列', category: '美妆', price: 299, sales: 892, gmv: 266708, aiScore: 91, status: 'excellent', platform: '拼多多' },
  { id: 'XHS-3301', name: '便携充电宝 20000mAh', category: '数码', price: 159, sales: 2140, gmv: 340260, aiScore: 78, status: 'good', platform: '小红书' },
  { id: 'DY-4412', name: '智能保温杯 1L', category: '生活', price: 89, sales: 580, gmv: 51620, aiScore: 45, status: 'poor', platform: '抖音' },
  { id: 'PDD-6610', name: '竹制桌面收纳套装', category: '家居', price: 128, sales: 430, gmv: 55040, aiScore: 73, status: 'good', platform: '拼多多' },
  { id: 'XHS-7721', name: '维生素C精华 30ml', category: '美妆', price: 178, sales: 1680, gmv: 299040, aiScore: 88, status: 'excellent', platform: '小红书' },
]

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

const statusConfig: Record<string, { label: string; color: string; bg: string }> = {
  excellent: { label: '优秀', color: '#059669', bg: '#f0fdf4' },
  good: { label: '良好', color: '#2563eb', bg: '#eff6ff' },
  warning: { label: '待优化', color: '#f59e0b', bg: '#fffbeb' },
  poor: { label: '危险', color: '#dc2626', bg: '#fff1f2' },
}

function AIScoreBar({ score }: { score: number }) {
  const color = score >= 80 ? '#059669' : score >= 60 ? '#f59e0b' : '#dc2626'
  return (
    <div className="flex items-center gap-2">
      <div className="flex-1 h-1.5 bg-[#f3f4f6] rounded-full overflow-hidden">
        <div className="h-full rounded-full transition-all" style={{ width: `${score}%`, background: color }}/>
      </div>
      <span className="text-[12px] font-mono font-semibold w-6 text-right" style={{ color }}>{score}</span>
    </div>
  )
}

export default function ProductCenter() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const [selected, setSelected] = useState(products[0])
  const [search, setSearch] = useState('')
  const [lookupId, setLookupId] = useState('1')
  const [liveProduct, setLiveProduct] = useState<ProductDataView | null>(null)
  const [lookupLoading, setLookupLoading] = useState(false)
  const [lookupError, setLookupError] = useState('')
  const reportIdFromQuery = searchParams.get('reportId')

  const filtered = products.filter(p =>
    p.name.toLowerCase().includes(search.toLowerCase()) ||
    p.category.toLowerCase().includes(search.toLowerCase())
  )

  async function loadLiveProduct(productIdInput?: string) {
    const productId = Number(productIdInput ?? lookupId)
    if (!Number.isInteger(productId) || productId <= 0) {
      setLookupError('请输入有效的商品 ID（正整数）')
      setLiveProduct(null)
      return
    }
    setLookupId(String(productId))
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
    const productId = searchParams.get('productId')
    if (!productId) return
    void loadLiveProduct(productId)
    // 仅在路由带入商品 ID 时自动查询
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams])

  return (
    <div className="flex gap-4 max-w-[1400px]">
      {/* Product table */}
      <div className="flex-1 min-w-0 space-y-4">
        <div className="bg-white border border-[#e5e7eb] rounded-xl p-4 flex flex-wrap items-end gap-3">
          <div>
            <div className="text-[12px] font-semibold text-[#0f1117]">同步商品查询</div>
            <p className="text-[11px] text-[#6b7280] mt-0.5">
              按数据库商品 ID 拉取基础信息与近 7 日指标（与诊断 Tool 同源）
              {reportIdFromQuery ? ` · 来自诊断报告 #${reportIdFromQuery}` : ''}
            </p>
          </div>
          <label className="text-[11px] text-[#6b7280]">
            商品 ID
            <input
              value={lookupId}
              onChange={(event) => setLookupId(event.target.value)}
              className="ml-2 w-24 px-2 py-1.5 text-[12px] font-mono bg-white border border-[#e5e7eb] rounded-md focus:outline-none focus:ring-2 focus:ring-[#2563eb]/20 focus:border-[#2563eb]"
            />
          </label>
          <button
            type="button"
            onClick={() => void loadLiveProduct()}
            disabled={lookupLoading}
            className="px-3 py-1.5 text-[12px] font-medium bg-[#2563eb] text-white rounded-md hover:bg-[#1d4ed8] disabled:opacity-60"
          >
            {lookupLoading ? '查询中…' : '查询'}
          </button>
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
                <span>
                  更新于{' '}
                  {liveProduct.metricsSummary.dataUpdatedAt
                    ? formatDateTime(liveProduct.metricsSummary.dataUpdatedAt)
                    : '—'}
                </span>
              </div>
            </div>
          ) : null}
        </div>

        {/* Filters */}
        <div className="flex items-center gap-3">
          <div className="relative flex-1 max-w-xs">
            <svg className="absolute left-2.5 top-2.5 text-[#9ca3af]" width="12" height="12" viewBox="0 0 12 12" fill="none">
              <circle cx="5" cy="5" r="4" stroke="currentColor" strokeWidth="1.2"/>
              <path d="M8 8L11 11" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round"/>
            </svg>
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="搜索商品..."
              className="w-full pl-7 pr-3 py-2 text-[12px] bg-white border border-[#e5e7eb] rounded-md focus:outline-none focus:ring-2 focus:ring-[#2563eb]/20 focus:border-[#2563eb]"/>
          </div>
          <select className="text-[12px] px-3 py-2 bg-white border border-[#e5e7eb] rounded-md text-[#374151] focus:outline-none cursor-pointer">
            <option>全部平台</option>
            <option>抖音</option>
            <option>拼多多</option>
            <option>小红书</option>
          </select>
          <select className="text-[12px] px-3 py-2 bg-white border border-[#e5e7eb] rounded-md text-[#374151] focus:outline-none cursor-pointer">
            <option>全部状态</option>
            <option>优秀</option>
            <option>良好</option>
            <option>待优化</option>
          </select>
          <div className="ml-auto text-[12px] text-[#6b7280]">{filtered.length} 个商品</div>
        </div>

        {/* Table */}
        <div className="bg-white border border-[#e5e7eb] rounded-xl overflow-hidden">
          <table className="w-full">
            <thead>
              <tr className="border-b border-[#e5e7eb] bg-[#fafafa]">
                {['商品', '平台', '价格', '销量', 'GMV', 'AI 评分', '状态', ''].map(h => (
                  <th key={h} className="text-left text-[11px] font-semibold text-[#6b7280] px-4 py-3 whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.map(p => {
                const sc = statusConfig[p.status]
                return (
                  <tr
                    key={p.id}
                    onClick={() => setSelected(p)}
                    className={`border-b border-[#f3f4f6] cursor-pointer transition-colors hover:bg-[#f8f9fa] ${selected.id === p.id ? 'bg-[#eff6ff]' : ''}`}
                  >
                    <td className="px-4 py-3">
                      <div className="text-[13px] font-medium text-[#0f1117]">{p.name}</div>
                      <div className="text-[10px] text-[#9ca3af] font-mono">{p.id}</div>
                    </td>
                    <td className="px-4 py-3">
                      <span className="text-[11px] text-[#374151] bg-[#f4f5f7] px-2 py-0.5 rounded">{p.platform}</span>
                    </td>
                    <td className="px-4 py-3 text-[13px] font-mono text-[#374151]">¥{p.price}</td>
                    <td className="px-4 py-3 text-[13px] font-mono text-[#374151]">{p.sales.toLocaleString()}</td>
                    <td className="px-4 py-3 text-[13px] font-mono font-medium text-[#0f1117]">¥{p.gmv.toLocaleString()}</td>
                    <td className="px-4 py-3 w-28"><AIScoreBar score={p.aiScore}/></td>
                    <td className="px-4 py-3">
                      <span className="text-[11px] font-medium px-2 py-0.5 rounded-full" style={{ color: sc.color, background: sc.bg }}>
                        {sc.label}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <button
                        onClick={(event) => {
                          event.stopPropagation()
                          setSelected(p)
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

        {/* AI Suggestions */}
        <div className="bg-white border border-[#e5e7eb] rounded-xl p-5">
          <div className="flex items-center gap-2 mb-4">
            <div className="w-4 h-4 rounded bg-[#7c3aed]"/>
            <h2 className="text-[14px] font-semibold text-[#0f1117]">AI 优化建议</h2>
            <span className="ml-auto text-[11px] text-[#9ca3af]">每小时更新</span>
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
                <button className="shrink-0 text-[11px] text-[#2563eb] font-medium hover:underline whitespace-nowrap">应用 →</button>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Product detail sidebar */}
      <div className="w-72 shrink-0 space-y-4">
        <div className="bg-white border border-[#e5e7eb] rounded-xl p-4">
          <div className="mb-3">
            <div className="text-[10px] text-[#9ca3af] font-mono mb-1">{selected.id}</div>
            <h3 className="text-[13px] font-semibold text-[#0f1117] leading-snug">{selected.name}</h3>
            <div className="flex items-center gap-2 mt-1.5">
              <span className="text-[11px] text-[#374151] bg-[#f4f5f7] px-2 py-0.5 rounded">{selected.platform}</span>
              <span className="text-[11px] text-[#374151] bg-[#f4f5f7] px-2 py-0.5 rounded">{selected.category}</span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 mb-4">
            <div className="bg-[#f8f9fa] rounded-lg p-2.5">
              <div className="text-[10px] text-[#9ca3af]">价格</div>
              <div className="text-[16px] font-bold font-mono text-[#0f1117]">¥{selected.price}</div>
            </div>
            <div className="bg-[#f8f9fa] rounded-lg p-2.5">
              <div className="text-[10px] text-[#9ca3af]">近7日销量</div>
              <div className="text-[16px] font-bold font-mono text-[#0f1117]">{selected.sales.toLocaleString()}</div>
            </div>
          </div>

          {/* AI Score big */}
          <div className="text-center py-3 border border-[#e5e7eb] rounded-lg mb-4">
            <div className="text-[10px] text-[#9ca3af] mb-1">AI 表现评分</div>
            <div className="text-[36px] font-bold font-mono" style={{
              color: selected.aiScore >= 80 ? '#059669' : selected.aiScore >= 60 ? '#f59e0b' : '#dc2626'
            }}>{selected.aiScore}</div>
            <div className="text-[10px] text-[#9ca3af]">满分 100</div>
          </div>

          {/* Radar */}
          <div className="h-44">
            <ResponsiveContainer width="100%" height="100%">
              <RadarChart data={radarData} margin={{ top: 8, right: 8, bottom: 8, left: 8 }}>
                <PolarGrid stroke="#e5e7eb"/>
                <PolarAngleAxis dataKey="subject" tick={{ fontSize: 9, fill: '#9ca3af' }}/>
                <Radar name="评分" dataKey="A" stroke="#7c3aed" fill="#7c3aed" fillOpacity={0.2} strokeWidth={1.5}/>
                <Tooltip contentStyle={{ fontSize: 11, borderRadius: 6 }}/>
              </RadarChart>
            </ResponsiveContainer>
          </div>

          <button className="w-full mt-2 py-2 text-[12px] font-semibold bg-[#2563eb] text-white rounded-lg hover:bg-[#1d4ed8] transition-colors">
            运行 AI 诊断
          </button>
          <button
            onClick={() => navigate('/contents')}
            className="w-full mt-2 py-2 text-[12px] font-medium border border-[#e5e7eb] text-[#374151] rounded-lg hover:bg-[#f8f9fa] transition-colors"
          >
            去内容中心生成文案
          </button>
          <button
            onClick={() => navigate('/tasks')}
            className="w-full mt-2 py-2 text-[12px] font-medium border border-[#e5e7eb] text-[#374151] rounded-lg hover:bg-[#f8f9fa] transition-colors"
          >
            转为任务
          </button>
        </div>
      </div>
    </div>
  )
}
