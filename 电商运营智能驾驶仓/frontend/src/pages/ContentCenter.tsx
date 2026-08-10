import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  fetchProducts,
  generateContent,
  type ContentItemView,
  type ContentTypeCode,
  type ProductListItemView,
} from '@/lib/api'
import { formatDateTime } from '@/lib/format'

type ContentTab = Extract<ContentTypeCode, 'title' | 'selling_point' | 'video_script'>

/** 与 Nest VIDEO_SCRIPT_SEGMENTS 对齐：按 variantNo 展示时间轴 */
const VIDEO_SEGMENT_META = [
  { timeRange: '0–3秒', label: '开场钩子' },
  { timeRange: '3–10秒', label: '卖点展示' },
  { timeRange: '10–15秒', label: '转化收口' },
] as const

const TABS: Array<{ id: ContentTab; label: string; hint: string; action: string }> = [
  {
    id: 'title',
    label: '标题',
    hint: '生成 3 条标题候选，支持复制；已保存并关联商品，不会自动发布。',
    action: '生成标题',
  },
  {
    id: 'selling_point',
    label: '卖点',
    hint: '生成核心卖点列表，支持单条或全部复制；已保存并关联商品，不会自动发布。',
    action: '生成卖点',
  },
  {
    id: 'video_script',
    label: '短视频脚本',
    hint: '生成 15 秒分镜（0–3 / 3–10 / 10–15），按时间轴展示，支持单段或整份复制。',
    action: '生成脚本',
  },
]

function segmentMeta(variantNo: number) {
  return VIDEO_SEGMENT_META[variantNo - 1] ?? {
    timeRange: `分镜 ${variantNo}`,
    label: '脚本',
  }
}

function formatVideoScriptCopy(items: ContentItemView[]): string {
  return items
    .map((item) => {
      const meta = segmentMeta(item.variantNo)
      return `【${meta.timeRange} · ${meta.label}】\n${item.contentText}`
    })
    .join('\n\n')
}

/**
 * 内容中心：标题 / 卖点 / 短视频脚本生成。
 * 选择商品 → 生成 → 复制；落库关联商品，不自动发布。
 */
