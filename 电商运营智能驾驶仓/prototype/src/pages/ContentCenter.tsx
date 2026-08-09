import { useState } from 'react'

type ContentType = 'titles' | 'descriptions' | 'marketing' | 'scripts'

interface ContentItem {
  id: number
  product: string
  type: ContentType
  content: string
  score: number
  status: 'draft' | 'approved' | 'published'
  platform: string
}

const contentItems: ContentItem[] = [
  {
    id: 1,
    product: '无线耳机 Pro X1',
    type: 'titles',
    content: '🎵 无线蓝牙耳机 Pro X1 | 主动降噪 60h 超长续航 | 高清音质 | 防水防汗 | 适合运动商务',
    score: 92,
    status: 'approved',
    platform: '抖音',
  },
  {
    id: 2,
    product: '护肤套装焕亮系列',
    type: 'descriptions',
    content: '用焕亮套装重构你的护肤流程。临床配方含 15% 维生素 C、透明质酸与烟酰胺，三步同步改善色沉、缺水与肤质不均。皮肤科测试，无残忍实验。14 天可见效果，否则全额退款。',
    score: 88,
    status: 'published',
    platform: '小红书',
  },
  {
    id: 3,
    product: '便携充电宝 20000mAh',
    type: 'marketing',
    content: '⚡ 永不断电！20000mAh 超大容量，为你的 MacBook 充 3 次，iPhone 充 5 次。口袋里装下一个「移动电站」。限时特惠 ¥159，今天下单送 Type-C 数据线！',
    score: 79,
    status: 'draft',
    platform: '拼多多',
  },
  {
    id: 4,
    product: '智能保温杯 1L',
    type: 'scripts',
    content: '[开场 - 0s]「你知道大多数人每天喝水不到推荐量的 60% 吗？」 [痛点 - 5s] 展示手机提醒被忽视的场景 [方案 - 15s] 智能水杯实时追踪，震动提醒，APP 同步健康数据 [行动号召 - 45s]「点击购物车，今日下单立减 30 元」 [收尾 - 55s] 评论区留言你的喝水目标',
    score: 71,
    status: 'draft',
    platform: '抖音',
  },
]

const tabs: { id: ContentType; label: string; count: number }[] = [
  { id: 'titles', label: '商品标题', count: 24 },
  { id: 'descriptions', label: '详情文案', count: 18 },
  { id: 'marketing', label: '营销文案', count: 31 },
  { id: 'scripts', label: '短视频脚本', count: 9 },
]

const statusConfig: Record<string, { label: string; color: string; bg: string }> = {
  draft: { label: '草稿', color: '#6b7280', bg: '#f4f5f7' },
  approved: { label: '已审核', color: '#2563eb', bg: '#eff6ff' },
  published: { label: '已发布', color: '#059669', bg: '#f0fdf4' },
}

const generatePrompts = [
  '为抖音生成 5 条 A/B 测试标题',
  '按品牌语气写商品详情',
  '创作 60 秒短视频脚本',
  '适配小红书人群的文案本地化',
  '生成节日促销文案',
]

