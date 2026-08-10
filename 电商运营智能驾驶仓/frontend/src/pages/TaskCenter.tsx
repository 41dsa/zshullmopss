import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { fetchTodayTasks, USE_MOCK, type OpsTaskView } from '@/lib/api'

type Status = 'todo' | 'inprogress' | 'review' | 'done'

interface Task {
  id: number
  title: string
  desc: string
  priority: '高' | '中' | '低'
  assignee: string
  dueDate: string
  status: Status
  aiGenerated: boolean
  tags: string[]
}

const initialTasks: Task[] = [
  { id: 1, title: '更新无线耳机 Pro 定价', desc: '根据 AI 竞品分析降至 ¥189，需运营主管审批。', priority: '高', assignee: '刘', dueDate: '今天', status: 'review', aiGenerated: true, tags: ['定价', '抖音'] },
  { id: 2, title: '补货便携充电宝 — 300 件', desc: '向供应商深圳 PowerTech 下采购单。紧急：距缺货约 7.1 天。', priority: '高', assignee: '王', dueDate: '今天', status: 'inprogress', aiGenerated: true, tags: ['库存'] },
  { id: 3, title: '审核 Q3 闪购活动方案', desc: 'AI 已起草 6 套活动概念，请筛选 2 套执行。', priority: '中', assignee: '刘', dueDate: '8月12日', status: 'todo', aiGenerated: false, tags: ['活动', '全平台'] },
  { id: 4, title: '审核 12 条 AI 生成商品文案', desc: '内容中心已为 12 个 SKU 生成标题与详情，待审核。', priority: '高', assignee: '张', dueDate: '今天', status: 'todo', aiGenerated: true, tags: ['内容'] },
  { id: 5, title: '护肤套装 — 更新场景主图', desc: '上传新摄影素材，替换小红书白底图。', priority: '中', assignee: '张', dueDate: '8月13日', status: 'inprogress', aiGenerated: false, tags: ['内容', '小红书'] },
  { id: 6, title: '月度 GMV 报告 — 董事会汇报', desc: '汇总 7 月 GMV、毛利与 AI 助手 ROI，供管理层审阅。', priority: '中', assignee: '刘', dueDate: '8月15日', status: 'done', aiGenerated: false, tags: ['报告'] },
  { id: 7, title: '配置拼多多 API 同步设置', desc: '平台团队要求更新库存同步 Webhook 地址。', priority: '低', assignee: '王', dueDate: '8月14日', status: 'done', aiGenerated: false, tags: ['平台', '拼多多'] },
]

const columns: { id: Status; label: string; color: string }[] = [
  { id: 'todo', label: '待处理', color: '#6b7280' },
  { id: 'inprogress', label: '进行中', color: '#2563eb' },
  { id: 'review', label: '待审核', color: '#f59e0b' },
  { id: 'done', label: '已完成', color: '#059669' },
]

const priorityColors = { '高': '#dc2626', '中': '#f59e0b', '低': '#6b7280' }

const avatarColors: Record<string, string> = {
  '刘': 'from-[#2563eb] to-[#7c3aed]',
  '王': 'from-[#059669] to-[#2563eb]',
  '张': 'from-[#f59e0b] to-[#dc2626]',
}

function mapApiStatus(status: string): Status {
  if (status === 'in_progress') return 'inprogress'
  if (status === 'pending_review') return 'review'
  if (status === 'done') return 'done'
  return 'todo'
}

function mapApiPriority(priority: string): '高' | '中' | '低' {
  if (priority === 'high') return '高'
  if (priority === 'low') return '低'
  return '中'
}

function mapApiTask(task: OpsTaskView): Task {
  return {
    id: task.id,
    title: task.title,
    desc: task.description ?? '',
    priority: mapApiPriority(task.priority),
    assignee: task.assigneeId == null ? '—' : String(task.assigneeId),
    dueDate: task.dueAt ? new Date(task.dueAt).toLocaleString('zh-CN') : '未设截止',
    status: mapApiStatus(task.status),
    aiGenerated: task.source !== 'manual',
    tags: [task.source],
  }
}

