import { useState, useRef, useEffect } from 'react'

interface Message {
  id: number
  role: 'user' | 'assistant'
  content: string
  timestamp: string
  cards?: AnalysisCard[]
}

interface AnalysisCard {
  type: 'metric' | 'recommendation' | 'action'
  title: string
  value?: string
  change?: string
  positive?: boolean
  items?: string[]
  actionLabel?: string
}

const quickActions = [
  { label: '诊断今日 GMV 下降原因', icon: '📉' },
  { label: '生成 Top 5 商品报告', icon: '📊' },
  { label: '找出转化瓶颈', icon: '🔍' },
  { label: '建议调价方案', icon: '💰' },
  { label: '分析竞品动态', icon: '🎯' },
  { label: '起草闪购活动方案', icon: '⚡' },
]

const recommendations = [
  {
    id: 1,
    category: '定价',
    title: '将「无线耳机 Pro」降价 8%',
    impact: '预计本周 GMV +¥42,000',
    confidence: 91,
    reason: '竞品 SoundCore 同规格售价 ¥189，你方为 ¥205。历史数据显示价格对齐后，24 小时内可挽回 60–70% 流失转化。',
    status: 'pending',
  },
  {
    id: 2,
    category: '库存',
    title: '补货「便携充电宝 20000mAh」— 300 件',
    impact: '避免缺货损失约 ¥67,500',
    confidence: 96,
    reason: '按当前日销 42 件计算，库存将在 7.1 天后耗尽。采购周期约 5 天，建议今日下单。',
    status: 'approved',
  },
  {
    id: 3,
    category: '内容',
    title: '更新护肤套装商品主图',
    impact: '预计点击率 +15%',
    confidence: 78,
    reason: '同类 SKU A/B 测试显示：场景化图片相对白底图，在小红书可带来 12–18% 更高点击率。',
    status: 'pending',
  },
]

const initialMessages: Message[] = [
  {
    id: 1,
    role: 'assistant',
    content: '早上好，刘洁。我已完成各平台经营分析，以下是今日关键洞察：',
    timestamp: '09:00',
    cards: [
      { type: 'metric', title: 'GMV 较昨日', value: '¥198,400', change: '+12.3%', positive: true },
      { type: 'metric', title: '在售商品', value: '847', change: '+5 新品', positive: true },
      { type: 'metric', title: '待处理事项', value: '12', change: '3 项紧急', positive: false },
    ],
  },
  {
    id: 2,
    role: 'assistant',
    content: '我识别出 3 个高优先级机会，需你审批后才能执行：',
    timestamp: '09:00',
  },
]

