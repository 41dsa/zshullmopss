import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  AreaChart, Area, BarChart, Bar, XAxis, YAxis, CartesianGrid,
  Tooltip, ResponsiveContainer
} from 'recharts'
import { fetchDashboardOverview, type DashboardOverviewView } from '@/lib/api'
import { formatCentsToYuan, formatChangeRate, formatDateTime, formatPercent } from '@/lib/format'

const gmvData = [
  { day: '周一', value: 142000 },
  { day: '周二', value: 168000 },
  { day: '周三', value: 155000 },
  { day: '周四', value: 189000 },
  { day: '周五', value: 212000 },
  { day: '周六', value: 245000 },
  { day: '周日', value: 198000 },
]

const orderData = [
  { day: '周一', orders: 380, returns: 22 },
  { day: '周二', orders: 420, returns: 18 },
  { day: '周三', orders: 395, returns: 31 },
  { day: '周四', orders: 460, returns: 25 },
  { day: '周五', orders: 520, returns: 19 },
  { day: '周六', orders: 610, returns: 28 },
  { day: '周日', orders: 490, returns: 22 },
]

type KpiCardView = {
  label: string
  value: string
  change: string
  positive: boolean
  sub: string
  color: string
  bg: string
}

function buildKpis(overview: DashboardOverviewView | null, loading: boolean): KpiCardView[] {
  if (loading && !overview) {
    return [
      { label: '今日 GMV', value: '…', change: '—', positive: true, sub: '加载中', color: '#2563eb', bg: '#eff6ff' },
      { label: '今日订单', value: '…', change: '—', positive: true, sub: '加载中', color: '#7c3aed', bg: '#f5f3ff' },
      { label: '今日毛利', value: '…', change: '—', positive: true, sub: '加载中', color: '#059669', bg: '#f0fdf4' },
      { label: '毛利率', value: '…', change: '—', positive: true, sub: '加载中', color: '#dc2626', bg: '#fff1f2' },
    ]
  }

  const empty = !overview || overview.empty
  const marginRate =
    overview && overview.gmv > 0 ? overview.grossProfit / overview.gmv : null
  const compareLabel = overview?.compareType === 'dod' ? '较昨日' : '较上周同日'

  return [
    {
      label: '今日 GMV',
      value: empty ? '—' : formatCentsToYuan(overview!.gmv),
      change: empty ? '—' : formatChangeRate(overview!.gmvChangeRate),
      positive: (overview?.gmvChangeRate ?? 0) >= 0,
      sub: empty
        ? '暂无同步数据，请先在设置中同步'
        : `${compareLabel} · 更新于 ${overview!.dataUpdatedAt ? formatDateTime(overview!.dataUpdatedAt) : '—'}`,
      color: '#2563eb',
      bg: '#eff6ff',
    },
    {
      label: '今日订单',
      value: empty ? '—' : overview!.orderCount.toLocaleString('zh-CN'),
      change: empty ? '—' : formatChangeRate(overview!.orderChangeRate),
      positive: (overview?.orderChangeRate ?? 0) >= 0,
      sub: empty ? '暂无订单日统计' : compareLabel,
      color: '#7c3aed',
      bg: '#f5f3ff',
    },
    {
      label: '今日毛利',
      value: empty ? '—' : formatCentsToYuan(overview!.grossProfit),
      change: empty ? '—' : formatChangeRate(overview!.profitChangeRate),
      positive: (overview?.profitChangeRate ?? 0) >= 0,
      sub: empty ? '暂无毛利日统计' : compareLabel,
      color: '#059669',
      bg: '#f0fdf4',
    },
    {
      label: '毛利率',
      value: empty || marginRate == null ? '—' : formatPercent(marginRate),
      change: '—',
      positive: true,
      sub: empty ? '由 GMV / 毛利推算' : '今日毛利 ÷ 今日 GMV',
      color: '#dc2626',
      bg: '#fff1f2',
    },
  ]
}

const aiDiagnosis = [
  {
    severity: 'warning',
    title: '检测到转化率下降',
    desc: '商品 #DY-2847「无线耳机 Pro」过去 48 小时转化率下降 22%。疑似原因：抖音竞品降价抢流。',
    action: '查看定价',
    actionColor: '#f59e0b',
  },
  {
    severity: 'info',
    title: '流量爆发机会',
    desc: '「便携充电宝」搜索量本周上涨 340%。当前库存 1,200 件，适合发起限时闪购活动。',
    action: '创建活动',
    actionColor: '#2563eb',
  },
  {
    severity: 'success',
    title: '爆款：护肤套装',
    desc: '护肤套装 SKU-5521 近 3 日成交 ¥89,400，为类目均值的 3.2 倍。AI 建议加大广告投放。',
    action: '加投广告',
    actionColor: '#059669',
  },
]

