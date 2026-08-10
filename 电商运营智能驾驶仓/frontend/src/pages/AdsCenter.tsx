import { useCallback, useEffect, useState } from 'react'
import { useAuth } from '@/auth/AuthContext'
import {
  applyAdWrite,
  createAdWritePreview,
  fetchAdCampaigns,
  fetchAdWrites,
  fetchPlatformConnections,
  fetchProducts,
  rollbackAdWrite,
  type AdCampaignView,
  type AdWritePolicyView,
  type AdWriteRequestView,
  type PlatformConnectionView,
  type ProductListItemView,
} from '@/lib/api'
import { formatCentsToYuan, formatDateTime } from '@/lib/format'

export default function AdsCenter() {
  const { hasRole } = useAuth()
  const canApply = hasRole('ops_lead') || hasRole('admin')

  const [policy, setPolicy] = useState<AdWritePolicyView | null>(null)
  const [campaigns, setCampaigns] = useState<AdCampaignView[]>([])
  const [writes, setWrites] = useState<AdWriteRequestView[]>([])
  const [connections, setConnections] = useState<PlatformConnectionView[]>([])
  const [products, setProducts] = useState<ProductListItemView[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [actingId, setActingId] = useState<number | null>(null)
  const [previewLoading, setPreviewLoading] = useState(false)

  const [actionType, setActionType] = useState<'create_plan' | 'adjust_budget'>('create_plan')
  const [connectionId, setConnectionId] = useState('')
  const [productId, setProductId] = useState('')
  const [campaignId, setCampaignId] = useState('')
  const [planName, setPlanName] = useState('')
  const [budgetYuan, setBudgetYuan] = useState('80')
  const [targetRoas, setTargetRoas] = useState('3.5')

  const reload = useCallback(async () => {
    const [campaignResult, writeResult, connectionList, productResult] = await Promise.all([
      fetchAdCampaigns(),
      fetchAdWrites(),
      fetchPlatformConnections(),
      fetchProducts({ page: 1, pageSize: 50 }),
    ])
    setPolicy(campaignResult.policy)
    setCampaigns(campaignResult.list)
    setWrites(writeResult.list)
    setConnections(connectionList)
    setProducts(productResult.list)
    if (!connectionId && connectionList[0]) {
      setConnectionId(String(connectionList[0].id))
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      setLoading(true)
      setError('')
      try {
        await reload()
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : '加载投放数据失败')
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [reload])

  useEffect(() => {
    if (connectionId || connections.length === 0) return
    setConnectionId(String(connections[0]!.id))
  }, [connectionId, connections])

  const runPreview = async () => {
    const conn = Number(connectionId)
    if (!Number.isFinite(conn) || conn < 1) {
      setError('请选择平台连接')
      return
    }
    const yuan = Number(budgetYuan)
    if (!Number.isFinite(yuan) || yuan < 0) {
      setError('日预算须为非负数字（元）')
      return
    }
    const roas = targetRoas.trim() ? Number(targetRoas) : undefined
    if (roas != null && (!Number.isFinite(roas) || roas < 0)) {
      setError('目标 ROAS 无效')
      return
    }
    if (actionType === 'create_plan' && !planName.trim()) {
      setError('请填写计划名称')
      return
    }
    if (actionType === 'adjust_budget' && !campaignId) {
      setError('请选择要调整的广告计划')
      return
    }

    setPreviewLoading(true)
    setError('')
    setMessage('')
    try {
      const preview = await createAdWritePreview({
        actionType,
        connectionId: conn,
        dailyBudgetCent: Math.round(yuan * 100),
        targetRoas: roas,
        ...(actionType === 'create_plan'
          ? {
              name: planName.trim(),
              ...(productId ? { productId: Number(productId) } : {}),
            }
          : { campaignId: Number(campaignId) }),
      })
      setMessage(`预览已创建 · 编号 ${preview.id}（Mock，未写广告平台）`)
      await reload()
    } catch (err) {
      setError(err instanceof Error ? err.message : '创建投放预览失败')
    } finally {
      setPreviewLoading(false)
    }
  }

  const runApply = async (requestId: number) => {
    if (!window.confirm(`确认应用投放请求 ${requestId}？仅更新本地投放镜像，不会调用真实广告平台。`)) {
      return
    }
    setActingId(requestId)
    setError('')
    setMessage('')
    try {
      const applied = await applyAdWrite(requestId)
      setMessage(`已应用 · 编号 ${applied.id}（mock_local）`)
      await reload()
    } catch (err) {
      setError(err instanceof Error ? err.message : '应用投放失败')
    } finally {
      setActingId(null)
    }
  }

  const runRollback = async (requestId: number) => {
    if (!window.confirm(`确认回滚投放请求 ${requestId}？`)) return
    setActingId(requestId)
    setError('')
    setMessage('')
    try {
      const rolled = await rollbackAdWrite(requestId)
      setMessage(`已回滚 · 编号 ${rolled.id}`)
      await reload()
    } catch (err) {
      setError(err instanceof Error ? err.message : '回滚失败')
    } finally {
      setActingId(null)
    }
  }

  return (
    <div className="space-y-4 max-w-5xl">
      <div className="bg-white border border-[#e5e7eb] rounded-xl p-4">
        <div className="text-[13px] font-semibold text-[#0f1117]">受控投放（Mock）</div>
        <div className="text-[11px] text-[#9ca3af] mt-1">
          {policy?.note || '预览 → 主管/管理员应用 → 可回滚；默认总开关关闭'}
          {policy
            ? ` · 开关 ${policy.enabled ? '开' : '关'} · 可应用 ${policy.canApply ? '是' : '否'} · 白名单 ${(policy.allowActions || []).join(',') || '—'}`
            : ''}
          {policy?.envKillSwitch ? ' · 环境硬熔断' : ''}
          {policy
            ? ` · 日预算上限 ${policy.maxDailyBudgetCent != null ? formatCentsToYuan(policy.maxDailyBudgetCent) : '不限'} · ROAS 下限 ${policy.minTargetRoas ?? '不限'}`
            : ''}
        </div>
        {message ? <div className="text-[11px] text-[#059669] mt-2">{message}</div> : null}
        {error ? <div className="text-[11px] text-[#dc2626] mt-2">{error}</div> : null}
      </div>

      <div className="bg-white border border-[#e5e7eb] rounded-xl p-4 space-y-3">
        <div className="text-[13px] font-semibold text-[#0f1117]">创建写入预览</div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label>
            <span className="text-[11px] text-[#6b7280] block mb-1">动作</span>
            <select
              value={actionType}
              onChange={(event) =>
                setActionType(event.target.value as 'create_plan' | 'adjust_budget')
              }
              className="w-full text-[12px] px-2 py-1.5 border border-[#e5e7eb] rounded-md bg-white"
            >
              <option value="create_plan">创建计划</option>
              <option value="adjust_budget">调整日预算</option>
            </select>
          </label>
          <label>
            <span className="text-[11px] text-[#6b7280] block mb-1">平台连接</span>
            <select
              value={connectionId}
              onChange={(event) => setConnectionId(event.target.value)}
              className="w-full text-[12px] px-2 py-1.5 border border-[#e5e7eb] rounded-md bg-white"
            >
              <option value="">请选择</option>
              {connections.map((item) => (
                <option key={item.id} value={item.id}>
                  #{item.id} {item.storeName || item.platformCode}
                </option>
              ))}
            </select>
          </label>
          {actionType === 'create_plan' ? (
            <>
              <label>
                <span className="text-[11px] text-[#6b7280] block mb-1">计划名称</span>
                <input
                  value={planName}
                  onChange={(event) => setPlanName(event.target.value)}
                  className="w-full text-[12px] px-2 py-1.5 border border-[#e5e7eb] rounded-md"
                  placeholder="如 羽绒服加投"
                />
              </label>
              <label>
                <span className="text-[11px] text-[#6b7280] block mb-1">关联商品（可选）</span>
                <select
                  value={productId}
                  onChange={(event) => setProductId(event.target.value)}
                  className="w-full text-[12px] px-2 py-1.5 border border-[#e5e7eb] rounded-md bg-white"
                >
                  <option value="">不关联</option>
                  {products.map((item) => (
                    <option key={item.id} value={item.id}>
                      #{item.id} {item.productName}
                    </option>
                  ))}
                </select>
              </label>
            </>
          ) : (
            <label className="sm:col-span-2">
              <span className="text-[11px] text-[#6b7280] block mb-1">广告计划</span>
              <select
                value={campaignId}
                onChange={(event) => setCampaignId(event.target.value)}
                className="w-full text-[12px] px-2 py-1.5 border border-[#e5e7eb] rounded-md bg-white"
              >
                <option value="">请选择</option>
                {campaigns
                  .filter((item) => item.status !== 'archived')
                  .map((item) => (
                    <option key={item.id} value={item.id}>
                      #{item.id} {item.name} · {formatCentsToYuan(item.dailyBudgetCent)}/日
                    </option>
                  ))}
              </select>
            </label>
          )}
          <label>
            <span className="text-[11px] text-[#6b7280] block mb-1">日预算（元）</span>
            <input
              value={budgetYuan}
              onChange={(event) => setBudgetYuan(event.target.value)}
              className="w-full text-[12px] px-2 py-1.5 border border-[#e5e7eb] rounded-md"
              placeholder="80"
            />
          </label>
          <label>
            <span className="text-[11px] text-[#6b7280] block mb-1">目标 ROAS</span>
            <input
              value={targetRoas}
              onChange={(event) => setTargetRoas(event.target.value)}
              className="w-full text-[12px] px-2 py-1.5 border border-[#e5e7eb] rounded-md"
              placeholder="3.5"
            />
          </label>
        </div>
        <button
          type="button"
          disabled={previewLoading || loading}
          onClick={() => void runPreview()}
          className="text-[11px] px-3 py-1.5 rounded-md bg-[#0f766e] text-white hover:bg-[#0d9488] disabled:opacity-50"
        >
          {previewLoading ? '预览中…' : '创建投放预览'}
        </button>
      </div>

      <div className="bg-white border border-[#e5e7eb] rounded-xl p-4">
        <div className="text-[13px] font-semibold text-[#0f1117] mb-3">广告计划</div>
        {loading ? (
          <div className="text-[12px] text-[#9ca3af]">加载中…</div>
        ) : campaigns.length === 0 ? (
          <div className="text-[12px] text-[#9ca3af]">暂无计划；创建并应用预览后出现在此</div>
        ) : (
          <div className="space-y-2">
            {campaigns.map((item) => (
              <div
                key={item.id}
                className="border border-[#e5e7eb] rounded-lg p-3 text-[12px] flex flex-wrap justify-between gap-2"
              >
                <div>
                  <div className="font-medium text-[#0f1117]">
                    #{item.id} {item.name} · {item.status}
                  </div>
                  <div className="text-[#6b7280] mt-0.5">
                    日预算 {formatCentsToYuan(item.dailyBudgetCent)}
                    {item.targetRoas != null ? ` · 目标 ROAS ${item.targetRoas}` : ''}
                    {item.mockRealizedRoas != null
                      ? ` · 模拟 ROAS ${item.mockRealizedRoas}`
                      : ''}
                    {item.externalRef ? ` · ${item.externalRef}` : ''}
                  </div>
                </div>
                <div className="text-[11px] text-[#9ca3af]">{formatDateTime(item.updatedAt)}</div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="bg-white border border-[#e5e7eb] rounded-xl p-4">
        <div className="text-[13px] font-semibold text-[#0f1117] mb-3">写入请求</div>
        {writes.length === 0 ? (
          <div className="text-[12px] text-[#9ca3af]">暂无写入预览</div>
        ) : (
          <div className="space-y-2">
            {writes.map((item) => {
              const afterName = String(item.after.name ?? '—')
              const afterBudget =
                item.after.dailyBudgetCent != null
                  ? formatCentsToYuan(Number(item.after.dailyBudgetCent))
                  : '—'
              const afterRoas =
                item.after.mockRealizedRoas != null
                  ? String(item.after.mockRealizedRoas)
                  : item.after.targetRoas != null
                    ? String(item.after.targetRoas)
                    : '—'
              return (
                <div key={item.id} className="border border-[#e5e7eb] rounded-lg p-3 text-[12px] space-y-1">
                  <div className="flex justify-between gap-2">
                    <span className="font-medium">
                      {item.actionType} · {item.status} · 编号 {item.id}
                      {item.campaignId != null ? ` · 计划 ${item.campaignId}` : ''}
                    </span>
                    <span className="text-[11px] text-[#9ca3af]">{formatDateTime(item.createdAt)}</span>
                  </div>
                  <div className="text-[#6b7280]">
                    {afterName} · 日预算 {afterBudget} · ROAS {afterRoas}
                  </div>
                  <div className="flex gap-2 pt-1">
                    {item.status === 'preview' && canApply ? (
                      <button
                        type="button"
                        disabled={actingId === item.id || !policy?.canApply}
                        onClick={() => void runApply(item.id)}
                        className="text-[11px] px-2 py-1 rounded-md border border-[#bbf7d0] text-[#166534] bg-[#f0fdf4] disabled:opacity-50"
                      >
                        {actingId === item.id ? '应用中…' : '应用（Mock）'}
                      </button>
                    ) : null}
                    {item.status === 'applied' && canApply ? (
                      <button
                        type="button"
                        disabled={actingId === item.id}
                        onClick={() => void runRollback(item.id)}
                        className="text-[11px] px-2 py-1 rounded-md border border-[#fecaca] text-[#991b1b] bg-[#fff1f2] disabled:opacity-50"
                      >
                        {actingId === item.id ? '回滚中…' : '回滚'}
                      </button>
                    ) : null}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
