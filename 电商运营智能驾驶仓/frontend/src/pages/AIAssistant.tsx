import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import AssistantStructuredCard from '@/components/AssistantStructuredCard'
import {
  createAssistantSession,
  createTaskFromAssistantMessage,
  fetchAssistantMessages,
  postAssistantMessage,
  type AiMessageView,
  type AssistantSceneCode,
  type AssistantStructuredResult,
} from '@/lib/api'
import { formatDateTime } from '@/lib/format'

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

type UiMessage = {
  id: number | string
  role: 'user' | 'assistant' | 'system'
  content: string
  createdAt?: string
  structuredResult?: AssistantStructuredResult | null
  traceId?: string
  canRetry?: boolean
  retryContent?: string
}

function toUiMessage(row: AiMessageView): UiMessage {
  return {
    id: row.id,
    role: row.role === 'user' ? 'user' : 'assistant',
    content: row.content,
    createdAt: row.createdAt,
    structuredResult: row.structuredResult,
  }
}

export default function AIAssistant() {
  const navigate = useNavigate()
  const [messages, setMessages] = useState<UiMessage[]>([
    {
      id: 'welcome',
      role: 'system',
      content: '选择场景快捷入口，或直接输入问题；回答将基于经营数据并写入会话历史。',
    },
  ])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [sessionId, setSessionId] = useState<number | null>(null)
  const [activeScene, setActiveScene] = useState<AssistantSceneCode | null>(null)
  const [error, setError] = useState('')
  const [lastTraceId, setLastTraceId] = useState('')
  /** 按助手消息 id 记录转任务反馈 */
  const [createTaskByMessageId, setCreateTaskByMessageId] = useState<
    Record<number, { loading?: boolean; message?: string; error?: string }>
  >({})
  const bottomRef = useRef<HTMLDivElement>(null)

  const runCreateTaskFromMessage = useCallback(
    async (messageId: number, structured: AssistantStructuredResult) => {
      if (!structured.canCreateTask || structured.suggestions.length === 0) {
        setCreateTaskByMessageId((prev) => ({
          ...prev,
          [messageId]: { error: '无可执行建议，暂不能转任务' },
        }))
        return
      }
      // 必须人工确认；取消则不创建
      const confirmed = window.confirm(
        `确认将本条建议创建为任务草稿？\n将按建议生成步骤，不会自动修改平台商品。`,
      )
      if (!confirmed) return

      setCreateTaskByMessageId((prev) => ({
        ...prev,
        [messageId]: { loading: true },
      }))
      try {
        const result = await createTaskFromAssistantMessage(messageId, {
          title: (structured.attribution || structured.suggestions[0] || '助手建议').slice(
            0,
            256,
          ),
        })
        setCreateTaskByMessageId((prev) => ({
          ...prev,
          [messageId]: {
            message: `任务已创建 · 编号 ${result.taskId}`,
          },
        }))
      } catch (err) {
        setCreateTaskByMessageId((prev) => ({
          ...prev,
          [messageId]: {
            error: err instanceof Error ? err.message : '创建任务失败',
          },
        }))
      }
    },
    [navigate],
  )

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, loading])

  const reloadHistory = useCallback(async (sid: number) => {
    const history = await fetchAssistantMessages(sid)
    if (history.list.length === 0) {
      setMessages([
        {
          id: 'empty',
          role: 'system',
          content: `会话编号 ${sid} 已创建，可开始提问。`,
        },
      ])
      return
    }
    setMessages(history.list.map(toUiMessage))
  }, [])

  const askInSession = useCallback(
    async (sid: number, text: string) => {
      setLoading(true)
      setError('')
      try {
        const result = await postAssistantMessage(sid, text)
        setLastTraceId(result.traceId)
        await reloadHistory(sid)
        if (result.canRetry) {
          setMessages((prev) => {
            const next = [...prev]
            const last = next[next.length - 1]
            if (last && last.role === 'assistant') {
              next[next.length - 1] = {
                ...last,
                canRetry: true,
                retryContent: text,
                traceId: result.traceId,
              }
            }
            return next
          })
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : '发送失败')
        setMessages((prev) => [
          ...prev,
          {
            id: `err-${Date.now()}`,
            role: 'assistant',
            content: `发送失败：${err instanceof Error ? err.message : '未知错误'}。可重试。`,
            canRetry: true,
            retryContent: text,
          },
        ])
      } finally {
        setLoading(false)
      }
    },
    [reloadHistory],
  )

  const startScene = async (entry: (typeof SCENE_ENTRIES)[number]) => {
    setLoading(true)
    setError('')
    try {
      const created = await createAssistantSession({
        sceneCode: entry.sceneCode,
        question: entry.question,
      })
      setSessionId(created.sessionId)
      setActiveScene(created.sceneCode)
      setMessages([
        {
          id: 'boot',
          role: 'system',
          content: `已创建会话编号 ${created.sessionId} · ${entry.label}`,
        },
      ])
      await askInSession(created.sessionId, entry.question)
    } catch (err) {
      setError(err instanceof Error ? err.message : '创建会话失败')
      setLoading(false)
    }
  }

  const sendMessage = async (text: string) => {
    const content = text.trim()
    if (!content || loading) return
    setInput('')

    let sid = sessionId
    if (sid == null) {
      setLoading(true)
      setError('')
      try {
        const created = await createAssistantSession({
          sceneCode: 'free_text',
          question: content,
        })
        sid = created.sessionId
        setSessionId(created.sessionId)
        setActiveScene('free_text')
        setMessages([
          {
            id: 'boot',
            role: 'system',
            content: `已创建会话编号 ${created.sessionId} · 自由提问`,
          },
        ])
      } catch (err) {
        setError(err instanceof Error ? err.message : '创建会话失败')
        setLoading(false)
        return
      }
    } else {
      setMessages((prev) => [
        ...prev,
        {
          id: `local-user-${Date.now()}`,
          role: 'user',
          content,
          createdAt: new Date().toISOString(),
        },
      ])
    }

    await askInSession(sid, content)
  }

  const sceneLabel =
    SCENE_ENTRIES.find((item) => item.sceneCode === activeScene)?.label ??
    (activeScene === 'free_text' ? '自由提问' : activeScene)

  return (
    <div className="flex flex-col h-[calc(100vh-120px)] max-w-[960px] bg-white border border-[#e5e7eb] rounded-xl overflow-hidden">
      <div className="flex items-center justify-between px-5 py-3 border-b border-[#e5e7eb]">
        <div>
          <div className="text-[13px] font-semibold text-[#0f1117]">AI 运营助手</div>
          <div className="text-[10px] text-[#6b7280]">
            {sessionId
              ? `会话编号 ${sessionId}${sceneLabel ? ` · ${sceneLabel}` : ''}`
              : '尚未创建会话'}
            {lastTraceId ? ` · 追踪 ${lastTraceId}` : ''}
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            setSessionId(null)
            setActiveScene(null)
            setLastTraceId('')
            setError('')
            setMessages([
              {
                id: 'welcome',
                role: 'system',
                content: '已开始新对话。选择场景或直接输入问题。',
              },
            ])
          }}
          className="text-[11px] text-[#6b7280] hover:text-[#374151] px-3 py-1.5 rounded-md hover:bg-[#f4f5f7]"
        >
          新会话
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
                disabled={loading}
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
        {error ? <div className="text-[11px] text-[#dc2626] mt-2">{error}</div> : null}
      </div>

      <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
        {messages.map((msg) => {
          if (msg.role === 'system') {
            return (
              <div key={msg.id} className="text-[11px] text-[#9ca3af] text-center">
                {msg.content}
              </div>
            )
          }
          const isUser = msg.role === 'user'
          return (
            <div
              key={msg.id}
              className={`flex gap-3 ${isUser ? 'justify-end' : 'justify-start'}`}
            >
              {!isUser ? (
                <div className="w-7 h-7 rounded-lg bg-[#2563eb] flex items-center justify-center shrink-0 mt-0.5 text-[10px] text-white font-semibold">
                  AI
                </div>
              ) : null}
              <div className={`max-w-[85%] space-y-1 ${isUser ? 'items-end' : ''}`}>
                <div
                  className={`px-4 py-3 rounded-xl text-[13px] leading-relaxed whitespace-pre-wrap ${
                    isUser
                      ? 'bg-[#2563eb] text-white rounded-tr-sm'
                      : 'bg-[#f8f9fa] text-[#374151] rounded-tl-sm border border-[#e5e7eb]'
                  }`}
                >
                  {msg.content}
                </div>
                {!isUser && msg.structuredResult && typeof msg.id === 'number' ? (
                  <AssistantStructuredCard
                    data={msg.structuredResult}
                    onCreateTask={() => {
                      void runCreateTaskFromMessage(msg.id as number, msg.structuredResult!)
                    }}
                    onOpenTaskCenter={() => {
                      const text = createTaskByMessageId[msg.id as number]?.message ?? ''
                      const match = text.match(/编号\s+(\d+)/)
                      const taskId = match?.[1]
                      if (taskId) navigate(`/tasks?taskId=${taskId}`)
                      else navigate('/tasks')
                    }}
                    createTaskLoading={Boolean(createTaskByMessageId[msg.id]?.loading)}
                    createTaskMessage={createTaskByMessageId[msg.id]?.message ?? ''}
                    createTaskError={createTaskByMessageId[msg.id]?.error ?? ''}
                  />
                ) : !isUser && msg.structuredResult ? (
                  <AssistantStructuredCard data={msg.structuredResult} />
                ) : null}
                {!isUser && msg.canRetry && msg.retryContent ? (
                  <button
                    type="button"
                    disabled={loading || sessionId == null}
                    onClick={() => {
                      if (sessionId != null && msg.retryContent) {
                        void askInSession(sessionId, msg.retryContent)
                      }
                    }}
                    className="text-[11px] text-[#2563eb] hover:underline disabled:opacity-50"
                  >
                    重试本问
                  </button>
                ) : null}
                {msg.createdAt || msg.traceId ? (
                  <div
                    className={`text-[10px] text-[#9ca3af] ${isUser ? 'text-right' : ''}`}
                  >
                    {msg.createdAt ? formatDateTime(msg.createdAt) : ''}
                    {msg.traceId ? ` · ${msg.traceId}` : ''}
                  </div>
                ) : null}
              </div>
            </div>
          )
        })}

        {loading ? (
          <div className="flex gap-3 justify-start">
            <div className="w-7 h-7 rounded-lg bg-[#2563eb] flex items-center justify-center shrink-0 text-[10px] text-white font-semibold">
              AI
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
        ) : null}
        <div ref={bottomRef} />
      </div>

      <div className="px-4 py-3 border-t border-[#e5e7eb]">
        <div className="flex items-center gap-2 bg-[#f8f9fa] border border-[#e5e7eb] rounded-lg px-3 py-2 focus-within:border-[#2563eb] focus-within:ring-2 focus-within:ring-[#2563eb]/10">
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void sendMessage(input)
            }}
            disabled={loading}
            placeholder="向 AI 助手提问，例如：为什么最近销售下降？"
            className="flex-1 text-[13px] bg-transparent outline-none text-[#374151] placeholder:text-[#9ca3af] disabled:opacity-50"
          />
          <button
            type="button"
            onClick={() => void sendMessage(input)}
            disabled={!input.trim() || loading}
            className="w-7 h-7 bg-[#2563eb] rounded-md flex items-center justify-center disabled:opacity-40 hover:bg-[#1d4ed8] shrink-0"
          >
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
              <path d="M10.5 6L1.5 1.5 4.5 6l-3 4.5L10.5 6z" fill="white" />
            </svg>
          </button>
        </div>
      </div>
    </div>
  )
}