const tasks = [
  { id: 1, text: '审核 12 个商品的 AI 生成详情文案', priority: '高', due: '今天', done: false },
  { id: 2, text: '复盘抖音闪购定价策略', priority: '高', due: '今天', done: false },
  { id: 3, text: '确认补货订单 — SKU-3301', priority: '中', due: '明天', done: true },
  { id: 4, text: '更新小红书店铺运费模板', priority: '中', due: '8月12日', done: false },
  { id: 5, text: '查看 AI 活动效果报告', priority: '低', due: '8月13日', done: true },
]

const priorityColors: Record<string, string> = {
  '高': '#dc2626',
  '中': '#f59e0b',
  '低': '#6b7280',
}

function KPICard({ label, value, change, positive, sub, color, bg }: KpiCardView) {
  const badgeColor = positive ? color : '#dc2626'
  const badgeBg = positive ? bg : '#fff1f2'
  return (
    <div className="bg-white border border-[#e5e7eb] rounded-xl p-5 flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <span className="text-[12px] font-medium text-[#6b7280]">{label}</span>
        <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full`}
          style={{ color: badgeColor, background: badgeBg }}>
          {change}
        </span>
      </div>
      <div className="text-[24px] font-bold text-[#0f1117] font-mono leading-none">{value}</div>
      <div className="text-[11px] text-[#9ca3af]">{sub}</div>
    </div>
  )
}

export default function Dashboard() {
  const navigate = useNavigate()
  const [taskList, setTaskList] = useState(tasks)
  const [overview, setOverview] = useState<DashboardOverviewView | null>(null)
  const [overviewLoading, setOverviewLoading] = useState(true)
  const [overviewError, setOverviewError] = useState('')

  useEffect(() => {
    let cancelled = false
    async function loadOverview() {
      setOverviewLoading(true)
      setOverviewError('')
      try {
        const result = await fetchDashboardOverview('wow')
        if (!cancelled) setOverview(result)
      } catch (error) {
        if (!cancelled) {
          setOverview(null)
          setOverviewError(error instanceof Error ? error.message : '加载经营概览失败')
        }
      } finally {
        if (!cancelled) setOverviewLoading(false)
      }
    }
    void loadOverview()
    return () => {
      cancelled = true
    }
  }, [])

  const kpis = buildKpis(overview, overviewLoading)

  const toggleTask = (id: number) => {
    setTaskList(prev => prev.map(t => t.id === id ? { ...t, done: !t.done } : t))
  }

  const handleDiagnosisAction = (action: string) => {
    if (action.includes('定价') || action.includes('广告') || action.includes('活动')) {
      navigate('/products')
      return
    }
    navigate('/assistant')
  }

  return (
    <div className="space-y-6 max-w-[1400px]">
      {overviewError ? (
        <div className="text-[12px] text-[#dc2626] bg-[#fff1f2] border border-[#fecaca] rounded-lg px-3 py-2">
          {overviewError}
        </div>
      ) : null}
      {/* KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {kpis.map(kpi => <KPICard key={kpi.label} {...kpi} />)}
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* GMV Chart */}
        <div className="lg:col-span-2 bg-white border border-[#e5e7eb] rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-[14px] font-semibold text-[#0f1117]">GMV 趋势</h2>
              <p className="text-[11px] text-[#9ca3af] mt-0.5">近 7 日累计</p>
            </div>
            <div className="flex gap-1">
              {['7日', '14日', '30日'].map((t, i) => (
                <button key={t} className={`text-[11px] px-2.5 py-1 rounded-md transition-colors ${i === 0 ? 'bg-[#eff6ff] text-[#2563eb] font-medium' : 'text-[#6b7280] hover:bg-[#f4f5f7]'}`}>{t}</button>
              ))}
            </div>
          </div>
          <ResponsiveContainer width="100%" height={160}>
            <AreaChart data={gmvData} margin={{ top: 4, right: 4, left: -20, bottom: 0 }}>
              <defs>
                <linearGradient id="gmvGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#2563eb" stopOpacity={0.15}/>
                  <stop offset="95%" stopColor="#2563eb" stopOpacity={0}/>
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" vertical={false}/>
              <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#9ca3af' }} axisLine={false} tickLine={false}/>
              <YAxis tick={{ fontSize: 10, fill: '#9ca3af' }} axisLine={false} tickLine={false} tickFormatter={v => `¥${(v/1000).toFixed(0)}k`}/>
              <Tooltip
                contentStyle={{ border: '1px solid #e5e7eb', borderRadius: 8, fontSize: 12, boxShadow: '0 4px 12px rgba(0,0,0,0.08)' }}
                formatter={(v: number) => [`¥${v.toLocaleString()}`, 'GMV']}
              />
              <Area type="monotone" dataKey="value" stroke="#2563eb" strokeWidth={2} fill="url(#gmvGrad)" dot={false} activeDot={{ r: 4, fill: '#2563eb', strokeWidth: 0 }}/>
            </AreaChart>
          </ResponsiveContainer>
        </div>

        {/* Orders Chart */}
        <div className="bg-white border border-[#e5e7eb] rounded-xl p-5">
          <div className="mb-4">
            <h2 className="text-[14px] font-semibold text-[#0f1117]">订单与退货</h2>
            <p className="text-[11px] text-[#9ca3af] mt-0.5">本周</p>
          </div>
          <ResponsiveContainer width="100%" height={160}>
            <BarChart data={orderData} margin={{ top: 4, right: 4, left: -24, bottom: 0 }} barGap={2}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" vertical={false}/>
              <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#9ca3af' }} axisLine={false} tickLine={false}/>
              <YAxis tick={{ fontSize: 10, fill: '#9ca3af' }} axisLine={false} tickLine={false}/>
              <Tooltip contentStyle={{ border: '1px solid #e5e7eb', borderRadius: 8, fontSize: 12 }}/>
              <Bar dataKey="orders" name="订单" fill="#2563eb" radius={[3, 3, 0, 0]} maxBarSize={20}/>
              <Bar dataKey="returns" name="退货" fill="#fee2e2" radius={[3, 3, 0, 0]} maxBarSize={20}/>
            </BarChart>
          </ResponsiveContainer>
          <div className="flex items-center gap-4 mt-2">
            <div className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-[#2563eb]"/><span className="text-[11px] text-[#6b7280]">订单</span></div>
            <div className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-[#fee2e2]"/><span className="text-[11px] text-[#6b7280]">退货</span></div>
          </div>
        </div>
      </div>

      {/* AI Diagnosis + Daily Tasks */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* AI Business Diagnosis */}
        <div className="lg:col-span-2 bg-white border border-[#e5e7eb] rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <div className="w-5 h-5 rounded-md bg-gradient-to-br from-[#7c3aed] to-[#2563eb] flex items-center justify-center">
                <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                  <path d="M5 1l1.5 2.5L9 4 7 6l.5 3L5 7.5 2.5 9 3 6 1 4l2.5-.5L5 1z" fill="white"/>
                </svg>
              </div>
              <h2 className="text-[14px] font-semibold text-[#0f1117]">AI 经营诊断</h2>
            </div>
            <span className="text-[11px] text-[#9ca3af]">5 分钟前更新</span>
          </div>
          <div className="space-y-3">
            {aiDiagnosis.map((d, i) => (
              <div key={i} className={`p-4 rounded-lg border ${
                d.severity === 'warning' ? 'bg-[#fffbeb] border-[#fde68a]' :
                d.severity === 'info' ? 'bg-[#eff6ff] border-[#bfdbfe]' :
                'bg-[#f0fdf4] border-[#bbf7d0]'
              }`}>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <span className={`w-1.5 h-1.5 rounded-full shrink-0`} style={{ background: d.actionColor }}/>
                      <span className="text-[13px] font-semibold text-[#0f1117]">{d.title}</span>
                    </div>
                    <p className="text-[12px] text-[#374151] leading-relaxed">{d.desc}</p>
                  </div>
                  <button
                    onClick={() => handleDiagnosisAction(d.action)}
                    className="shrink-0 text-[11px] font-semibold px-3 py-1.5 rounded-md border transition-all hover:opacity-80 whitespace-nowrap"
                    style={{ color: d.actionColor, borderColor: d.actionColor, background: 'white' }}
                  >
                    {d.action} →
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Daily Tasks */}
        <div className="bg-white border border-[#e5e7eb] rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-[14px] font-semibold text-[#0f1117]">今日任务</h2>
            <button onClick={() => navigate('/tasks')} className="text-[11px] font-medium text-[#2563eb] hover:underline">查看任务中心</button>
          </div>
          <div className="space-y-2">
            {taskList.map(task => (
              <div
                key={task.id}
                onClick={() => toggleTask(task.id)}
                className={`flex items-start gap-2.5 p-2.5 rounded-lg cursor-pointer transition-colors hover:bg-[#f8f9fa] ${task.done ? 'opacity-50' : ''}`}
              >
                <div className={`mt-0.5 w-4 h-4 rounded border-2 shrink-0 flex items-center justify-center transition-colors ${task.done ? 'bg-[#2563eb] border-[#2563eb]' : 'border-[#d1d5db]'}`}>
                  {task.done && (
                    <svg width="9" height="7" viewBox="0 0 9 7" fill="none">
                      <path d="M1 3.5L3.5 6L8 1" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                    </svg>
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <p className={`text-[12px] leading-snug ${task.done ? 'line-through text-[#9ca3af]' : 'text-[#374151]'}`}>
                    {task.text}
                  </p>
                  <div className="flex items-center gap-2 mt-1">
                    <span className="text-[10px]" style={{ color: priorityColors[task.priority] }}>● {task.priority}</span>
                    <span className="text-[10px] text-[#9ca3af]">{task.due}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
          <div className="mt-3 pt-3 border-t border-[#f3f4f6]">
            <div className="flex items-center justify-between text-[11px] text-[#9ca3af]">
              <span>已完成 {taskList.filter(t => t.done).length}/{taskList.length}</span>
              <div className="flex-1 mx-3 h-1 bg-[#f3f4f6] rounded-full overflow-hidden">
                <div className="h-full bg-[#2563eb] rounded-full transition-all" style={{ width: `${(taskList.filter(t => t.done).length / taskList.length) * 100}%` }}/>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
