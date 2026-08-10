import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '@/auth/AuthContext'
import {
  applyProductWrite,
  confirmAutoExecRun,
  createAutoExecRun,
  createOptimizationPackage,
  createOptimizationPlan,
  createProductDiagnosis,
  createProductWritePreview,
  createTaskFromDiagnosis,
  fetchProductDetail,
  fetchProductDiagnoses,
  fetchProductWrites,
  fetchProducts,
  fetchAutoExecPolicy,
  fetchAutoExecRuns,
  patchDiagnosisReport,
  rollbackProductWrite,
  type DiagnosisReportView,
  type ProductDetailView,
  type ProductListItemView,
  type ProductWritePolicyView,
  type ProductWriteRequestView,
  type AutoExecPolicyView,
  type AutoExecRunView,
} from '@/lib/api'
import { formatCentsToYuan, formatDateTime } from '@/lib/format'
import {
  formatEvidenceChangeDesc,
  formatEvidenceValue,
  metricLabel,
} from '@/lib/metric-labels'

type SortBy = 'salesAmount' | 'salesQty' | 'aiScore'

function scoreStatus(score: number | null): { label: string; color: string; bg: string } {
  if (score == null) return { label: '未评分', color: '#6b7280', bg: '#f4f5f7' }
  if (score >= 80) return { label: '优秀', color: '#059669', bg: '#f0fdf4' }
  if (score >= 60) return { label: '良好', color: '#2563eb', bg: '#eff6ff' }
  if (score >= 40) return { label: '待优化', color: '#f59e0b', bg: '#fffbeb' }
  return { label: '危险', color: '#dc2626', bg: '#fff1f2' }
}

function trendLabel(flag: string | null): string {
  if (flag === 'up') return '↑'
  if (flag === 'down') return '↓'
  if (flag === 'flat') return '→'
  return '—'
}

function AIScoreBar({ score }: { score: number | null }) {
  if (score == null) {
    return <span className="text-[12px] text-[#9ca3af]">—</span>
  }
  const color = score >= 80 ? '#059669' : score >= 60 ? '#f59e0b' : '#dc2626'
  return (
    <div className="flex items-center gap-2">
      <div className="flex-1 h-1.5 bg-[#f3f4f6] rounded-full overflow-hidden">
        <div className="h-full rounded-full transition-all" style={{ width: `${Math.min(100, score)}%`, background: color }}/>
      </div>
      <span className="text-[12px] font-mono font-semibold w-6 text-right" style={{ color }}>{Math.round(score)}</span>
    </div>
  )
}

function EmptyBlock({ text }: { text: string }) {
  return <div className="text-[12px] text-[#9ca3af] py-3">{text}</div>
}

function ModuleCard({
  title,
  children,
  action,
}: {
  title: string
  children: ReactNode
  action?: ReactNode
}) {
  return (
    <div className="bg-white border border-[#e5e7eb] rounded-xl p-4">
      <div className="flex items-center justify-between gap-2 mb-3">
        <h3 className="text-[13px] font-semibold text-[#0f1117]">{title}</h3>
        {action}
      </div>
      {children}
    </div>
  )
}

function diagnosisStatusLabel(status: string): string {
  if (status === 'succeeded') return '新生成'
  if (status === 'reused') return '沿用近期结果'
  if (status === 'failed') return '生成失败'
  if (status === 'running') return '生成中'
  return status
}

function diagnosisPriorityLabel(priority: string): string {
  if (priority === 'high') return '高优先级'
  if (priority === 'medium') return '中优先级'
  if (priority === 'low') return '低优先级'
  return priority
}

/** 历史主行时间：08-10 12:20 */
function formatDiagnosisShortTime(iso: string): string {
  const date = new Date(iso)
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  const hours = String(date.getHours()).padStart(2, '0')
  const minutes = String(date.getMinutes()).padStart(2, '0')
  return `${month}-${day} ${hours}:${minutes}`
}