export default function ContentCenter() {
  const [activeTab, setActiveTab] = useState<ContentType>('titles')
  const [generating, setGenerating] = useState(false)
  const [generated, setGenerated] = useState(false)

  const filtered = contentItems.filter(c => c.type === activeTab)

  const handleGenerate = () => {
    setGenerating(true)
    setTimeout(() => {
      setGenerating(false)
      setGenerated(true)
    }, 2000)
  }

  return (
    <div className="flex gap-4 max-w-[1400px]">
      {/* Left: content list */}
      <div className="flex-1 min-w-0 space-y-4">
        {/* Tabs */}
        <div className="flex items-center gap-1 bg-white border border-[#e5e7eb] rounded-xl p-1">
          {tabs.map(tab => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex-1 flex items-center justify-center gap-2 py-2 rounded-lg text-[12px] font-medium transition-all ${
                activeTab === tab.id
                  ? 'bg-[#2563eb] text-white shadow-sm'
                  : 'text-[#6b7280] hover:text-[#374151] hover:bg-[#f4f5f7]'
              }`}
            >
              {tab.label}
              <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-semibold ${activeTab === tab.id ? 'bg-white/20' : 'bg-[#e5e7eb]'}`}>
                {tab.count}
              </span>
            </button>
          ))}
        </div>

        {/* Content cards */}
        <div className="space-y-3">
          {filtered.map(item => {
            const sc = statusConfig[item.status]
            return (
              <div key={item.id} className="bg-white border border-[#e5e7eb] rounded-xl p-5 hover:border-[#bfdbfe] transition-colors">
                <div className="flex items-start justify-between gap-4 mb-3">
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-[11px] text-[#374151] bg-[#f4f5f7] px-2 py-0.5 rounded">{item.platform}</span>
                      <span className="text-[11px] font-medium px-2 py-0.5 rounded-full" style={{ color: sc.color, background: sc.bg }}>{sc.label}</span>
                    </div>
                    <h3 className="text-[13px] font-semibold text-[#0f1117]">{item.product}</h3>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <div className="flex items-center gap-1.5">
                      <svg width="12" height="12" viewBox="0 0 12 12" fill="none"><path d="M6 1l.9 1.8L9.5 3.5 7.9 5l.4 2.5L6 6.5 3.7 7.5 4.1 5 2.5 3.5l2.6-.7L6 1z" fill="#f59e0b"/></svg>
                      <span className="text-[12px] font-semibold font-mono text-[#374151]">{item.score}</span>
                    </div>
                  </div>
                </div>

                <div className="bg-[#f8f9fa] rounded-lg p-3 mb-3">
                  <p className="text-[12px] text-[#374151] leading-relaxed">{item.content}</p>
                </div>

                <div className="flex items-center gap-2">
                  <button className="text-[11px] font-medium px-3 py-1.5 bg-[#2563eb] text-white rounded-md hover:bg-[#1d4ed8] transition-colors">
                    {item.status === 'draft' ? '审核并发布' : '编辑'}
                  </button>
                  <button className="text-[11px] font-medium px-3 py-1.5 border border-[#e5e7eb] text-[#6b7280] rounded-md hover:bg-[#f8f9fa] transition-colors">
                    重新生成
                  </button>
                  <button className="text-[11px] font-medium px-3 py-1.5 border border-[#e5e7eb] text-[#6b7280] rounded-md hover:bg-[#f8f9fa] transition-colors">
                    A/B 变体
                  </button>
                  <div className="ml-auto text-[10px] text-[#9ca3af]">AI 评分：基于 CTR 预测模型的内容质量</div>
                </div>
              </div>
            )
          })}

          {filtered.length === 0 && (
            <div className="bg-white border border-[#e5e7eb] rounded-xl p-12 text-center">
              <div className="text-[#9ca3af] text-[13px]">该分类下暂无内容。</div>
              <button onClick={handleGenerate} className="mt-3 text-[12px] font-medium text-[#2563eb] hover:underline">立即生成 →</button>
            </div>
          )}
        </div>
      </div>

      {/* Right: AI Generator panel */}
      <div className="w-72 shrink-0 space-y-4">
        {/* Generator */}
        <div className="bg-white border border-[#e5e7eb] rounded-xl p-4">
          <div className="flex items-center gap-2 mb-4">
            <div className="w-4 h-4 rounded bg-gradient-to-br from-[#7c3aed] to-[#2563eb]"/>
            <h3 className="text-[13px] font-semibold text-[#0f1117]">AI 内容生成</h3>
          </div>

          <div className="space-y-3">
            <div>
              <label className="text-[11px] font-medium text-[#6b7280] block mb-1.5">内容类型</label>
              <select className="w-full text-[12px] px-3 py-2 bg-[#f8f9fa] border border-[#e5e7eb] rounded-md text-[#374151] focus:outline-none cursor-pointer">
                <option>商品标题</option>
                <option>商品详情</option>
                <option>营销文案</option>
                <option>短视频脚本</option>
              </select>
            </div>

            <div>
              <label className="text-[11px] font-medium text-[#6b7280] block mb-1.5">目标平台</label>
              <div className="flex gap-2">
                {['抖音', '拼多多', '小红书'].map(p => (
                  <button key={p} className="flex-1 text-[11px] py-1.5 rounded-md border border-[#e5e7eb] hover:border-[#2563eb] hover:text-[#2563eb] transition-colors text-[#6b7280]">{p}</button>
                ))}
              </div>
            </div>

            <div>
              <label className="text-[11px] font-medium text-[#6b7280] block mb-1.5">关键词</label>
              <textarea
                className="w-full text-[12px] px-3 py-2 bg-[#f8f9fa] border border-[#e5e7eb] rounded-md text-[#374151] resize-none focus:outline-none focus:border-[#2563eb] transition-colors"
                rows={2}
                placeholder="例如：降噪、60小时续航..."
              />
            </div>

            <div>
              <label className="text-[11px] font-medium text-[#6b7280] block mb-1.5">语气风格</label>
              <select className="w-full text-[12px] px-3 py-2 bg-[#f8f9fa] border border-[#e5e7eb] rounded-md text-[#374151] focus:outline-none cursor-pointer">
                <option>专业正式</option>
                <option>轻松活泼</option>
                <option>紧迫促销</option>
                <option>生活方式 / 向往感</option>
              </select>
            </div>

            <button
              onClick={handleGenerate}
              disabled={generating}
              className="w-full py-2.5 bg-gradient-to-r from-[#7c3aed] to-[#2563eb] text-white text-[12px] font-semibold rounded-lg hover:opacity-90 transition-opacity disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {generating ? (
                <>
                  <span className="w-3 h-3 border-2 border-white/30 border-t-white rounded-full animate-spin"/>
                  生成中...
                </>
              ) : (
                <>
                  <svg width="12" height="12" viewBox="0 0 12 12" fill="none"><path d="M6 1l.9 1.8L9.5 3.5 7.9 5l.4 2.5L6 6.5 3.7 7.5 4.1 5 2.5 3.5l2.6-.7L6 1z" fill="white"/></svg>
                  AI 生成
                </>
              )}
            </button>
          </div>

          {generated && (
            <div className="mt-3 p-3 bg-[#f0fdf4] border border-[#bbf7d0] rounded-lg">
              <div className="text-[11px] font-semibold text-[#16a34a] mb-1.5">✓ 生成成功</div>
              <p className="text-[11px] text-[#374151]">已生成 3 个内容变体待审核。AI 置信度：87%</p>
            </div>
          )}
        </div>

        {/* Quick prompts */}
        <div className="bg-white border border-[#e5e7eb] rounded-xl p-4">
          <h3 className="text-[13px] font-semibold text-[#0f1117] mb-3">快捷提示词</h3>
          <div className="space-y-1.5">
            {generatePrompts.map((prompt, i) => (
              <button key={i} className="w-full text-left text-[12px] text-[#374151] px-3 py-2 rounded-md hover:bg-[#f4f5f7] transition-colors border border-transparent hover:border-[#e5e7eb]">
                {prompt}
              </button>
            ))}
          </div>
        </div>

        {/* Content stats */}
        <div className="bg-white border border-[#e5e7eb] rounded-xl p-4">
          <h3 className="text-[13px] font-semibold text-[#0f1117] mb-3">内容统计</h3>
          <div className="space-y-2.5">
            {[
              { label: '内容总量', value: '82', sub: '本周 +12' },
              { label: '审核通过率', value: '74%', sub: '已通过 61' },
              { label: '平均 AI 分', value: '83', sub: '较上周 +4' },
              { label: '已发布', value: '48', sub: '覆盖 3 个平台' },
            ].map(s => (
              <div key={s.label} className="flex items-center justify-between">
                <div>
                  <div className="text-[11px] text-[#6b7280]">{s.label}</div>
                  <div className="text-[10px] text-[#9ca3af]">{s.sub}</div>
                </div>
                <div className="text-[16px] font-bold font-mono text-[#0f1117]">{s.value}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
