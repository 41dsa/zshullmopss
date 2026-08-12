import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '@/auth/AuthContext'
import {
  fetchAiConfig,
  fetchAgentMarketCatalog,
  fetchAuditLogs,
  fetchPlatformConnections,
  fetchPlatformSyncJob,
  fetchUsers,
  changePasswordRequest,
  saveAiConfig,
  savePlatformConnection,
  triggerPlatformSync,
  probeAgentMarketProvider,
  updateAgentMarketCatalog,
  updateUserRoles,
  type AgentCatalogItem,
  type AuditLogItem,
  type MemberUser,
  type PlatformConnectionView,
  type PlatformSyncJobView,
} from '@/lib/api'
import type { RoleCode } from '@/types'
import {
  AUDIT_MODULE_FILTER_OPTIONS,
  auditActionLabel,
  auditModuleLabel,
  auditSummaryLabel,
} from '@/lib/audit-labels'

function formatSyncTime(iso: string | null): string {
  if (!iso) return '尚未同步'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return date.toLocaleString('zh-CN', { hour12: false })
}

const AUTO_EXEC_ALLOW_ACTION_PRESETS = [
  'product_title',
  'product_price',
  'ad_create_plan',
  'product_title,product_price',
  'product_title,ad_create_plan',
  'product_price,ad_create_plan',
  'product_title,product_price,ad_create_plan',
] as const

const PLATFORM_WRITE_ALLOW_ACTION_PRESETS = [
  'title',
  'price',
  'title,price',
  'title,main_image,detail',
  'title,main_image,detail,price',
] as const

/** 将已保存白名单归一到下拉预设值，避免 select 无匹配项 */
function normalizeAutoExecAllowActions(raw: string): string {
  const normalized = [
    ...new Set(
      raw
        .split(',')
        .map((item) => item.trim().toLowerCase())
        .filter(Boolean),
    ),
  ].sort()
  const joined = normalized.join(',')
  const matched = AUTO_EXEC_ALLOW_ACTION_PRESETS.find((preset) => {
    const presetParts = preset.split(',').sort().join(',')
    return presetParts === joined
  })
  return matched ?? (joined || 'product_title')
}

function normalizePlatformWriteAllowActions(raw: string): string {
  const normalized = [
    ...new Set(
      raw
        .split(',')
        .map((item) => item.trim().toLowerCase())
        .filter(Boolean),
    ),
  ].sort()
  const joined = normalized.join(',')
  const matched = PLATFORM_WRITE_ALLOW_ACTION_PRESETS.find((preset) => {
    const presetParts = preset.split(',').sort().join(',')
    return presetParts === joined
  })
  return matched ?? (joined || 'title')
}

function syncJobStatusLabel(status: string): string {
  const map: Record<string, string> = {
    pending: '排队中',
    running: '进行中',
    success: '已完成',
    failed: '失败',
  }
  return map[status] ?? status
}

function formatSyncJobLine(job: PlatformSyncJobView): string {
  const title = job.title?.trim() || '平台数据同步'
  return `#${job.jobId} ${title} · ${syncJobStatusLabel(job.status)}`
}

type SettingsTab = 'account' | 'platform' | 'members' | 'ai' | 'agents' | 'audit'

const ALL_ROLES: { code: RoleCode; label: string }[] = [
  { code: 'operator', label: '运营人员' },
  { code: 'ops_lead', label: '运营主管' },
  { code: 'boss', label: '老板' },
  { code: 'admin', label: '管理员' },
]

function parseSettingsTab(raw: string | null): SettingsTab {
  if (
    raw === 'account' ||
    raw === 'members' ||
    raw === 'ai' ||
    raw === 'agents' ||
    raw === 'audit' ||
    raw === 'platform'
  ) {
    return raw
  }
  return 'account'
}

function roleLabel(code: RoleCode | string): string {
  return ALL_ROLES.find((item) => item.code === code)?.label ?? code
}

const PLATFORM_LABELS: Record<string, string> = {
  douyin: '抖音',
  pinduoduo: '拼多多',
  xiaohongshu: '小红书',
}

function platformLabel(code: string): string {
  return PLATFORM_LABELS[code] ?? code
}

/**
 * 系统设置入口页。
 * 「账号安全」Tab：修改登录密码，全员可用。
 * 「平台连接」Tab：复用 /platform/*，仅 admin。
 * 「权限管理」Tab：复用 /users*，仅 admin。
 * 「AI 配置」Tab：复用 /settings/ai-config，仅 admin。
 * 「Agent 市场」Tab：复用 /agent-market/*，仅 admin。
 * 「审计日志」Tab：复用 /settings/audit-logs，仅 admin。
 */
