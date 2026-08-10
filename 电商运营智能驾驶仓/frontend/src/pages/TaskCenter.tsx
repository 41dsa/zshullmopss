import { FormEvent, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  approveTask,
  createTask,
  fetchTaskStats,
  fetchTasks,
  fetchUsers,
  getStoredUser,
  patchTask,
  patchTaskStep,
  USE_MOCK,
  type MemberUser,
  type OpsTaskStepView,
  type OpsTaskView,
  type TaskStatsView,
} from '@/lib/api'

type BoardStatus = 'todo' | 'inprogress' | 'review' | 'done'
type ApiStatus = 'todo' | 'in_progress' | 'pending_review' | 'done' | ''

interface BoardTask {
  id: number
  title: string
  desc: string
  priority: '高' | '中' | '低'
  assignee: string
  dueDate: string
  status: BoardStatus
  apiStatus: Exclude<ApiStatus, ''>
  progressPercent: number
  steps: OpsTaskStepView[]
  aiGenerated: boolean
  tags: string[]
  source: string
  approverId: number | null
  rejectReason: string | null
  approvalStep: number
  approvalEscalated: boolean
  approvals: OpsTaskView['approvals']
}

function boardToApiStatus(status: BoardStatus): Exclude<ApiStatus, ''> {
  if (status === 'inprogress') return 'in_progress'
  if (status === 'review') return 'pending_review'
  if (status === 'done') return 'done'
  return 'todo'
}

const columns: { id: BoardStatus; label: string; color: string; apiStatus: ApiStatus }[] = [
  { id: 'todo', label: '待处理', color: '#6b7280', apiStatus: 'todo' },
  { id: 'inprogress', label: '进行中', color: '#2563eb', apiStatus: 'in_progress' },
  { id: 'review', label: '待审核', color: '#f59e0b', apiStatus: 'pending_review' },
  { id: 'done', label: '已完成', color: '#059669', apiStatus: 'done' },
]

const priorityColors = { '高': '#dc2626', '中': '#f59e0b', '低': '#6b7280' }