export default function AIAssistant() {
  const [messages, setMessages] = useState<Message[]>(initialMessages)
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const bottomRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  const sendMessage = (text: string) => {
    if (!text.trim()) return
    const userMsg: Message = {
      id: Date.now(),
      role: 'user',
      content: text,
      timestamp: new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }),
    }
    setMessages(prev => [...prev, userMsg])
    setInput('')
    setLoading(true)

    setTimeout(() => {
      const reply: Message = {
        id: Date.now() + 1,
        role: 'assistant',
        content: `已分析你的请求：「${text}」。基于抖音、拼多多、小红书最新数据，我汇总了跨平台表现、竞争格局，以及 3 条可审批的行动建议。`,
        timestamp: new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }),
        cards: [
          { type: 'recommendation', title: '建议行动', items: ['对 Top 3 SKU 广告预算上调 20%', '暂停 CTR < 0.8% 的低效素材', '对商品标题进行 48 小时 A/B 测试'], actionLabel: '批准并执行' },
        ],
      }
      setMessages(prev => [...prev, reply])
      setLoading(false)
    }, 1500)
  }

  const handleApprove = (recId: number) => {
    const msg: Message = {
      id: Date.now(),
      role: 'assistant',
      content: `✓ 建议 #${recId} 已批准。我将自动执行，并在 24 小时内反馈结果。可在任务中心跟踪进度。`,
      timestamp: new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }),
    }
    setMessages(prev => [...prev, msg])
  }

  return (
    <div className="flex gap-4 h-[calc(100vh-120px)] max-w-[1400px]">
      {/* Chat panel */}
      <div className="flex flex-col flex-1 bg-white border border-[#e5e7eb] rounded-xl overflow-hidden">
        {/* Chat header */}
        <div className="flex items-center justify-between px-5 py-3 border-b border-[#e5e7eb]">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-[#7c3aed] to-[#2563eb] flex items-center justify-center">
              <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                <path d="M6 1l1.8 3.6L11.4 6 8.1 7.2 6 11 3.9 7.2.6 6 4.2 4.6 6 1z" fill="white"/>
              </svg>
            </div>
            <div>
              <div className="text-[13px] font-semibold text-[#0f1117]">AI 运营助手</div>
              <div className="text-[10px] text-[#22c55e]">● 运行中 — 正在监控全部平台</div>
            </div>
          </div>
          <button className="text-[11px] text-[#6b7280] hover:text-[#374151] px-3 py-1.5 rounded-md hover:bg-[#f4f5f7] transition-colors">
            清空历史
          </button>
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {messages.map(msg => (
            <div key={msg.id} className={`flex gap-3 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              {msg.role === 'assistant' && (
                <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-[#7c3aed] to-[#2563eb] flex items-center justify-center shrink-0 mt-0.5">
                  <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                    <path d="M5 1l1.5 2.5L9 4 7 6l.5 3L5 7.5 2.5 9 3 6 1 4l2.5-.5L5 1z" fill="white"/>
                  </svg>
                </div>
              )}
              <div className={`max-w-[80%] space-y-2`}>
                <div className={`px-4 py-3 rounded-xl text-[13px] leading-relaxed ${
                  msg.role === 'user'
                    ? 'bg-[#2563eb] text-white rounded-tr-sm'
                    : 'bg-[#f8f9fa] text-[#374151] rounded-tl-sm border border-[#e5e7eb]'
                }`}>
                  {msg.content}
                </div>

                {/* Metric cards inline */}
                {msg.cards && msg.cards.filter(c => c.type === 'metric').length > 0 && (
                  <div className="flex gap-2 flex-wrap">
                    {msg.cards.filter(c => c.type === 'metric').map((card, i) => (
                      <div key={i} className="bg-white border border-[#e5e7eb] rounded-lg px-3 py-2 min-w-[110px]">
                        <div className="text-[10px] text-[#9ca3af] mb-0.5">{card.title}</div>
                        <div className="text-[15px] font-bold text-[#0f1117] font-mono">{card.value}</div>
                        <div className={`text-[10px] font-medium ${card.positive ? 'text-[#22c55e]' : 'text-[#dc2626]'}`}>{card.change}</div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Recommendation card */}
                {msg.cards && msg.cards.filter(c => c.type === 'recommendation').map((card, i) => (
                  <div key={i} className="bg-white border border-[#e5e7eb] rounded-lg p-3">
                    <div className="text-[11px] font-semibold text-[#7c3aed] mb-2">{card.title}</div>
                    <ul className="space-y-1 mb-3">
                      {card.items?.map((item, j) => (
                        <li key={j} className="text-[12px] text-[#374151] flex items-start gap-1.5">
                          <span className="text-[#7c3aed] mt-0.5">→</span>{item}
                        </li>
                      ))}
                    </ul>
                    <button className="text-[11px] font-semibold px-3 py-1.5 bg-[#7c3aed] text-white rounded-md hover:bg-[#6d28d9] transition-colors">
                      {card.actionLabel}
                    </button>
                  </div>
                ))}

                <div className={`text-[10px] text-[#9ca3af] ${msg.role === 'user' ? 'text-right' : ''}`}>{msg.timestamp}</div>
              </div>
            </div>
          ))}

          {loading && (
            <div className="flex gap-3 justify-start">
              <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-[#7c3aed] to-[#2563eb] flex items-center justify-center shrink-0">
                <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                  <path d="M5 1l1.5 2.5L9 4 7 6l.5 3L5 7.5 2.5 9 3 6 1 4l2.5-.5L5 1z" fill="white"/>
                </svg>
              </div>
              <div className="bg-[#f8f9fa] border border-[#e5e7eb] rounded-xl rounded-tl-sm px-4 py-3 flex items-center gap-1">
                {[0, 1, 2].map(i => (
                  <span key={i} className="w-1.5 h-1.5 bg-[#9ca3af] rounded-full animate-bounce" style={{ animationDelay: `${i * 0.15}s` }}/>
                ))}
              </div>
            </div>
          )}
          <div ref={bottomRef}/>
        </div>

        {/* Quick actions */}
        <div className="px-5 py-2 border-t border-[#e5e7eb] flex gap-2 overflow-x-auto">
          {quickActions.map((qa, i) => (
            <button key={i} onClick={() => sendMessage(qa.label)}
              className="shrink-0 flex items-center gap-1.5 text-[11px] text-[#374151] bg-[#f8f9fa] hover:bg-[#f0f0f0] border border-[#e5e7eb] px-2.5 py-1.5 rounded-md transition-colors whitespace-nowrap">
              <span>{qa.icon}</span>{qa.label}
            </button>
          ))}
        </div>

        {/* Input */}
        <div className="px-4 py-3 border-t border-[#e5e7eb]">
          <div className="flex items-center gap-2 bg-[#f8f9fa] border border-[#e5e7eb] rounded-lg px-3 py-2 focus-within:border-[#2563eb] focus-within:ring-2 focus-within:ring-[#2563eb]/10 transition-all">
            <input
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && sendMessage(input)}
              placeholder="向 AI 助手提问，例如：最近销量下降原因？"
              className="flex-1 text-[13px] bg-transparent outline-none text-[#374151] placeholder:text-[#9ca3af]"
            />
            <button
              onClick={() => sendMessage(input)}
              disabled={!input.trim()}
              className="w-7 h-7 bg-[#2563eb] rounded-md flex items-center justify-center disabled:opacity-40 hover:bg-[#1d4ed8] transition-colors shrink-0"
            >
              <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                <path d="M10.5 6L1.5 1.5 4.5 6l-3 4.5L10.5 6z" fill="white"/>
              </svg>
            </button>
          </div>
        </div>
      </div>

      {/* Recommendations panel */}
      <div className="w-80 shrink-0 space-y-4 overflow-y-auto">
        <div className="bg-white border border-[#e5e7eb] rounded-xl p-4">
          <div className="flex items-center gap-2 mb-3">
            <div className="w-4 h-4 rounded bg-[#7c3aed] flex items-center justify-center">
              <svg width="8" height="8" viewBox="0 0 8 8" fill="none"><path d="M4 1l.9 1.8L7.5 3.5 5.9 5l.4 2.5L4 6.5 1.7 7.5 2.1 5 .5 3.5l2.6-.7L4 1z" fill="white"/></svg>
            </div>
            <h3 className="text-[13px] font-semibold text-[#0f1117]">AI 建议</h3>
          </div>
          <p className="text-[11px] text-[#9ca3af] mb-3">3 条待你审批的行动建议</p>

          <div className="space-y-3">
            {recommendations.map(rec => (
              <div key={rec.id} className={`p-3 rounded-lg border ${rec.status === 'approved' ? 'bg-[#f0fdf4] border-[#bbf7d0]' : 'bg-white border-[#e5e7eb]'}`}>
                <div className="flex items-start justify-between gap-2 mb-1.5">
                  <span className="text-[10px] font-semibold text-[#7c3aed] bg-[#f5f3ff] px-1.5 py-0.5 rounded">{rec.category}</span>
                  {rec.status === 'approved' && <span className="text-[10px] text-[#16a34a] font-medium">✓ 已批准</span>}
                </div>
                <h4 className="text-[12px] font-semibold text-[#0f1117] mb-1 leading-snug">{rec.title}</h4>
                <p className="text-[11px] text-[#16a34a] font-medium mb-1.5">{rec.impact}</p>
                <p className="text-[11px] text-[#6b7280] leading-relaxed mb-2">{rec.reason}</p>

                {/* Confidence bar */}
                <div className="flex items-center gap-2 mb-2.5">
                  <span className="text-[10px] text-[#9ca3af]">置信度</span>
                  <div className="flex-1 h-1 bg-[#e5e7eb] rounded-full overflow-hidden">
                    <div className="h-full bg-[#7c3aed] rounded-full" style={{ width: `${rec.confidence}%` }}/>
                  </div>
                  <span className="text-[10px] font-mono font-medium text-[#374151]">{rec.confidence}%</span>
                </div>

                {rec.status === 'pending' ? (
                  <div className="flex gap-2">
                    <button
                      onClick={() => handleApprove(rec.id)}
                      className="flex-1 text-[11px] font-semibold py-1.5 bg-[#2563eb] text-white rounded-md hover:bg-[#1d4ed8] transition-colors"
                    >
                      批准
                    </button>
                    <button className="flex-1 text-[11px] font-medium py-1.5 border border-[#e5e7eb] text-[#6b7280] rounded-md hover:bg-[#f8f9fa] transition-colors">
                      忽略
                    </button>
                  </div>
                ) : (
                  <div className="text-[11px] text-[#16a34a] flex items-center gap-1">
                    <svg width="12" height="12" viewBox="0 0 12 12" fill="none"><path d="M2 6l3 3 5-5" stroke="#16a34a" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg>
                    后台执行中
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* AI Analysis Card */}
        <div className="bg-gradient-to-br from-[#1e1b4b] to-[#312e81] rounded-xl p-4 text-white">
          <div className="text-[11px] font-semibold text-[#a5b4fc] mb-2 uppercase tracking-wider">本周分析</div>
          <h3 className="text-[14px] font-bold mb-3">运营健康分</h3>
          <div className="text-[42px] font-bold font-mono leading-none mb-1">84<span className="text-[20px] text-[#a5b4fc]">/100</span></div>
          <div className="text-[11px] text-[#a5b4fc] mb-4">↑ 较上周 +6 分</div>
          <div className="space-y-2">
            {[
              { label: '库存健康度', score: 92 },
              { label: '价格竞争力', score: 71 },
              { label: '内容质量', score: 85 },
              { label: '客户满意度', score: 88 },
            ].map(item => (
              <div key={item.label} className="flex items-center gap-2">
                <span className="text-[10px] text-[#c7d2fe] w-36 shrink-0">{item.label}</span>
                <div className="flex-1 h-1 bg-white/20 rounded-full overflow-hidden">
                  <div className="h-full bg-white rounded-full" style={{ width: `${item.score}%` }}/>
                </div>
                <span className="text-[10px] font-mono text-[#e0e7ff] w-6 text-right">{item.score}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