export default function TaskCenter() {
  const [searchParams] = useSearchParams()
  const focusTaskId = Number(searchParams.get('taskId') || 0) || null
  const [tasks, setTasks] = useState<Task[]>(USE_MOCK ? initialTasks : [])
  const [dragId, setDragId] = useState<number | null>(null)
  const [loading, setLoading] = useState(!USE_MOCK)
  const [error, setError] = useState('')

  useEffect(() => {
    if (USE_MOCK) return
    let cancelled = false
    async function load() {
      setLoading(true)
      setError('')
      try {
        const result = await fetchTodayTasks()
        if (!cancelled) setTasks(result.list.map(mapApiTask))
      } catch (err) {
        if (!cancelled) {
          setTasks([])
          setError(err instanceof Error ? err.message : '加载任务失败')
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (!focusTaskId) return
    const el = document.getElementById(`task-card-${focusTaskId}`)
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [focusTaskId, tasks])

  const moveTask = (id: number, status: Status) => {
    setTasks(prev => prev.map(t => t.id === id ? { ...t, status } : t))
    setDragId(null)
  }

  const columnTasks = (status: Status) => tasks.filter(t => t.status === status)

  return (
    <div className="space-y-4 max-w-[1400px]">
      {/* Header bar */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="text-[13px] text-[#6b7280]">
            已完成 <span className="font-semibold text-[#0f1117]">{tasks.filter(t => t.status === 'done').length}</span>/{tasks.length} 项任务
          </div>
          <div className="flex items-center gap-1.5 text-[11px] text-[#7c3aed] bg-[#f5f3ff] px-2.5 py-1 rounded-full">
            <svg width="10" height="10" viewBox="0 0 10 10" fill="none"><path d="M5 1l.9 1.8L8.5 3.5 6.9 5l.4 2.5L5 6.5 2.7 7.5 3.1 5 1.5 3.5l2.6-.7L5 1z" fill="#7c3aed"/></svg>
            {tasks.filter(t => t.aiGenerated).length} 个 AI 生成任务
          </div>
          {!USE_MOCK ? (
            <span className="text-[11px] text-[#9ca3af]">当前为今日任务数据（与首页同源）</span>
          ) : null}
        </div>
        <div className="flex items-center gap-2">
          <button className="flex items-center gap-1.5 text-[12px] font-medium text-[#7c3aed] px-3 py-1.5 border border-[#7c3aed]/30 bg-[#f5f3ff] rounded-md hover:bg-[#ede9fe] transition-colors">
            <svg width="11" height="11" viewBox="0 0 11 11" fill="none"><path d="M5.5 1l.8 1.8L9 3.5 7.4 5l.4 2L5.5 6.2 3.2 7 3.6 5 2 3.5l2.7-.7L5.5 1z" fill="#7c3aed"/></svg>
            AI 生成任务
          </button>
          <button className="flex items-center gap-1.5 text-[12px] font-medium text-[#374151] px-3 py-1.5 border border-[#e5e7eb] bg-white rounded-md hover:bg-[#f4f5f7] transition-colors">
            + 新建任务
          </button>
        </div>
      </div>

      {loading ? (
        <div className="text-[12px] text-[#9ca3af] py-8 text-center">加载任务…</div>
      ) : null}
      {error ? (
        <div className="text-[12px] text-[#dc2626] bg-[#fff1f2] border border-[#fecaca] rounded-lg px-3 py-2">{error}</div>
      ) : null}

      {/* Kanban */}
      <div className="grid grid-cols-4 gap-3">
        {columns.map(col => {
          const colTasks = columnTasks(col.id)
          return (
            <div
              key={col.id}
              onDragOver={e => e.preventDefault()}
              onDrop={() => dragId !== null && moveTask(dragId, col.id)}
              className="bg-[#f8f9fa] rounded-xl p-3 min-h-[400px]"
            >
              {/* Column header */}
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full" style={{ background: col.color }}/>
                  <span className="text-[12px] font-semibold text-[#374151]">{col.label}</span>
                </div>
                <span className="text-[11px] font-medium text-[#9ca3af] bg-white border border-[#e5e7eb] px-1.5 py-0.5 rounded-full">
                  {colTasks.length}
                </span>
              </div>

              {/* Tasks */}
              <div className="space-y-2">
                {colTasks.map(task => (
                  <div
                    id={`task-card-${task.id}`}
                    key={task.id}
                    draggable
                    onDragStart={() => setDragId(task.id)}
                    className={`bg-white border rounded-lg p-3 cursor-grab active:cursor-grabbing hover:shadow-sm transition-all ${
                      focusTaskId === task.id
                        ? 'border-[#2563eb] ring-2 ring-[#bfdbfe]'
                        : col.id === 'review'
                          ? 'border-[#fde68a]'
                          : 'border-[#e5e7eb]'
                    }`}
                  >
                    {/* Top row */}
                    <div className="flex items-start justify-between gap-2 mb-2">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {task.aiGenerated && (
                          <span className="inline-flex items-center gap-1 text-[9px] font-semibold text-[#7c3aed] bg-[#f5f3ff] px-1.5 py-0.5 rounded">
                            <svg width="7" height="7" viewBox="0 0 8 8" fill="none"><path d="M4 .5l.7 1.4 1.7.8-1.2 1.2.3 2L4 5l-1.8.9.3-2L1.3 2.7l1.7-.8L4 .5z" fill="#7c3aed"/></svg>
                            AI
                          </span>
                        )}
                        <span className="text-[9px] font-semibold" style={{ color: priorityColors[task.priority] }}>
                          {task.priority}
                        </span>
                      </div>
                      <div className={`w-5 h-5 rounded-full bg-gradient-to-br ${avatarColors[task.assignee] || 'from-[#6b7280] to-[#374151]'} flex items-center justify-center text-white text-[8px] font-bold shrink-0`}>
                        {task.assignee}
                      </div>
                    </div>

                    <h4 className="text-[12px] font-semibold text-[#0f1117] leading-snug mb-1.5">{task.title}</h4>
                    <p className="text-[11px] text-[#6b7280] leading-relaxed mb-2 line-clamp-2">{task.desc}</p>

                    <div className="flex items-center justify-between">
                      <div className="flex gap-1 flex-wrap">
                        {task.tags.map(tag => (
                          <span key={tag} className="text-[9px] text-[#6b7280] bg-[#f4f5f7] px-1.5 py-0.5 rounded">{tag}</span>
                        ))}
                      </div>
                      <span className="text-[10px] text-[#9ca3af] shrink-0">{task.dueDate}</span>
                    </div>

                    {col.id === 'review' && (
                      <div className="flex gap-1.5 mt-2.5 pt-2 border-t border-[#f3f4f6]">
                        <button
                          onClick={() => moveTask(task.id, 'done')}
                          className="flex-1 text-[10px] font-semibold py-1 bg-[#059669] text-white rounded transition-colors hover:bg-[#047857]"
                        >
                          ✓ 通过
                        </button>
                        <button className="flex-1 text-[10px] font-medium py-1 border border-[#e5e7eb] text-[#6b7280] rounded hover:bg-[#f8f9fa] transition-colors">
                          ✕ 驳回
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )
        })}
      </div>

      {/* Progress + Approval Workflow */}
      <div className="grid grid-cols-2 gap-4">
        {/* Progress */}
        <div className="bg-white border border-[#e5e7eb] rounded-xl p-5">
          <h3 className="text-[14px] font-semibold text-[#0f1117] mb-4">本周任务进度</h3>
          <div className="space-y-3">
            {[
              { label: '定价与促销', done: 4, total: 5 },
              { label: '内容与上架', done: 7, total: 12 },
              { label: '库存管理', done: 3, total: 3 },
              { label: '平台配置', done: 2, total: 4 },
              { label: '报表与分析', done: 1, total: 2 },
            ].map(item => (
              <div key={item.label}>
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[12px] text-[#374151]">{item.label}</span>
                  <span className="text-[11px] font-mono text-[#6b7280]">{item.done}/{item.total}</span>
                </div>
                <div className="h-1.5 bg-[#f3f4f6] rounded-full overflow-hidden">
                  <div className="h-full bg-[#2563eb] rounded-full transition-all" style={{ width: `${(item.done / item.total) * 100}%` }}/>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Approval workflow */}
        <div className="bg-white border border-[#e5e7eb] rounded-xl p-5">
          <h3 className="text-[14px] font-semibold text-[#0f1117] mb-4">审批工作流</h3>
          <div className="space-y-3">
            {[
              { step: 'AI 分析', desc: '助手生成任务与建议', status: 'done' },
              { step: '草稿创建', desc: '自动执行或分配给团队成员', status: 'done' },
              { step: '人工审核', desc: '运营主管审核 AI 输出', status: 'active' },
              { step: '审批', desc: '主管通过、驳回或要求修改', status: 'pending' },
              { step: '执行', desc: '助手自动执行已批准动作', status: 'pending' },
            ].map((s, i) => (
              <div key={i} className="flex items-start gap-3">
                <div className="flex flex-col items-center shrink-0">
                  <div className={`w-5 h-5 rounded-full flex items-center justify-center text-[9px] font-bold ${
                    s.status === 'done' ? 'bg-[#059669] text-white' :
                    s.status === 'active' ? 'bg-[#2563eb] text-white ring-4 ring-[#bfdbfe]' :
                    'bg-[#f3f4f6] text-[#9ca3af] border border-[#e5e7eb]'
                  }`}>
                    {s.status === 'done' ? '✓' : i + 1}
                  </div>
                  {i < 4 && <div className="w-px h-4 bg-[#e5e7eb] mt-1"/>}
                </div>
                <div className="pb-1">
                  <div className={`text-[12px] font-semibold ${s.status === 'pending' ? 'text-[#9ca3af]' : 'text-[#0f1117]'}`}>{s.step}</div>
                  <div className="text-[11px] text-[#6b7280]">{s.desc}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