function mapApiStatus(status: string): BoardStatus {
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

function mapApiTask(task: OpsTaskView, usersById: Map<number, MemberUser>): BoardTask {
  const user = task.assigneeId == null ? null : usersById.get(task.assigneeId)
  const assigneeLabel = user?.displayName?.slice(0, 1) || (task.assigneeId == null ? '—' : String(task.assigneeId))
  const apiStatus = (['todo', 'in_progress', 'pending_review', 'done'].includes(task.status)
    ? task.status
    : 'todo') as Exclude<ApiStatus, ''>
  return {
    id: task.id,
    title: task.title,
    desc: task.description ?? '',
    priority: mapApiPriority(task.priority),
    assignee: assigneeLabel,
    dueDate: task.dueAt ? new Date(task.dueAt).toLocaleString('zh-CN') : '未设截止',
    status: mapApiStatus(task.status),
    apiStatus,
    progressPercent: task.progressPercent,
    steps: task.steps ?? [],
    aiGenerated: task.source !== 'manual',
    tags: [task.source],
    source: task.source,
    approverId: task.approverId ?? null,
    rejectReason: task.rejectReason ?? null,
    approvalStep: task.approvalStep ?? 0,
    approvalEscalated: Boolean(task.approvalEscalated),
    approvals: task.approvals ?? [],
  }
}

function canActOnTaskApproval(
  roleCodes: string[] | undefined,
  userId: number | undefined,
  task: BoardTask,
): boolean {
  if (!roleCodes || userId == null) return false
  if (roleCodes.includes('admin')) return true
  const pending = task.approvals.find((row) => row.status === 'pending')
  if (!pending) {
    return roleCodes.includes('ops_lead')
  }
  if (pending.approverId != null && pending.approverId === userId) return true
  if (pending.roleHint && roleCodes.includes(pending.roleHint)) return true
  return false
}

function approvalStepLabel(task: BoardTask): string {
  const pending = task.approvals.find((row) => row.status === 'pending')
  if (!pending) return `第 ${Math.max(1, task.approvalStep)} 级`
  if (pending.roleHint === 'admin') return '二级·管理员'
  if (pending.approverId != null) return `一级·指定审批人`
  if (pending.roleHint === 'ops_lead') return '一级·主管'
  return `第 ${pending.stepOrder} 级`
}

const emptyStats: TaskStatsView = { todo: 0, inProgress: 0, pendingReview: 0, done: 0 }

export default function TaskCenter() {
  const [searchParams] = useSearchParams()
  const focusTaskId = Number(searchParams.get('taskId') || 0) || null
  const me = getStoredUser()
  const canTeamScope = Boolean(me?.roleCodes.includes('ops_lead') || me?.roleCodes.includes('admin'))

  const [tasks, setTasks] = useState<BoardTask[]>([])
  const [stats, setStats] = useState<TaskStatsView>(emptyStats)
  const [users, setUsers] = useState<MemberUser[]>([])
  const [statusFilter, setStatusFilter] = useState<ApiStatus>('')
  const [sourceFilter, setSourceFilter] = useState('')
  const [dragId, setDragId] = useState<number | null>(null)
  const [expandedId, setExpandedId] = useState<number | null>(focusTaskId)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [actionError, setActionError] = useState('')
  const [showCreate, setShowCreate] = useState(false)
  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState('')
  const [rejectTaskId, setRejectTaskId] = useState<number | null>(null)
  const [rejectReasonDraft, setRejectReasonDraft] = useState('')
  const [rejecting, setRejecting] = useState(false)
  const [form, setForm] = useState({
    title: '',
    description: '',
    priority: 'medium' as 'high' | 'medium' | 'low',
    assigneeId: '',
    approverId: '',
    dueAt: '',
    stepsText: '确认需求\n执行并反馈',
  })

  async function reload() {
    setLoading(true)
    setError('')
    try {
      const scope = canTeamScope ? 'team' : 'self'
      const [listResult, statsResult] = await Promise.all([
        fetchTasks({
          status: statusFilter || undefined,
          source: sourceFilter || undefined,
          page: 1,
          pageSize: 100,
        }),
        fetchTaskStats(scope),
      ])

      // 成员列表仅主管/管理员可查；运营失败时不影响任务本身
      let memberList: MemberUser[] = []
      if (canTeamScope) {
        try {
          const usersResult = await fetchUsers({ page: 1, pageSize: 50 })
          memberList = usersResult.list
        } catch {
          memberList = []
        }
      } else if (me) {
        memberList = [
          {
            id: me.id,
            username: me.username,
            displayName: me.displayName,
            status: 1,
            roleCodes: me.roleCodes,
          },
        ]
      }

      setUsers(memberList)
      const map = new Map(memberList.map((user) => [user.id, user]))
      setTasks(listResult.list.map((task) => mapApiTask(task, map)))
      setStats(statsResult)
    } catch (err) {
      setTasks([])
      setStats(emptyStats)
      setError(err instanceof Error ? err.message : '加载任务失败')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void reload()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter, sourceFilter])

  useEffect(() => {
    if (!focusTaskId) return
    const el = document.getElementById(`task-card-${focusTaskId}`)
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [focusTaskId, tasks])

  async function moveTask(id: number, status: BoardStatus) {
    const target = boardToApiStatus(status)
    const current = tasks.find((task) => task.id === id)
    setDragId(null)
    if (!current || current.apiStatus === target) return
    setActionError('')
    if (
      target === 'pending_review' &&
      current.steps.length > 0 &&
      current.steps.some((step) => !step.isDone)
    ) {
      setActionError('请先完成全部步骤后再提交审核')
      return
    }
    // 待审核 → 通过/驳回：走审批接口（写审计）
    if (current.apiStatus === 'pending_review' && (target === 'done' || target === 'in_progress')) {
      if (!canActOnTaskApproval(me?.roleCodes, me?.id, current)) {
        setActionError('当前步骤无权审批')
        return
      }
      if (target === 'in_progress') {
        setRejectTaskId(id)
        setRejectReasonDraft('')
        return
      }
      await runApprove(id, true)
      return
    }
    try {
      const updated = await patchTask(id, { status: target })
      const map = new Map(users.map((user) => [user.id, user]))
      setTasks((prev) =>
        prev.map((task) => (task.id === id ? mapApiTask(updated, map) : task)),
      )
      const scope = canTeamScope ? 'team' : 'self'
      setStats(await fetchTaskStats(scope))
    } catch (err) {
      setActionError(err instanceof Error ? err.message : '状态更新失败')
      await reload()
    }
  }

  async function runApprove(taskId: number, approved: boolean, comment?: string) {
    setActionError('')
    try {
      await approveTask(taskId, { approved, comment })
      await reload()
    } catch (err) {
      setActionError(err instanceof Error ? err.message : '审批失败')
      await reload()
    }
  }

  async function submitReject() {
    if (rejectTaskId == null) return
    const comment = rejectReasonDraft.trim()
    if (!comment) {
      setActionError('驳回时必须填写原因')
      return
    }
    setRejecting(true)
    try {
      await runApprove(rejectTaskId, false, comment)
      setRejectTaskId(null)
      setRejectReasonDraft('')
    } finally {
      setRejecting(false)
    }
  }

  async function toggleStep(taskId: number, stepId: number, isDone: boolean) {
    setActionError('')
    try {
      const result = await patchTaskStep(taskId, stepId, isDone)
      const map = new Map(users.map((user) => [user.id, user]))
      setTasks((prev) =>
        prev.map((task) => (task.id === taskId ? mapApiTask(result.task, map) : task)),
      )
      const scope = canTeamScope ? 'team' : 'self'
      setStats(await fetchTaskStats(scope))
    } catch (err) {
      setActionError(err instanceof Error ? err.message : '步骤更新失败')
    }
  }

  const columnTasks = (status: BoardStatus) => tasks.filter((task) => task.status === status)

  async function onCreate(event: FormEvent) {
    event.preventDefault()
    setCreating(true)
    setCreateError('')
    try {
      const steps = form.stepsText
        .split('\n')
        .map((line) => line.trim())
        .filter((line) => line.length > 0)
      if (!form.title.trim()) throw new Error('请填写任务标题')
      if (steps.length === 0) throw new Error('请至少填写一个步骤')
      await createTask({
        title: form.title.trim(),
        description: form.description.trim() || undefined,
        priority: form.priority,
        assigneeId: form.assigneeId ? Number(form.assigneeId) : undefined,
        approverId: form.approverId ? Number(form.approverId) : undefined,
        dueAt: form.dueAt ? new Date(form.dueAt).toISOString() : undefined,
        steps,
      })
      setShowCreate(false)
      setForm({
        title: '',
        description: '',
        priority: 'medium',
        assigneeId: '',
        approverId: '',
        dueAt: '',
        stepsText: '确认需求\n执行并反馈',
      })
      await reload()
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : '创建失败')
    } finally {
      setCreating(false)
    }
  }

  return (
    <div className="space-y-4 max-w-[1400px]">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3 flex-wrap">
          <div className="text-[13px] text-[#6b7280]">
            已完成 <span className="font-semibold text-[#0f1117]">{stats.done}</span>
            /{stats.todo + stats.inProgress + stats.pendingReview + stats.done} 项（统计）
          </div>
          <div className="flex items-center gap-1.5 text-[11px] text-[#7c3aed] bg-[#f5f3ff] px-2.5 py-1 rounded-full">
            AI 来源 {tasks.filter((task) => task.aiGenerated).length} 个
          </div>
          {!USE_MOCK ? (
            <span className="text-[11px] text-[#9ca3af]">数据来自 /api/v1/tasks</span>
          ) : null}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="flex items-center gap-1.5 text-[12px] font-medium text-[#374151] px-3 py-1.5 border border-[#e5e7eb] bg-white rounded-md hover:bg-[#f4f5f7] transition-colors"
          >
            + 新建任务
          </button>
        </div>
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        <span className="text-[11px] text-[#9ca3af]">状态</span>
        <button
          type="button"
          onClick={() => setStatusFilter('')}
          className={`text-[11px] px-2.5 py-1 rounded-md border ${statusFilter === '' ? 'bg-[#eff6ff] text-[#2563eb] border-[#bfdbfe]' : 'bg-white text-[#6b7280] border-[#e5e7eb]'}`}
        >
          全部
        </button>
        {columns.map((col) => (
          <button
            key={col.id}
            type="button"
            onClick={() => setStatusFilter(col.apiStatus)}
            className={`text-[11px] px-2.5 py-1 rounded-md border ${statusFilter === col.apiStatus ? 'bg-[#eff6ff] text-[#2563eb] border-[#bfdbfe]' : 'bg-white text-[#6b7280] border-[#e5e7eb]'}`}
          >
            {col.label}
            {' · '}
            {col.apiStatus === 'todo'
              ? stats.todo
              : col.apiStatus === 'in_progress'
                ? stats.inProgress
                : col.apiStatus === 'pending_review'
                  ? stats.pendingReview
                  : stats.done}
          </button>
        ))}
        <span className="text-[11px] text-[#9ca3af] ml-2">来源</span>
        {[
          { value: '', label: '全部' },
          { value: 'manual', label: '人工' },
          { value: 'ai_suggestion', label: 'AI建议' },
          { value: 'ai_auto', label: 'AI自动' },
        ].map((item) => (
          <button
            key={item.value || 'all-source'}
            type="button"
            onClick={() => setSourceFilter(item.value)}
            className={`text-[11px] px-2.5 py-1 rounded-md border ${sourceFilter === item.value ? 'bg-[#f5f3ff] text-[#7c3aed] border-[#ddd6fe]' : 'bg-white text-[#6b7280] border-[#e5e7eb]'}`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {loading ? <div className="text-[12px] text-[#9ca3af] py-8 text-center">加载任务…</div> : null}
      {error ? (
        <div className="text-[12px] text-[#dc2626] bg-[#fff1f2] border border-[#fecaca] rounded-lg px-3 py-2">{error}</div>
      ) : null}
      {actionError ? (
        <div className="text-[12px] text-[#dc2626] bg-[#fff1f2] border border-[#fecaca] rounded-lg px-3 py-2">{actionError}</div>
      ) : null}

      <div className="grid grid-cols-4 gap-3">
        {columns.map((col) => {
          const colTasks = columnTasks(col.id)
          return (
            <div
              key={col.id}
              onDragOver={(event) => event.preventDefault()}
              onDrop={() => {
                if (dragId !== null) void moveTask(dragId, col.id)
              }}
              className="bg-[#f8f9fa] rounded-xl p-3 min-h-[400px]"
            >
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full" style={{ background: col.color }} />
                  <span className="text-[12px] font-semibold text-[#374151]">{col.label}</span>
                </div>
                <span className="text-[11px] font-medium text-[#9ca3af] bg-white border border-[#e5e7eb] px-1.5 py-0.5 rounded-full">
                  {colTasks.length}
                </span>
              </div>
              <div className="space-y-2">
                {colTasks.map((task) => (
                  <div
                    id={`task-card-${task.id}`}
                    key={task.id}
                    draggable
                    onDragStart={() => setDragId(task.id)}
                    className={`bg-white border rounded-lg p-3 cursor-grab active:cursor-grabbing hover:shadow-sm transition-all ${
                      focusTaskId === task.id || expandedId === task.id
                        ? 'border-[#2563eb] ring-2 ring-[#bfdbfe]'
                        : col.id === 'review'
                          ? 'border-[#fde68a]'
                          : 'border-[#e5e7eb]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2 mb-2">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {task.aiGenerated ? (
                          <span className="inline-flex items-center gap-1 text-[9px] font-semibold text-[#7c3aed] bg-[#f5f3ff] px-1.5 py-0.5 rounded">
                            AI
                          </span>
                        ) : (
                          <span className="text-[9px] font-semibold text-[#6b7280] bg-[#f4f5f7] px-1.5 py-0.5 rounded">
                            人工
                          </span>
                        )}
                        <span className="text-[9px] font-semibold" style={{ color: priorityColors[task.priority] }}>
                          {task.priority}
                        </span>
                        <span className="text-[9px] text-[#9ca3af]">{task.progressPercent}%</span>
                      </div>
                      <div className="w-5 h-5 rounded-full bg-gradient-to-br from-[#2563eb] to-[#7c3aed] flex items-center justify-center text-white text-[8px] font-bold shrink-0">
                        {task.assignee}
                      </div>
                    </div>
                    <h4 className="text-[12px] font-semibold text-[#0f1117] leading-snug mb-1.5">{task.title}</h4>
                    <p className="text-[11px] text-[#6b7280] leading-relaxed mb-2 line-clamp-2">{task.desc}</p>
                    {task.rejectReason ? (
                      <div className="mb-2 text-[11px] text-[#b45309] bg-[#fffbeb] border border-[#fde68a] rounded-md px-2 py-1.5">
                        驳回原因：{task.rejectReason}
                      </div>
                    ) : null}
                    {task.apiStatus === 'pending_review' ? (
                      <div className="mb-2 text-[10px] text-[#92400e] flex flex-wrap gap-2">
                        <span>审批：{approvalStepLabel(task)}</span>
                        {task.approvalEscalated ? (
                          <span className="text-[#dc2626]">已超时升级</span>
                        ) : null}
                      </div>
                    ) : null}
                    <div className="flex items-center justify-between">
                      <div className="flex gap-1 flex-wrap">
                        {task.tags.map((tag) => (
                          <span key={tag} className="text-[9px] text-[#6b7280] bg-[#f4f5f7] px-1.5 py-0.5 rounded">
                            {tag}
                          </span>
                        ))}
                      </div>
                      <span className="text-[10px] text-[#9ca3af] shrink-0">{task.dueDate}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setExpandedId(expandedId === task.id ? null : task.id)}
                      className="mt-2 text-[11px] text-[#2563eb] hover:underline"
                    >
                      {expandedId === task.id ? '收起步骤' : `步骤 ${task.steps.filter((s) => s.isDone).length}/${task.steps.length}`}
                    </button>
                    {expandedId === task.id ? (
                      <div className="mt-2 pt-2 border-t border-[#f3f4f6] space-y-1.5">
                        {task.steps.length === 0 ? (
                          <div className="text-[11px] text-[#9ca3af]">暂无步骤</div>
                        ) : (
                          task.steps.map((step) => (
                            <label key={step.id} className="flex items-start gap-2 text-[11px] text-[#374151] cursor-pointer">
                              <input
                                type="checkbox"
                                className="mt-0.5"
                                checked={step.isDone}
                                onChange={(event) => {
                                  void toggleStep(task.id, step.id, event.target.checked)
                                }}
                              />
                              <span className={step.isDone ? 'line-through text-[#9ca3af]' : ''}>
                                {step.stepOrder}. {step.stepContent}
                              </span>
                            </label>
                          ))
                        )}
                        <div className="h-1 bg-[#f3f4f6] rounded-full overflow-hidden mt-1">
                          <div
                            className="h-full bg-[#2563eb] rounded-full"
                            style={{ width: `${task.progressPercent}%` }}
                          />
                        </div>
                      </div>
                    ) : null}
                    {canActOnTaskApproval(me?.roleCodes, me?.id, task) &&
                    task.apiStatus === 'pending_review' ? (
                      <div className="mt-2 flex gap-2">
                        <button
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation()
                            void runApprove(task.id, true)
                          }}
                          className="flex-1 text-[11px] font-medium text-white bg-[#059669] hover:bg-[#047857] rounded-md py-1.5"
                        >
                          通过
                        </button>
                        <button
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation()
                            setRejectTaskId(task.id)
                            setRejectReasonDraft('')
                            setActionError('')
                          }}
                          className="flex-1 text-[11px] font-medium text-[#b45309] bg-[#fffbeb] border border-[#fde68a] hover:bg-[#fef3c7] rounded-md py-1.5"
                        >
                          驳回
                        </button>
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>
          )
        })}
      </div>

      {showCreate ? (
        <div className="fixed inset-0 z-50 bg-black/30 flex items-center justify-center p-4">
          <form
            onSubmit={onCreate}
            className="w-full max-w-lg bg-white rounded-xl border border-[#e5e7eb] p-5 space-y-3 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-[14px] font-semibold text-[#0f1117]">新建任务</h3>
              <button type="button" onClick={() => setShowCreate(false)} className="text-[12px] text-[#6b7280]">
                关闭
              </button>
            </div>
            <label className="block space-y-1">
              <span className="text-[11px] text-[#6b7280]">标题</span>
              <input
                value={form.title}
                onChange={(event) => setForm((prev) => ({ ...prev, title: event.target.value }))}
                className="w-full border border-[#e5e7eb] rounded-md px-3 py-2 text-[13px]"
                placeholder="例如：复盘本周转化率"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] text-[#6b7280]">说明</span>
              <textarea
                value={form.description}
                onChange={(event) => setForm((prev) => ({ ...prev, description: event.target.value }))}
                className="w-full border border-[#e5e7eb] rounded-md px-3 py-2 text-[13px] min-h-[64px]"
              />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="text-[11px] text-[#6b7280]">优先级</span>
                <select
                  value={form.priority}
                  onChange={(event) =>
                    setForm((prev) => ({
                      ...prev,
                      priority: event.target.value as 'high' | 'medium' | 'low',
                    }))
                  }
                  className="w-full border border-[#e5e7eb] rounded-md px-3 py-2 text-[13px]"
                >
                  <option value="high">高</option>
                  <option value="medium">中</option>
                  <option value="low">低</option>
                </select>
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] text-[#6b7280]">负责人</span>
                <select
                  value={form.assigneeId}
                  onChange={(event) => setForm((prev) => ({ ...prev, assigneeId: event.target.value }))}
                  className="w-full border border-[#e5e7eb] rounded-md px-3 py-2 text-[13px]"
                >
                  <option value="">默认自己</option>
                  {users
                    .filter((user) => user.roleCodes.some((code) => code === 'operator' || code === 'ops_lead'))
                    .map((user) => (
                      <option key={user.id} value={user.id}>
                        {user.displayName}
                      </option>
                    ))}
                </select>
              </label>
            </div>
            {canTeamScope ? (
              <label className="block space-y-1">
                <span className="text-[11px] text-[#6b7280]">指定审批人（可选，默认主管）</span>
                <select
                  value={form.approverId}
                  onChange={(event) => setForm((prev) => ({ ...prev, approverId: event.target.value }))}
                  className="w-full border border-[#e5e7eb] rounded-md px-3 py-2 text-[13px]"
                >
                  <option value="">默认主管审批</option>
                  {users
                    .filter((user) =>
                      user.roleCodes.some(
                        (code) => code === 'operator' || code === 'ops_lead' || code === 'admin',
                      ),
                    )
                    .map((user) => (
                      <option key={user.id} value={user.id}>
                        {user.displayName}
                      </option>
                    ))}
                </select>
              </label>
            ) : null}
            <label className="block space-y-1">
              <span className="text-[11px] text-[#6b7280]">截止时间</span>
              <input
                type="datetime-local"
                value={form.dueAt}
                onChange={(event) => setForm((prev) => ({ ...prev, dueAt: event.target.value }))}
                className="w-full border border-[#e5e7eb] rounded-md px-3 py-2 text-[13px]"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] text-[#6b7280]">步骤（每行一条）</span>
              <textarea
                value={form.stepsText}
                onChange={(event) => setForm((prev) => ({ ...prev, stepsText: event.target.value }))}
                className="w-full border border-[#e5e7eb] rounded-md px-3 py-2 text-[13px] min-h-[88px] font-mono"
              />
            </label>
            {createError ? <div className="text-[12px] text-[#dc2626]">{createError}</div> : null}
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="text-[12px] px-3 py-1.5 border border-[#e5e7eb] rounded-md"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={creating}
                className="text-[12px] px-3 py-1.5 rounded-md bg-[#2563eb] text-white disabled:opacity-60"
              >
                {creating ? '创建中…' : '创建（source=manual）'}
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {rejectTaskId != null ? (
        <div className="fixed inset-0 z-50 bg-black/30 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white rounded-xl border border-[#e5e7eb] p-5 space-y-3 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-[14px] font-semibold text-[#0f1117]">填写驳回原因</h3>
              <button
                type="button"
                onClick={() => {
                  setRejectTaskId(null)
                  setRejectReasonDraft('')
                }}
                className="text-[12px] text-[#6b7280]"
              >
                关闭
              </button>
            </div>
            <textarea
              value={rejectReasonDraft}
              onChange={(event) => setRejectReasonDraft(event.target.value)}
              className="w-full border border-[#e5e7eb] rounded-md px-3 py-2 text-[13px] min-h-[96px]"
              placeholder="请说明需要补充或修改的内容"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setRejectTaskId(null)
                  setRejectReasonDraft('')
                }}
                className="text-[12px] px-3 py-1.5 border border-[#e5e7eb] rounded-md"
              >
                取消
              </button>
              <button
                type="button"
                disabled={rejecting}
                onClick={() => {
                  void submitReject()
                }}
                className="text-[12px] px-3 py-1.5 rounded-md bg-[#b45309] text-white disabled:opacity-60"
              >
                {rejecting ? '提交中…' : '确认驳回'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}