export default function ContentCenter() {
  const [searchParams] = useSearchParams()
  const [activeTab, setActiveTab] = useState<ContentTab>('title')
  const [products, setProducts] = useState<ProductListItemView[]>([])
  const [productId, setProductId] = useState<number | null>(null)
  const [keyword, setKeyword] = useState('')
  const [loadingProducts, setLoadingProducts] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [itemsByType, setItemsByType] = useState<
    Partial<Record<ContentTab, ContentItemView[]>>
  >({})
  const [llmMode, setLlmMode] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [copyHint, setCopyHint] = useState('')

  const tabMeta = TABS.find((t) => t.id === activeTab) ?? TABS[0]
  const items = itemsByType[activeTab] ?? []

  const loadProducts = useCallback(async (kw?: string) => {
    setLoadingProducts(true)
    setError('')
    try {
      const result = await fetchProducts({
        keyword: kw?.trim() || undefined,
        page: 1,
        pageSize: 50,
        sortBy: 'salesAmount',
        order: 'desc',
      })
      setProducts(result.list)
      setProductId((prev) => {
        if (prev != null && result.list.some((p) => p.id === prev)) return prev
        const fromQuery = Number(searchParams.get('productId') || 0)
        if (fromQuery > 0 && result.list.some((p) => p.id === fromQuery)) {
          return fromQuery
        }
        return result.list[0]?.id ?? null
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载商品失败')
    } finally {
      setLoadingProducts(false)
    }
  }, [searchParams])

  useEffect(() => {
    void loadProducts()
  }, [loadProducts])

  const selected = products.find((p) => p.id === productId) ?? null

  const runGenerate = async () => {
    if (productId == null) {
      setError('请先选择商品')
      return
    }
    setGenerating(true)
    setError('')
    setCopyHint('')
    try {
      const diagnosisReportId = Number(searchParams.get('reportId') || 0)
      const result = await generateContent({
        productId,
        contentType: activeTab,
        ...(diagnosisReportId > 0 ? { diagnosisReportId } : {}),
      })
      setItemsByType((prev) => ({ ...prev, [activeTab]: result.items }))
      setLlmMode(result.llmMode)
    } catch (err) {
      setError(err instanceof Error ? err.message : `${tabMeta.action}失败`)
    } finally {
      setGenerating(false)
    }
  }

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopyHint(`已复制${label}`)
    } catch {
      setCopyHint('复制失败，请手动选择文本')
    }
  }

  const copyAll = async () => {
    if (items.length === 0) return
    if (activeTab === 'video_script') {
      await copyText(formatVideoScriptCopy(items), '整份脚本')
      return
    }
    const joined = items.map((item, index) => `${index + 1}. ${item.contentText}`).join('\n')
    await copyText(joined, activeTab === 'selling_point' ? '全部卖点' : '全部标题')
  }

  const itemBadge = (item: ContentItemView) => {
    if (activeTab === 'title') return `候选 ${item.variantNo}`
    if (activeTab === 'selling_point') return `卖点 ${item.variantNo}`
    const meta = segmentMeta(item.variantNo)
    return `${meta.timeRange} · ${meta.label}`
  }

  return (
    <div className="max-w-[960px] space-y-4">
      <div className="flex items-center gap-1 bg-white border border-[#e5e7eb] rounded-xl p-1">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => {
              setActiveTab(tab.id)
              setError('')
              setCopyHint('')
            }}
            className={`flex-1 py-2 rounded-lg text-[12px] font-medium transition-colors ${
              activeTab === tab.id
                ? 'bg-[#2563eb] text-white'
                : 'text-[#6b7280] hover:bg-[#f4f5f7]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="bg-white border border-[#e5e7eb] rounded-xl p-4 space-y-3">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <h2 className="text-[15px] font-semibold text-[#0f1117]">{tabMeta.label}生成</h2>
            <p className="text-[12px] text-[#6b7280] mt-0.5">{tabMeta.hint}</p>
          </div>
          {llmMode ? (
            <span className="text-[10px] text-[#9ca3af]">生成模式 · {llmMode}</span>
          ) : null}
        </div>

        <div className="flex flex-wrap gap-2 items-end">
          <div className="flex-1 min-w-[180px]">
            <label className="text-[11px] font-medium text-[#6b7280] block mb-1">搜索商品</label>
            <input
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void loadProducts(keyword)
              }}
              placeholder="商品名关键词"
              className="w-full text-[12px] px-3 py-2 border border-[#e5e7eb] rounded-md bg-[#f8f9fa] focus:outline-none focus:border-[#2563eb]"
            />
          </div>
          <button
            type="button"
            disabled={loadingProducts}
            onClick={() => void loadProducts(keyword)}
            className="text-[12px] px-3 py-2 rounded-md border border-[#e5e7eb] text-[#374151] hover:bg-[#f9fafb] disabled:opacity-50"
          >
            {loadingProducts ? '加载中…' : '搜索'}
          </button>
          <div className="flex-[2] min-w-[220px]">
            <label className="text-[11px] font-medium text-[#6b7280] block mb-1">选择商品</label>
            <select
              value={productId ?? ''}
              onChange={(e) => setProductId(Number(e.target.value) || null)}
              className="w-full text-[12px] px-3 py-2 border border-[#e5e7eb] rounded-md bg-[#f8f9fa] focus:outline-none focus:border-[#2563eb]"
            >
              {products.length === 0 ? <option value="">暂无商品</option> : null}
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.productName}
                  {p.categoryName ? ` · ${p.categoryName}` : ''}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            disabled={generating || productId == null}
            onClick={() => void runGenerate()}
            className="text-[12px] font-medium px-4 py-2 rounded-md bg-[#2563eb] text-white hover:bg-[#1d4ed8] disabled:opacity-50"
          >
            {generating ? '生成中…' : tabMeta.action}
          </button>
          {(activeTab === 'selling_point' || activeTab === 'video_script') && items.length > 0 ? (
            <button
              type="button"
              onClick={() => void copyAll()}
              className="text-[12px] px-3 py-2 rounded-md border border-[#e5e7eb] text-[#374151] hover:bg-[#f9fafb]"
            >
              {activeTab === 'video_script' ? '复制整份' : '复制全部'}
            </button>
          ) : null}
        </div>

        {selected ? (
          <div className="text-[11px] text-[#6b7280]">
            当前商品：<span className="text-[#374151] font-medium">{selected.productName}</span>
            <span className="text-[#9ca3af]"> · 编号 {selected.id}</span>
          </div>
        ) : null}

        {error ? <div className="text-[12px] text-[#dc2626]">{error}</div> : null}
        {copyHint ? <div className="text-[12px] text-[#059669]">{copyHint}</div> : null}
      </div>

      {activeTab === 'video_script' && items.length > 0 ? (
        <div className="bg-white border border-[#e5e7eb] rounded-xl p-4">
          <div className="text-[12px] font-semibold text-[#0f1117] mb-3">15 秒时间轴</div>
          <div className="relative pl-4 space-y-0">
            <div className="absolute left-[7px] top-2 bottom-2 w-px bg-[#dbeafe]" aria-hidden />
            {items.map((item) => {
              const meta = segmentMeta(item.variantNo)
              return (
                <div key={item.id} className="relative pb-4 last:pb-0">
                  <div className="absolute left-[-13px] top-1.5 w-2.5 h-2.5 rounded-full bg-[#2563eb] border-2 border-white shadow-sm" />
                  <div className="flex items-start justify-between gap-2 mb-1.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[11px] font-semibold text-[#2563eb] bg-[#eff6ff] px-2 py-0.5 rounded">
                        {meta.timeRange}
                      </span>
                      <span className="text-[12px] font-medium text-[#0f1117]">{meta.label}</span>
                      <span className="text-[10px] text-[#9ca3af]">已保存 · id {item.id}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        void copyText(
                          `【${meta.timeRange} · ${meta.label}】\n${item.contentText}`,
                          meta.label,
                        )
                      }
                      className="text-[11px] font-medium px-3 py-1.5 rounded-md border border-[#e5e7eb] text-[#374151] hover:bg-[#f8f9fa] shrink-0"
                    >
                      复制
                    </button>
                  </div>
                  <p className="text-[13px] text-[#0f1117] leading-relaxed whitespace-pre-wrap pl-1">
                    {item.contentText}
                  </p>
                  <div className="mt-1.5 text-[10px] text-[#9ca3af] pl-1">
                    {formatDateTime(item.createdAt)} · 来源 {item.source}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {items.length === 0 && !generating ? (
            <div className="bg-white border border-[#e5e7eb] rounded-xl p-10 text-center text-[13px] text-[#9ca3af]">
              选择商品后点击「{tabMeta.action}」
            </div>
          ) : null}

          {items.map((item) => (
            <div
              key={item.id}
              className="bg-white border border-[#e5e7eb] rounded-xl p-4 hover:border-[#bfdbfe] transition-colors"
            >
              <div className="flex items-center justify-between gap-2 mb-2">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-semibold text-[#2563eb] bg-[#eff6ff] px-2 py-0.5 rounded">
                    {itemBadge(item)}
                  </span>
                  <span className="text-[10px] text-[#9ca3af]">已保存 · id {item.id}</span>
                </div>
                <button
                  type="button"
                  onClick={() => void copyText(item.contentText, itemBadge(item))}
                  className="text-[11px] font-medium px-3 py-1.5 rounded-md border border-[#e5e7eb] text-[#374151] hover:bg-[#f8f9fa]"
                >
                  复制
                </button>
              </div>
              <p className="text-[13px] text-[#0f1117] leading-relaxed whitespace-pre-wrap">
                {item.contentText}
              </p>
              <div className="mt-2 text-[10px] text-[#9ca3af]">
                {formatDateTime(item.createdAt)} · 来源 {item.source}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