function DiagnosisBody({
  report,
}: {
  report: DiagnosisReportView | NonNullable<ProductDetailView['latestDiagnosis']>
}) {
  return (
    <div className="space-y-2 text-[12px] text-[#374151]">
      <div className="flex items-center gap-2 flex-wrap">
        <span className="text-[11px] font-semibold text-[#dc2626] bg-[#fff1f2] px-1.5 py-0.5 rounded">
          {diagnosisPriorityLabel(report.priority)}
        </span>
        <span className="text-[11px] text-[#6b7280]">{diagnosisStatusLabel(report.status)}</span>
        <span className="text-[11px] text-[#9ca3af]">{formatDateTime(report.createdAt)}</span>
        <span className="text-[11px] text-[#9ca3af] ml-auto">编号 {report.id}</span>
      </div>
      <div className="font-medium text-[#0f1117]">{report.problem}</div>
      <div>
        <div className="text-[11px] text-[#9ca3af] mb-1">原因</div>
        <ul className="list-disc pl-4 space-y-0.5 text-[#6b7280]">
          {report.reasons.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </div>
      <div>
        <div className="text-[11px] text-[#9ca3af] mb-1">建议</div>
        <ul className="list-disc pl-4 space-y-0.5 text-[#6b7280]">
          {report.suggestions.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </div>
      {'evidence' in report && report.evidence.length > 0 ? (
        <div>
          <div className="text-[11px] text-[#9ca3af] mb-1">证据</div>
          <ul className="list-disc pl-4 space-y-0.5 text-[#6b7280]">
            {report.evidence.map((item, index) => {
              const rawName = String(item.metricName ?? '')
              const label = metricLabel(rawName)
              const valueText = formatEvidenceValue(rawName, item.value)
              const changeText = formatEvidenceChangeDesc(rawName, item.changeDesc)
              return (
                <li key={`${label}-${index}`}>
                  {label}
                  {valueText ? ` = ${valueText}` : ''}
                  {changeText ? `（${changeText}）` : ''}
                </li>
              )
            })}
          </ul>
        </div>
      ) : null}
    </div>
  )
}

export default function ProductCenter() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const [list, setList] = useState<ProductListItemView[]>([])
  const [total, setTotal] = useState(0)
  const [dataUpdatedAt, setDataUpdatedAt] = useState<string | null>(null)
  const [selected, setSelected] = useState<ProductListItemView | null>(null)
  const [keyword, setKeyword] = useState('')
  const [sortBy, setSortBy] = useState<SortBy>('salesAmount')
  const [order, setOrder] = useState<'asc' | 'desc'>('desc')
  const [listLoading, setListLoading] = useState(true)
  const [listError, setListError] = useState('')
  const [detail, setDetail] = useState<ProductDetailView | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [detailError, setDetailError] = useState('')
  const [diagnoseLoading, setDiagnoseLoading] = useState(false)
  const [diagnoseMessage, setDiagnoseMessage] = useState('')
  const [diagnoseError, setDiagnoseError] = useState('')
  const [activeDiagnosis, setActiveDiagnosis] = useState<DiagnosisReportView | null>(null)
  const [diagnosisHistory, setDiagnosisHistory] = useState<DiagnosisReportView[]>([])
  const [correcting, setCorrecting] = useState(false)
  const [correctProblem, setCorrectProblem] = useState('')
  const [correctReasons, setCorrectReasons] = useState('')
  const [correctSuggestions, setCorrectSuggestions] = useState('')
  const [correctLoading, setCorrectLoading] = useState(false)
  const [correctMessage, setCorrectMessage] = useState('')
  const [correctError, setCorrectError] = useState('')
  const [createTaskLoading, setCreateTaskLoading] = useState(false)
  const [createTaskMessage, setCreateTaskMessage] = useState('')
  const [createTaskError, setCreateTaskError] = useState('')
  const [planLoading, setPlanLoading] = useState(false)
  const [planMessage, setPlanMessage] = useState('')
  const [planError, setPlanError] = useState('')
  const [packageLoading, setPackageLoading] = useState(false)
  const [packageMessage, setPackageMessage] = useState('')
  const [packageError, setPackageError] = useState('')
  const [packageTaskId, setPackageTaskId] = useState<number | null>(null)
  const [writePolicy, setWritePolicy] = useState<ProductWritePolicyView | null>(null)
  const [writeList, setWriteList] = useState<ProductWriteRequestView[]>([])
  const [writeTitleDraft, setWriteTitleDraft] = useState('')
  const [writePriceYuanDraft, setWritePriceYuanDraft] = useState('')
  const [writePricingStrategy, setWritePricingStrategy] = useState<
    'manual' | 'align_competitor_min' | 'align_competitor_median'
  >('manual')
  const [writeLoading, setWriteLoading] = useState(false)
  const [writeMessage, setWriteMessage] = useState('')
  const [writeError, setWriteError] = useState('')
  const [writeActingId, setWriteActingId] = useState<number | null>(null)
  const [autoExecPolicy, setAutoExecPolicy] = useState<AutoExecPolicyView | null>(null)
  const [autoExecRuns, setAutoExecRuns] = useState<AutoExecRunView[]>([])
  const [autoExecLoading, setAutoExecLoading] = useState(false)
  const [autoExecMessage, setAutoExecMessage] = useState('')
  const [autoExecError, setAutoExecError] = useState('')
  const [autoExecActingId, setAutoExecActingId] = useState<number | null>(null)
  const [autoExecWriteKind, setAutoExecWriteKind] = useState<
    'product_title' | 'product_price' | 'ad_create_plan'
  >('product_title')
  const [autoExecAdName, setAutoExecAdName] = useState('')
  const [autoExecAdBudgetYuan, setAutoExecAdBudgetYuan] = useState('80')
  const [autoExecAdRoas, setAutoExecAdRoas] = useState('3.5')
  const reportIdFromQuery = searchParams.get('reportId')
  const { hasRole } = useAuth()
  const canApplyWrite = hasRole('ops_lead', 'admin')

  const reloadList = useCallback(async () => {
    setListLoading(true)
    setListError('')
    try {
      const result = await fetchProducts({
        keyword: keyword.trim() || undefined,
        sortBy,
        order,
        page: 1,
        pageSize: 50,
      })
      setList(result.list)
      setTotal(result.total)
      setDataUpdatedAt(result.dataUpdatedAt)
      setSelected((prev) => {
        if (prev == null) return result.list[0] ?? null
        return result.list.find((item) => item.id === prev.id) ?? result.list[0] ?? null
      })
    } catch (error) {
      setListError(error instanceof Error ? error.message : '加载商品列表失败')
      setList([])
      setTotal(0)
    } finally {
      setListLoading(false)
    }
  }, [keyword, sortBy, order])

  useEffect(() => {
    void reloadList()
  }, [reloadList])

  const loadDetail = useCallback(async (productId: number) => {
    if (!Number.isInteger(productId) || productId <= 0) return
    setDetailLoading(true)
    setDetailError('')
    setDiagnoseMessage('')
    setDiagnoseError('')
    setPlanMessage('')
    setPlanError('')
    setPackageMessage('')
    setPackageError('')
    setPackageTaskId(null)
    setWriteMessage('')
    setWriteError('')
    try {
      const [result, history, writes] = await Promise.all([
        fetchProductDetail(productId),
        fetchProductDiagnoses(productId, 1, 5),
        fetchProductWrites(productId),
      ])
      setDetail(result)
      setDiagnosisHistory(history.list)
      setWritePolicy(writes.policy)
      setWriteList(writes.list)
      setWriteTitleDraft(result.basicInfo.productName)
      setWritePriceYuanDraft(
        result.basicInfo.priceCent != null
          ? (result.basicInfo.priceCent / 100).toFixed(2)
          : '',
      )
      try {
        const autoExec = await fetchAutoExecRuns()
        setAutoExecPolicy(autoExec.policy)
        setAutoExecRuns(autoExec.list.filter((item) => item.productId === productId).slice(0, 10))
        const allowed = autoExec.policy.allowActions || []
        if (allowed.length > 0) {
          setAutoExecWriteKind((current) =>
            allowed.includes(current)
              ? current
              : (allowed[0] as 'product_title' | 'product_price' | 'ad_create_plan'),
          )
        }
      } catch {
        const policyOnly = await fetchAutoExecPolicy().catch(() => null)
        setAutoExecPolicy(policyOnly)
      }
      setSelected((prev) =>
        prev && prev.id === result.basicInfo.id
          ? { ...prev, ...result.basicInfo }
          : result.basicInfo,
      )
      setList((prev) =>
        prev.map((item) =>
          item.id === result.basicInfo.id ? { ...item, ...result.basicInfo } : item,
        ),
      )
      setActiveDiagnosis(null)
    } catch (error) {
      setDetail(null)
      setDiagnosisHistory([])
      setDetailError(error instanceof Error ? error.message : '加载详情失败')
    } finally {
      setDetailLoading(false)
    }
  }, [])

  useEffect(() => {
    const productId = Number(searchParams.get('productId') || 0)
    if (productId > 0) {
      void loadDetail(productId)
      return
    }
    if (selected?.id) {
      void loadDetail(selected.id)
    }
    // 列表首次选中后加载详情；路由 productId 优先
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, selected?.id])

  const runDiagnosis = useCallback(
    async (forceRefresh: boolean) => {
      const productId = detail?.basicInfo.id ?? selected?.id
      if (!productId) return
      setDiagnoseLoading(true)
      setDiagnoseError('')
      setDiagnoseMessage('')
      try {
        const result = await createProductDiagnosis(productId, { forceRefresh })
        setActiveDiagnosis(result.report)
        if (result.jobStatus === 'reused') {
          setDiagnoseMessage(
            `已沿用近期结果（编号 ${result.report.reuseOfReportId ?? result.reportId}），未重新调用 AI`,
          )
        } else if (result.jobStatus === 'failed') {
          setDiagnoseError(result.report.problem || '诊断失败，可点「强制刷新」重试')
        } else {
          setDiagnoseMessage('诊断已完成')
        }
        const [freshDetail, history] = await Promise.all([
          fetchProductDetail(productId),
          fetchProductDiagnoses(productId, 1, 5),
        ])
        setDetail(freshDetail)
        setDiagnosisHistory(history.list)
      } catch (error) {
        setDiagnoseError(error instanceof Error ? error.message : '触发诊断失败')
      } finally {
        setDiagnoseLoading(false)
      }
    },
    [detail?.basicInfo.id, selected?.id],
  )

  const runCreatePlan = useCallback(async () => {
    const reportId = activeDiagnosis?.id ?? detail?.latestDiagnosis?.id
    const productId = detail?.basicInfo.id ?? selected?.id
    if (!reportId || !productId) {
      setPlanError('请先生成或选择一条诊断报告')
      return
    }
    setPlanLoading(true)
    setPlanError('')
    setPlanMessage('')
    try {
      const result = await createOptimizationPlan(reportId)
      setPlanMessage(
        result.llmMode === 'template_fallback'
          ? `方案已生成（模板回退）· 编号 ${result.planId}`
          : `方案已生成 · 编号 ${result.planId}`,
      )
      const freshDetail = await fetchProductDetail(productId)
      setDetail(freshDetail)
    } catch (error) {
      setPlanError(error instanceof Error ? error.message : '生成方案失败')
    } finally {
      setPlanLoading(false)
    }
  }, [activeDiagnosis?.id, detail?.latestDiagnosis?.id, detail?.basicInfo.id, selected?.id])

  const runCreatePackage = useCallback(async () => {
    const report = activeDiagnosis ?? detail?.latestDiagnosis
    const productId = detail?.basicInfo.id ?? selected?.id
    if (!report || !productId) {
      setPackageError('请先生成或选择一条诊断报告')
      return
    }
    if (report.status !== 'succeeded' && report.status !== 'reused') {
      setPackageError('仅可对可用诊断生成优化包')
      return
    }
    const allowNonHigh = report.priority !== 'high'
    const confirmLines = [
      `确认为诊断编号 ${report.id} 一键生成优化包？`,
      '将生成优化方案，并创建含步骤模板的任务。',
      '关键改动需人工确认，不会自动修改平台商品。',
    ]
    if (allowNonHigh) {
      confirmLines.push('当前非高优先级，将显式放宽限制后继续。')
    }
    if (!window.confirm(confirmLines.join('\n'))) return

    setPackageLoading(true)
    setPackageError('')
    setPackageMessage('')
    setPackageTaskId(null)
    try {
      const result = await createOptimizationPackage(report.id, {
        allowNonHigh: allowNonHigh || undefined,
      })
      setPackageMessage(
        `优化包已生成 · 方案 ${result.planId} · 任务 ${result.taskId} · ${result.stepCount} 步（需确认 ${result.criticalStepCount}）`,
      )
      setPackageTaskId(result.taskId)
      const freshDetail = await fetchProductDetail(productId)
      setDetail(freshDetail)
    } catch (error) {
      setPackageError(error instanceof Error ? error.message : '生成优化包失败')
    } finally {
      setPackageLoading(false)
    }
  }, [activeDiagnosis, detail?.latestDiagnosis, detail?.basicInfo.id, selected?.id])

  const reloadWrites = useCallback(async (productId: number) => {
    const writes = await fetchProductWrites(productId)
    setWritePolicy(writes.policy)
    setWriteList(writes.list)
  }, [])

  const runWritePreview = useCallback(async () => {
    const productId = detail?.basicInfo.id ?? selected?.id
    if (!productId) {
      setWriteError('请先选择商品')
      return
    }
    const title = writeTitleDraft.trim()
    if (!title) {
      setWriteError('请填写拟写入标题')
      return
    }
    setWriteLoading(true)
    setWriteError('')
    setWriteMessage('')
    try {
      const preview = await createProductWritePreview(productId, {
        actionType: 'title',
        proposedValue: title,
      })
      setWriteMessage(`预览已创建 · 编号 ${preview.id}（Mock，未写平台）`)
      await reloadWrites(productId)
    } catch (error) {
      setWriteError(error instanceof Error ? error.message : '创建写入预览失败')
    } finally {
      setWriteLoading(false)
    }
  }, [detail?.basicInfo.id, selected?.id, writeTitleDraft, reloadWrites])

  const runWritePricePreview = useCallback(async () => {
    const productId = detail?.basicInfo.id ?? selected?.id
    if (!productId) {
      setWriteError('请先选择商品')
      return
    }
    if (writePricingStrategy === 'manual') {
      const yuan = writePriceYuanDraft.trim()
      if (!yuan) {
        setWriteError('请填写拟调价（元）或选择竞品对齐策略')
        return
      }
      const yuanNumber = Number(yuan)
      if (!Number.isFinite(yuanNumber) || yuanNumber < 0) {
        setWriteError('拟调价须为非负数字（元）')
        return
      }
    }
    setWriteLoading(true)
    setWriteError('')
    setWriteMessage('')
    try {
      const preview = await createProductWritePreview(productId, {
        actionType: 'price',
        pricingStrategy: writePricingStrategy,
        ...(writePricingStrategy === 'manual'
          ? { proposedValue: Number(writePriceYuanDraft.trim()).toFixed(2) }
          : {}),
      })
      setWriteMessage(`调价预览已创建 · 编号 ${preview.id}（Mock，未写平台）`)
      await reloadWrites(productId)
    } catch (error) {
      setWriteError(error instanceof Error ? error.message : '创建调价预览失败')
    } finally {
      setWriteLoading(false)
    }
  }, [
    detail?.basicInfo.id,
    selected?.id,
    writePriceYuanDraft,
    writePricingStrategy,
    reloadWrites,
  ])

  const runAutoExecTitle = useCallback(async () => {
    const productId = detail?.basicInfo.id ?? selected?.id
    if (!productId) {
      setAutoExecError('请先选择商品')
      return
    }
    const allowed = autoExecPolicy?.allowActions || []
    if (allowed.length > 0 && !allowed.includes(autoExecWriteKind)) {
      setAutoExecError(`当前动作不在白名单：${autoExecWriteKind}`)
      return
    }

    let proposedValue: string | undefined
    let name: string | undefined
    let dailyBudgetCent: number | undefined
    let targetRoas: number | undefined

    if (autoExecWriteKind === 'product_title') {
      proposedValue = writeTitleDraft.trim()
      if (!proposedValue) {
        setAutoExecError('请先填写拟写入标题')
        return
      }
    } else if (autoExecWriteKind === 'product_price') {
      const yuan = writePriceYuanDraft.trim()
      if (!yuan) {
        setAutoExecError('请先填写拟调价（元）')
        return
      }
      const yuanNumber = Number(yuan)
      if (!Number.isFinite(yuanNumber) || yuanNumber < 0) {
        setAutoExecError('拟调价须为非负数字（元）')
        return
      }
      proposedValue = yuanNumber.toFixed(2)
    } else {
      name = autoExecAdName.trim() || `${detail?.basicInfo.productName || selected?.productName || '商品'}加投`
      const yuan = Number(autoExecAdBudgetYuan)
      if (!Number.isFinite(yuan) || yuan < 0) {
        setAutoExecError('广告日预算须为非负数字（元）')
        return
      }
      dailyBudgetCent = Math.round(yuan * 100)
      if (autoExecAdRoas.trim()) {
        const roas = Number(autoExecAdRoas)
        if (!Number.isFinite(roas) || roas < 0) {
          setAutoExecError('目标 ROAS 无效')
          return
        }
        targetRoas = roas
      }
    }

    if (
      !window.confirm(
        '将按当前自动执行模式创建 ai_auto 任务并生成 Mock 写预览（自动模式会直接应用）。是否继续？',
      )
    ) {
      return
    }
    setAutoExecLoading(true)
    setAutoExecError('')
    setAutoExecMessage('')
    try {
      const run = await createAutoExecRun({
        writeKind: autoExecWriteKind,
        productId,
        diagnosisReportId: activeDiagnosis?.id ?? detail?.latestDiagnosis?.id,
        proposedValue,
        name,
        dailyBudgetCent,
        targetRoas,
      })
      setAutoExecMessage(
        `闭环已创建 · 运行 ${run.id} · 状态 ${run.status}${
          run.taskId ? ` · 任务 ${run.taskId}` : ''
        }`,
      )
      const autoExec = await fetchAutoExecRuns()
      setAutoExecPolicy(autoExec.policy)
      setAutoExecRuns(autoExec.list.filter((item) => item.productId === productId).slice(0, 10))
      await reloadWrites(productId)
      if (run.status === 'applied') {
        await loadDetail(productId)
        await reloadList()
      }
    } catch (error) {
      setAutoExecError(error instanceof Error ? error.message : '自动执行失败')
    } finally {
      setAutoExecLoading(false)
    }
  }, [
    detail?.basicInfo.id,
    detail?.latestDiagnosis?.id,
    selected?.id,
    writeTitleDraft,
    writePriceYuanDraft,
    autoExecWriteKind,
    autoExecPolicy?.allowActions,
    autoExecAdName,
    autoExecAdBudgetYuan,
    autoExecAdRoas,
    detail?.basicInfo.productName,
    selected?.productName,
    activeDiagnosis?.id,
    reloadWrites,
    loadDetail,
    reloadList,
  ])

  const runConfirmAutoExec = useCallback(
    async (runId: number) => {
      if (!window.confirm(`确认应用自动执行 ${runId}？将调用 Mock 写应用。`)) return
      setAutoExecActingId(runId)
      setAutoExecError('')
      setAutoExecMessage('')
      try {
        const run = await confirmAutoExecRun(runId)
        setAutoExecMessage(`已确认应用 · 运行 ${run.id}`)
        const productId = detail?.basicInfo.id ?? selected?.id
        if (productId) {
          const autoExec = await fetchAutoExecRuns()
          setAutoExecPolicy(autoExec.policy)
          setAutoExecRuns(
            autoExec.list.filter((item) => item.productId === productId).slice(0, 10),
          )
          await loadDetail(productId)
          await reloadList()
          await reloadWrites(productId)
        }
      } catch (error) {
        setAutoExecError(error instanceof Error ? error.message : '确认应用失败')
      } finally {
        setAutoExecActingId(null)
      }
    },
    [detail?.basicInfo.id, selected?.id, loadDetail, reloadList, reloadWrites],
  )

  const runWriteApply = useCallback(
    async (requestId: number) => {
      const productId = detail?.basicInfo.id ?? selected?.id
      if (!productId) return
      if (!window.confirm(`确认应用写入请求 ${requestId}？仅更新本地商品镜像，不会调用真实平台。`)) {
        return
      }
      setWriteActingId(requestId)
      setWriteError('')
      setWriteMessage('')
      try {
        const applied = await applyProductWrite(productId, requestId)
        await loadDetail(productId)
        await reloadList()
        setWriteMessage(`已应用 · 编号 ${applied.id}（mock_local）`)
      } catch (error) {
        setWriteError(error instanceof Error ? error.message : '应用写入失败')
      } finally {
        setWriteActingId(null)
      }
    },
    [detail?.basicInfo.id, selected?.id, loadDetail, reloadList],
  )

  const runWriteRollback = useCallback(
    async (requestId: number) => {
      const productId = detail?.basicInfo.id ?? selected?.id
      if (!productId) return
      if (!window.confirm(`确认回滚写入请求 ${requestId}？将恢复应用前的本地镜像。`)) {
        return
      }
      setWriteActingId(requestId)
      setWriteError('')
      setWriteMessage('')
      try {
        const rolled = await rollbackProductWrite(productId, requestId)
        await loadDetail(productId)
        await reloadList()
        setWriteMessage(`已回滚 · 编号 ${rolled.id}`)
      } catch (error) {
        setWriteError(error instanceof Error ? error.message : '回滚失败')
      } finally {
        setWriteActingId(null)
      }
    },
    [detail?.basicInfo.id, selected?.id, loadDetail, reloadList],
  )

  const openCorrectForm = useCallback((report: DiagnosisReportView | NonNullable<ProductDetailView['latestDiagnosis']>) => {
    setCorrecting(true)
    setCorrectMessage('')
    setCorrectError('')
    setCorrectProblem(report.problem)
    setCorrectReasons(report.reasons.join('\n'))
    setCorrectSuggestions(report.suggestions.join('\n'))
  }, [])

  const runPatchDiagnosis = useCallback(async () => {
    const reportId = activeDiagnosis?.id ?? detail?.latestDiagnosis?.id
    const productId = detail?.basicInfo.id ?? selected?.id
    if (!reportId || !productId) {
      setCorrectError('请先选择一条诊断报告')
      return
    }
    const problem = correctProblem.trim()
    const reasons = correctReasons
      .split('\n')
      .map((item) => item.trim())
      .filter(Boolean)
    const suggestions = correctSuggestions
      .split('\n')
      .map((item) => item.trim())
      .filter(Boolean)
    if (!problem) {
      setCorrectError('问题不能为空')
      return
    }
    setCorrectLoading(true)
    setCorrectError('')
    setCorrectMessage('')
    try {
      const patched = await patchDiagnosisReport(reportId, {
        problem,
        reasons,
        suggestions,
      })
      setActiveDiagnosis(patched)
      setCorrecting(false)
      setCorrectMessage('纠偏已保存（证据未改动）')
      const [freshDetail, history] = await Promise.all([
        fetchProductDetail(productId),
        fetchProductDiagnoses(productId, 1, 5),
      ])
      setDetail(freshDetail)
      setDiagnosisHistory(history.list)
    } catch (error) {
      setCorrectError(error instanceof Error ? error.message : '纠偏保存失败')
    } finally {
      setCorrectLoading(false)
    }
  }, [
    activeDiagnosis?.id,
    detail?.latestDiagnosis?.id,
    detail?.basicInfo.id,
    selected?.id,
    correctProblem,
    correctReasons,
    correctSuggestions,
  ])

  const runCreateTaskFromDiagnosis = useCallback(async () => {
    const report = activeDiagnosis ?? detail?.latestDiagnosis
    if (!report) {
      setCreateTaskError('请先生成或选择一条诊断报告')
      return
    }
    if (report.status !== 'succeeded' && report.status !== 'reused') {
      setCreateTaskError('仅可对可用诊断创建任务')
      return
    }
    const confirmed = window.confirm(
      `确认为诊断编号 ${report.id} 创建任务草稿？\n将按建议生成步骤，不会自动修改平台商品。`,
    )
    if (!confirmed) return

    setCreateTaskLoading(true)
    setCreateTaskError('')
    setCreateTaskMessage('')
    try {
      const result = await createTaskFromDiagnosis(report.id, {
        title: report.problem.slice(0, 256),
      })
      setCreateTaskMessage(`任务已创建 · 编号 ${result.taskId}`)
    } catch (error) {
      setCreateTaskError(error instanceof Error ? error.message : '创建任务失败')
    } finally {
      setCreateTaskLoading(false)
    }
  }, [activeDiagnosis, detail?.latestDiagnosis])

  const basic = detail?.basicInfo ?? selected
  const selectedStatus = scoreStatus(basic?.aiScore ?? null)
  const diagnosisToShow = activeDiagnosis ?? detail?.latestDiagnosis ?? null
  const canCreatePlan =
    diagnosisToShow != null &&
    (diagnosisToShow.status === 'succeeded' || diagnosisToShow.status === 'reused')
  const canCorrectOrCreateTask = canCreatePlan

  return (
    <div className="space-y-4 max-w-[1400px]">
      <div className="bg-white border border-[#e5e7eb] rounded-xl p-4">
        <div className="text-[12px] font-semibold text-[#0f1117]">商品中心</div>
        <p className="text-[11px] text-[#6b7280] mt-0.5">
          列表排序 + 详情七大模块（基础 / 销售 / 流量 / 评价 / 诊断 / 方案 / 操作记录）
          {reportIdFromQuery ? ` · 来自诊断报告 #${reportIdFromQuery}` : ''}
          {dataUpdatedAt ? ` · 列表更新于 ${formatDateTime(dataUpdatedAt)}` : ''}
        </p>
      </div>

      <div className="flex items-center gap-3 flex-wrap">
        <div className="relative flex-1 max-w-xs min-w-[180px]">
          <svg className="absolute left-2.5 top-2.5 text-[#9ca3af]" width="12" height="12" viewBox="0 0 12 12" fill="none">
            <circle cx="5" cy="5" r="4" stroke="currentColor" strokeWidth="1.2"/>
            <path d="M8 8L11 11" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round"/>
          </svg>
          <input
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
            placeholder="搜索商品名称 / 编码 / 类目"
            className="w-full pl-7 pr-3 py-2 text-[12px] bg-white border border-[#e5e7eb] rounded-md focus:outline-none focus:ring-2 focus:ring-[#2563eb]/20 focus:border-[#2563eb]"
          />
        </div>
        <select
          value={sortBy}
          onChange={(event) => setSortBy(event.target.value as SortBy)}
          className="text-[12px] px-3 py-2 bg-white border border-[#e5e7eb] rounded-md text-[#374151] focus:outline-none cursor-pointer"
        >
          <option value="salesAmount">按销售额</option>
          <option value="salesQty">按销量</option>
          <option value="aiScore">按 AI 评分</option>
        </select>
        <select
          value={order}
          onChange={(event) => setOrder(event.target.value as 'asc' | 'desc')}
          className="text-[12px] px-3 py-2 bg-white border border-[#e5e7eb] rounded-md text-[#374151] focus:outline-none cursor-pointer"
        >
          <option value="desc">降序</option>
          <option value="asc">升序</option>
        </select>
        <div className="ml-auto text-[12px] text-[#6b7280]">
          {listLoading ? '加载中…' : `${total} 个商品`}
        </div>
      </div>

      {listError ? (
        <div className="text-[12px] text-[#dc2626] bg-[#fff1f2] border border-[#fecaca] rounded-lg px-3 py-2">{listError}</div>
      ) : null}

      <div className="bg-white border border-[#e5e7eb] rounded-xl overflow-hidden">
        <table className="w-full">
          <thead>
            <tr className="border-b border-[#e5e7eb] bg-[#fafafa]">
              {['商品', '价格', '销量', '销售额', '转化率', '趋势', 'AI 评分', '状态', ''].map((h) => (
                <th key={h} className="text-left text-[11px] font-semibold text-[#6b7280] px-4 py-3 whitespace-nowrap">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {!listLoading && list.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-4 py-8 text-center text-[12px] text-[#9ca3af]">暂无商品</td>
              </tr>
            ) : null}
            {list.map((product) => {
              const status = scoreStatus(product.aiScore)
              return (
                <tr
                  key={product.id}
                  onClick={() => setSelected(product)}
                  className={`border-b border-[#f3f4f6] cursor-pointer transition-colors hover:bg-[#f8f9fa] ${
                    selected?.id === product.id ? 'bg-[#eff6ff]' : ''
                  }`}
                >
                  <td className="px-4 py-3">
                    <div className="text-[13px] font-medium text-[#0f1117]">{product.productName}</div>
                    <div className="text-[10px] text-[#9ca3af] font-mono">
                      #{product.id} · {product.externalProductId}
                      {product.categoryName ? ` · ${product.categoryName}` : ''}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-[13px] font-mono text-[#374151]">
                    {product.price == null ? '—' : formatCentsToYuan(product.price)}
                  </td>
                  <td className="px-4 py-3 text-[13px] font-mono text-[#374151]">
                    {product.salesQty.toLocaleString()}
                  </td>
                  <td className="px-4 py-3 text-[13px] font-mono font-medium text-[#0f1117]">
                    {formatCentsToYuan(product.salesAmount)}
                  </td>
                  <td className="px-4 py-3 text-[12px] font-mono text-[#374151]">
                    {product.conversionRate == null
                      ? '—'
                      : `${(product.conversionRate * 100).toFixed(2)}%`}
                  </td>
                  <td className="px-4 py-3 text-[13px] text-[#374151]">{trendLabel(product.trendFlag)}</td>
                  <td className="px-4 py-3 w-28"><AIScoreBar score={product.aiScore}/></td>
                  <td className="px-4 py-3">
                    <span
                      className="text-[11px] font-medium px-2 py-0.5 rounded-full"
                      style={{ color: status.color, background: status.bg }}
                    >
                      {status.label}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      onClick={(event) => {
                        event.stopPropagation()
                        setSelected(product)
                        void loadDetail(product.id)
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

      {detailError ? (
        <div className="text-[12px] text-[#dc2626] bg-[#fff1f2] border border-[#fecaca] rounded-lg px-3 py-2">{detailError}</div>
      ) : null}
      {detailLoading ? (
        <div className="text-[12px] text-[#9ca3af] py-4 text-center">加载商品详情…</div>
      ) : null}

      {detail && basic ? (
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <h2 className="text-[14px] font-semibold text-[#0f1117]">商品详情</h2>
            <span className="text-[11px] text-[#9ca3af] font-mono">
              #{basic.id} · {basic.externalProductId}
            </span>
            <span
              className="text-[11px] font-medium px-2 py-0.5 rounded-full"
              style={{ color: selectedStatus.color, background: selectedStatus.bg }}
            >
              {selectedStatus.label}
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            <ModuleCard title="1. 基础信息">
              <div className="space-y-2 text-[12px] text-[#374151]">
                <div className="text-[13px] font-semibold text-[#0f1117]">{basic.productName}</div>
                <div className="flex justify-between"><span className="text-[#9ca3af]">类目</span><span>{basic.categoryName ?? '—'}</span></div>
                <div className="flex justify-between"><span className="text-[#9ca3af]">价格</span><span className="font-mono">{basic.price == null ? '—' : formatCentsToYuan(basic.price)}</span></div>
                <div className="flex justify-between"><span className="text-[#9ca3af]">状态</span><span>{basic.status}</span></div>
                <div className="pt-1"><AIScoreBar score={basic.aiScore}/></div>
              </div>
            </ModuleCard>

            <ModuleCard title="2. 销售表现">
              {detail.salesPerformance.metricsMissing ? (
                <EmptyBlock text="所选周期暂无销售指标" />
              ) : (
                <div className="space-y-2 text-[12px] text-[#374151]">
                  <div className="text-[11px] text-[#9ca3af]">
                    {detail.salesPerformance.rangeStart} ~ {detail.salesPerformance.rangeEnd}
                  </div>
                  <div className="flex justify-between"><span className="text-[#9ca3af]">销售额</span><span className="font-mono">{formatCentsToYuan(detail.salesPerformance.salesAmount)}</span></div>
                  <div className="flex justify-between"><span className="text-[#9ca3af]">销量</span><span className="font-mono">{detail.salesPerformance.salesQty.toLocaleString()}</span></div>
                  <div className="flex justify-between"><span className="text-[#9ca3af]">转化率</span><span className="font-mono">{detail.salesPerformance.conversionRate == null ? '—' : `${(detail.salesPerformance.conversionRate * 100).toFixed(2)}%`}</span></div>
                  <div className="flex justify-between"><span className="text-[#9ca3af]">趋势</span><span>{trendLabel(basic.trendFlag)}</span></div>
                  <div className="text-[11px] text-[#9ca3af]">日明细 {detail.salesPerformance.daily.length} 天</div>
                </div>
              )}
            </ModuleCard>

            <ModuleCard title="3. 流量分析">
              {detail.trafficAnalysis.metricsMissing ? (
                <EmptyBlock text="所选周期暂无流量指标" />
              ) : (
                <div className="space-y-2 text-[12px] text-[#374151]">
                  <div className="text-[11px] text-[#9ca3af]">
                    {detail.trafficAnalysis.rangeStart} ~ {detail.trafficAnalysis.rangeEnd}
                  </div>
                  <div className="flex justify-between"><span className="text-[#9ca3af]">搜索流量</span><span className="font-mono">{detail.trafficAnalysis.searchTraffic?.toLocaleString() ?? '—'}</span></div>
                  <div className="flex justify-between"><span className="text-[#9ca3af]">点击率均值</span><span className="font-mono">{detail.trafficAnalysis.clickRateAvg == null ? '—' : `${(detail.trafficAnalysis.clickRateAvg * 100).toFixed(2)}%`}</span></div>
                  <div className="text-[11px] text-[#9ca3af]">日明细 {detail.trafficAnalysis.daily.length} 天</div>
                </div>
              )}
            </ModuleCard>

            <ModuleCard title="4. 评价摘要">
              {detail.reviewSummary == null ? (
                <EmptyBlock text="暂无评价摘要" />
              ) : (
                <div className="space-y-2 text-[12px] text-[#374151]">
                  <div className="flex justify-between"><span className="text-[#9ca3af]">评分</span><span className="font-mono">{detail.reviewSummary.ratingAvg ?? '—'}</span></div>
                  <div className="flex justify-between"><span className="text-[#9ca3af]">评价数</span><span className="font-mono">{detail.reviewSummary.reviewCount ?? '—'}</span></div>
                  <p className="text-[#6b7280] leading-relaxed">{detail.reviewSummary.summaryText || '—'}</p>
                  <div className="text-[11px] text-[#9ca3af]">更新于 {formatDateTime(detail.reviewSummary.updatedAt)}</div>
                </div>
              )}
            </ModuleCard>

            <ModuleCard
              title="5. AI 诊断"
              action={
                <div className="flex items-center gap-2 flex-wrap justify-end">
                  <button
                    type="button"
                    disabled={diagnoseLoading}
                    onClick={() => void runDiagnosis(false)}
                    className="text-[11px] px-2 py-1 rounded-md border border-[#e5e7eb] text-[#374151] hover:bg-[#f9fafb] disabled:opacity-50"
                  >
                    {diagnoseLoading ? '诊断中…' : '触发诊断'}
                  </button>
                  <button
                    type="button"
                    disabled={diagnoseLoading}
                    onClick={() => void runDiagnosis(true)}
                    className="text-[11px] px-2 py-1 rounded-md bg-[#2563eb] text-white hover:bg-[#1d4ed8] disabled:opacity-50"
                  >
                    强制刷新
                  </button>
                  <button
                    type="button"
                    disabled={!canCorrectOrCreateTask || correctLoading || correcting}
                    onClick={() => {
                      if (diagnosisToShow) openCorrectForm(diagnosisToShow)
                    }}
                    className="text-[11px] px-2 py-1 rounded-md border border-[#e5e7eb] text-[#374151] hover:bg-[#f9fafb] disabled:opacity-50"
                  >
                    人工纠偏
                  </button>
                  <button
                    type="button"
                    disabled={!canCorrectOrCreateTask || createTaskLoading}
                    onClick={() => void runCreateTaskFromDiagnosis()}
                    className="text-[11px] px-2 py-1 rounded-md border border-[#fbbf24] text-[#92400e] bg-[#fffbeb] hover:bg-[#fef3c7] disabled:opacity-50"
                  >
                    {createTaskLoading ? '创建中…' : '创建任务'}
                  </button>
                  <button
                    type="button"
                    disabled={!canCorrectOrCreateTask || packageLoading}
                    onClick={() => void runCreatePackage()}
                    className="text-[11px] px-2 py-1 rounded-md border border-[#c4b5fd] text-[#5b21b6] bg-[#f5f3ff] hover:bg-[#ede9fe] disabled:opacity-50"
                  >
                    {packageLoading ? '生成中…' : '一键优化包'}
                  </button>
                  <button
                    type="button"
                    disabled={!detail?.basicInfo.id}
                    onClick={() => {
                      const productId = detail?.basicInfo.id
                      const reportId = diagnosisToShow?.id
                      if (!productId) return
                      const query = new URLSearchParams({
                        productId: String(productId),
                        type: 'title',
                      })
                      if (reportId != null) query.set('reportId', String(reportId))
                      navigate(`/contents?${query.toString()}`)
                    }}
                    className="text-[11px] px-2 py-1 rounded-md border border-[#bfdbfe] text-[#2563eb] bg-[#eff6ff] hover:bg-[#dbeafe] disabled:opacity-50"
                  >
                    去内容中心
                  </button>
                </div>
              }
            >
              {diagnoseMessage ? (
                <div className="text-[11px] text-[#059669] mb-2">{diagnoseMessage}</div>
              ) : null}
              {diagnoseError ? (
                <div className="text-[11px] text-[#dc2626] mb-2">{diagnoseError}</div>
              ) : null}
              {correctMessage ? (
                <div className="text-[11px] text-[#059669] mb-2">{correctMessage}</div>
              ) : null}
              {correctError ? (
                <div className="text-[11px] text-[#dc2626] mb-2">{correctError}</div>
              ) : null}
              {createTaskMessage ? (
                <div className="text-[11px] text-[#059669] mb-2 flex items-center gap-2 flex-wrap">
                  <span>{createTaskMessage}</span>
                  <button
                    type="button"
                    className="text-[#2563eb] hover:underline"
                    onClick={() => {
                      const match = createTaskMessage.match(/编号\s+(\d+)/)
                      const taskId = match?.[1]
                      if (taskId) navigate(`/tasks?taskId=${taskId}`)
                      else navigate('/tasks')
                    }}
                  >
                    前往任务中心
                  </button>
                </div>
              ) : null}
              {createTaskError ? (
                <div className="text-[11px] text-[#dc2626] mb-2">{createTaskError}</div>
              ) : null}
              {diagnosisToShow == null ? (
                <EmptyBlock text="暂无诊断报告，点击「触发诊断」生成" />
              ) : correcting ? (
                <div className="space-y-2 text-[12px]">
                  <div className="text-[11px] text-[#9ca3af]">
                    纠偏编号 {diagnosisToShow.id} · 证据保留不改 · 每行一条原因/建议
                  </div>
                  <label className="block">
                    <span className="text-[11px] text-[#9ca3af]">问题</span>
                    <textarea
                      value={correctProblem}
                      onChange={(event) => setCorrectProblem(event.target.value)}
                      rows={2}
                      className="mt-1 w-full rounded-lg border border-[#e5e7eb] px-2.5 py-2 text-[12px] text-[#0f1117]"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[11px] text-[#9ca3af]">原因（每行一条）</span>
                    <textarea
                      value={correctReasons}
                      onChange={(event) => setCorrectReasons(event.target.value)}
                      rows={3}
                      className="mt-1 w-full rounded-lg border border-[#e5e7eb] px-2.5 py-2 text-[12px] text-[#0f1117]"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[11px] text-[#9ca3af]">建议（每行一条）</span>
                    <textarea
                      value={correctSuggestions}
                      onChange={(event) => setCorrectSuggestions(event.target.value)}
                      rows={3}
                      className="mt-1 w-full rounded-lg border border-[#e5e7eb] px-2.5 py-2 text-[12px] text-[#0f1117]"
                    />
                  </label>
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      disabled={correctLoading}
                      onClick={() => void runPatchDiagnosis()}
                      className="text-[11px] px-2.5 py-1 rounded-md bg-[#2563eb] text-white hover:bg-[#1d4ed8] disabled:opacity-50"
                    >
                      {correctLoading ? '保存中…' : '保存纠偏'}
                    </button>
                    <button
                      type="button"
                      disabled={correctLoading}
                      onClick={() => {
                        setCorrecting(false)
                        setCorrectError('')
                      }}
                      className="text-[11px] px-2.5 py-1 rounded-md border border-[#e5e7eb] text-[#374151] hover:bg-[#f9fafb]"
                    >
                      取消
                    </button>
                  </div>
                </div>
              ) : (
                <DiagnosisBody report={diagnosisToShow} />
              )}
              {diagnosisHistory.length > 0 ? (
                <div className="mt-3 pt-3 border-t border-[#f3f4f6]">
                  <div className="text-[11px] text-[#9ca3af] mb-2">近期历史</div>
                  <ul className="space-y-2">
                    {diagnosisHistory.map((item) => {
                      const problemPreview =
                        item.problem.length > 48 ? `${item.problem.slice(0, 48)}…` : item.problem
                      const isActive = diagnosisToShow?.id === item.id
                      return (
                        <li key={item.id}>
                          <button
                            type="button"
                            onClick={() => setActiveDiagnosis(item)}
                            className={`text-left w-full rounded-lg border px-2.5 py-2 hover:bg-[#f9fafb] ${
                              isActive ? 'border-[#bfdbfe] bg-[#eff6ff]' : 'border-[#f3f4f6]'
                            }`}
                          >
                            <div className="text-[12px] text-[#0f1117] font-medium leading-relaxed">
                              {problemPreview}
                            </div>
                            <div className="mt-0.5 text-[11px] text-[#6b7280] leading-relaxed">
                              {formatDiagnosisShortTime(item.createdAt)}
                              {' · '}
                              {diagnosisStatusLabel(item.status)}
                              {' · '}
                              {diagnosisPriorityLabel(item.priority)}
                              <span className="text-[#9ca3af]"> · 编号 {item.id}</span>
                            </div>
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                </div>
              ) : null}
            </ModuleCard>

            <ModuleCard
              title="6. 优化方案"
              action={
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={planLoading || packageLoading || !canCreatePlan}
                    onClick={() => void runCreatePlan()}
                    className="text-[11px] px-2 py-1 rounded-md bg-[#2563eb] text-white hover:bg-[#1d4ed8] disabled:opacity-50"
                  >
                    {planLoading ? '生成中…' : '生成方案'}
                  </button>
                  <button
                    type="button"
                    disabled={planLoading || packageLoading || !canCreatePlan}
                    onClick={() => void runCreatePackage()}
                    className="text-[11px] px-2 py-1 rounded-md border border-[#c4b5fd] text-[#5b21b6] bg-[#f5f3ff] hover:bg-[#ede9fe] disabled:opacity-50"
                  >
                    {packageLoading ? '生成中…' : '一键优化包'}
                  </button>
                </div>
              }
            >
              {planMessage ? (
                <div className="text-[11px] text-[#059669] mb-2">{planMessage}</div>
              ) : null}
              {planError ? (
                <div className="text-[11px] text-[#dc2626] mb-2">{planError}</div>
              ) : null}
              {packageMessage ? (
                <div className="text-[11px] text-[#059669] mb-2 flex items-center gap-2 flex-wrap">
                  <span>{packageMessage}</span>
                  {packageTaskId != null ? (
                    <button
                      type="button"
                      className="text-[#2563eb] hover:underline"
                      onClick={() => navigate(`/tasks?taskId=${packageTaskId}`)}
                    >
                      查看任务
                    </button>
                  ) : null}
                </div>
              ) : null}
              {packageError ? (
                <div className="text-[11px] text-[#dc2626] mb-2">{packageError}</div>
              ) : null}
              {!canCreatePlan ? (
                <div className="text-[11px] text-[#9ca3af] mb-2">需先有可用诊断（新生成或沿用近期结果）</div>
              ) : (
                <div className="text-[11px] text-[#9ca3af] mb-2 flex items-center gap-2 flex-wrap">
                  <span>将基于诊断编号 {diagnosisToShow?.id} 生成方案</span>
                  {detail?.basicInfo.id ? (
                    <button
                      type="button"
                      className="text-[#2563eb] hover:underline"
                      onClick={() => {
                        const query = new URLSearchParams({
                          productId: String(detail.basicInfo.id),
                          type: 'title',
                        })
                        if (diagnosisToShow?.id != null) {
                          query.set('reportId', String(diagnosisToShow.id))
                        }
                        navigate(`/contents?${query.toString()}`)
                      }}
                    >
                      去内容中心生成文案
                    </button>
                  ) : null}
                </div>
              )}
              {detail.optimizationPlans.length === 0 ? (
                <EmptyBlock text="暂无优化方案，点击「生成方案」预览" />
              ) : (
                <div className="space-y-2">
                  {detail.optimizationPlans.map((plan) => {
                    const content =
                      plan.planContent && typeof plan.planContent === 'object' && !Array.isArray(plan.planContent)
                        ? (plan.planContent as {
                            summary?: string
                            expectedEffect?: string
                            actions?: Array<{
                              title?: string
                              detail?: string
                              ownerHint?: string
                              priority?: string
                            }>
                          })
                        : null
                    const actions = Array.isArray(content?.actions) ? content.actions : []
                    return (
                      <div key={plan.id} className="border border-[#e5e7eb] rounded-lg p-3 space-y-2">
                        <div className="text-[12px] font-medium text-[#0f1117]">{plan.planTitle}</div>
                        <div className="text-[11px] text-[#9ca3af]">
                          关联诊断编号 {plan.diagnosisReportId} · {formatDateTime(plan.createdAt)}
                        </div>
                        {content?.summary ? (
                          <p className="text-[12px] text-[#374151] leading-relaxed">{content.summary}</p>
                        ) : null}
                        {actions.length > 0 ? (
                          <div>
                            <div className="text-[11px] text-[#9ca3af] mb-1">行动项</div>
                            <ul className="space-y-1.5">
                              {actions.map((action, index) => (
                                <li
                                  key={`${plan.id}-${index}-${action.title ?? ''}`}
                                  className="text-[12px] text-[#374151]"
                                >
                                  <span className="font-medium">
                                    {action.title || `行动 ${index + 1}`}
                                  </span>
                                  {action.priority ? (
                                    <span className="text-[11px] text-[#9ca3af]">
                                      {' '}
                                      · {diagnosisPriorityLabel(action.priority)}
                                    </span>
                                  ) : null}
                                  {action.ownerHint ? (
                                    <span className="text-[11px] text-[#9ca3af]">
                                      {' '}
                                      · 建议负责人 {action.ownerHint}
                                    </span>
                                  ) : null}
                                  {action.detail ? (
                                    <div className="text-[11px] text-[#6b7280] mt-0.5 leading-relaxed">
                                      {action.detail}
                                    </div>
                                  ) : null}
                                </li>
                              ))}
                            </ul>
                          </div>
                        ) : null}
                        {content?.expectedEffect ? (
                          <div className="text-[11px] text-[#6b7280]">
                            预期效果：{content.expectedEffect}
                          </div>
                        ) : null}
                      </div>
                    )
                  })}
                </div>
              )}
            </ModuleCard>

            <ModuleCard title="受控写入（Mock）">
              <div className="text-[11px] text-[#9ca3af] mb-2">
                {writePolicy?.note || '预览 → 主管/管理员应用 → 可回滚；默认总开关关闭'}
                {writePolicy
                  ? ` · 开关 ${writePolicy.enabled ? '开' : '关'} · 可应用 ${writePolicy.canApply ? '是' : '否'} · 白名单 ${(writePolicy.allowActions || []).join(',') || '—'}`
                  : ''}
                {writePolicy?.envKillSwitch ? ' · 环境硬熔断' : ''}
                {writePolicy
                  ? ` · 调价下限 ${writePolicy.priceFloorCent != null ? formatCentsToYuan(writePolicy.priceFloorCent) : '不限'} · 上限 ${writePolicy.priceCeilingCent != null ? formatCentsToYuan(writePolicy.priceCeilingCent) : '不限'}`
                  : ''}
              </div>
              {writeMessage ? (
                <div className="text-[11px] text-[#059669] mb-2">{writeMessage}</div>
              ) : null}
              {writeError ? (
                <div className="text-[11px] text-[#dc2626] mb-2">{writeError}</div>
              ) : null}
              <div className="flex flex-wrap items-end gap-2 mb-3">
                <label className="flex-1 min-w-[200px]">
                  <span className="text-[11px] text-[#6b7280] block mb-1">拟写入标题</span>
                  <input
                    value={writeTitleDraft}
                    onChange={(event) => setWriteTitleDraft(event.target.value)}
                    className="w-full text-[12px] px-2 py-1.5 border border-[#e5e7eb] rounded-md"
                    placeholder="输入新标题后创建预览"
                  />
                </label>
                <button
                  type="button"
                  disabled={writeLoading || !detail?.basicInfo.id}
                  onClick={() => void runWritePreview()}
                  className="text-[11px] px-2 py-1.5 rounded-md bg-[#2563eb] text-white hover:bg-[#1d4ed8] disabled:opacity-50"
                >
                  {writeLoading ? '预览中…' : '创建标题预览'}
                </button>
              </div>
              <div className="flex flex-wrap items-end gap-2 mb-3">
                <label className="min-w-[140px]">
                  <span className="text-[11px] text-[#6b7280] block mb-1">调价策略</span>
                  <select
                    value={writePricingStrategy}
                    onChange={(event) =>
                      setWritePricingStrategy(
                        event.target.value as
                          | 'manual'
                          | 'align_competitor_min'
                          | 'align_competitor_median',
                      )
                    }
                    className="w-full text-[12px] px-2 py-1.5 border border-[#e5e7eb] rounded-md bg-white"
                  >
                    <option value="manual">人工指定</option>
                    <option value="align_competitor_min">对齐竞品最低</option>
                    <option value="align_competitor_median">对齐竞品中位</option>
                  </select>
                </label>
                <label className="flex-1 min-w-[140px]">
                  <span className="text-[11px] text-[#6b7280] block mb-1">
                    拟调价（元）
                    {basic?.priceCent != null
                      ? ` · 当前 ${formatCentsToYuan(basic.priceCent)}`
                      : ''}
                  </span>
                  <input
                    value={writePriceYuanDraft}
                    onChange={(event) => setWritePriceYuanDraft(event.target.value)}
                    disabled={writePricingStrategy !== 'manual'}
                    className="w-full text-[12px] px-2 py-1.5 border border-[#e5e7eb] rounded-md disabled:bg-[#f3f4f6]"
                    placeholder="如 79.90"
                  />
                </label>
                <button
                  type="button"
                  disabled={writeLoading || !detail?.basicInfo.id}
                  onClick={() => void runWritePricePreview()}
                  className="text-[11px] px-2 py-1.5 rounded-md bg-[#0f766e] text-white hover:bg-[#0d9488] disabled:opacity-50"
                >
                  {writeLoading ? '预览中…' : '创建调价预览'}
                </button>
              </div>
              {writeList.length === 0 ? (
                <EmptyBlock text="暂无写入预览；请先生成预览（应用前需在设置开启写入开关，调价需白名单含 price）" />
              ) : (
                <div className="space-y-2">
                  {writeList.map((item) => {
                    const isPrice = item.actionType === 'price'
                    const beforeName = String(item.before.productName ?? '—')
                    const afterName = String(item.after.productName ?? '—')
                    const beforePrice =
                      item.before.priceCent != null
                        ? formatCentsToYuan(Number(item.before.priceCent))
                        : '—'
                    const afterPrice =
                      item.after.priceCent != null
                        ? formatCentsToYuan(Number(item.after.priceCent))
                        : '—'
                    const pricing = item.after.pricing as
                      | { strategy?: string; clamped?: boolean }
                      | undefined
                    return (
                      <div key={item.id} className="border border-[#e5e7eb] rounded-lg p-3 text-[12px] space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-[#0f1117]">
                            {item.actionType} · {item.status} · 编号 {item.id}
                          </span>
                          <span className="text-[11px] text-[#9ca3af]">{formatDateTime(item.createdAt)}</span>
                        </div>
                        <div className="text-[#6b7280]">
                          {isPrice
                            ? `${beforePrice} → ${afterPrice}${
                                pricing?.strategy ? ` · ${pricing.strategy}` : ''
                              }${pricing?.clamped ? ' · 已钳制' : ''}`
                            : `${beforeName} → ${afterName}`}
                        </div>
                        <div className="flex gap-2 pt-1">
                          {item.status === 'preview' && canApplyWrite ? (
                            <button
                              type="button"
                              disabled={writeActingId === item.id || !writePolicy?.canApply}
                              onClick={() => void runWriteApply(item.id)}
                              className="text-[11px] px-2 py-1 rounded-md border border-[#bbf7d0] text-[#166534] bg-[#f0fdf4] disabled:opacity-50"
                            >
                              {writeActingId === item.id ? '应用中…' : '应用（Mock）'}
                            </button>
                          ) : null}
                          {item.status === 'applied' && canApplyWrite ? (
                            <button
                              type="button"
                              disabled={writeActingId === item.id}
                              onClick={() => void runWriteRollback(item.id)}
                              className="text-[11px] px-2 py-1 rounded-md border border-[#fecaca] text-[#991b1b] bg-[#fff1f2] disabled:opacity-50"
                            >
                              {writeActingId === item.id ? '回滚中…' : '回滚'}
                            </button>
                          ) : null}
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </ModuleCard>

            <ModuleCard title="建议闭环（T3-04）">
              <div className="text-[11px] text-[#9ca3af] mb-2">
                {autoExecPolicy?.note || '默认仅建议；半自动需确认；自动应用 Mock 写'}
                {autoExecPolicy
                  ? ` · 模式 ${autoExecPolicy.mode} · 白名单 ${(autoExecPolicy.allowActions || []).join(',') || '—'}`
                  : ''}
              </div>
              {autoExecMessage ? (
                <div className="text-[11px] text-[#059669] mb-2">{autoExecMessage}</div>
              ) : null}
              {autoExecError ? (
                <div className="text-[11px] text-[#dc2626] mb-2">{autoExecError}</div>
              ) : null}
              {canApplyWrite ? (
                <div className="space-y-2 mb-3">
                  <label className="block min-w-[180px]">
                    <span className="text-[11px] text-[#6b7280] block mb-1">闭环动作</span>
                    <select
                      value={autoExecWriteKind}
                      onChange={(event) =>
                        setAutoExecWriteKind(
                          event.target.value as
                            | 'product_title'
                            | 'product_price'
                            | 'ad_create_plan',
                        )
                      }
                      className="w-full text-[12px] px-2 py-1.5 border border-[#e5e7eb] rounded-md bg-white"
                    >
                      {(autoExecPolicy?.allowActions?.length
                        ? autoExecPolicy.allowActions
                        : ['product_title', 'product_price', 'ad_create_plan']
                      ).map((action) => (
                        <option key={action} value={action}>
                          {action === 'product_title'
                            ? '商品标题'
                            : action === 'product_price'
                              ? '商品调价'
                              : action === 'ad_create_plan'
                                ? '创建广告计划'
                                : action}
                        </option>
                      ))}
                    </select>
                  </label>
                  {autoExecWriteKind === 'ad_create_plan' ? (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <label>
                        <span className="text-[11px] text-[#6b7280] block mb-1">计划名称</span>
                        <input
                          value={autoExecAdName}
                          onChange={(event) => setAutoExecAdName(event.target.value)}
                          className="w-full text-[12px] px-2 py-1.5 border border-[#e5e7eb] rounded-md"
                          placeholder="可留空自动生成"
                        />
                      </label>
                      <label>
                        <span className="text-[11px] text-[#6b7280] block mb-1">日预算（元）</span>
                        <input
                          value={autoExecAdBudgetYuan}
                          onChange={(event) => setAutoExecAdBudgetYuan(event.target.value)}
                          className="w-full text-[12px] px-2 py-1.5 border border-[#e5e7eb] rounded-md"
                        />
                      </label>
                      <label>
                        <span className="text-[11px] text-[#6b7280] block mb-1">目标 ROAS</span>
                        <input
                          value={autoExecAdRoas}
                          onChange={(event) => setAutoExecAdRoas(event.target.value)}
                          className="w-full text-[12px] px-2 py-1.5 border border-[#e5e7eb] rounded-md"
                        />
                      </label>
                    </div>
                  ) : null}
                  <button
                    type="button"
                    disabled={autoExecLoading || !detail?.basicInfo.id}
                    onClick={() => void runAutoExecTitle()}
                    className="text-[11px] px-2 py-1.5 rounded-md bg-[#7c2d12] text-white hover:bg-[#9a3412] disabled:opacity-50"
                  >
                    {autoExecLoading
                      ? '执行中…'
                      : autoExecWriteKind === 'product_title'
                        ? '用当前标题启动闭环'
                        : autoExecWriteKind === 'product_price'
                          ? '用当前调价启动闭环'
                          : '启动广告计划闭环'}
                  </button>
                </div>
              ) : (
                <div className="text-[11px] text-[#9ca3af] mb-3">需主管/管理员启动闭环</div>
              )}
              {autoExecRuns.length === 0 ? (
                <EmptyBlock text="暂无本商品自动执行记录" />
              ) : (
                <div className="space-y-2">
                  {autoExecRuns.map((item) => (
                    <div
                      key={item.id}
                      className="border border-[#e5e7eb] rounded-lg p-3 text-[12px] space-y-1"
                    >
                      <div className="flex justify-between gap-2">
                        <span className="font-medium">
                          {item.writeKind} · {item.status} · 运行 {item.id}
                          {item.taskId != null ? ` · 任务 ${item.taskId}` : ''}
                        </span>
                        <span className="text-[11px] text-[#9ca3af]">
                          {formatDateTime(item.createdAt)}
                        </span>
                      </div>
                      {item.errorMessage ? (
                        <div className="text-[#dc2626] text-[11px]">{item.errorMessage}</div>
                      ) : null}
                      {item.status === 'pending_confirm' && canApplyWrite ? (
                        <button
                          type="button"
                          disabled={autoExecActingId === item.id}
                          onClick={() => void runConfirmAutoExec(item.id)}
                          className="text-[11px] px-2 py-1 rounded-md border border-[#bbf7d0] text-[#166534] bg-[#f0fdf4] disabled:opacity-50"
                        >
                          {autoExecActingId === item.id ? '应用中…' : '确认应用'}
                        </button>
                      ) : null}
                    </div>
                  ))}
                </div>
              )}
            </ModuleCard>

            <ModuleCard title="7. 操作记录">
              {detail.operationLogs.length === 0 ? (
                <EmptyBlock text="暂无操作记录" />
              ) : (
                <div className="space-y-2">
                  {detail.operationLogs.map((log) => (
                    <div key={log.id} className="flex items-start justify-between gap-3 text-[12px]">
                      <div>
                        <div className="font-medium text-[#374151]">{log.actionType}</div>
                        <div className="text-[#6b7280]">{log.actionDetail || '—'}</div>
                      </div>
                      <div className="text-[11px] text-[#9ca3af] shrink-0">{formatDateTime(log.createdAt)}</div>
                    </div>
                  ))}
                </div>
              )}
            </ModuleCard>
          </div>
        </div>
      ) : null}
    </div>
  )
}