export default function Settings() {
  const { hasRole, user } = useAuth()
  const isAdmin = hasRole('admin')
  const [searchParams, setSearchParams] = useSearchParams()
  const navigate = useNavigate()
  const [tab, setTab] = useState<SettingsTab>(() => {
    const fromQuery = parseSettingsTab(searchParams.get('tab'))
    if (!hasRole('admin') && fromQuery !== 'account') return 'account'
    return fromQuery
  })
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [changingPassword, setChangingPassword] = useState(false)
  const [passwordError, setPasswordError] = useState('')
  const [platformCode, setPlatformCode] = useState('douyin')
  const [storeName, setStoreName] = useState('驾驶舱官方旗舰店')
  const [credential, setCredential] = useState('')
  const [syncEnabled, setSyncEnabled] = useState(true)
  const [connection, setConnection] = useState<PlatformConnectionView | null>(null)
  const [connections, setConnections] = useState<PlatformConnectionView[]>([])
  const [platformLoading, setPlatformLoading] = useState(false)
  const [platformError, setPlatformError] = useState('')
  const [savingConnection, setSavingConnection] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const [syncJob, setSyncJob] = useState<PlatformSyncJobView | null>(null)
  const [aiMode, setAiMode] = useState('http')
  const [aiModel, setAiModel] = useState('deepseek-chat')
  const [temperature, setTemperature] = useState('0.3')
  const [aiBaseUrl, setAiBaseUrl] = useState('')
  const [aiApiKey, setAiApiKey] = useState('')
  const [aiTimeoutSeconds, setAiTimeoutSeconds] = useState('30')
  const [aiHasApiKey, setAiHasApiKey] = useState(false)
  const [platformWriteEnabled, setPlatformWriteEnabled] = useState('0')
  const [platformWriteAllowActions, setPlatformWriteAllowActions] = useState('title')
  const [platformWriteAllowConnectionIds, setPlatformWriteAllowConnectionIds] = useState('*')
  const [platformWritePriceFloorCent, setPlatformWritePriceFloorCent] = useState('100')
  const [platformWritePriceCeilingCent, setPlatformWritePriceCeilingCent] = useState('')
  const [adWriteEnabled, setAdWriteEnabled] = useState('0')
  const [adWriteAllowActions, setAdWriteAllowActions] = useState('create_plan,adjust_budget')
  const [adWriteAllowConnectionIds, setAdWriteAllowConnectionIds] = useState('*')
  const [adWriteMaxDailyBudgetCent, setAdWriteMaxDailyBudgetCent] = useState('500000')
  const [adWriteMinTargetRoas, setAdWriteMinTargetRoas] = useState('2')
  const [autoExecMode, setAutoExecMode] = useState('suggest_only')
  const [autoExecAllowActions, setAutoExecAllowActions] = useState('product_title')
  const [autoExecAllowConnectionIds, setAutoExecAllowConnectionIds] = useState('*')
  const [agentCollabEnabled, setAgentCollabEnabled] = useState('1')
  const [agentCollabMaxRounds, setAgentCollabMaxRounds] = useState('4')
  const [externalWorkflowCozeEnabled, setExternalWorkflowCozeEnabled] = useState('0')
  const [externalWorkflowDifyEnabled, setExternalWorkflowDifyEnabled] = useState('0')
  const [externalWorkflowOnError, setExternalWorkflowOnError] = useState('skip')
  const [externalWorkflowDifyApiBase, setExternalWorkflowDifyApiBase] = useState(
    'https://api.dify.ai/v1',
  )
  const [externalWorkflowDifyApiKey, setExternalWorkflowDifyApiKey] = useState('')
  const [hasExternalWorkflowDifyApiKey, setHasExternalWorkflowDifyApiKey] = useState(false)
  const [externalWorkflowCozeApiBase, setExternalWorkflowCozeApiBase] = useState(
    'https://api.coze.cn',
  )
  const [externalWorkflowCozeApiKey, setExternalWorkflowCozeApiKey] = useState('')
  const [hasExternalWorkflowCozeApiKey, setHasExternalWorkflowCozeApiKey] = useState(false)
  const [aiLoading, setAiLoading] = useState(false)
  const [aiError, setAiError] = useState('')
  const [savingAi, setSavingAi] = useState(false)
  const [savedTip, setSavedTip] = useState('')
  const [agentCatalog, setAgentCatalog] = useState<AgentCatalogItem[]>([])
  const [agentsLoading, setAgentsLoading] = useState(false)
  const [agentsError, setAgentsError] = useState('')
  const [savingAgentCode, setSavingAgentCode] = useState<string | null>(null)
  const [probingAgentCode, setProbingAgentCode] = useState<string | null>(null)
  const [probeTips, setProbeTips] = useState<Record<string, string>>({})
  const [quotaDrafts, setQuotaDrafts] = useState<Record<string, string>>({})
  const [workflowIdDrafts, setWorkflowIdDrafts] = useState<Record<string, string>>({})
  const [difyModeDrafts, setDifyModeDrafts] = useState<Record<string, string>>({})
  const [difyApiKeyDrafts, setDifyApiKeyDrafts] = useState<Record<string, string>>({})
  const [members, setMembers] = useState<MemberUser[]>([])
  const [membersTotal, setMembersTotal] = useState(0)
  const [membersKeyword, setMembersKeyword] = useState('')
  const [membersKeywordApplied, setMembersKeywordApplied] = useState('')
  const [membersLoading, setMembersLoading] = useState(false)
  const [membersError, setMembersError] = useState('')
  const [editingUserId, setEditingUserId] = useState<number | null>(null)
  const [draftRoles, setDraftRoles] = useState<RoleCode[]>([])
  const [savingRoles, setSavingRoles] = useState(false)
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([])
  const [auditTotal, setAuditTotal] = useState(0)
  const [auditModule, setAuditModule] = useState('')
  const [auditModuleApplied, setAuditModuleApplied] = useState('')
  const [auditPage, setAuditPage] = useState(1)
  const [auditLoading, setAuditLoading] = useState(false)
  const [auditError, setAuditError] = useState('')
  const auditPageSize = 20

  const connectionStatus = connection?.connectionStatus === 'connected' ? 'connected' : 'disconnected'

  const tabs: { id: SettingsTab; label: string; adminOnly?: boolean }[] = [
    { id: 'account', label: '账号安全' },
    { id: 'platform', label: '平台连接', adminOnly: true },
    { id: 'members', label: '权限管理', adminOnly: true },
    { id: 'ai', label: 'AI 配置', adminOnly: true },
    { id: 'agents', label: 'Agent 市场', adminOnly: true },
    { id: 'audit', label: '审计日志', adminOnly: true },
  ]

  const visibleTabs = tabs.filter((item) => !item.adminOnly || isAdmin)

  const switchTab = (next: SettingsTab) => {
    setTab(next)
    setSavedTip('')
    setPasswordError('')
    const nextParams = new URLSearchParams(searchParams)
    nextParams.set('tab', next)
    setSearchParams(nextParams, { replace: true })
  }

  useEffect(() => {
    const fromQuery = parseSettingsTab(searchParams.get('tab'))
    if (!isAdmin && fromQuery !== 'account') {
      setTab('account')
      const nextParams = new URLSearchParams(searchParams)
      nextParams.set('tab', 'account')
      setSearchParams(nextParams, { replace: true })
      return
    }
    setTab(fromQuery)
  }, [searchParams, isAdmin, setSearchParams])

  async function handleChangePassword() {
    setPasswordError('')
    setSavedTip('')
    const trimmedNew = newPassword.trim()
    const trimmedConfirm = confirmPassword.trim()
    if (!currentPassword) {
      setPasswordError('请输入当前密码')
      return
    }
    if (trimmedNew.length < 8) {
      setPasswordError('新密码至少 8 位')
      return
    }
    if (trimmedNew !== trimmedConfirm) {
      setPasswordError('两次输入的新密码不一致')
      return
    }
    if (currentPassword === trimmedNew) {
      setPasswordError('新密码不能与当前密码相同')
      return
    }
    setChangingPassword(true)
    try {
      const usernameForLogin = user?.username || ''
      await changePasswordRequest(currentPassword, trimmedNew)
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
      const loginPrefill = {
        tip: `密码已更新，已填入账号 ${usernameForLogin}，可直接登录`,
        username: usernameForLogin,
        password: trimmedNew,
      }
      // 先写入再跳转：避免 logout 触发守卫无 state 跳登录页把回填冲掉
      sessionStorage.setItem('cockpit_login_prefill', JSON.stringify(loginPrefill))
      navigate('/login', { replace: true, state: loginPrefill })
    } catch (error) {
      setPasswordError(error instanceof Error ? error.message : '修改密码失败')
    } finally {
      setChangingPassword(false)
    }
  }

  useEffect(() => {
    if (!isAdmin || tab !== 'members') return
    let cancelled = false
    async function loadMembers() {
      setMembersLoading(true)
      setMembersError('')
      try {
        const result = await fetchUsers({
          page: 1,
          pageSize: 50,
          keyword: membersKeywordApplied || undefined,
        })
        if (!cancelled) {
          setMembers(result.list)
          setMembersTotal(result.total)
        }
      } catch (error) {
        if (!cancelled) setMembersError(error instanceof Error ? error.message : '加载成员失败')
      } finally {
        if (!cancelled) setMembersLoading(false)
      }
    }
    void loadMembers()
    return () => {
      cancelled = true
    }
  }, [isAdmin, tab, membersKeywordApplied])

  useEffect(() => {
    if (!isAdmin || tab !== 'platform') return
    let cancelled = false
    async function loadConnections() {
      setPlatformLoading(true)
      setPlatformError('')
      try {
        const list = await fetchPlatformConnections()
        if (cancelled) return
        setConnections(list)
        const matched = list.find((item) => item.platformCode === platformCode) ?? list[0] ?? null
        setConnection(matched)
        if (matched) {
          setPlatformCode(matched.platformCode)
          setStoreName(matched.storeName || '')
          setSyncEnabled(matched.syncEnabled)
        }
      } catch (error) {
        if (!cancelled) setPlatformError(error instanceof Error ? error.message : '加载平台连接失败')
      } finally {
        if (!cancelled) setPlatformLoading(false)
      }
    }
    void loadConnections()
    return () => {
      cancelled = true
    }
    // 仅在进入平台 Tab 时拉取；切换平台码由下方 select 处理
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin, tab])

  const applyConnectionForm = (item: PlatformConnectionView | null, code: string) => {
    setPlatformCode(code)
    if (item) {
      setConnection(item)
      setStoreName(item.storeName || '')
      setSyncEnabled(item.syncEnabled)
    } else {
      setConnection(null)
      setStoreName('')
      setSyncEnabled(true)
      setCredential('')
    }
  }
  useEffect(() => {
    if (!isAdmin || tab !== 'ai') return
    let cancelled = false
    async function loadAiConfig() {
      setAiLoading(true)
      setAiError('')
      try {
        const result = await fetchAiConfig()
        if (cancelled) return
        setAiMode(result.mode)
        setAiModel(result.model)
        setTemperature(result.temperature)
        setAiBaseUrl(result.baseUrl)
        setAiTimeoutSeconds(result.timeoutSeconds)
        setAiHasApiKey(result.hasApiKey)
        setAiApiKey('')
        setPlatformWriteEnabled(result.platformWriteEnabled)
        setPlatformWriteAllowActions(result.platformWriteAllowActions)
        setPlatformWriteAllowConnectionIds(result.platformWriteAllowConnectionIds)
        setPlatformWritePriceFloorCent(result.platformWritePriceFloorCent)
        setPlatformWritePriceCeilingCent(result.platformWritePriceCeilingCent)
        setAdWriteEnabled(result.adWriteEnabled)
        setAdWriteAllowActions(result.adWriteAllowActions)
        setAdWriteAllowConnectionIds(result.adWriteAllowConnectionIds)
        setAdWriteMaxDailyBudgetCent(result.adWriteMaxDailyBudgetCent)
        setAdWriteMinTargetRoas(result.adWriteMinTargetRoas)
        setAutoExecMode(result.autoExecMode)
        setAutoExecAllowActions(result.autoExecAllowActions)
        setAutoExecAllowConnectionIds(result.autoExecAllowConnectionIds)
        setAgentCollabEnabled(result.agentCollabEnabled)
        setAgentCollabMaxRounds(result.agentCollabMaxRounds)
        setExternalWorkflowCozeEnabled(result.externalWorkflowCozeEnabled)
        setExternalWorkflowDifyEnabled(result.externalWorkflowDifyEnabled)
        setExternalWorkflowOnError(result.externalWorkflowOnError)
        setExternalWorkflowDifyApiBase(result.externalWorkflowDifyApiBase)
        setExternalWorkflowDifyApiKey('')
        setHasExternalWorkflowDifyApiKey(result.hasExternalWorkflowDifyApiKey)
        setExternalWorkflowCozeApiBase(result.externalWorkflowCozeApiBase)
        setExternalWorkflowCozeApiKey('')
        setHasExternalWorkflowCozeApiKey(result.hasExternalWorkflowCozeApiKey)
      } catch (error) {
        if (!cancelled) setAiError(error instanceof Error ? error.message : '加载 AI 配置失败')
      } finally {
        if (!cancelled) setAiLoading(false)
      }
    }
    void loadAiConfig()
    return () => {
      cancelled = true
    }
  }, [isAdmin, tab])

  useEffect(() => {
    if (!isAdmin || tab !== 'agents') return
    let cancelled = false
    async function loadAgentCatalog() {
      setAgentsLoading(true)
      setAgentsError('')
      try {
        const result = await fetchAgentMarketCatalog()
        if (cancelled) return
        setAgentCatalog(result.list)
        const drafts: Record<string, string> = {}
        const workflowDrafts: Record<string, string> = {}
        const difyModes: Record<string, string> = {}
        const difyKeys: Record<string, string> = {}
        for (const item of result.list) {
          drafts[item.agentCode] = String(item.quotaDaily)
          if (item.provider === 'coze') {
            const workflowId =
              item.providerConfig?.workflowId ??
              item.providerConfig?.workflow_id ??
              item.providerConfig?.botId ??
              item.providerConfig?.bot_id
            workflowDrafts[item.agentCode] =
              typeof workflowId === 'string' ? workflowId : ''
          }
          if (item.provider === 'dify') {
            const mode = item.providerConfig?.mode
            difyModes[item.agentCode] =
              typeof mode === 'string' && mode.trim() ? mode.trim() : 'chat'
            difyKeys[item.agentCode] = ''
          }
        }
        setQuotaDrafts(drafts)
        setWorkflowIdDrafts(workflowDrafts)
        setDifyModeDrafts(difyModes)
        setDifyApiKeyDrafts(difyKeys)
      } catch (error) {
        if (!cancelled) {
          setAgentsError(error instanceof Error ? error.message : '加载 Agent 市场失败')
        }
      } finally {
        if (!cancelled) setAgentsLoading(false)
      }
    }
    void loadAgentCatalog()
    return () => {
      cancelled = true
    }
  }, [isAdmin, tab])

  useEffect(() => {
    if (!isAdmin || tab !== 'audit') return
    let cancelled = false
    async function loadAuditLogs() {
      setAuditLoading(true)
      setAuditError('')
      try {
        const result = await fetchAuditLogs({
          page: auditPage,
          pageSize: auditPageSize,
          module: auditModuleApplied || undefined,
        })
        if (cancelled) return
        setAuditLogs(result.list)
        setAuditTotal(result.total)
      } catch (error) {
        if (!cancelled) setAuditError(error instanceof Error ? error.message : '加载审计日志失败')
      } finally {
        if (!cancelled) setAuditLoading(false)
      }
    }
    void loadAuditLogs()
    return () => {
      cancelled = true
    }
  }, [isAdmin, tab, auditPage, auditModuleApplied])

  const openRoleEditor = (member: MemberUser) => {
    setEditingUserId(member.id)
    setDraftRoles([...member.roleCodes])
    setSavedTip('')
  }

  const toggleDraftRole = (code: RoleCode) => {
    setDraftRoles((current) =>
      current.includes(code) ? current.filter((item) => item !== code) : [...current, code],
    )
  }

  const handleSaveRoles = async () => {
    if (editingUserId == null) return
    if (draftRoles.length === 0) {
      setMembersError('至少保留一个角色')
      return
    }
    setSavingRoles(true)
    setMembersError('')
    try {
      const result = await updateUserRoles(editingUserId, draftRoles)
      setMembers((current) =>
        current.map((item) =>
          item.id === result.userId ? { ...item, roleCodes: result.roleCodes } : item,
        ),
      )
      setEditingUserId(null)
      setSavedTip('角色已更新')
    } catch (error) {
      setMembersError(error instanceof Error ? error.message : '角色更新失败')
    } finally {
      setSavingRoles(false)
    }
  }

  const handleSaveAiConfig = async () => {
    const temp = Number(temperature)
    if (!Number.isFinite(temp) || temp < 0 || temp > 2) {
      setAiError('Temperature 需在 0–2 之间')
      return
    }
    const timeout = Number(aiTimeoutSeconds)
    if (!Number.isFinite(timeout) || timeout < 1 || timeout > 300) {
      setAiError('超时秒数需在 1–300 之间')
      return
    }
    if (!aiModel.trim()) {
      setAiError('模型不能为空')
      return
    }
    setSavingAi(true)
    setAiError('')
    try {
      await saveAiConfig({
        mode: aiMode,
        model: aiModel.trim(),
        temperature: String(temp),
        baseUrl: aiBaseUrl.trim(),
        timeoutSeconds: String(Math.round(timeout)),
        apiKey: aiApiKey,
        platformWriteEnabled,
        platformWriteAllowActions: platformWriteAllowActions.trim() || 'title',
        platformWriteAllowConnectionIds: platformWriteAllowConnectionIds.trim() || '*',
        platformWritePriceFloorCent: platformWritePriceFloorCent.trim(),
        platformWritePriceCeilingCent: platformWritePriceCeilingCent.trim(),
        adWriteEnabled,
        adWriteAllowActions: adWriteAllowActions.trim() || 'create_plan,adjust_budget',
        adWriteAllowConnectionIds: adWriteAllowConnectionIds.trim() || '*',
        adWriteMaxDailyBudgetCent: adWriteMaxDailyBudgetCent.trim(),
        adWriteMinTargetRoas: adWriteMinTargetRoas.trim(),
        autoExecMode,
        autoExecAllowActions: autoExecAllowActions.trim() || 'product_title',
        autoExecAllowConnectionIds: autoExecAllowConnectionIds.trim() || '*',
        agentCollabEnabled,
        agentCollabMaxRounds: agentCollabMaxRounds.trim() || '4',
        externalWorkflowCozeEnabled,
        externalWorkflowDifyEnabled,
        externalWorkflowOnError,
        externalWorkflowDifyApiBase: externalWorkflowDifyApiBase.trim() || 'https://api.dify.ai/v1',
        externalWorkflowDifyApiKey,
        externalWorkflowCozeApiBase: externalWorkflowCozeApiBase.trim() || 'https://api.coze.cn',
        externalWorkflowCozeApiKey,
      })
      if (aiApiKey.trim()) {
        setAiHasApiKey(true)
        setAiApiKey('')
      }
      if (externalWorkflowDifyApiKey.trim()) {
        setHasExternalWorkflowDifyApiKey(true)
        setExternalWorkflowDifyApiKey('')
      }
      if (externalWorkflowCozeApiKey.trim()) {
        setHasExternalWorkflowCozeApiKey(true)
        setExternalWorkflowCozeApiKey('')
      }
      setSavedTip('AI / 写入 / 协作 / 外部工作流已保存；Worker 约 30 秒内拉取 LLM 配置')
    } catch (error) {
      setAiError(error instanceof Error ? error.message : '保存 AI 配置失败')
    } finally {
      setSavingAi(false)
    }
  }

  const applyAgentCatalogUpdate = async (
    agentCode: string,
    body: {
      enabled?: boolean
      quotaDaily?: number
      providerConfig?: Record<string, unknown>
    },
  ) => {
    setSavingAgentCode(agentCode)
    setAgentsError('')
    setSavedTip('')
    try {
      const updated = await updateAgentMarketCatalog(agentCode, body)
      setAgentCatalog((current) =>
        current.map((item) => (item.agentCode === agentCode ? updated : item)),
      )
      setQuotaDrafts((current) => ({
        ...current,
        [agentCode]: String(updated.quotaDaily),
      }))
      if (updated.provider === 'coze') {
        const workflowId =
          updated.providerConfig?.workflowId ??
          updated.providerConfig?.workflow_id ??
          updated.providerConfig?.botId ??
          updated.providerConfig?.bot_id
        setWorkflowIdDrafts((current) => ({
          ...current,
          [agentCode]: typeof workflowId === 'string' ? workflowId : '',
        }))
      }
      if (updated.provider === 'dify') {
        const mode = updated.providerConfig?.mode
        setDifyModeDrafts((current) => ({
          ...current,
          [agentCode]:
            typeof mode === 'string' && mode.trim() ? mode.trim() : 'chat',
        }))
        setDifyApiKeyDrafts((current) => ({ ...current, [agentCode]: '' }))
      }
      setSavedTip(`已更新 ${updated.name}（${updated.enabled ? '已上架' : '已下架'}）`)
    } catch (error) {
      setAgentsError(error instanceof Error ? error.message : '更新 Agent 失败')
    } finally {
      setSavingAgentCode(null)
    }
  }

  const runProviderProbe = async (agentCode: string, forceMock = false) => {
    setProbingAgentCode(agentCode)
    setAgentsError('')
    setSavedTip('')
    try {
      const result = await probeAgentMarketProvider(agentCode, { forceMock })
      const targetPart = result.target?.summary ? ` · ${result.target.summary}` : ''
      let tip = result.ok
        ? `连通成功${result.mocked ? '（Mock）' : ''} · ${result.latencyMs ?? '—'}ms${targetPart}`
        : `连通失败：${result.message}${targetPart}`
      if (result.ok && result.providerEnabled === false) {
        tip += ` · 注意：AI 配置里该 Provider 总开关仍关闭，场景入口不会出现；请开启「${
          String(result.provider || '').toLowerCase() === 'coze' ? 'Coze' : 'Dify'
        } 开关」并保存`
      }
      setProbeTips((current) => ({ ...current, [agentCode]: tip }))
      setSavedTip(`${agentCode}: ${tip}`)
    } catch (error) {
      setAgentsError(error instanceof Error ? error.message : '探测失败')
    } finally {
      setProbingAgentCode(null)
    }
  }

  const handleSaveConnection = async () => {
    const trimmed = credential.trim()
    if (!trimmed && !connection?.hasCredential) {
      setPlatformError('请填写授权凭证（不会在接口回传明文）')
      return
    }
    setSavingConnection(true)
    setPlatformError('')
    setSavedTip('')
    try {
      const saved = await savePlatformConnection({
        platformCode,
        storeName: storeName.trim() || undefined,
        ...(trimmed ? { authCredential: trimmed } : {}),
        syncEnabled,
      })
      setConnection(saved)
      setConnections((current) => {
        const others = current.filter((item) => item.platformCode !== saved.platformCode)
        return [...others, saved].sort((a, b) => a.id - b.id)
      })
      setCredential('')
      setSavedTip(
        trimmed
          ? `已保存「${platformLabel(saved.platformCode)}」连接，凭证已加密存储`
          : `已更新「${platformLabel(saved.platformCode)}」连接（沿用已保存凭证）`,
      )
    } catch (error) {
      setPlatformError(error instanceof Error ? error.message : '保存失败')
    } finally {
      setSavingConnection(false)
    }
  }

  const handleTriggerSync = async () => {
    if (!connection || connection.connectionStatus !== 'connected') {
      setPlatformError('请先保存并连接平台后再同步')
      return
    }
    if (!connection.syncEnabled) {
      setPlatformError('同步已关闭，请勾选「启用同步」并保存后再触发')
      return
    }
    setSyncing(true)
    setPlatformError('')
    setSavedTip('')
    setSyncJob(null)
    try {
      const started = await triggerPlatformSync('full', connection.id)
      let latest: PlatformSyncJobView = {
        jobId: started.jobId,
        status: started.status,
        jobType: 'full',
        title: `${platformLabel(connection.platformCode)}${
          connection.storeName ? `「${connection.storeName}」` : ''
        }全量同步`,
        connectionId: connection.id,
        platformCode: connection.platformCode,
        storeName: connection.storeName,
      }
      setSyncJob(latest)

      const terminal = new Set(['success', 'failed'])
      const maxAttempts = 40
      for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
        latest = await fetchPlatformSyncJob(started.jobId)
        setSyncJob(latest)
        if (terminal.has(latest.status)) {
          break
        }
        await new Promise((resolve) => setTimeout(resolve, 500))
      }

      const list = await fetchPlatformConnections()
      setConnections(list)
      const refreshed = list.find((item) => item.id === connection.id) ?? null
      setConnection(refreshed)
      if (latest.status === 'success') {
        const updatedAt =
          typeof latest.stats?.dataUpdatedAt === 'string'
            ? latest.stats.dataUpdatedAt
            : latest.finishedAt
        setSavedTip(
          updatedAt
            ? `「${platformLabel(connection.platformCode)}」同步成功（任务 #${latest.jobId}），数据更新时间 ${formatSyncTime(updatedAt)}`
            : `「${platformLabel(connection.platformCode)}」同步成功（任务 #${latest.jobId}）`,
        )
      } else if (latest.status === 'failed') {
        setPlatformError(latest.errorMessage || `同步失败（任务 #${latest.jobId}）`)
      } else {
        setPlatformError(`同步仍在进行中（任务 #${latest.jobId}，状态 ${latest.status}）`)
      }
    } catch (error) {
      setPlatformError(error instanceof Error ? error.message : '触发同步失败')
    } finally {
      setSyncing(false)
    }
  }

  return (
    <div className="space-y-4 max-w-[1400px]">
      <div className="flex flex-wrap items-center gap-1 bg-white border border-[#e5e7eb] rounded-xl p-1">
        {visibleTabs.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => switchTab(item.id)}
            className={`min-w-[5.5rem] flex-1 py-2 px-2 rounded-lg text-[12px] font-medium transition-all ${
              tab === item.id ? 'bg-[#2563eb] text-white' : 'text-[#6b7280] hover:bg-[#f4f5f7]'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {savedTip ? (
        <div className="text-[12px] text-[#16a34a] bg-[#f0fdf4] border border-[#bbf7d0] rounded-lg px-3 py-2">
          {savedTip}
        </div>
      ) : null}

      {tab === 'account' ? (
        <div className="bg-white border border-[#e5e7eb] rounded-xl p-5 space-y-4 max-w-lg">
          <div>
            <div className="text-[14px] font-semibold text-[#0f1117]">修改登录密码</div>
            <div className="text-[12px] text-[#6b7280] mt-1">
              当前账号：{user?.username || '-'}（{user?.displayName || '-'}）
            </div>
          </div>
          {passwordError ? (
            <div className="text-[12px] text-[#dc2626] bg-[#fff1f2] border border-[#fecdd3] rounded-lg px-3 py-2">
              {passwordError}
            </div>
          ) : null}
          <label className="block space-y-1.5">
            <span className="text-[12px] text-[#6b7280]">当前密码</span>
            <input
              type="password"
              value={currentPassword}
              onChange={(event) => setCurrentPassword(event.target.value)}
              autoComplete="current-password"
              className="w-full h-9 px-3 rounded-lg border border-[#e5e7eb] text-[13px] outline-none focus:border-[#2563eb]"
            />
          </label>
          <label className="block space-y-1.5">
            <span className="text-[12px] text-[#6b7280]">新密码（至少 8 位）</span>
            <input
              type="password"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              autoComplete="new-password"
              className="w-full h-9 px-3 rounded-lg border border-[#e5e7eb] text-[13px] outline-none focus:border-[#2563eb]"
            />
          </label>
          <label className="block space-y-1.5">
            <span className="text-[12px] text-[#6b7280]">确认新密码</span>
            <input
              type="password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              autoComplete="new-password"
              className="w-full h-9 px-3 rounded-lg border border-[#e5e7eb] text-[13px] outline-none focus:border-[#2563eb]"
            />
          </label>
          <button
            type="button"
            disabled={changingPassword}
            onClick={() => void handleChangePassword()}
            className="h-9 px-4 rounded-lg bg-[#2563eb] text-white text-[13px] font-medium disabled:opacity-60"
          >
            {changingPassword ? '保存中...' : '保存新密码'}
          </button>
          <div className="text-[11px] text-[#9ca3af]">深链 /settings?tab=account；接口 POST /auth/change-password</div>
        </div>
      ) : null}

      {isAdmin && tab === 'platform' ? (
        <div className="space-y-3">
          {platformError ? (
            <div className="text-[12px] text-[#dc2626] bg-[#fff1f2] border border-[#fecdd3] rounded-lg px-3 py-2">
              {platformError}
            </div>
          ) : null}
          {platformLoading ? (
            <div className="bg-white border border-[#e5e7eb] rounded-xl p-6 text-[12px] text-[#6b7280]">
              加载平台连接...
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <div className="lg:col-span-2 bg-white border border-[#e5e7eb] rounded-xl p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-[14px] font-semibold text-[#0f1117]">平台连接入口</h2>
                    <p className="text-[11px] text-[#9ca3af] mt-0.5">
                      可同时配置多个平台（按平台码各一条）；凭证加密存储，GET 不回传明文
                      {connection?.hasCredential ? '（当前平台已保存凭证，可不重复填写）' : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className={`w-1.5 h-1.5 rounded-full ${connectionStatus === 'connected' ? 'bg-[#22c55e]' : 'bg-[#dc2626]'}`} />
                    <span className={`text-[11px] font-medium ${connectionStatus === 'connected' ? 'text-[#16a34a]' : 'text-[#dc2626]'}`}>
                      {connectionStatus === 'connected' ? '已连接' : '未连接'}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] font-medium text-[#6b7280] block mb-1.5">平台</label>
                    <select
                      value={platformCode}
                      onChange={(event) => {
                        const code = event.target.value
                        const matched = connections.find((item) => item.platformCode === code) ?? null
                        applyConnectionForm(matched, code)
                      }}
                      className="w-full text-[12px] px-3 py-2 bg-[#f8f9fa] border border-[#e5e7eb] rounded-md"
                    >
                      <option value="douyin">抖音</option>
                      <option value="pinduoduo">拼多多</option>
                      <option value="xiaohongshu">小红书</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] font-medium text-[#6b7280] block mb-1.5">店铺名称</label>
                    <input
                      value={storeName}
                      onChange={(event) => setStoreName(event.target.value)}
                      className="w-full text-[12px] px-3 py-2 bg-[#f8f9fa] border border-[#e5e7eb] rounded-md"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-medium text-[#6b7280] block mb-1.5">授权凭证</label>
                  <textarea
                    value={credential}
                    onChange={(event) => setCredential(event.target.value)}
                    rows={3}
                    placeholder={
                      connection?.hasCredential
                        ? '已有加密凭证；留空则沿用，填写则覆盖更新'
                        : '粘贴 Access Token / App Secret（保存后加密入库，接口不回传明文）'
                    }
                    className="w-full text-[12px] px-3 py-2 bg-[#f8f9fa] border border-[#e5e7eb] rounded-md resize-none"
                  />
                </div>

                <label className="inline-flex items-center gap-2 text-[12px] text-[#374151]">
                  <input
                    type="checkbox"
                    checked={syncEnabled}
                    onChange={(event) => setSyncEnabled(event.target.checked)}
                  />
                  启用同步
                </label>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => void handleSaveConnection()}
                    disabled={savingConnection}
                    className="px-4 py-2 text-[12px] font-semibold bg-[#2563eb] text-white rounded-lg hover:bg-[#1d4ed8] disabled:opacity-50"
                  >
                    {savingConnection ? '保存中...' : '保存连接'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleTriggerSync()}
                    disabled={
                      syncing ||
                      !connection ||
                      connection.connectionStatus !== 'connected' ||
                      !connection.syncEnabled
                    }
                    className="px-4 py-2 text-[12px] font-semibold border border-[#e5e7eb] rounded-lg hover:bg-[#f8f9fa] disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {syncing ? '同步中...' : '触发同步'}
                  </button>
                </div>
              </div>

              <div className="bg-white border border-[#e5e7eb] rounded-xl p-5 space-y-3">
                <h3 className="text-[13px] font-semibold text-[#0f1117]">已配置平台</h3>
                {connections.length === 0 ? (
                  <p className="text-[12px] text-[#9ca3af]">尚未保存任何平台连接</p>
                ) : (
                  <ul className="space-y-2">
                    {connections.map((item) => (
                      <li key={item.id}>
                        <button
                          type="button"
                          onClick={() => applyConnectionForm(item, item.platformCode)}
                          className={`w-full text-left rounded-lg border px-3 py-2 ${
                            connection?.id === item.id
                              ? 'border-[#2563eb] bg-[#eff6ff]'
                              : 'border-[#e5e7eb] hover:bg-[#f8f9fa]'
                          }`}
                        >
                          <div className="text-[12px] font-medium text-[#0f1117]">
                            {platformLabel(item.platformCode)}
                            {item.storeName ? ` · ${item.storeName}` : ''}
                          </div>
                          <div className="text-[11px] text-[#6b7280] mt-0.5">
                            {item.connectionStatus === 'connected' ? '已连接' : '未连接'}
                            {' · '}
                            {item.lastSyncStatus || '未同步'}
                            {' · '}
                            {formatSyncTime(item.lastSyncAt)}
                          </div>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                <div className="border-t border-[#e5e7eb] pt-3 space-y-2">
                  <h3 className="text-[13px] font-semibold text-[#0f1117]">当前编辑状态</h3>
                  <div className="text-[12px] text-[#374151] flex justify-between">
                    <span>最近同步</span>
                    <span className="font-mono">{formatSyncTime(connection?.lastSyncAt ?? null)}</span>
                  </div>
                  <div className="text-[12px] text-[#374151] flex justify-between">
                    <span>同步结果</span>
                    <span>{connection?.lastSyncStatus || '—'}</span>
                  </div>
                  <div className="text-[12px] text-[#374151] flex justify-between">
                    <span>同步开关</span>
                    <span>{connection?.syncEnabled ? '开启' : '关闭'}</span>
                  </div>
                </div>
                {syncJob ? (
                  <div className="text-[12px] text-[#374151] flex justify-between gap-3">
                    <span className="shrink-0">当前任务</span>
                    <span className="text-right">{formatSyncJobLine(syncJob)}</span>
                  </div>
                ) : null}
                {connection?.lastErrorMessage ? (
                  <div className="text-[12px] text-[#dc2626]">{connection.lastErrorMessage}</div>
                ) : null}
                <div className="text-[11px] text-[#9ca3af] pt-2 border-t border-[#f3f4f6]">
                  凭证仅服务端加密存储；同步由 MockAdapter 写入本地经营数据，无平台写操作。
                </div>
              </div>
            </div>
          )}
        </div>
      ) : null}

      {isAdmin && tab === 'members' ? (
        <div className="space-y-3">
          {membersError ? (
            <div className="text-[12px] text-[#dc2626] bg-[#fff1f2] border border-[#fecdd3] rounded-lg px-3 py-2">
              {membersError}
            </div>
          ) : null}
          <div className="bg-white border border-[#e5e7eb] rounded-xl overflow-hidden">
            <div className="px-5 pt-5 pb-4 border-b border-[#e5e7eb] space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-[14px] font-semibold text-[#0f1117]">权限管理入口</h2>
                  <p className="text-[11px] text-[#9ca3af] mt-0.5">
                    查看成员并分配角色（复用用户与权限 API）；侧栏与本页仅 admin 可访问
                  </p>
                </div>
                <span className="text-[11px] text-[#6b7280]">共 {membersTotal} 人</span>
              </div>
              <form
                className="flex flex-wrap gap-2"
                onSubmit={(event) => {
                  event.preventDefault()
                  setEditingUserId(null)
                  setMembersKeywordApplied(membersKeyword.trim())
                }}
              >
                <input
                  value={membersKeyword}
                  onChange={(event) => setMembersKeyword(event.target.value)}
                  placeholder="按用户名 / 显示名搜索"
                  className="flex-1 min-w-[200px] text-[12px] px-3 py-2 bg-[#f8f9fa] border border-[#e5e7eb] rounded-md"
                />
                <button
                  type="submit"
                  className="px-3 py-2 text-[12px] font-medium bg-[#2563eb] text-white rounded-lg hover:bg-[#1d4ed8]"
                >
                  搜索
                </button>
                {membersKeywordApplied ? (
                  <button
                    type="button"
                    onClick={() => {
                      setMembersKeyword('')
                      setMembersKeywordApplied('')
                      setEditingUserId(null)
                    }}
                    className="px-3 py-2 text-[12px] font-medium border border-[#e5e7eb] rounded-lg hover:bg-[#f8f9fa]"
                  >
                    清空
                  </button>
                ) : null}
              </form>
            </div>
            <table className="w-full">
              <thead>
                <tr className="border-b border-[#e5e7eb] bg-[#fafafa]">
                  {['用户名', '显示名', '角色', '操作'].map((header) => (
                    <th key={header} className="text-left text-[11px] font-semibold text-[#6b7280] px-4 py-3">{header}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {membersLoading ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-6 text-[12px] text-[#6b7280] text-center">加载成员中...</td>
                  </tr>
                ) : null}
                {!membersLoading && members.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-6 text-[12px] text-[#6b7280] text-center">
                      {membersKeywordApplied ? '无匹配成员' : '暂无成员'}
                    </td>
                  </tr>
                ) : null}
                {members.map((member) => (
                  <tr key={member.id} className="border-b border-[#f3f4f6] align-top">
                    <td className="px-4 py-3 text-[12px] font-mono text-[#374151]">{member.username}</td>
                    <td className="px-4 py-3 text-[13px] text-[#0f1117]">{member.displayName}</td>
                    <td className="px-4 py-3">
                      {editingUserId === member.id ? (
                        <div className="flex flex-wrap gap-2">
                          {ALL_ROLES.map((role) => (
                            <label key={role.code} className="inline-flex items-center gap-1 text-[11px] text-[#374151]">
                              <input
                                type="checkbox"
                                checked={draftRoles.includes(role.code)}
                                onChange={() => toggleDraftRole(role.code)}
                              />
                              {role.label}
                              <span className="text-[#9ca3af]">({role.code})</span>
                            </label>
                          ))}
                        </div>
                      ) : (
                        <div className="flex gap-1 flex-wrap">
                          {member.roleCodes.map((role) => (
                            <span
                              key={role}
                              className="text-[10px] bg-[#f4f5f7] text-[#374151] px-2 py-0.5 rounded"
                              title={role}
                            >
                              {roleLabel(role)}
                            </span>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {editingUserId === member.id ? (
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={savingRoles}
                            onClick={() => void handleSaveRoles()}
                            className="text-[11px] text-[#2563eb] hover:underline disabled:opacity-50"
                          >
                            {savingRoles ? '保存中...' : '保存'}
                          </button>
                          <button
                            type="button"
                            disabled={savingRoles}
                            onClick={() => setEditingUserId(null)}
                            className="text-[11px] text-[#6b7280] hover:underline"
                          >
                            取消
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => openRoleEditor(member)}
                          className="text-[11px] text-[#2563eb] hover:underline"
                        >
                          分配角色
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="px-5 py-3 text-[11px] text-[#9ca3af] border-t border-[#f3f4f6]">
              复用 GET /users、PUT /users/:id/roles；保护最后一个管理员；深链 /settings?tab=members
            </div>
          </div>
        </div>
      ) : null}

      {isAdmin && tab === 'ai' ? (
        <div className="space-y-3 max-w-xl">
          {aiError ? (
            <div className="text-[12px] text-[#dc2626] bg-[#fff1f2] border border-[#fecdd3] rounded-lg px-3 py-2">
              {aiError}
            </div>
          ) : null}
          {aiLoading ? (
            <div className="bg-white border border-[#e5e7eb] rounded-xl p-6 text-[12px] text-[#6b7280]">
              加载 AI 配置...
            </div>
          ) : (
            <div className="bg-white border border-[#e5e7eb] rounded-xl p-5 space-y-4">
              <div>
                <h2 className="text-[14px] font-semibold text-[#0f1117]">AI 配置</h2>
                <p className="text-[11px] text-[#9ca3af] mt-0.5">
                  配置模型与调用参数（GET/PUT /settings/ai-config）；API Key 加密存储，接口不回传明文
                </p>
              </div>

              <div>
                <label className="text-[11px] font-medium text-[#6b7280] block mb-1.5">调用模式</label>
                <select
                  value={aiMode}
                  onChange={(event) => setAiMode(event.target.value)}
                  className="w-full text-[12px] px-3 py-2 bg-[#f8f9fa] border border-[#e5e7eb] rounded-md"
                >
                  <option value="http">http（真实 LLM）</option>
                  <option value="mock">mock（本地模拟）</option>
                </select>
              </div>

              <div>
                <label className="text-[11px] font-medium text-[#6b7280] block mb-1.5">模型</label>
                <input
                  value={aiModel}
                  onChange={(event) => setAiModel(event.target.value)}
                  list="ai-model-presets"
                  placeholder="如 deepseek-chat"
                  className="w-full text-[12px] px-3 py-2 bg-[#f8f9fa] border border-[#e5e7eb] rounded-md"
                />
                <datalist id="ai-model-presets">
                  <option value="deepseek-chat" />
                  <option value="gpt-compatible" />
                  <option value="qwen" />
                </datalist>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-medium text-[#6b7280] block mb-1.5">Temperature</label>
                  <input
                    value={temperature}
                    onChange={(event) => setTemperature(event.target.value)}
                    className="w-full text-[12px] px-3 py-2 bg-[#f8f9fa] border border-[#e5e7eb] rounded-md"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-medium text-[#6b7280] block mb-1.5">超时（秒）</label>
                  <input
                    value={aiTimeoutSeconds}
                    onChange={(event) => setAiTimeoutSeconds(event.target.value)}
                    className="w-full text-[12px] px-3 py-2 bg-[#f8f9fa] border border-[#e5e7eb] rounded-md"
                  />
                </div>
              </div>

              <div>
                <label className="text-[11px] font-medium text-[#6b7280] block mb-1.5">Base URL</label>
                <input
                  value={aiBaseUrl}
                  onChange={(event) => setAiBaseUrl(event.target.value)}
                  placeholder="https://api.deepseek.com"
                  className="w-full text-[12px] px-3 py-2 bg-[#f8f9fa] border border-[#e5e7eb] rounded-md"
                />
              </div>

              <div>
                <label className="text-[11px] font-medium text-[#6b7280] block mb-1.5">API Key</label>
                <input
                  type="password"
                  value={aiApiKey}
                  onChange={(event) => setAiApiKey(event.target.value)}
                  placeholder={
                    aiHasApiKey
                      ? '已保存密钥；留空则沿用，填写则覆盖更新'
                      : '填写 API Key（保存后加密入库）'
                  }
                  className="w-full text-[12px] px-3 py-2 bg-[#f8f9fa] border border-[#e5e7eb] rounded-md"
                  autoComplete="new-password"
                />
              </div>

              <div className="border-t border-[#e5e7eb] pt-4 space-y-3">
                <div>
                  <h3 className="text-[13px] font-semibold text-[#0f1117]">平台写入（T3-01 / T3-02）</h3>
                  <p className="text-[11px] text-[#9ca3af] mt-0.5">
                    默认关闭。开启后仅 Mock 更新本地商品镜像，不调用真实平台写接口。环境变量 PLATFORM_WRITE_DISABLED=1 可硬熔断。调价动作需将 price 加入允许动作，并配置上下限。
                  </p>
                </div>
                <div>
                  <label className="text-[11px] font-medium text-[#6b7280] block mb-1.5">写入总开关</label>
                  <select
                    value={platformWriteEnabled}
                    onChange={(event) => setPlatformWriteEnabled(event.target.value)}
                    className="w-full text-[12px] px-3 py-2 bg-[#f8f9fa] border border-[#e5e7eb] rounded-md"
                  >
                    <option value="0">关闭（默认）</option>
                    <option value="1">开启（Mock 本地）</option>
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-medium text-[#6b7280] block mb-1.5">允许动作</label>
                  <select
                    value={normalizePlatformWriteAllowActions(platformWriteAllowActions)}
                    onChange={(event) => setPlatformWriteAllowActions(event.target.value)}
                    className="w-full text-[12px] px-3 py-2 bg-[#f8f9fa] border border-[#e5e7eb] rounded-md"
                  >
                    <option value="title">标题</option>
                    <option value="price">调价</option>
                    <option value="title,price">标题 + 调价</option>
                    <option value="title,main_image,detail">标题 + 主图 + 详情</option>
                    <option value="title,main_image,detail,price">全部动作</option>
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-medium text-[#6b7280] block mb-1.5">允许连接 ID</label>
                  <input
                    value={platformWriteAllowConnectionIds}
                    onChange={(event) => setPlatformWriteAllowConnectionIds(event.target.value)}
                    placeholder="* 或 1,2"
                    className="w-full text-[12px] px-3 py-2 bg-[#f8f9fa] border border-[#e5e7eb] rounded-md"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] font-medium text-[#6b7280] block mb-1.5">
                      调价下限（分）
                    </label>
                    <input
                      value={platformWritePriceFloorCent}
                      onChange={(event) => setPlatformWritePriceFloorCent(event.target.value)}
                      placeholder="100；空或 0 不限制"
                      className="w-full text-[12px] px-3 py-2 bg-[#f8f9fa] border border-[#e5e7eb] rounded-md"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-medium text-[#6b7280] block mb-1.5">
                      调价上限（分）
                    </label>
                    <input
                      value={platformWritePriceCeilingCent}
                      onChange={(event) => setPlatformWritePriceCeilingCent(event.target.value)}
                      placeholder="空或 0 不限制"
                      className="w-full text-[12px] px-3 py-2 bg-[#f8f9fa] border border-[#e5e7eb] rounded-md"
                    />
                  </div>
                </div>
              </div>

              <div className="border-t border-[#e5e7eb] pt-4 space-y-3">
                <div>
                  <h3 className="text-[13px] font-semibold text-[#0f1117]">广告写入（T3-03）</h3>
                  <p className="text-[11px] text-[#9ca3af] mt-0.5">
                    默认关闭。开启后仅 Mock 更新本地投放镜像。AD_WRITE_DISABLED=1 或 PLATFORM_WRITE_DISABLED=1 可硬熔断。
                  </p>
                </div>
                <div>
                  <label className="text-[11px] font-medium text-[#6b7280] block mb-1.5">广告写入总开关</label>
                  <select
                    value={adWriteEnabled}
                    onChange={(event) => setAdWriteEnabled(event.target.value)}
                    className="w-full text-[12px] px-3 py-2 bg-[#f8f9fa] border border-[#e5e7eb] rounded-md"
                  >
                    <option value="0">关闭（默认）</option>
                    <option value="1">开启（Mock 本地）</option>
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-medium text-[#6b7280] block mb-1.5">允许动作</label>
                  <input
                    value={adWriteAllowActions}
                    onChange={(event) => setAdWriteAllowActions(event.target.value)}
                    placeholder="create_plan,adjust_budget"
                    className="w-full text-[12px] px-3 py-2 bg-[#f8f9fa] border border-[#e5e7eb] rounded-md"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-medium text-[#6b7280] block mb-1.5">允许连接 ID</label>
                  <input
                    value={adWriteAllowConnectionIds}
                    onChange={(event) => setAdWriteAllowConnectionIds(event.target.value)}
                    placeholder="* 或 1,2"
                    className="w-full text-[12px] px-3 py-2 bg-[#f8f9fa] border border-[#e5e7eb] rounded-md"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] font-medium text-[#6b7280] block mb-1.5">
                      日预算上限（分）
                    </label>
                    <input
                      value={adWriteMaxDailyBudgetCent}
                      onChange={(event) => setAdWriteMaxDailyBudgetCent(event.target.value)}
                      placeholder="500000；空或 0 不限制"
                      className="w-full text-[12px] px-3 py-2 bg-[#f8f9fa] border border-[#e5e7eb] rounded-md"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-medium text-[#6b7280] block mb-1.5">
                      目标 ROAS 下限
                    </label>
                    <input
                      value={adWriteMinTargetRoas}
                      onChange={(event) => setAdWriteMinTargetRoas(event.target.value)}
                      placeholder="2；空或 0 不限制"
                      className="w-full text-[12px] px-3 py-2 bg-[#f8f9fa] border border-[#e5e7eb] rounded-md"
                    />
                  </div>
                </div>
              </div>

              <div className="border-t border-[#e5e7eb] pt-4 space-y-3">
                <div>
                  <h3 className="text-[13px] font-semibold text-[#0f1117]">自动执行闭环（T3-04）</h3>
                  <p className="text-[11px] text-[#9ca3af] mt-0.5">
                    默认仅建议。半自动：创建任务并写预览，需确认后应用；自动：白名单内预览并应用 Mock 写。仍受平台/广告写开关与熔断约束；保存本区时会自动补齐对应的平台/广告允许动作。
                  </p>
                </div>
                <div>
                  <label className="text-[11px] font-medium text-[#6b7280] block mb-1.5">执行模式</label>
                  <select
                    value={autoExecMode}
                    onChange={(event) => setAutoExecMode(event.target.value)}
                    className="w-full text-[12px] px-3 py-2 bg-[#f8f9fa] border border-[#e5e7eb] rounded-md"
                  >
                    <option value="suggest_only">仅建议（默认）</option>
                    <option value="semi">半自动（需确认）</option>
                    <option value="auto">自动（白名单内 Mock 写）</option>
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-medium text-[#6b7280] block mb-1.5">
                    允许闭环动作
                  </label>
                  <select
                    value={normalizeAutoExecAllowActions(autoExecAllowActions)}
                    onChange={(event) => setAutoExecAllowActions(event.target.value)}
                    className="w-full text-[12px] px-3 py-2 bg-[#f8f9fa] border border-[#e5e7eb] rounded-md"
                  >
                    <option value="product_title">商品标题</option>
                    <option value="product_price">商品调价</option>
                    <option value="ad_create_plan">创建广告计划</option>
                    <option value="product_title,product_price">商品标题 + 调价</option>
                    <option value="product_title,ad_create_plan">商品标题 + 广告计划</option>
                    <option value="product_price,ad_create_plan">商品调价 + 广告计划</option>
                    <option value="product_title,product_price,ad_create_plan">全部动作</option>
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-medium text-[#6b7280] block mb-1.5">允许连接 ID</label>
                  <input
                    value={autoExecAllowConnectionIds}
                    onChange={(event) => setAutoExecAllowConnectionIds(event.target.value)}
                    placeholder="* 或 1,2"
                    className="w-full text-[12px] px-3 py-2 bg-[#f8f9fa] border border-[#e5e7eb] rounded-md"
                  />
                </div>
              </div>

              <div className="border-t border-[#e5e7eb] pt-4 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="text-[13px] font-semibold text-[#0f1117]">多 Agent 自由协作（T3-05）</h3>
                    <p className="text-[11px] text-[#9ca3af] mt-0.5">
                      固定五场景仍走原路由。开启后，AI 助手可发起动态专家协作与冲突消解；仅读 Tool，不含平台写。
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => switchTab('agents')}
                    className="shrink-0 px-3 py-1.5 text-[12px] font-medium border border-[#2563eb] text-[#2563eb] rounded-lg hover:bg-[#eff6ff]"
                  >
                    打开 Agent 市场
                  </button>
                </div>
                <div>
                  <label className="text-[11px] font-medium text-[#6b7280] block mb-1.5">协作开关</label>
                  <select
                    value={agentCollabEnabled}
                    onChange={(event) => setAgentCollabEnabled(event.target.value)}
                    className="w-full text-[12px] px-3 py-2 bg-[#f8f9fa] border border-[#e5e7eb] rounded-md"
                  >
                    <option value="1">开启（默认）</option>
                    <option value="0">关闭</option>
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-medium text-[#6b7280] block mb-1.5">最大轮次</label>
                  <select
                    value={agentCollabMaxRounds}
                    onChange={(event) => setAgentCollabMaxRounds(event.target.value)}
                    className="w-full text-[12px] px-3 py-2 bg-[#f8f9fa] border border-[#e5e7eb] rounded-md"
                  >
                    <option value="3">3</option>
                    <option value="4">4（推荐）</option>
                    <option value="5">5</option>
                    <option value="6">6</option>
                  </select>
                </div>
              </div>

              <div className="border-t border-[#e5e7eb] pt-4 space-y-3">
                <div>
                  <h3 className="text-[13px] font-semibold text-[#0f1117]">
                    外部工作流（T4-01 · 波次 C · Coze / Dify）
                  </h3>
                  <p className="text-[11px] text-[#9ca3af] mt-0.5">
                    此处配置平台凭证与总开关。总开关 + Agent
                    市场上架后，才会出现在 AI 助手「场景快捷入口」；探测连通只验 Key，不会自动出现入口。
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="text-[11px] font-medium text-[#6b7280] block mb-1.5">
                      Dify 开关
                    </label>
                    <select
                      value={externalWorkflowDifyEnabled}
                      onChange={(event) => setExternalWorkflowDifyEnabled(event.target.value)}
                      className="w-full text-[12px] px-3 py-2 bg-[#f8f9fa] border border-[#e5e7eb] rounded-md"
                    >
                      <option value="0">关闭（默认）</option>
                      <option value="1">开启</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] font-medium text-[#6b7280] block mb-1.5">
                      Coze 开关
                    </label>
                    <select
                      value={externalWorkflowCozeEnabled}
                      onChange={(event) => setExternalWorkflowCozeEnabled(event.target.value)}
                      className="w-full text-[12px] px-3 py-2 bg-[#f8f9fa] border border-[#e5e7eb] rounded-md"
                    >
                      <option value="0">关闭（默认）</option>
                      <option value="1">开启</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] font-medium text-[#6b7280] block mb-1.5">
                      外部失败策略
                    </label>
                    <select
                      value={externalWorkflowOnError}
                      onChange={(event) => setExternalWorkflowOnError(event.target.value)}
                      className="w-full text-[12px] px-3 py-2 bg-[#f8f9fa] border border-[#e5e7eb] rounded-md"
                    >
                      <option value="skip">跳过该专家（默认）</option>
                      <option value="fallback_local">回退本地专家</option>
                      <option value="fail_run">整次协作失败</option>
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] font-medium text-[#6b7280] block mb-1.5">
                      Dify API Base
                    </label>
                    <input
                      type="text"
                      value={externalWorkflowDifyApiBase}
                      onChange={(event) => setExternalWorkflowDifyApiBase(event.target.value)}
                      placeholder="https://api.dify.ai/v1（自托管请填 https://你的域名/v1）"
                      className="w-full text-[12px] px-3 py-2 bg-[#f8f9fa] border border-[#e5e7eb] rounded-md"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-medium text-[#6b7280] block mb-1.5">
                      Dify API Key
                      {hasExternalWorkflowDifyApiKey ? (
                        <span className="ml-1.5 text-[#059669]">（已配置）</span>
                      ) : (
                        <span className="ml-1.5 text-[#9ca3af]">（未配置）</span>
                      )}
                    </label>
                    <input
                      type="password"
                      value={externalWorkflowDifyApiKey}
                      onChange={(event) => setExternalWorkflowDifyApiKey(event.target.value)}
                      placeholder={
                        hasExternalWorkflowDifyApiKey ? '留空则保留原密钥' : '粘贴 Dify App API Key'
                      }
                      autoComplete="new-password"
                      className="w-full text-[12px] px-3 py-2 bg-[#f8f9fa] border border-[#e5e7eb] rounded-md"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-medium text-[#6b7280] block mb-1.5">
                      Coze API Base
                    </label>
                    <input
                      type="text"
                      value={externalWorkflowCozeApiBase}
                      onChange={(event) => setExternalWorkflowCozeApiBase(event.target.value)}
                      placeholder="https://api.coze.cn"
                      className="w-full text-[12px] px-3 py-2 bg-[#f8f9fa] border border-[#e5e7eb] rounded-md"
                    />
                    <p className="text-[10px] text-[#9ca3af] mt-1">
                      国内扣子用 api.coze.cn；国际 Coze 用 api.coze.com
                    </p>
                  </div>
                  <div>
                    <label className="text-[11px] font-medium text-[#6b7280] block mb-1.5">
                      Coze PAT
                      {hasExternalWorkflowCozeApiKey ? (
                        <span className="ml-1.5 text-[#059669]">（已配置）</span>
                      ) : (
                        <span className="ml-1.5 text-[#9ca3af]">（未配置）</span>
                      )}
                    </label>
                    <input
                      type="password"
                      value={externalWorkflowCozeApiKey}
                      onChange={(event) => setExternalWorkflowCozeApiKey(event.target.value)}
                      placeholder={
                        hasExternalWorkflowCozeApiKey
                          ? '留空则保留原令牌'
                          : '粘贴 Coze 个人访问令牌'
                      }
                      autoComplete="new-password"
                      className="w-full text-[12px] px-3 py-2 bg-[#f8f9fa] border border-[#e5e7eb] rounded-md"
                    />
                  </div>
                </div>
              </div>

              <button
                type="button"
                disabled={savingAi}
                onClick={() => void handleSaveAiConfig()}
                className="px-4 py-2 text-[12px] font-semibold bg-[#2563eb] text-white rounded-lg hover:bg-[#1d4ed8] disabled:opacity-50"
              >
                {savingAi ? '保存中...' : '保存配置'}
              </button>

              <div className="text-[11px] text-[#9ca3af] pt-2 border-t border-[#f3f4f6]">
                Worker 通过内部接口拉取运行时配置；约 30 秒缓存刷新。深链 /settings?tab=ai
              </div>
            </div>
          )}
        </div>
      ) : null}

      {isAdmin && tab === 'agents' ? (
        <div className="space-y-3">
          {agentsError ? (
            <div className="text-[12px] text-[#dc2626] bg-[#fff1f2] border border-[#fecdd3] rounded-lg px-3 py-2">
              {agentsError}
            </div>
          ) : null}
          <div className="bg-white border border-[#e5e7eb] rounded-xl overflow-hidden">
            <div className="px-5 pt-5 pb-4 border-b border-[#e5e7eb]">
              <h2 className="text-[14px] font-semibold text-[#0f1117]">Agent 市场</h2>
              <p className="text-[11px] text-[#9ca3af] mt-0.5">
                上下架与配额。Dify：选模式 +（可选）专家 App Key 即连应用，入参按约定自动注入，无需手写
                JSON。Coze 需 Workflow ID。深链 /settings?tab=agents
              </p>
            </div>
            {agentsLoading ? (
              <div className="px-5 py-8 text-[12px] text-[#9ca3af]">加载中…</div>
            ) : agentCatalog.length === 0 ? (
              <div className="px-5 py-8 text-[12px] text-[#9ca3af]">暂无 Agent 目录</div>
            ) : (
              <div className="divide-y divide-[#f3f4f6]">
                {agentCatalog.map((item) => {
                  const quotaDraft = quotaDrafts[item.agentCode] ?? String(item.quotaDaily)
                  const quotaChanged = Number(quotaDraft) !== item.quotaDaily
                  const workflowIdDraft = workflowIdDrafts[item.agentCode] ?? ''
                  const currentWorkflowId =
                    typeof item.providerConfig?.workflowId === 'string'
                      ? item.providerConfig.workflowId
                      : typeof item.providerConfig?.workflow_id === 'string'
                        ? item.providerConfig.workflow_id
                        : typeof item.providerConfig?.botId === 'string'
                          ? item.providerConfig.botId
                          : typeof item.providerConfig?.bot_id === 'string'
                            ? item.providerConfig.bot_id
                            : ''
                  const workflowIdChanged =
                    item.provider === 'coze' && workflowIdDraft !== currentWorkflowId
                  const difyModeDraft = difyModeDrafts[item.agentCode] ?? 'chat'
                  const currentDifyMode =
                    typeof item.providerConfig?.mode === 'string' &&
                    item.providerConfig.mode.trim()
                      ? item.providerConfig.mode.trim()
                      : 'chat'
                  const difyApiKeyDraft = difyApiKeyDrafts[item.agentCode] ?? ''
                  const difyConfigChanged =
                    item.provider === 'dify' &&
                    (difyModeDraft !== currentDifyMode || difyApiKeyDraft.trim() !== '')
                  const targetHint =
                    item.provider === 'coze'
                      ? currentWorkflowId
                        ? `目标工作流：${currentWorkflowId}`
                        : '目标工作流：未配置 workflowId'
                      : item.provider === 'dify'
                        ? currentDifyMode === 'workflow'
                          ? 'Workflow：场景直聊走 /workflows/run · 探测仅校验 Key（不跑全量）'
                          : 'Chat：场景直聊走 /chat-messages · 探测仅校验 Key'
                        : ''
                  return (
                    <div key={item.agentCode} className="px-5 py-4 space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2">
                            <h3 className="text-[13px] font-semibold text-[#0f1117]">{item.name}</h3>
                            <span
                              className={`text-[10px] px-1.5 py-0.5 rounded ${
                                item.enabled
                                  ? 'bg-[#ecfdf5] text-[#059669]'
                                  : 'bg-[#f3f4f6] text-[#6b7280]'
                              }`}
                            >
                              {item.enabled ? '已上架' : '已下架'}
                            </span>
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#eff6ff] text-[#2563eb]">
                              {item.provider || 'local'}
                            </span>
                          </div>
                          <p className="text-[11px] text-[#9ca3af] mt-0.5">
                            {item.agentCode}
                            {item.description ? ` · ${item.description}` : ''}
                          </p>
                          <p className="text-[11px] text-[#6b7280] mt-1">
                            Tools：{item.tools.join(', ') || '—'}
                            {item.provider && item.provider !== 'local'
                              ? ` · 外部 Provider 需 AI 配置总开关开启后才会出现在助手场景入口`
                              : ''}
                            {item.provider === 'dify'
                              ? item.hasProviderApiKey
                                ? ' · API Key 已就绪'
                                : ' · 缺少 API Key（全局或专家配置）'
                              : ''}
                            {item.provider === 'coze'
                              ? item.hasProviderApiKey
                                ? ' · PAT 已就绪'
                                : ' · 缺少 PAT（全局或专家配置）'
                              : ''}
                          </p>
                          {targetHint ? (
                            <p className="text-[11px] text-[#2563eb] mt-1">{targetHint}</p>
                          ) : null}
                        </div>
                        <button
                          type="button"
                          disabled={savingAgentCode === item.agentCode}
                          onClick={() =>
                            void applyAgentCatalogUpdate(item.agentCode, {
                              enabled: !item.enabled,
                            })
                          }
                          className="px-3 py-1.5 text-[12px] font-medium border border-[#e5e7eb] rounded-lg hover:bg-[#f8f9fa] disabled:opacity-50"
                        >
                          {item.enabled ? '下架' : '上架'}
                        </button>
                      </div>
                      <div className="flex flex-wrap items-end gap-3">
                        <div>
                          <label className="text-[11px] font-medium text-[#6b7280] block mb-1.5">
                            日配额（0=不限）
                          </label>
                          <input
                            type="number"
                            min={0}
                            value={quotaDraft}
                            onChange={(event) =>
                              setQuotaDrafts((current) => ({
                                ...current,
                                [item.agentCode]: event.target.value,
                              }))
                            }
                            className="w-28 text-[12px] px-3 py-2 bg-[#f8f9fa] border border-[#e5e7eb] rounded-md"
                          />
                        </div>
                        <button
                          type="button"
                          disabled={
                            savingAgentCode === item.agentCode || !quotaChanged || quotaDraft === ''
                          }
                          onClick={() => {
                            const nextQuota = Number(quotaDraft)
                            if (!Number.isFinite(nextQuota) || nextQuota < 0) {
                              setAgentsError('日配额须为 >= 0 的整数')
                              return
                            }
                            void applyAgentCatalogUpdate(item.agentCode, {
                              quotaDaily: Math.trunc(nextQuota),
                            })
                          }}
                          className="px-3 py-2 text-[12px] font-medium bg-[#2563eb] text-white rounded-lg hover:bg-[#1d4ed8] disabled:opacity-50"
                        >
                          保存配额
                        </button>
                        {item.provider === 'coze' ? (
                          <>
                            <div>
                              <label className="text-[11px] font-medium text-[#6b7280] block mb-1.5">
                                Coze Workflow ID
                              </label>
                              <input
                                type="text"
                                value={workflowIdDraft}
                                onChange={(event) =>
                                  setWorkflowIdDrafts((current) => ({
                                    ...current,
                                    [item.agentCode]: event.target.value,
                                  }))
                                }
                                placeholder="工作流 URL 中的 workflow_id"
                                className="w-56 text-[12px] px-3 py-2 bg-[#f8f9fa] border border-[#e5e7eb] rounded-md"
                              />
                            </div>
                            <button
                              type="button"
                              disabled={
                                savingAgentCode === item.agentCode || !workflowIdChanged
                              }
                              onClick={() =>
                                void applyAgentCatalogUpdate(item.agentCode, {
                                  providerConfig: {
                                    workflowId: workflowIdDraft.trim(),
                                  },
                                })
                              }
                              className="px-3 py-2 text-[12px] font-medium border border-[#e5e7eb] rounded-lg hover:bg-[#f8f9fa] disabled:opacity-50"
                            >
                              保存 Workflow ID
                            </button>
                          </>
                        ) : null}
                        {item.provider === 'dify' ? (
                          <>
                            <div>
                              <label className="text-[11px] font-medium text-[#6b7280] block mb-1.5">
                                Dify 模式
                              </label>
                              <select
                                value={difyModeDraft}
                                onChange={(event) =>
                                  setDifyModeDrafts((current) => ({
                                    ...current,
                                    [item.agentCode]: event.target.value,
                                  }))
                                }
                                className="w-40 text-[12px] px-3 py-2 bg-[#f8f9fa] border border-[#e5e7eb] rounded-md"
                              >
                                <option value="chat">Chat（推荐）</option>
                                <option value="workflow">Workflow</option>
                              </select>
                            </div>
                            <div>
                              <label className="text-[11px] font-medium text-[#6b7280] block mb-1.5">
                                专家 App Key
                                {item.hasLocalProviderApiKey ? (
                                  <span className="ml-1.5 text-[#059669]">（已配置）</span>
                                ) : (
                                  <span className="ml-1.5 text-[#9ca3af]">（空则用全局）</span>
                                )}
                              </label>
                              <input
                                type="password"
                                value={difyApiKeyDraft}
                                onChange={(event) =>
                                  setDifyApiKeyDrafts((current) => ({
                                    ...current,
                                    [item.agentCode]: event.target.value,
                                  }))
                                }
                                placeholder={
                                  item.hasLocalProviderApiKey
                                    ? '留空保持；填写则覆盖'
                                    : '可选：覆盖全局 Key，绑定该应用'
                                }
                                className="w-56 text-[12px] px-3 py-2 bg-[#f8f9fa] border border-[#e5e7eb] rounded-md"
                              />
                            </div>
                            <button
                              type="button"
                              disabled={savingAgentCode === item.agentCode || !difyConfigChanged}
                              onClick={() => {
                                const nextConfig: Record<string, unknown> = {
                                  mode: difyModeDraft,
                                }
                                if (difyApiKeyDraft.trim()) {
                                  nextConfig.apiKey = difyApiKeyDraft.trim()
                                }
                                void applyAgentCatalogUpdate(item.agentCode, {
                                  providerConfig: nextConfig,
                                })
                              }}
                              className="px-3 py-2 text-[12px] font-medium border border-[#e5e7eb] rounded-lg hover:bg-[#f8f9fa] disabled:opacity-50"
                            >
                              保存 Dify
                            </button>
                            {item.hasLocalProviderApiKey ? (
                              <button
                                type="button"
                                disabled={savingAgentCode === item.agentCode}
                                onClick={() =>
                                  void applyAgentCatalogUpdate(item.agentCode, {
                                    providerConfig: { mode: difyModeDraft, apiKey: '' },
                                  })
                                }
                                className="px-3 py-2 text-[12px] font-medium border border-[#e5e7eb] rounded-lg hover:bg-[#f8f9fa] disabled:opacity-50"
                                title="清除专家级 Key，回退 AI 配置全局 Key"
                              >
                                清除专家 Key
                              </button>
                            ) : null}
                          </>
                        ) : null}
                        {item.provider && item.provider !== 'local' ? (
                          <>
                            <button
                              type="button"
                              disabled={probingAgentCode === item.agentCode}
                              onClick={() => void runProviderProbe(item.agentCode, false)}
                              className="px-3 py-2 text-[12px] font-medium border border-[#2563eb] text-[#2563eb] rounded-lg hover:bg-[#eff6ff] disabled:opacity-50"
                            >
                              {probingAgentCode === item.agentCode ? '探测中…' : '探测连通'}
                            </button>
                            <button
                              type="button"
                              disabled={probingAgentCode === item.agentCode}
                              onClick={() => void runProviderProbe(item.agentCode, true)}
                              className="px-3 py-2 text-[12px] font-medium border border-[#e5e7eb] rounded-lg hover:bg-[#f8f9fa] disabled:opacity-50"
                              title="不调用外部 API，仅验证本系统探测链路"
                            >
                              Mock 探测
                            </button>
                          </>
                        ) : null}
                        <div className="text-[11px] text-[#6b7280] pb-2">
                          今日已用 {item.todayUsage}
                          {item.remainingQuota == null
                            ? ' · 不限'
                            : ` · 剩余 ${item.remainingQuota}`}
                          {probeTips[item.agentCode] ? ` · ${probeTips[item.agentCode]}` : ''}
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </div>
      ) : null}

      {isAdmin && tab === 'audit' ? (
        <div className="space-y-3">
          {auditError ? (
            <div className="text-[12px] text-[#dc2626] bg-[#fff1f2] border border-[#fecdd3] rounded-lg px-3 py-2">
              {auditError}
            </div>
          ) : null}
          <div className="bg-white border border-[#e5e7eb] rounded-xl overflow-hidden">
            <div className="px-5 pt-5 pb-4 border-b border-[#e5e7eb] space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-[14px] font-semibold text-[#0f1117]">审计日志</h2>
                  <p className="text-[11px] text-[#9ca3af] mt-0.5">
                    查询操作与 AI 调用摘要（GET /settings/audit-logs）；展示时脱敏密钥类字段
                  </p>
                </div>
                <span className="text-[11px] text-[#6b7280]">共 {auditTotal} 条</span>
              </div>
              <form
                className="flex flex-wrap gap-2"
                onSubmit={(event) => {
                  event.preventDefault()
                  setAuditPage(1)
                  setAuditModuleApplied(auditModule.trim())
                }}
              >
                <select
                  value={auditModule}
                  onChange={(event) => setAuditModule(event.target.value)}
                  className="text-[12px] px-3 py-2 bg-[#f8f9fa] border border-[#e5e7eb] rounded-md"
                >
                  {AUDIT_MODULE_FILTER_OPTIONS.map((option) => (
                    <option key={option.value || 'all'} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
                <button
                  type="submit"
                  className="px-3 py-2 text-[12px] font-medium bg-[#2563eb] text-white rounded-lg hover:bg-[#1d4ed8]"
                >
                  筛选
                </button>
                {auditModuleApplied ? (
                  <button
                    type="button"
                    onClick={() => {
                      setAuditModule('')
                      setAuditModuleApplied('')
                      setAuditPage(1)
                    }}
                    className="px-3 py-2 text-[12px] font-medium border border-[#e5e7eb] rounded-lg hover:bg-[#f8f9fa]"
                  >
                    清空
                  </button>
                ) : null}
              </form>
            </div>
            <table className="w-full">
              <thead>
                <tr className="border-b border-[#e5e7eb] bg-[#fafafa]">
                  {['时间', '操作者', '模块', '动作', '结果', '摘要'].map((header) => (
                    <th key={header} className="text-left text-[11px] font-semibold text-[#6b7280] px-4 py-3">
                      {header}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {auditLoading ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-6 text-[12px] text-[#6b7280] text-center">
                      加载审计日志...
                    </td>
                  </tr>
                ) : null}
                {!auditLoading && auditLogs.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-6 text-[12px] text-[#6b7280] text-center">
                      暂无审计记录（可先跑诊断/助手/保存 AI 配置产生日志）
                    </td>
                  </tr>
                ) : null}
                {auditLogs.map((log) => {
                  const moduleText = auditModuleLabel(log.module)
                  const actionText = auditActionLabel(log.action)
                  const summaryText = auditSummaryLabel(log)
                  return (
                    <tr key={log.id} className="border-b border-[#f3f4f6] align-top">
                      <td className="px-4 py-3 text-[12px] font-mono text-[#374151] whitespace-nowrap">
                        {formatSyncTime(log.createdAt)}
                      </td>
                      <td className="px-4 py-3 text-[12px] text-[#0f1117]">
                        {log.displayName || log.username || (log.userId != null ? `#${log.userId}` : '—')}
                      </td>
                      <td className="px-4 py-3 text-[12px] text-[#374151]">{moduleText}</td>
                      <td className="px-4 py-3 text-[12px] text-[#0f1117]">{actionText}</td>
                      <td className="px-4 py-3 text-[12px]">
                        <span className={log.success ? 'text-[#16a34a]' : 'text-[#dc2626]'}>
                          {log.success ? '成功' : '失败'}
                        </span>
                      </td>
                      <td
                        className="px-4 py-3 text-[12px] text-[#6b7280] max-w-[420px] break-words"
                        title={summaryText}
                      >
                        {summaryText}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            <div className="px-5 py-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#f3f4f6]">
              <div className="text-[11px] text-[#9ca3af]">深链 /settings?tab=audit；仅 admin</div>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={auditLoading || auditPage <= 1}
                  onClick={() => setAuditPage((current) => Math.max(1, current - 1))}
                  className="px-3 py-1.5 text-[11px] border border-[#e5e7eb] rounded-lg disabled:opacity-40"
                >
                  上一页
                </button>
                <span className="text-[11px] text-[#6b7280] self-center">
                  第 {auditPage} / {Math.max(1, Math.ceil(auditTotal / auditPageSize))} 页
                </span>
                <button
                  type="button"
                  disabled={auditLoading || auditPage * auditPageSize >= auditTotal}
                  onClick={() => setAuditPage((current) => current + 1)}
                  className="px-3 py-1.5 text-[11px] border border-[#e5e7eb] rounded-lg disabled:opacity-40"
                >
                  下一页
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}
