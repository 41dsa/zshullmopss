import { useState, useRef, useEffect } from 'react'
import {
  createAssistantSession,
  type AssistantSceneCode,
} from '@/lib/api'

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

const SCENE_ENTRIES: Array<{
  sceneCode: Exclude<AssistantSceneCode, 'free_text'>
  label: string
  question: string
}> = [
  {
    sceneCode: 'analyze_sales',
    label: '分析销售',
    question: '请分析近期销售变化原因，并给出可执行建议。',
  },
  {
    sceneCode: 'analyze_product',
    label: '分析商品',
    question: '请分析当前重点商品表现与问题，并给出优化方向。',
  },
  {
    sceneCode: 'daily_report',
    label: '生成日报',
    question: '请生成今日经营日报，突出关键指标与异常。',
  },
  {
    sceneCode: 'optimize_product',
    label: '优化商品',
    question: '请给出商品优化建议，并拆成可执行步骤。',
  },
  {
    sceneCode: 'analyze_competitor',
    label: '分析竞品',
    question: '请分析竞品动态与应对建议。',
  },
]

const recommendations = [
  {
    id: 1,
    category: '定价',
    title: '将「无线耳机 Pro」降价 8%',
    impact: '预计本周 GMV +¥42,000',
    confidence: 91,
    reason:
      '竞品 SoundCore 同规格售价 ¥189，你方为 ¥205。历史数据显示价格对齐后，24 小时内可挽回 60–70% 流失转化。',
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
    reason:
      '同类 SKU A/B 测试显示：场景化图片相对白底图，在小红书可带来 12–18% 更高点击率。',
    status: 'pending',
  },
]

function nowTime(): string {
  return new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
}

