import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '@/auth/AuthContext'
import AssistantStructuredCard from '@/components/AssistantStructuredCard'
import {
  createAgentCollabRun,
  createAssistantSession,
  createTaskFromAssistantMessage,
  fetchAgentCollabPolicy,
  fetchAssistantExternalScenes,
  fetchAssistantMessages,
  postAssistantMessage,
  type AgentCollabRunView,
  type AiMessageView,
  type AssistantSceneCode,
  type AssistantStructuredResult,
  type ExternalAssistantScene,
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

function providerChipClass(provider: string): string {
  if (provider === 'dify') {
    return 'border-[#a7f3d0] bg-[#ecfdf5] text-[#047857]'
  }
  if (provider === 'coze') {
    return 'border-[#fde68a] bg-[#fffbeb] text-[#b45309]'
  }
  return 'border-[#e5e7eb] bg-white text-[#374151]'
}

export default function AIAssistant() {
  const navigate = useNavigate()
  const { hasRole } = useAuth()
  const isAdmin = hasRole('admin')
  const [messages, setMessages] = useState<UiMessage[]>([
    {
      id: 'welcome',
      role: 'system',
      content:
        '选择场景快捷入口，或直接输入问题；外部平台（Dify/Coze）上架后会出现在入口，点选后直接对话。',
    },
  ])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [sessionId, setSessionId] = useState<number | null>(null)
  const [activeScene, setActiveScene] = useState<AssistantSceneCode | null>(null)
  const [externalScenes, setExternalScenes] = useState<ExternalAssistantScene[]>([])
  const [collabEnabled, setCollabEnabled] = useState(true)
  const [collabLoading, setCollabLoading] = useState(false)
  const [collabRun, setCollabRun] = useState<AgentCollabRunView | null>(null)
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
  }, [messages, loading, collabRun])

  useEffect(() => {
    let cancelled = false
    const loadExternalScenes = () => {
      void fetchAssistantExternalScenes()
        .then((res) => {
          if (!cancelled) setExternalScenes(res.list)
        })
        .catch(() => {
          if (!cancelled) setExternalScenes([])
        })
    }
    void fetchAgentCollabPolicy()
      .then((policy) => {
        if (!cancelled) setCollabEnabled(policy.enabled)
      })
      .catch(() => {
        if (!cancelled) setCollabEnabled(false)
      })
    loadExternalScenes()
    const onVisible = () => {
      if (document.visibilityState === 'visible') loadExternalScenes()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      cancelled = true
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])

  const startCollaboration = async () => {
    const question = input.trim() || '请综合分析近期销售与商品优化方向，并给出可执行建议。'
    setCollabLoading(true)
    setError('')
    try {
      const run = await createAgentCollabRun({
        question,
        sessionId: sessionId ?? undefined,
      })
      setCollabRun(run)
      if (run.status === 'failed') {
        setError(run.errorMessage || '多 Agent 协作失败')
      } else {
        setMessages((prev) => [
          ...prev,
          {
            id: `collab-user-${run.id}`,
            role: 'user',
            content: `[多 Agent 协作] ${question}`,
            createdAt: new Date().toISOString(),
          },
          {
            id: `collab-assistant-${run.id}`,
            role: 'assistant',
            content:
              String(
                (run.consensus as { summary?: string } | null)?.summary ||
                  (run.result as { content?: string } | null)?.content ||
                  '协作完成',
              ) +
              (run.plan
                ? `\n\n规划专家：${((run.plan as { labels?: string[] }).labels || (run.plan as { agents?: string[] }).agents || []).join('、')}`
                : ''),
            createdAt: run.createdAt,
            structuredResult:
              ((run.result as { structuredResult?: AssistantStructuredResult } | null)
                ?.structuredResult as AssistantStructuredResult | undefined) ?? null,
          },
        ])
        setInput('')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '多 Agent 协作失败')
    } finally {
      setCollabLoading(false)
    }
  }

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
    setCollabRun(null)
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

  /** 外部平台：点入口即开会话，不自动发首问，用户直接输入后发送 */
  const startExternalScene = async (entry: ExternalAssistantScene) => {
    setLoading(true)
    setError('')
    setCollabRun(null)
    try {
      const created = await createAssistantSession({
        sceneCode: entry.sceneCode,
        question: entry.label,
      })
      setSessionId(created.sessionId)
      setActiveScene(created.sceneCode)
      setMessages([
        {
          id: 'boot',
          role: 'system',
          content: `已连接「${entry.label}」（${entry.provider.toUpperCase()}）· 会话 ${created.sessionId}。直接输入问题发送即可，无需多 Agent 协作。`,
        },
      ])
    } catch (err) {
      setError(err instanceof Error ? err.message : '连接外部助手失败')
    } finally {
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

  const externalActive = externalScenes.find((item) => item.sceneCode === activeScene)
  const sceneLabel =
    SCENE_ENTRIES.find((item) => item.sceneCode === activeScene)?.label ??
    externalActive?.label ??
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
                disabled={loading || collabLoading}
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
          {externalScenes.map((entry) => {
            const isActive = activeScene === entry.sceneCode
            return (
              <button
                key={entry.sceneCode}
                type="button"
                disabled={loading || collabLoading}
                onClick={() => void startExternalScene(entry)}
                title={`${entry.provider.toUpperCase()} 直聊 · 不走多 Agent`}
                className={`text-[12px] px-3 py-1.5 rounded-md border transition-colors disabled:opacity-50 ${
                  isActive
                    ? `${providerChipClass(entry.provider)} font-medium ring-1 ring-offset-1 ring-current/20`
                    : providerChipClass(entry.provider)
                }`}
              >
                {entry.label}
              </button>
            )
          })}
          <button
            type="button"
            disabled={!collabEnabled || loading || collabLoading}
            onClick={() => void startCollaboration()}
            className="text-[12px] px-3 py-1.5 rounded-md border border-[#c7d2fe] bg-[#eef2ff] text-[#3730a3] font-medium disabled:opacity-50 hover:bg-[#e0e7ff]"
            title={
              collabEnabled
                ? '本地专家多 Agent 协作（不含 Dify/Coze）'
                : '多 Agent 协作已在设置中关闭'
            }
          >
            {collabLoading ? '协作中…' : '多 Agent 协作'}
          </button>
          {isAdmin ? (
            <Link
              to="/settings?tab=agents"
              className="text-[12px] px-3 py-1.5 rounded-md border border-[#e5e7eb] bg-white text-[#374151] hover:bg-[#f9fafb]"
            >
              Agent 市场
            </Link>
          ) : null}
        </div>
        {error ? <div className="text-[11px] text-[#dc2626] mt-2">{error}</div> : null}
        {collabRun && collabRun.messages.length > 0 ? (
          <div className="mt-3 rounded-lg border border-[#e5e7eb] bg-white p-3 space-y-2">
            <div className="text-[11px] font-medium text-[#374151]">
              协作轨迹 · 运行 {collabRun.id} · {collabRun.status}
              {(collabRun.consensus as { conflict?: boolean } | null)?.conflict
                ? ' · 已消解冲突'
                : ''}
            </div>
            {collabRun.messages.map((msg) => (
              <div key={msg.id} className="text-[11px] text-[#4b5563]">
                <span className="font-medium text-[#111827]">
                  R{msg.roundNo} · {msg.agentCode}
                </span>
                <span className="text-[#9ca3af]">（{msg.role}）</span>
                <div className="mt-0.5 whitespace-pre-wrap">{msg.content}</div>
              </div>
            ))}
          </div>
        ) : null}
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