export default function AIAssistant() {
  const [messages, setMessages] = useState<Message[]>([
    {
      id: 1,
      role: 'assistant',
      content: '选择下方场景快捷入口，将创建带场景意图的会话；也可直接输入问题（完整对话编排下一阶段接入）。',
      timestamp: nowTime(),
    },
  ])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [sessionId, setSessionId] = useState<number | null>(null)
  const [activeScene, setActiveScene] = useState<AssistantSceneCode | null>(null)
  const [sceneError, setSceneError] = useState('')
  const [sceneLoading, setSceneLoading] = useState(false)
  const bottomRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  const startScene = async (entry: (typeof SCENE_ENTRIES)[number]) => {
    setSceneLoading(true)
    setSceneError('')
    try {
      const result = await createAssistantSession({
        sceneCode: entry.sceneCode,
        question: entry.question,
      })
      setSessionId(result.sessionId)
      setActiveScene(result.sceneCode)
      setMessages((prev) => [
        ...prev,
        {
          id: Date.now(),
          role: 'user',
          content: entry.question,
          timestamp: nowTime(),
        },
        {
          id: Date.now() + 1,
          role: 'assistant',
          content: `已创建会话编号 ${result.sessionId}，场景「${entry.label}」。首问已带入会话意图；完整问答与结构化结论将在「自然语言提问与会话」中接入。`,
          timestamp: nowTime(),
        },
      ])
      setInput('')
    } catch (error) {
      setSceneError(error instanceof Error ? error.message : '创建会话失败')
    } finally {
      setSceneLoading(false)
    }
  }

  const sendMessage = (text: string) => {
    if (!text.trim()) return
    const userMsg: Message = {
      id: Date.now(),
      role: 'user',
      content: text,
      timestamp: nowTime(),
    }
    setMessages((prev) => [...prev, userMsg])
    setInput('')
    setLoading(true)

    setTimeout(() => {
      const reply: Message = {
        id: Date.now() + 1,
        role: 'assistant',
        content: sessionId
          ? `当前会话编号 ${sessionId}${activeScene ? ` · 场景 ${activeScene}` : ''}。已收到：「${text}」。结构化编排下一阶段接入后将基于真实数据回复。`
          : `已收到：「${text}」。可先点场景快捷入口创建带 sceneCode 的会话。`,
        timestamp: nowTime(),
      }
      setMessages((prev) => [...prev, reply])
      setLoading(false)
    }, 800)
  }

  const handleApprove = (recId: number) => {
    const msg: Message = {
      id: Date.now(),
      role: 'assistant',
      content: `建议 #${recId} 已批准。可在任务中心跟踪进度。`,
      timestamp: nowTime(),
    }
    setMessages((prev) => [...prev, msg])
  }

  const sceneLabel =
    SCENE_ENTRIES.find((item) => item.sceneCode === activeScene)?.label ?? activeScene

  return (
    <div className="flex gap-4 h-[calc(100vh-120px)] max-w-[1400px]">
      <div className="flex flex-col flex-1 bg-white border border-[#e5e7eb] rounded-xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3 border-b border-[#e5e7eb]">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-[#2563eb] to-[#1d4ed8] flex items-center justify-center">
              <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                <path d="M6 1l1.8 3.6L11.4 6 8.1 7.2 6 11 3.9 7.2.6 6 4.2 4.6 6 1z" fill="white" />
              </svg>
            </div>
            <div>
              <div className="text-[13px] font-semibold text-[#0f1117]">AI 运营助手</div>
              <div className="text-[10px] text-[#6b7280]">
                {sessionId
                  ? `会话编号 ${sessionId}${sceneLabel ? ` · ${sceneLabel}` : ''}`
                  : '尚未创建会话 · 点击下方场景入口开始'}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setMessages([
                {
                  id: Date.now(),
                  role: 'assistant',
                  content: '已清空本地对话。场景会话仍保留在服务端；可再次点击入口新建。',
                  timestamp: nowTime(),
                },
              ])
              setSessionId(null)
              setActiveScene(null)
              setSceneError('')
            }}
            className="text-[11px] text-[#6b7280] hover:text-[#374151] px-3 py-1.5 rounded-md hover:bg-[#f4f5f7] transition-colors"
          >
            清空本地对话
          </button>
        </div>

        <div className="px-5 py-3 border-b border-[#e5e7eb] bg-[#fafafa]">
          <div className="text-[11px] text-[#9ca3af] mb-2">场景快捷入口</div>
          <div className="flex flex-wrap gap-2">
            {SCENE_ENTRIES.map((entry) => {
              const isActive = activeScene === entry.sceneCode
              return (
                <button
                  key={entry.sceneCode}
                  type="button"
                  disabled={sceneLoading}
                  onClick={() => void startScene(entry)}
                  className={`text-[12px] px-3 py-1.5 rounded-md border transition-colors disabled:opacity-50 ${
                    isActive
                      ? 'border-[#bfdbfe] bg-[#eff6ff] text-[#1d4ed8] font-medium'
                      : 'border-[#e5e7eb] bg-white text-[#374151] hover:bg-[#f9fafb]'
                  }`}
                >
                  {entry.label}
                </button>
              )
            })}
          </div>
          {sceneLoading ? (
            <div className="text-[11px] text-[#6b7280] mt-2">正在创建会话…</div>
          ) : null}
          {sceneError ? (
            <div className="text-[11px] text-[#dc2626] mt-2">{sceneError}</div>
          ) : null}
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex gap-3 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              {msg.role === 'assistant' && (
                <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-[#2563eb] to-[#1d4ed8] flex items-center justify-center shrink-0 mt-0.5">
                  <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                    <path
                      d="M5 1l1.5 2.5L9 4 7 6l.5 3L5 7.5 2.5 9 3 6 1 4l2.5-.5L5 1z"
                      fill="white"
                    />
                  </svg>
                </div>
              )}
              <div className="max-w-[80%] space-y-2">
                <div
                  className={`px-4 py-3 rounded-xl text-[13px] leading-relaxed ${
                    msg.role === 'user'
                      ? 'bg-[#2563eb] text-white rounded-tr-sm'
                      : 'bg-[#f8f9fa] text-[#374151] rounded-tl-sm border border-[#e5e7eb]'
                  }`}
                >
                  {msg.content}
                </div>
                {msg.cards && msg.cards.filter((c) => c.type === 'metric').length > 0 && (
                  <div className="flex gap-2 flex-wrap">
                    {msg.cards
                      .filter((c) => c.type === 'metric')
                      .map((card, i) => (
                        <div
                          key={i}
                          className="bg-white border border-[#e5e7eb] rounded-lg px-3 py-2 min-w-[110px]"
                        >
                          <div className="text-[10px] text-[#9ca3af] mb-0.5">{card.title}</div>
                          <div className="text-[15px] font-bold text-[#0f1117] font-mono">
                            {card.value}
                          </div>
                          <div
                            className={`text-[10px] font-medium ${
                              card.positive ? 'text-[#22c55e]' : 'text-[#dc2626]'
                            }`}
                          >
                            {card.change}
                          </div>
                        </div>
                      ))}
                  </div>
                )}
                <div
                  className={`text-[10px] text-[#9ca3af] ${msg.role === 'user' ? 'text-right' : ''}`}
                >
                  {msg.timestamp}
                </div>
              </div>
            </div>
          ))}

          {loading && (
            <div className="flex gap-3 justify-start">
              <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-[#2563eb] to-[#1d4ed8] flex items-center justify-center shrink-0">
                <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                  <path
                    d="M5 1l1.5 2.5L9 4 7 6l.5 3L5 7.5 2.5 9 3 6 1 4l2.5-.5L5 1z"
                    fill="white"
                  />
                </svg>
              </div>
              <div className="bg-[#f8f9fa] border border-[#e5e7eb] rounded-xl rounded-tl-sm px-4 py-3 flex items-center gap-1">
                {[0, 1, 2].map((i) => (
                  <span
                    key={i}
                    className="w-1.5 h-1.5 bg-[#9ca3af] rounded-full animate-bounce"
                    style={{ animationDelay: `${i * 0.15}s` }}
                  />
                ))}
              </div>
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        <div className="px-4 py-3 border-t border-[#e5e7eb]">
          <div className="flex items-center gap-2 bg-[#f8f9fa] border border-[#e5e7eb] rounded-lg px-3 py-2 focus-within:border-[#2563eb] focus-within:ring-2 focus-within:ring-[#2563eb]/10 transition-all">
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && sendMessage(input)}
              placeholder="向 AI 助手提问，或先点上方场景入口"
              className="flex-1 text-[13px] bg-transparent outline-none text-[#374151] placeholder:text-[#9ca3af]"
            />
            <button
              type="button"
              onClick={() => sendMessage(input)}
              disabled={!input.trim()}
              className="w-7 h-7 bg-[#2563eb] rounded-md flex items-center justify-center disabled:opacity-40 hover:bg-[#1d4ed8] transition-colors shrink-0"
            >
              <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                <path d="M10.5 6L1.5 1.5 4.5 6l-3 4.5L10.5 6z" fill="white" />
              </svg>
            </button>
          </div>
        </div>
      </div>

      <div className="w-80 shrink-0 space-y-4 overflow-y-auto">
        <div className="bg-white border border-[#e5e7eb] rounded-xl p-4">
          <div className="flex items-center gap-2 mb-3">
            <div className="w-4 h-4 rounded bg-[#2563eb] flex items-center justify-center">
              <svg width="8" height="8" viewBox="0 0 8 8" fill="none">
                <path
                  d="M4 1l.9 1.8L7.5 3.5 5.9 5l.4 2.5L4 6.5 1.7 7.5 2.1 5 .5 3.5l2.6-.7L4 1z"
                  fill="white"
                />
              </svg>
            </div>
            <h3 className="text-[13px] font-semibold text-[#0f1117]">AI 建议</h3>
          </div>
          <p className="text-[11px] text-[#9ca3af] mb-3">示例建议（结构化结果接入后替换）</p>

          <div className="space-y-3">
            {recommendations.map((rec) => (
              <div
                key={rec.id}
                className={`p-3 rounded-lg border ${
                  rec.status === 'approved'
                    ? 'bg-[#f0fdf4] border-[#bbf7d0]'
                    : 'bg-white border-[#e5e7eb]'
                }`}
              >
                <div className="flex items-start justify-between gap-2 mb-1.5">
                  <span className="text-[10px] font-semibold text-[#2563eb] bg-[#eff6ff] px-1.5 py-0.5 rounded">
                    {rec.category}
                  </span>
                  {rec.status === 'approved' && (
                    <span className="text-[10px] text-[#16a34a] font-medium">已批准</span>
                  )}
                </div>
                <h4 className="text-[12px] font-semibold text-[#0f1117] mb-1 leading-snug">
                  {rec.title}
                </h4>
                <p className="text-[11px] text-[#16a34a] font-medium mb-1.5">{rec.impact}</p>
                <p className="text-[11px] text-[#6b7280] leading-relaxed mb-2">{rec.reason}</p>
                <div className="flex items-center gap-2 mb-2.5">
                  <span className="text-[10px] text-[#9ca3af]">置信度</span>
                  <div className="flex-1 h-1 bg-[#e5e7eb] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#2563eb] rounded-full"
                      style={{ width: `${rec.confidence}%` }}
                    />
                  </div>
                  <span className="text-[10px] font-mono font-medium text-[#374151]">
                    {rec.confidence}%
                  </span>
                </div>
                {rec.status === 'pending' ? (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => handleApprove(rec.id)}
                      className="flex-1 text-[11px] font-semibold py-1.5 bg-[#2563eb] text-white rounded-md hover:bg-[#1d4ed8] transition-colors"
                    >
                      批准
                    </button>
                    <button
                      type="button"
                      className="flex-1 text-[11px] font-medium py-1.5 border border-[#e5e7eb] text-[#6b7280] rounded-md hover:bg-[#f8f9fa] transition-colors"
                    >
                      忽略
                    </button>
                  </div>
                ) : (
                  <div className="text-[11px] text-[#16a34a]">后台执行中</div>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
