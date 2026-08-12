import type { ApiEnvelope, AuthUser, RoleCode } from '@/types'

export interface MemberUser {
  id: number
  username: string
  displayName: string
  status: number
  roleCodes: RoleCode[]
}

// 开发默认走同源（Vite proxy → Nest）；生产通过 VITE_API_BASE 指向网关
const API_BASE = (import.meta.env.VITE_API_BASE ?? '').replace(/\/$/, '')
const USE_MOCK = (import.meta.env.VITE_USE_MOCK ?? 'true') !== 'false'

const TOKEN_KEY = 'cockpit_access_token'
const USER_KEY = 'cockpit_user'

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY)
}

export function getStoredUser(): AuthUser | null {
  const raw = localStorage.getItem(USER_KEY)
  if (!raw) return null
  try {
    return JSON.parse(raw) as AuthUser
  } catch {
    return null
  }
}

export function persistSession(token: string, user: AuthUser): void {
  localStorage.setItem(TOKEN_KEY, token)
  localStorage.setItem(USER_KEY, JSON.stringify(user))
}

export function clearSession(): void {
  localStorage.removeItem(TOKEN_KEY)
  localStorage.removeItem(USER_KEY)
}

const MOCK_USERS: Record<string, { password: string; user: AuthUser }> = {
  admin: {
    password: 'Passw0rd!',
    user: { id: 1, username: 'admin', displayName: '管理员', roleCodes: ['admin'] },
  },
  liujie: {
    password: 'Passw0rd!',
    user: { id: 2, username: 'liujie', displayName: '刘洁', roleCodes: ['ops_lead', 'operator'] },
  },
  operator1: {
    password: 'Passw0rd!',
    user: { id: 3, username: 'operator1', displayName: '运营小王', roleCodes: ['operator'] },
  },
  boss1: {
    password: 'Passw0rd!',
    user: { id: 4, username: 'boss1', displayName: '老板', roleCodes: ['boss'] },
  },
}

export async function loginRequest(username: string, password: string): Promise<{ accessToken: string; user: AuthUser }> {
  if (USE_MOCK) {
    await delay(400)
    const account = MOCK_USERS[username]
    if (!account || account.password !== password) {
      throw new Error('用户名或密码错误')
    }
    return { accessToken: `mock-token-${username}`, user: account.user }
  }

  const response = await request<{ accessToken: string; expiresIn: number; user: AuthUser }>('/api/v1/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
    auth: false,
  })
  return { accessToken: response.accessToken, user: response.user }
}

export async function changePasswordRequest(
  currentPassword: string,
  newPassword: string,
): Promise<{ success: true }> {
  if (USE_MOCK) {
    await delay(300)
    const stored = getStoredUser()
    if (!stored) throw new Error('未登录')
    const account = MOCK_USERS[stored.username]
    if (!account || account.password !== currentPassword) {
      throw new Error('当前密码不正确')
    }
    if (newPassword.trim().length < 8) {
      throw new Error('新密码至少 8 位')
    }
    if (currentPassword === newPassword.trim()) {
      throw new Error('新密码不能与当前密码相同')
    }
    account.password = newPassword.trim()
    return { success: true }
  }

  return request<{ success: true }>('/api/v1/auth/change-password', {
    method: 'POST',
    body: JSON.stringify({ currentPassword, newPassword }),
  })
}

export async function fetchMe(): Promise<AuthUser> {
  if (USE_MOCK) {
    const user = getStoredUser()
    if (!user) throw new Error('未登录')
    return user
  }
  return request<AuthUser>('/api/v1/auth/me')
}

export async function fetchUsers(params?: {
  keyword?: string
  page?: number
  pageSize?: number
}): Promise<{ list: MemberUser[]; total: number }> {
  const page = params?.page ?? 1
  const pageSize = params?.pageSize ?? 50
  if (USE_MOCK) {
    await delay(200)
    const all = Object.values(MOCK_USERS).map((item) => ({
      id: item.user.id,
      username: item.user.username,
      displayName: item.user.displayName,
      status: 1,
      roleCodes: item.user.roleCodes,
    }))
    const keyword = params?.keyword?.trim().toLowerCase()
    const filtered = keyword
      ? all.filter(
          (item) =>
            item.username.toLowerCase().includes(keyword) ||
            item.displayName.toLowerCase().includes(keyword),
        )
      : all
    return { list: filtered, total: filtered.length }
  }

  const search = new URLSearchParams({
    page: String(page),
    pageSize: String(pageSize),
  })
  if (params?.keyword?.trim()) {
    search.set('keyword', params.keyword.trim())
  }
  return request<{ list: MemberUser[]; total: number }>(`/api/v1/users?${search.toString()}`)
}

export async function updateUserRoles(
  userId: number,
  roleCodes: RoleCode[],
): Promise<{ userId: number; roleCodes: RoleCode[] }> {
  if (USE_MOCK) {
    await delay(200)
    return { userId, roleCodes }
  }
  return request<{ userId: number; roleCodes: RoleCode[] }>(`/api/v1/users/${userId}/roles`, {
    method: 'PUT',
    body: JSON.stringify({ roleCodes }),
  })
}

export interface PlatformConnectionView {
  id: number
  platformCode: string
  storeName: string | null
  connectionStatus: string
  syncEnabled: boolean
  lastSyncAt: string | null
  lastSyncStatus: string | null
  lastErrorMessage: string | null
  hasCredential: boolean
}

export interface PlatformConnectionOption {
  id: number
  platformCode: string
  storeName: string | null
  connectionStatus: string
}

export async function fetchPlatformConnections(): Promise<PlatformConnectionView[]> {
  if (USE_MOCK) {
    await delay(200)
    return [
      {
        id: 1,
        platformCode: 'douyin',
        storeName: '驾驶舱官方旗舰店',
        connectionStatus: 'connected',
        syncEnabled: true,
        lastSyncAt: new Date().toISOString(),
        lastSyncStatus: 'success',
        lastErrorMessage: null,
        hasCredential: true,
      },
      {
        id: 2,
        platformCode: 'pinduoduo',
        storeName: '拼多多旗舰店',
        connectionStatus: 'connected',
        syncEnabled: true,
        lastSyncAt: new Date().toISOString(),
        lastSyncStatus: 'success',
        lastErrorMessage: null,
        hasCredential: true,
      },
    ]
  }
  const result = await request<{ list: PlatformConnectionView[] }>(
    '/api/v1/platform/connections',
  )
  return result.list
}

export async function fetchPlatformConnectionOptions(): Promise<PlatformConnectionOption[]> {
  if (USE_MOCK) {
    await delay(200)
    return [
      { id: 1, platformCode: 'douyin', storeName: '驾驶舱官方旗舰店', connectionStatus: 'connected' },
      { id: 2, platformCode: 'pinduoduo', storeName: '拼多多旗舰店', connectionStatus: 'connected' },
    ]
  }
  const result = await request<{ list: PlatformConnectionOption[] }>(
    '/api/v1/platform/connection-options',
  )
  return result.list
}

export async function fetchPlatformConnection(): Promise<PlatformConnectionView | null> {
  if (USE_MOCK) {
    const list = await fetchPlatformConnections()
    return list[0] ?? null
  }
  return request<PlatformConnectionView | null>('/api/v1/platform/connection')
}

export async function savePlatformConnection(body: {
  platformCode: string
  storeName?: string
  authCredential?: string
  syncEnabled: boolean
}): Promise<PlatformConnectionView> {
  if (USE_MOCK) {
    await delay(300)
    return {
      id: 1,
      platformCode: body.platformCode,
      storeName: body.storeName ?? null,
      connectionStatus: 'connected',
      syncEnabled: body.syncEnabled,
      lastSyncAt: null,
      lastSyncStatus: null,
      lastErrorMessage: null,
      hasCredential: Boolean(body.authCredential?.trim()) || true,
    }
  }
  return request<PlatformConnectionView>('/api/v1/platform/connection', {
    method: 'PUT',
    body: JSON.stringify(body),
  })
}

export interface AiConfigListItem {
  configKey: string
  configValueMasked: string
  description: string | null
  hasValue: boolean
}

export interface AiConfigFormValues {
  mode: string
  model: string
  temperature: string
  baseUrl: string
  apiKey: string
  timeoutSeconds: string
  hasApiKey: boolean
  platformWriteEnabled: string
  platformWriteAllowActions: string
  platformWriteAllowConnectionIds: string
  platformWritePriceFloorCent: string
  platformWritePriceCeilingCent: string
  adWriteEnabled: string
  adWriteAllowActions: string
  adWriteAllowConnectionIds: string
  adWriteMaxDailyBudgetCent: string
  adWriteMinTargetRoas: string
  autoExecMode: string
  autoExecAllowActions: string
  autoExecAllowConnectionIds: string
  agentCollabEnabled: string
  agentCollabMaxRounds: string
  externalWorkflowCozeEnabled: string
  externalWorkflowDifyEnabled: string
  externalWorkflowOnError: string
  externalWorkflowDifyApiBase: string
  externalWorkflowDifyApiKey: string
  hasExternalWorkflowDifyApiKey: boolean
  externalWorkflowCozeApiBase: string
  externalWorkflowCozeApiKey: string
  hasExternalWorkflowCozeApiKey: boolean
}

function mapAiConfigListToForm(list: AiConfigListItem[]): AiConfigFormValues {
  const byKey = Object.fromEntries(list.map((item) => [item.configKey, item]))
  return {
    mode: byKey['llm.mode']?.configValueMasked || 'http',
    model: byKey['llm.model']?.configValueMasked || 'deepseek-chat',
    temperature: byKey['llm.temperature']?.configValueMasked || '0.3',
    baseUrl: byKey['llm.base_url']?.configValueMasked || '',
    apiKey: '',
    timeoutSeconds: byKey['llm.timeout_seconds']?.configValueMasked || '30',
    hasApiKey: Boolean(byKey['llm.api_key']?.hasValue),
    platformWriteEnabled: byKey['platform_write.enabled']?.configValueMasked || '0',
    platformWriteAllowActions:
      byKey['platform_write.allow_actions']?.configValueMasked || 'title',
    platformWriteAllowConnectionIds:
      byKey['platform_write.allow_connection_ids']?.configValueMasked || '*',
    platformWritePriceFloorCent:
      byKey['platform_write.price_floor_cent']?.configValueMasked || '100',
    platformWritePriceCeilingCent:
      byKey['platform_write.price_ceiling_cent']?.configValueMasked || '',
    adWriteEnabled: byKey['ad_write.enabled']?.configValueMasked || '0',
    adWriteAllowActions:
      byKey['ad_write.allow_actions']?.configValueMasked || 'create_plan,adjust_budget',
    adWriteAllowConnectionIds:
      byKey['ad_write.allow_connection_ids']?.configValueMasked || '*',
    adWriteMaxDailyBudgetCent:
      byKey['ad_write.max_daily_budget_cent']?.configValueMasked || '500000',
    adWriteMinTargetRoas: byKey['ad_write.min_target_roas']?.configValueMasked || '2',
    autoExecMode: byKey['auto_exec.mode']?.configValueMasked || 'suggest_only',
    autoExecAllowActions:
      byKey['auto_exec.allow_actions']?.configValueMasked || 'product_title',
    autoExecAllowConnectionIds:
      byKey['auto_exec.allow_connection_ids']?.configValueMasked || '*',
    agentCollabEnabled: byKey['agent_collab.enabled']?.configValueMasked || '1',
    agentCollabMaxRounds: byKey['agent_collab.max_rounds']?.configValueMasked || '4',
    externalWorkflowCozeEnabled:
      byKey['external_workflow.coze.enabled']?.configValueMasked || '0',
    externalWorkflowDifyEnabled:
      byKey['external_workflow.dify.enabled']?.configValueMasked || '0',
    externalWorkflowOnError:
      byKey['external_workflow.on_error']?.configValueMasked || 'skip',
    externalWorkflowDifyApiBase:
      byKey['external_workflow.dify.api_base']?.configValueMasked ||
      'https://api.dify.ai/v1',
    externalWorkflowDifyApiKey: '',
    hasExternalWorkflowDifyApiKey: Boolean(
      byKey['external_workflow.dify.api_key']?.hasValue,
    ),
    externalWorkflowCozeApiBase:
      byKey['external_workflow.coze.api_base']?.configValueMasked ||
      'https://api.coze.cn',
    externalWorkflowCozeApiKey: '',
    hasExternalWorkflowCozeApiKey: Boolean(
      byKey['external_workflow.coze.api_key']?.hasValue,
    ),
  }
}

export async function fetchAiConfig(): Promise<AiConfigFormValues> {
  if (USE_MOCK) {
    await delay(200)
    return {
      mode: 'http',
      model: 'deepseek-chat',
      temperature: '0.3',
      baseUrl: 'https://api.deepseek.com',
      apiKey: '',
      timeoutSeconds: '30',
      hasApiKey: true,
      platformWriteEnabled: '0',
      platformWriteAllowActions: 'title',
      platformWriteAllowConnectionIds: '*',
      platformWritePriceFloorCent: '100',
      platformWritePriceCeilingCent: '',
      adWriteEnabled: '0',
      adWriteAllowActions: 'create_plan,adjust_budget',
      adWriteAllowConnectionIds: '*',
      adWriteMaxDailyBudgetCent: '500000',
      adWriteMinTargetRoas: '2',
      autoExecMode: 'suggest_only',
      autoExecAllowActions: 'product_title',
      autoExecAllowConnectionIds: '*',
      agentCollabEnabled: '1',
      agentCollabMaxRounds: '4',
      externalWorkflowCozeEnabled: '0',
      externalWorkflowDifyEnabled: '0',
      externalWorkflowOnError: 'skip',
      externalWorkflowDifyApiBase: 'https://api.dify.ai/v1',
      externalWorkflowDifyApiKey: '',
      hasExternalWorkflowDifyApiKey: false,
      externalWorkflowCozeApiBase: 'https://api.coze.cn',
      externalWorkflowCozeApiKey: '',
      hasExternalWorkflowCozeApiKey: false,
    }
  }
  const result = await request<{ list: AiConfigListItem[] }>('/api/v1/settings/ai-config')
  return mapAiConfigListToForm(result.list)
}

export async function saveAiConfig(values: {
  mode: string
  model: string
  temperature: string
  baseUrl: string
  apiKey?: string
  timeoutSeconds: string
  platformWriteEnabled: string
  platformWriteAllowActions: string
  platformWriteAllowConnectionIds: string
  platformWritePriceFloorCent: string
  platformWritePriceCeilingCent: string
  adWriteEnabled: string
  adWriteAllowActions: string
  adWriteAllowConnectionIds: string
  adWriteMaxDailyBudgetCent: string
  adWriteMinTargetRoas: string
  autoExecMode: string
  autoExecAllowActions: string
  autoExecAllowConnectionIds: string
  agentCollabEnabled: string
  agentCollabMaxRounds: string
  externalWorkflowCozeEnabled: string
  externalWorkflowDifyEnabled: string
  externalWorkflowOnError: string
  externalWorkflowDifyApiBase: string
  externalWorkflowDifyApiKey?: string
  externalWorkflowCozeApiBase: string
  externalWorkflowCozeApiKey?: string
}): Promise<{ success: true }> {
  if (USE_MOCK) {
    await delay(300)
    return { success: true }
  }
  return request<{ success: true }>('/api/v1/settings/ai-config', {
    method: 'PUT',
    body: JSON.stringify({
      items: [
        { configKey: 'llm.mode', configValue: values.mode },
        { configKey: 'llm.model', configValue: values.model },
        { configKey: 'llm.temperature', configValue: values.temperature },
        { configKey: 'llm.base_url', configValue: values.baseUrl },
        { configKey: 'llm.timeout_seconds', configValue: values.timeoutSeconds },
        { configKey: 'llm.api_key', configValue: values.apiKey ?? '' },
        { configKey: 'platform_write.enabled', configValue: values.platformWriteEnabled },
        {
          configKey: 'platform_write.allow_actions',
          configValue: values.platformWriteAllowActions,
        },
        {
          configKey: 'platform_write.allow_connection_ids',
          configValue: values.platformWriteAllowConnectionIds,
        },
        {
          configKey: 'platform_write.price_floor_cent',
          configValue: values.platformWritePriceFloorCent,
        },
        {
          configKey: 'platform_write.price_ceiling_cent',
          configValue: values.platformWritePriceCeilingCent,
        },
        { configKey: 'ad_write.enabled', configValue: values.adWriteEnabled },
        {
          configKey: 'ad_write.allow_actions',
          configValue: values.adWriteAllowActions,
        },
        {
          configKey: 'ad_write.allow_connection_ids',
          configValue: values.adWriteAllowConnectionIds,
        },
        {
          configKey: 'ad_write.max_daily_budget_cent',
          configValue: values.adWriteMaxDailyBudgetCent,
        },
        {
          configKey: 'ad_write.min_target_roas',
          configValue: values.adWriteMinTargetRoas,
        },
        { configKey: 'auto_exec.mode', configValue: values.autoExecMode },
        {
          configKey: 'auto_exec.allow_actions',
          configValue: values.autoExecAllowActions,
        },
        {
          configKey: 'auto_exec.allow_connection_ids',
          configValue: values.autoExecAllowConnectionIds,
        },
        { configKey: 'agent_collab.enabled', configValue: values.agentCollabEnabled },
        {
          configKey: 'agent_collab.max_rounds',
          configValue: values.agentCollabMaxRounds,
        },
        {
          configKey: 'external_workflow.coze.enabled',
          configValue: values.externalWorkflowCozeEnabled,
        },
        {
          configKey: 'external_workflow.dify.enabled',
          configValue: values.externalWorkflowDifyEnabled,
        },
        {
          configKey: 'external_workflow.on_error',
          configValue: values.externalWorkflowOnError,
        },
        {
          configKey: 'external_workflow.dify.api_base',
          configValue: values.externalWorkflowDifyApiBase,
        },
        {
          configKey: 'external_workflow.dify.api_key',
          configValue: values.externalWorkflowDifyApiKey ?? '',
        },
        {
          configKey: 'external_workflow.coze.api_base',
          configValue: values.externalWorkflowCozeApiBase,
        },
        {
          configKey: 'external_workflow.coze.api_key',
          configValue: values.externalWorkflowCozeApiKey ?? '',
        },
      ],
    }),
  })
}

export interface AuditLogSubjects {
  taskTitle: string | null
  contentPreview: string | null
  contentType: string | null
  productName: string | null
  reportProblem: string | null
  planTitle: string | null
}

export interface AuditLogItem {
  id: number
  userId: number | null
  username: string | null
  displayName: string | null
  action: string
  module: string
  traceId: string | null
  inputSummary: string | null
  toolResultSummary: string | null
  outputSummary: string | null
  success: boolean
  createdAt: string
  subjects?: AuditLogSubjects
}

export async function fetchAuditLogs(params?: {
  module?: string
  userId?: number
  startAt?: string
  endAt?: string
  page?: number
  pageSize?: number
}): Promise<{ list: AuditLogItem[]; total: number }> {
  const page = params?.page ?? 1
  const pageSize = params?.pageSize ?? 20
  if (USE_MOCK) {
    await delay(200)
    return {
      total: 2,
      list: [
        {
          id: 1,
          userId: 1,
          username: 'admin',
          displayName: '管理员',
          action: 'ai_config.update',
          module: 'settings',
          traceId: null,
          inputSummary: 'keys=llm.model,llm.temperature',
          toolResultSummary: null,
          outputSummary: 'success=true',
          success: true,
          createdAt: new Date().toISOString(),
          subjects: {
            taskTitle: null,
            contentPreview: null,
            contentType: null,
            productName: null,
            reportProblem: null,
            planTitle: null,
          },
        },
        {
          id: 2,
          userId: 2,
          username: 'liujie',
          displayName: '刘洁',
          action: 'product.diagnose.create',
          module: 'product',
          traceId: null,
          inputSummary: 'productId=1',
          toolResultSummary: null,
          outputSummary: 'priority=high;reportId=3',
          success: true,
          createdAt: new Date(Date.now() - 3600_000).toISOString(),
          subjects: {
            taskTitle: null,
            contentPreview: null,
            contentType: null,
            productName: '示例商品 A',
            reportProblem: '转化率偏低',
            planTitle: null,
          },
        },
      ],
    }
  }
  const search = new URLSearchParams({
    page: String(page),
    pageSize: String(pageSize),
  })
  if (params?.module?.trim()) search.set('module', params.module.trim())
  if (params?.userId != null) search.set('userId', String(params.userId))
  if (params?.startAt) search.set('startAt', params.startAt)
  if (params?.endAt) search.set('endAt', params.endAt)
  return request<{ list: AuditLogItem[]; total: number }>(
    `/api/v1/settings/audit-logs?${search.toString()}`,
  )
}

export interface PlatformSyncJobView {
  jobId: number
  status: string
  jobType?: string
  title?: string
  connectionId?: number
  platformCode?: string | null
  storeName?: string | null
  startedAt?: string | null
  finishedAt?: string | null
  errorMessage?: string | null
  stats?: Record<string, unknown> | null
}

export async function triggerPlatformSync(
  jobType: 'full' | 'incremental' = 'full',
  connectionId?: number,
): Promise<{ jobId: number; status: string; connectionId?: number }> {
  if (USE_MOCK) {
    await delay(200)
    return { jobId: 1, status: 'pending', connectionId: connectionId ?? 1 }
  }
  return request<{ jobId: number; status: string; connectionId?: number }>(
    '/api/v1/platform/sync',
    {
      method: 'POST',
      body: JSON.stringify({
        jobType,
        ...(connectionId != null ? { connectionId } : {}),
      }),
    },
  )
}

export interface MetricDefinitionView {
  metricCode: string
  metricName: string
  definitionText: string
  unit: string | null
  updatedAt: string
}

const MOCK_METRIC_DEFINITIONS: MetricDefinitionView[] = [
  {
    metricCode: 'conversion_rate',
    metricName: '转化率',
    definitionText: '支付订单数 / 商品访客数',
    unit: '%',
    updatedAt: new Date().toISOString(),
  },
  {
    metricCode: 'gmv',
    metricName: 'GMV',
    definitionText: '统计周期内成交总额（含运费策略按平台口径）',
    unit: '元',
    updatedAt: new Date().toISOString(),
  },
  {
    metricCode: 'gross_profit',
    metricName: '毛利',
    definitionText: 'GMV - 商品成本（不含推广费）',
    unit: '元',
    updatedAt: new Date().toISOString(),
  },
  {
    metricCode: 'order_count',
    metricName: '订单数',
    definitionText: '有效订单数量（剔除已取消）',
    unit: '笔',
    updatedAt: new Date().toISOString(),
  },
]

export async function fetchMetricDefinitions(): Promise<{ list: MetricDefinitionView[] }> {
  if (USE_MOCK) {
    await delay(200)
    return { list: MOCK_METRIC_DEFINITIONS }
  }
  return request<{ list: MetricDefinitionView[] }>('/api/v1/metrics/definitions')
}

export interface SalesDailyRow {
  statDate: string
  gmvCent: number
  grossProfitCent: number
  productSalesQty: number
  dataUpdatedAt: string
}

export interface OrderDailyRow {
  statDate: string
  orderCount: number
  avgOrderValueCent: number | null
  dataUpdatedAt: string
}

export interface TrafficDailyRow {
  statDate: string
  pv: number
  uv: number | null
  searchTraffic: number | null
  clickCount: number | null
  dataUpdatedAt: string
}

export interface DataListResult<T> {
  list: T[]
  dataUpdatedAt: string | null
}

function buildDateQuery(params: { startDate: string; endDate: string; productId?: number }): string {
  const search = new URLSearchParams({
    startDate: params.startDate,
    endDate: params.endDate,
  })
  if (params.productId != null) {
    search.set('productId', String(params.productId))
  }
  return search.toString()
}

export async function fetchSalesData(params: {
  startDate: string
  endDate: string
  productId?: number
}): Promise<DataListResult<SalesDailyRow>> {
  if (USE_MOCK) {
    await delay(200)
    return {
      list: [
        {
          statDate: params.endDate,
          gmvCent: 19840000,
          grossProfitCent: 5952000,
          productSalesQty: 490,
          dataUpdatedAt: new Date().toISOString(),
        },
      ],
      dataUpdatedAt: new Date().toISOString(),
    }
  }
  return request<DataListResult<SalesDailyRow>>(`/api/v1/data/sales?${buildDateQuery(params)}`)
}

export async function fetchOrdersData(params: {
  startDate: string
  endDate: string
}): Promise<DataListResult<OrderDailyRow>> {
  if (USE_MOCK) {
    await delay(200)
    return {
      list: [
        {
          statDate: params.endDate,
          orderCount: 490,
          avgOrderValueCent: 40500,
          dataUpdatedAt: new Date().toISOString(),
        },
      ],
      dataUpdatedAt: new Date().toISOString(),
    }
  }
  return request<DataListResult<OrderDailyRow>>(`/api/v1/data/orders?${buildDateQuery(params)}`)
}

export async function fetchTrafficData(params: {
  startDate: string
  endDate: string
  productId?: number
}): Promise<DataListResult<TrafficDailyRow>> {
  if (USE_MOCK) {
    await delay(200)
    return {
      list: [
        {
          statDate: params.endDate,
          pv: 18000,
          uv: 12840,
          searchTraffic: 4320,
          clickCount: 1500,
          dataUpdatedAt: new Date().toISOString(),
        },
      ],
      dataUpdatedAt: new Date().toISOString(),
    }
  }
  return request<DataListResult<TrafficDailyRow>>(`/api/v1/data/traffic?${buildDateQuery(params)}`)
}

export interface ProductMetricsSummary {
  rangeStart: string
  rangeEnd: string
  salesAmountCent: number
  salesQty: number
  conversionRate: number | null
  searchTraffic: number | null
  trendFlag: string | null
  dataUpdatedAt: string | null
  metricsMissing: boolean
}

export interface ProductDataView {
  id: number
  connectionId: number
  externalProductId: string
  productName: string
  categoryName: string | null
  priceCent: number | null
  aiScore: number | null
  status: string
  metricsSummary: ProductMetricsSummary
  reviewSummary: {
    ratingAvg: number | null
    reviewCount: number | null
    summaryText: string | null
    updatedAt: string
  } | null
  competitorSnapshots: Array<{
    competitorName: string | null
    competitorPriceCent: number | null
    capturedAt: string
  }>
}

export interface DashboardOverviewView {
  gmv: number
  orderCount: number
  grossProfit: number
  gmvChangeRate: number | null
  orderChangeRate: number | null
  profitChangeRate: number | null
  dataUpdatedAt: string | null
  compareType: 'wow' | 'dod'
  statDate: string | null
  empty: boolean
  connectionId?: number | null
  connectionScope?: 'all' | 'single'
}

export interface DiagnosisHighlightView {
  reportId: number
  productId: number
  productName: string
  problem: string
  reasonSummary: string
  suggestionSummary: string
  priority: string
  createdAt: string
}

export interface DiagnosisHighlightsResult {
  list: DiagnosisHighlightView[]
  generated: boolean
  llmMode: string | null
}

export async function fetchDiagnosisHighlights(
  limit = 5,
  refresh = false,
): Promise<DiagnosisHighlightsResult> {
  if (USE_MOCK) {
    await delay(200)
    return {
      list: [
        {
          reportId: 1,
          productId: 2,
          productName: '模拟商品·无线蓝牙耳机',
          problem: '转化率近 48 小时下降约 22%',
          reasonSummary: '竞品降价抢流；主图点击率低于类目均值',
          suggestionSummary: '对齐竞品定价区间；补充场景化主图 A/B',
          priority: 'high',
          createdAt: new Date().toISOString(),
        },
      ],
      generated: refresh,
      llmMode: 'mock',
    }
  }
  const query = new URLSearchParams({ limit: String(limit) })
  if (refresh) query.set('refresh', 'true')
  return request<DiagnosisHighlightsResult>(
    `/api/v1/dashboard/diagnosis-highlights?${query.toString()}`,
  )
}

export async function fetchDashboardOverview(
  compareType: 'wow' | 'dod' = 'wow',
  connectionId?: number | null,
): Promise<DashboardOverviewView> {
  if (USE_MOCK) {
    await delay(200)
    const baseGmv = connectionId == null ? 17950000 : connectionId === 1 ? 12000000 : 5950000
    return {
      gmv: baseGmv,
      orderCount: connectionId == null ? 75 : connectionId === 1 ? 40 : 35,
      grossProfit: Math.round(baseGmv * 0.286),
      gmvChangeRate: 0.184,
      orderChangeRate: 0.121,
      profitChangeRate: 0.098,
      dataUpdatedAt: new Date().toISOString(),
      compareType,
      statDate: new Date().toISOString().slice(0, 10),
      empty: false,
      connectionId: connectionId ?? null,
      connectionScope: connectionId == null ? 'all' : 'single',
    }
  }
  const search = new URLSearchParams({ compareType })
  if (connectionId != null) search.set('connectionId', String(connectionId))
  return request<DashboardOverviewView>(`/api/v1/dashboard/overview?${search.toString()}`)
}

export interface OpsTaskStepView {
  id: number
  taskId: number
  stepOrder: number
  stepContent: string
  isDone: boolean
}

export interface OpsTaskApprovalView {
  id: number
  stepOrder: number
  approverId: number | null
  roleHint: string | null
  status: string
  comment: string | null
  actedBy: number | null
  actedAt: string | null
}

export interface OpsTaskView {
  id: number
  title: string
  description: string | null
  source: string
  priority: string
  status: string
  assigneeId: number | null
  dueAt: string | null
  progressPercent: number
  productId: number | null
  diagnosisReportId: number | null
  aiSessionId: number | null
  optimizationPlanId: number | null
  approverId: number | null
  rejectReason: string | null
  reviewEnteredAt: string | null
  approvalStep: number
  approvalEscalated: boolean
  approvals: OpsTaskApprovalView[]
  steps: OpsTaskStepView[]
}

const EMPTY_APPROVAL_FIELDS = {
  approverId: null as number | null,
  rejectReason: null as string | null,
  reviewEnteredAt: null as string | null,
  approvalStep: 0,
  approvalEscalated: false,
  approvals: [] as OpsTaskApprovalView[],
}

const MOCK_TODAY_TASKS: OpsTaskView[] = [
  {
    id: 1,
    title: '审核 12 个商品的 AI 生成详情文案',
    description: '内容中心已生成标题与详情，待运营确认后发布。',
    source: 'ai_suggestion',
    priority: 'high',
    status: 'todo',
    assigneeId: 3,
    dueAt: new Date().toISOString(),
    progressPercent: 0,
    productId: null,
    diagnosisReportId: null,
    aiSessionId: null,
    optimizationPlanId: null,
    ...EMPTY_APPROVAL_FIELDS,
    steps: [
      { id: 1, taskId: 1, stepOrder: 1, stepContent: '抽检 3 条文案质量', isDone: false },
      { id: 2, taskId: 1, stepOrder: 2, stepContent: '标记可发布清单', isDone: false },
    ],
  },
  {
    id: 2,
    title: '复盘抖音闪购定价策略',
    description: '对照竞品价差，输出调价建议并提交主管。',
    source: 'manual',
    priority: 'high',
    status: 'in_progress',
    assigneeId: 3,
    dueAt: new Date().toISOString(),
    progressPercent: 40,
    productId: null,
    diagnosisReportId: null,
    aiSessionId: null,
    optimizationPlanId: null,
    ...EMPTY_APPROVAL_FIELDS,
    steps: [
      { id: 3, taskId: 2, stepOrder: 1, stepContent: '导出近 7 日价差', isDone: true },
      { id: 4, taskId: 2, stepOrder: 2, stepContent: '提交调价建议', isDone: false },
    ],
  },
]

export async function fetchTodayTasks(): Promise<{ list: OpsTaskView[] }> {
  if (USE_MOCK) {
    await delay(200)
    return { list: MOCK_TODAY_TASKS }
  }
  return request<{ list: OpsTaskView[] }>('/api/v1/dashboard/today-tasks')
}

export interface TaskStatsView {
  todo: number
  inProgress: number
  pendingReview: number
  done: number
}

export async function fetchTasks(params?: {
  status?: string
  source?: string
  assigneeId?: number
  page?: number
  pageSize?: number
}): Promise<{ list: OpsTaskView[]; total: number }> {
  const page = params?.page ?? 1
  const pageSize = params?.pageSize ?? 50
  if (USE_MOCK) {
    await delay(200)
    let list = [
      ...MOCK_TODAY_TASKS,
      {
        id: 6,
        title: '配置拼多多 API 同步设置',
        description: '已完成',
        source: 'manual',
        priority: 'low',
        status: 'done',
        assigneeId: 3,
        dueAt: new Date().toISOString(),
        progressPercent: 100,
        productId: null,
        diagnosisReportId: null,
        aiSessionId: null,
        optimizationPlanId: null,
        ...EMPTY_APPROVAL_FIELDS,
        steps: [],
      },
      {
        id: 5,
        title: '调价建议待主管审批',
        description: '待审批',
        source: 'ai_suggestion',
        priority: 'high',
        status: 'pending_review',
        assigneeId: 3,
        dueAt: new Date().toISOString(),
        progressPercent: 80,
        productId: null,
        diagnosisReportId: null,
        aiSessionId: null,
        optimizationPlanId: null,
        ...EMPTY_APPROVAL_FIELDS,
        approvalStep: 1,
        approvals: [
          {
            id: 1,
            stepOrder: 1,
            approverId: null,
            roleHint: 'ops_lead',
            status: 'pending',
            comment: null,
            actedBy: null,
            actedAt: null,
          },
          {
            id: 2,
            stepOrder: 2,
            approverId: null,
            roleHint: 'admin',
            status: 'pending',
            comment: null,
            actedBy: null,
            actedAt: null,
          },
        ],
        steps: [],
      },
    ]
    if (params?.status) list = list.filter((item) => item.status === params.status)
    if (params?.source) list = list.filter((item) => item.source === params.source)
    return { list, total: list.length }
  }
  const search = new URLSearchParams({
    page: String(page),
    pageSize: String(pageSize),
  })
  if (params?.status) search.set('status', params.status)
  if (params?.source) search.set('source', params.source)
  if (params?.assigneeId != null) search.set('assigneeId', String(params.assigneeId))
  return request<{ list: OpsTaskView[]; total: number }>(`/api/v1/tasks?${search.toString()}`)
}

export async function fetchTaskStats(scope: 'self' | 'team' = 'self'): Promise<TaskStatsView> {
  if (USE_MOCK) {
    await delay(150)
    return { todo: 2, inProgress: 1, pendingReview: 1, done: 1 }
  }
  return request<TaskStatsView>(`/api/v1/tasks/stats?scope=${scope}`)
}

export async function fetchTaskDetail(taskId: number): Promise<OpsTaskView> {
  if (USE_MOCK) {
    await delay(150)
    const found = MOCK_TODAY_TASKS.find((item) => item.id === taskId)
    if (!found) throw new Error('任务不存在')
    return found
  }
  return request<OpsTaskView>(`/api/v1/tasks/${taskId}`)
}

export async function createTask(body: {
  title: string
  description?: string
  priority: 'high' | 'medium' | 'low'
  assigneeId?: number
  approverId?: number
  dueAt?: string
  steps: string[]
  productId?: number
}): Promise<{ taskId: number }> {
  if (USE_MOCK) {
    await delay(250)
    return { taskId: Math.floor(Math.random() * 10000) + 100 }
  }
  return request<{ taskId: number }>('/api/v1/tasks', {
    method: 'POST',
    body: JSON.stringify(body),
  })
}

export async function patchTask(
  taskId: number,
  body: {
    status?: 'todo' | 'in_progress' | 'pending_review' | 'done'
    assigneeId?: number
    dueAt?: string | null
    title?: string
    description?: string | null
  },
): Promise<OpsTaskView> {
  if (USE_MOCK) {
    await delay(200)
    const found = MOCK_TODAY_TASKS.find((item) => item.id === taskId)
    if (!found) throw new Error('任务不存在')
    return { ...found, ...body, status: body.status ?? found.status }
  }
  return request<OpsTaskView>(`/api/v1/tasks/${taskId}`, {
    method: 'PATCH',
    body: JSON.stringify(body),
  })
}

export async function patchTaskStep(
  taskId: number,
  stepId: number,
  isDone: boolean,
): Promise<{ task: OpsTaskView }> {
  if (USE_MOCK) {
    await delay(200)
    const found = MOCK_TODAY_TASKS.find((item) => item.id === taskId)
    if (!found) throw new Error('任务不存在')
    const steps = found.steps.map((step) =>
      step.id === stepId ? { ...step, isDone } : step,
    )
    const doneCount = steps.filter((step) => step.isDone).length
    const progressPercent = steps.length === 0 ? 0 : Math.round((doneCount / steps.length) * 100)
    let status = found.status
    if (progressPercent >= 100) status = 'pending_review'
    else if (progressPercent > 0 && status === 'todo') status = 'in_progress'
    return {
      task: { ...found, steps, progressPercent, status },
    }
  }
  return request<{ task: OpsTaskView }>(`/api/v1/tasks/${taskId}/steps/${stepId}`, {
    method: 'PATCH',
    body: JSON.stringify({ isDone }),
  })
}

export async function approveTask(
  taskId: number,
  body: { approved: boolean; comment?: string },
): Promise<{ taskId: number; status: string; approvalStep: number }> {
  if (USE_MOCK) {
    await delay(200)
    if (!body.approved && !body.comment?.trim()) throw new Error('驳回时必须填写原因')
    const found = MOCK_TODAY_TASKS.find((item) => item.id === taskId)
    if (!found) throw new Error('任务不存在')
    if (found.status !== 'pending_review') throw new Error('仅待审核任务可审批')
    if (!body.approved) {
      found.status = 'in_progress'
      found.rejectReason = body.comment!.trim()
      return { taskId, status: found.status, approvalStep: found.approvalStep || 1 }
    }
    const pending = found.approvals.find((row) => row.status === 'pending')
    if (pending) pending.status = 'approved'
    const next = found.approvals.find((row) => row.status === 'pending')
    if (next) {
      found.approvalStep = next.stepOrder
      return { taskId, status: 'pending_review', approvalStep: found.approvalStep }
    }
    found.status = 'done'
    found.rejectReason = null
    return { taskId, status: 'done', approvalStep: found.approvalStep || 1 }
  }
  return request<{ taskId: number; status: string; approvalStep: number }>(
    `/api/v1/tasks/${taskId}/approve`,
    {
      method: 'POST',
      body: JSON.stringify(body),
    },
  )
}

export interface SiteNotificationView {
  id: number
  title: string
  content: string
  notifyType: string
  refType: string | null
  refId: number | null
  isRead: boolean
  createdAt: string
}

const MOCK_NOTIFICATIONS: SiteNotificationView[] = [
  {
    id: 1,
    title: '任务已到期',
    content: '「跟进逾期售后工单」已过截止时间，请尽快处理。',
    notifyType: 'task_due',
    refType: 'task',
    refId: 1,
    isRead: false,
    createdAt: new Date().toISOString(),
  },
  {
    id: 2,
    title: '平台数据同步失败',
    content: '任务 #3 失败：模拟失败',
    notifyType: 'sync_failed',
    refType: 'platform_sync_job',
    refId: 3,
    isRead: true,
    createdAt: new Date(Date.now() - 3600_000).toISOString(),
  },
]

export async function fetchNotifications(params?: {
  isRead?: boolean
  page?: number
  pageSize?: number
}): Promise<{ list: SiteNotificationView[]; total: number; unreadCount: number }> {
  const page = params?.page ?? 1
  const pageSize = params?.pageSize ?? 20
  if (USE_MOCK) {
    await delay(150)
    let list = [...MOCK_NOTIFICATIONS]
    if (params?.isRead !== undefined) {
      list = list.filter((item) => item.isRead === params.isRead)
    }
    return {
      list: list.slice((page - 1) * pageSize, page * pageSize),
      total: list.length,
      unreadCount: MOCK_NOTIFICATIONS.filter((item) => !item.isRead).length,
    }
  }
  const search = new URLSearchParams({
    page: String(page),
    pageSize: String(pageSize),
  })
  if (params?.isRead !== undefined) {
    search.set('isRead', String(params.isRead))
  }
  return request<{ list: SiteNotificationView[]; total: number; unreadCount: number }>(
    `/api/v1/notifications?${search.toString()}`,
  )
}

export async function markNotificationRead(notificationId: number): Promise<{ success: true }> {
  if (USE_MOCK) {
    await delay(100)
    const found = MOCK_NOTIFICATIONS.find((item) => item.id === notificationId)
    if (found) found.isRead = true
    return { success: true }
  }
  return request<{ success: true }>(`/api/v1/notifications/${notificationId}/read`, {
    method: 'POST',
  })
}

export interface ProductListItemView {
  id: number
  externalProductId: string
  productName: string
  categoryName: string | null
  salesAmount: number
  salesQty: number
  conversionRate: number | null
  trendFlag: string | null
  aiScore: number | null
  price: number | null
  status: string
}

export async function fetchProducts(params?: {
  keyword?: string
  sortBy?: 'salesAmount' | 'salesQty' | 'aiScore'
  order?: 'asc' | 'desc'
  startDate?: string
  endDate?: string
  page?: number
  pageSize?: number
}): Promise<{ list: ProductListItemView[]; total: number; dataUpdatedAt: string | null }> {
  const page = params?.page ?? 1
  const pageSize = params?.pageSize ?? 50
  if (USE_MOCK) {
    await delay(200)
    let list: ProductListItemView[] = [
      {
        id: 3,
        externalProductId: 'MOCK-1003',
        productName: '模拟商品·轻薄羽绒服',
        categoryName: '服饰鞋包',
        salesAmount: 6488300,
        salesQty: 217,
        conversionRate: 0.041,
        trendFlag: 'up',
        aiScore: 88,
        price: 29900,
        status: 'on_sale',
      },
      {
        id: 2,
        externalProductId: 'MOCK-1002',
        productName: '模拟商品·无线蓝牙耳机',
        categoryName: '数码配件',
        salesAmount: 3450300,
        salesQty: 217,
        conversionRate: 0.035,
        trendFlag: 'flat',
        aiScore: 72,
        price: 15900,
        status: 'on_sale',
      },
      {
        id: 1,
        externalProductId: 'MOCK-1001',
        productName: '模拟商品·智能保温杯',
        categoryName: '日用百货',
        salesAmount: 1931300,
        salesQty: 217,
        conversionRate: 0.028,
        trendFlag: 'down',
        aiScore: 45,
        price: 8900,
        status: 'on_sale',
      },
    ]
    const keyword = params?.keyword?.trim().toLowerCase()
    if (keyword) {
      list = list.filter(
        (item) =>
          item.productName.toLowerCase().includes(keyword) ||
          item.externalProductId.toLowerCase().includes(keyword) ||
          (item.categoryName ?? '').toLowerCase().includes(keyword),
      )
    }
    const sortBy = params?.sortBy ?? 'salesAmount'
    const order = params?.order ?? 'desc'
    list = [...list].sort((a, b) => {
      const av = a[sortBy] ?? -1
      const bv = b[sortBy] ?? -1
      return order === 'asc' ? Number(av) - Number(bv) : Number(bv) - Number(av)
    })
    return {
      list: list.slice((page - 1) * pageSize, page * pageSize),
      total: list.length,
      dataUpdatedAt: new Date().toISOString(),
    }
  }
  const search = new URLSearchParams({
    page: String(page),
    pageSize: String(pageSize),
  })
  if (params?.keyword?.trim()) search.set('keyword', params.keyword.trim())
  if (params?.sortBy) search.set('sortBy', params.sortBy)
  if (params?.order) search.set('order', params.order)
  if (params?.startDate) search.set('startDate', params.startDate)
  if (params?.endDate) search.set('endDate', params.endDate)
  return request<{ list: ProductListItemView[]; total: number; dataUpdatedAt: string | null }>(
    `/api/v1/products?${search.toString()}`,
  )
}

export interface ProductDetailView {
  basicInfo: ProductListItemView
  salesPerformance: {
    rangeStart: string
    rangeEnd: string
    salesAmount: number
    salesQty: number
    conversionRate: number | null
    metricsMissing: boolean
    daily: Array<{
      statDate: string
      salesAmount: number
      salesQty: number
      conversionRate: number | null
    }>
  }
  trafficAnalysis: {
    rangeStart: string
    rangeEnd: string
    searchTraffic: number | null
    clickRateAvg: number | null
    metricsMissing: boolean
    daily: Array<{
      statDate: string
      searchTraffic: number | null
      clickRate: number | null
    }>
  }
  reviewSummary: {
    ratingAvg: number | null
    reviewCount: number | null
    summaryText: string | null
    updatedAt: string
  } | null
  latestDiagnosis: {
    id: number
    productId: number
    problem: string
    reasons: string[]
    suggestions: string[]
    priority: string
    evidence: Array<Record<string, unknown>>
    status: string
    createdAt: string
  } | null
  optimizationPlans: Array<{
    id: number
    diagnosisReportId: number
    planTitle: string
    planContent: Record<string, unknown> | unknown[]
    createdAt: string
  }>
  operationLogs: Array<{
    id: number
    actionType: string
    actionDetail: string | null
    operatorId: number | null
    refId: number | null
    createdAt: string
  }>
}

export async function fetchProductDetail(productId: number): Promise<ProductDetailView> {
  if (USE_MOCK) {
    await delay(200)
    const list = await fetchProducts({ page: 1, pageSize: 50 })
    const basic = list.list.find((item) => item.id === productId) ?? list.list[0]
    if (!basic) throw new Error('商品不存在')
    return {
      basicInfo: basic,
      salesPerformance: {
        rangeStart: '2026-08-04',
        rangeEnd: '2026-08-10',
        salesAmount: basic.salesAmount,
        salesQty: basic.salesQty,
        conversionRate: basic.conversionRate,
        metricsMissing: false,
        daily: [],
      },
      trafficAnalysis: {
        rangeStart: '2026-08-04',
        rangeEnd: '2026-08-10',
        searchTraffic: 1200,
        clickRateAvg: 0.032,
        metricsMissing: false,
        daily: [],
      },
      reviewSummary: null,
      latestDiagnosis: null,
      optimizationPlans: [],
      operationLogs: [],
    }
  }
  return request<ProductDetailView>(`/api/v1/products/${productId}`)
}

export interface DiagnosisReportView {
  id: number
  productId: number
  rangeStart: string | null
  rangeEnd: string | null
  problem: string
  reasons: string[]
  suggestions: string[]
  priority: string
  evidence: Array<Record<string, unknown>>
  status: string
  reuseOfReportId: number | null
  createdBy: number | null
  createdAt: string
}

export interface CreateDiagnosisResult {
  reportId: number
  jobStatus: 'succeeded' | 'running' | 'reused' | 'failed'
  report: DiagnosisReportView
  llmMode: string | null
}

export async function createProductDiagnosis(
  productId: number,
  body?: { forceRefresh?: boolean; rangeStart?: string; rangeEnd?: string },
): Promise<CreateDiagnosisResult> {
  if (USE_MOCK) {
    await delay(400)
    const report: DiagnosisReportView = {
      id: 9001,
      productId,
      rangeStart: '2026-08-04',
      rangeEnd: '2026-08-10',
      problem: '模拟诊断：转化率偏低，建议优化主图与卖点',
      reasons: ['详情页卖点不足', '促销相对弱势'],
      suggestions: ['优化主图', '评估限时优惠'],
      priority: 'high',
      evidence: [{ metricName: 'conversion_rate', value: '0.028' }],
      status: body?.forceRefresh ? 'succeeded' : 'reused',
      reuseOfReportId: body?.forceRefresh ? null : 9000,
      createdBy: 1,
      createdAt: new Date().toISOString(),
    }
    return {
      reportId: report.id,
      jobStatus: body?.forceRefresh ? 'succeeded' : 'reused',
      report,
      llmMode: 'mock',
    }
  }
  return request<CreateDiagnosisResult>(`/api/v1/products/${productId}/diagnoses`, {
    method: 'POST',
    body: JSON.stringify(body ?? {}),
  })
}

export async function fetchProductDiagnoses(
  productId: number,
  page = 1,
  pageSize = 10,
): Promise<{ list: DiagnosisReportView[]; total: number }> {
  if (USE_MOCK) {
    await delay(150)
    return { list: [], total: 0 }
  }
  const search = new URLSearchParams({
    page: String(page),
    pageSize: String(pageSize),
  })
  return request<{ list: DiagnosisReportView[]; total: number }>(
    `/api/v1/products/${productId}/diagnoses?${search.toString()}`,
  )
}

export async function fetchDiagnosisReport(reportId: number): Promise<DiagnosisReportView> {
  if (USE_MOCK) {
    await delay(150)
    return {
      id: reportId,
      productId: 1,
      rangeStart: null,
      rangeEnd: null,
      problem: '模拟报告',
      reasons: [],
      suggestions: [],
      priority: 'medium',
      evidence: [],
      status: 'succeeded',
      reuseOfReportId: null,
      createdBy: null,
      createdAt: new Date().toISOString(),
    }
  }
  return request<DiagnosisReportView>(`/api/v1/diagnoses/${reportId}`)
}

export async function patchDiagnosisReport(
  reportId: number,
  body: { problem?: string; reasons?: string[]; suggestions?: string[] },
): Promise<DiagnosisReportView> {
  if (USE_MOCK) {
    await delay(250)
    return {
      id: reportId,
      productId: 1,
      rangeStart: null,
      rangeEnd: null,
      problem: body.problem ?? '模拟报告（已纠偏）',
      reasons: body.reasons ?? ['模拟原因'],
      suggestions: body.suggestions ?? ['模拟建议'],
      priority: 'high',
      evidence: [{ metricName: 'conversion_rate', value: 0.02 }],
      status: 'succeeded',
      reuseOfReportId: null,
      createdBy: 1,
      createdAt: new Date().toISOString(),
    }
  }
  return request<DiagnosisReportView>(`/api/v1/diagnoses/${reportId}`, {
    method: 'PATCH',
    body: JSON.stringify(body),
  })
}

export async function createTaskFromDiagnosis(
  reportId: number,
  body?: { assigneeId?: number; dueAt?: string; title?: string },
): Promise<{ taskId: number }> {
  if (USE_MOCK) {
    await delay(250)
    return { taskId: Math.floor(Math.random() * 10000) + 200 }
  }
  return request<{ taskId: number }>(`/api/v1/diagnoses/${reportId}/create-task`, {
    method: 'POST',
    body: JSON.stringify(body ?? {}),
  })
}

export type AssistantSceneCode =
  | 'analyze_sales'
  | 'analyze_product'
  | 'daily_report'
  | 'optimize_product'
  | 'analyze_competitor'
  | 'free_text'
  | string

export interface ExternalAssistantScene {
  sceneCode: string
  agentCode: string
  label: string
  provider: string
  description: string | null
}

export async function fetchAssistantExternalScenes(): Promise<{
  list: ExternalAssistantScene[]
}> {
  if (USE_MOCK) {
    await delay(80)
    return { list: [] }
  }
  return request('/api/v1/assistant/external-scenes')
}

export interface CreateAssistantSessionResult {
  sessionId: number
  sceneCode: AssistantSceneCode
  title: string | null
}

export async function createAssistantSession(body: {
  sceneCode: AssistantSceneCode
  question?: string
}): Promise<CreateAssistantSessionResult> {
  if (USE_MOCK) {
    await delay(200)
    return {
      sessionId: Math.floor(Math.random() * 10000) + 300,
      sceneCode: body.sceneCode,
      title: body.question?.trim() || body.sceneCode,
    }
  }
  return request<CreateAssistantSessionResult>('/api/v1/assistant/sessions', {
    method: 'POST',
    body: JSON.stringify(body),
  })
}

/** 数据依据项（对齐详细设计 EvidenceItem） */
export interface EvidenceItem {
  metricName: string
  value: string
  comparePeriod: string
  changeDesc: string
}

/** 已通过 evidence 校验的结构化结论；缺依据时后端返回 null */
export interface AssistantStructuredResult {
  mainReasons: string[]
  gmvImpact: string
  attribution: string
  suggestions: string[]
  evidence: EvidenceItem[]
  canCreateTask: boolean
}

export type StructureStatus = 'ok' | 'degraded' | 'none'

export interface AiMessageView {
  id: number
  sessionId: number
  role: string
  content: string
  structuredResult: AssistantStructuredResult | null
  structureStatus?: StructureStatus
  createdAt: string
}

export interface PostAssistantMessageResult {
  messageId: number
  role: 'assistant'
  content: string
  structuredResult: AssistantStructuredResult | null
  structureStatus: StructureStatus
  traceId: string
  canRetry: boolean
}

export async function fetchAssistantMessages(
  sessionId: number,
): Promise<{ list: AiMessageView[] }> {
  if (USE_MOCK) {
    await delay(150)
    return { list: [] }
  }
  return request<{ list: AiMessageView[] }>(
    `/api/v1/assistant/sessions/${sessionId}/messages`,
  )
}

export async function postAssistantMessage(
  sessionId: number,
  content: string,
): Promise<PostAssistantMessageResult> {
  if (USE_MOCK) {
    await delay(400)
    return {
      messageId: Math.floor(Math.random() * 10000) + 400,
      role: 'assistant',
      content: `（模拟）已分析：「${content}」`,
      structuredResult: {
        mainReasons: ['模拟原因：流量波动'],
        gmvImpact: '近 7 日 GMV 模拟值',
        attribution: '模拟归因说明',
        suggestions: ['复盘主推商品', '检查同步任务'],
        evidence: [
          {
            metricName: 'gmvCent',
            value: '10000',
            comparePeriod: '7d',
            changeDesc: '模拟区间合计',
          },
        ],
        canCreateTask: true,
      },
      structureStatus: 'ok',
      traceId: 'tr_mock',
      canRetry: false,
    }
  }
  return request<PostAssistantMessageResult>(
    `/api/v1/assistant/sessions/${sessionId}/messages`,
    {
      method: 'POST',
      body: JSON.stringify({ content }),
    },
  )
}

/** 人工确认后将助手建议转为任务草稿；不写平台 */
export async function createTaskFromAssistantMessage(
  messageId: number,
  body?: { assigneeId?: number; dueAt?: string; title?: string; steps?: string[] },
): Promise<{ taskId: number }> {
  if (USE_MOCK) {
    await delay(250)
    return { taskId: Math.floor(Math.random() * 10000) + 300 }
  }
  return request<{ taskId: number }>(
    `/api/v1/assistant/messages/${messageId}/create-task`,
    {
      method: 'POST',
      body: JSON.stringify(body ?? {}),
    },
  )
}

export type ContentTypeCode = 'title' | 'selling_point' | 'video_script' | 'description'

export interface ContentItemView {
  id: number
  productId: number
  contentType: string
  contentText: string
  variantNo: number
  source: string
  diagnosisReportId: number | null
  createdBy: number | null
  createdAt: string
  versionNo: number
  adoptionStatus: string
  templateCode: string | null
  toneCode: string | null
  adoptedAt: string | null
  adoptedBy: number | null
}

export interface ContentListItemView extends ContentItemView {
  productName: string | null
  categoryName: string | null
  pieceCount: number
  previewText: string
}

const EMPTY_CONTENT_META = {
  versionNo: 1,
  adoptionStatus: 'pending',
  templateCode: null as string | null,
  toneCode: null as string | null,
  adoptedAt: null as string | null,
  adoptedBy: null as number | null,
}

export interface GenerateContentResult {
  /** 一次生成对应一条落库记录 */
  items: ContentItemView[]
  /** 本次生成的文案条目（前端分条展示） */
  candidates: string[]
  llmMode: string | null
}

export interface ListContentsResult {
  list: ContentListItemView[]
  total: number
}

/** 解析一次生成任务落库的 contentText（JSON 批量或旧纯文本） */
export function parseContentBatchTexts(contentText: string): string[] {
  const raw = String(contentText ?? '').trim()
  if (!raw) return []
  if (raw.startsWith('{')) {
    try {
      const data = JSON.parse(raw) as { v?: number; texts?: unknown }
      if (data?.v === 1 && Array.isArray(data.texts)) {
        return data.texts.map((item) => String(item ?? '').trim()).filter(Boolean)
      }
    } catch {
      // fall through
    }
  }
  return [raw]
}

export function formatContentPreview(contentText: string, contentType: string): string {
  const texts = parseContentBatchTexts(contentText)
  if (texts.length === 0) return ''
  if (contentType === 'video_script') {
    const labels = ['0–3秒', '3–10秒', '10–15秒']
    return texts.map((text, index) => `【${labels[index] ?? `分镜${index + 1}`}】${text}`).join('\n')
  }
  if (contentType === 'description') {
    const labels = ['开篇导购', '卖点详述', '信任收口']
    return texts.map((text, index) => `【${labels[index] ?? `段落${index + 1}`}】${text}`).join('\n')
  }
  if (texts.length === 1) return texts[0] ?? ''
  return texts.map((text, index) => `${index + 1}. ${text}`).join('\n')
}

/** 内容列表：按类型 / 商品筛选分页 */
export async function fetchContents(params?: {
  contentType?: ContentTypeCode
  productId?: number
  page?: number
  pageSize?: number
}): Promise<ListContentsResult> {
  const page = params?.page ?? 1
  const pageSize = params?.pageSize ?? 20
  if (USE_MOCK) {
    await delay(200)
    const now = new Date().toISOString()
    const all: ContentListItemView[] = [
      {
        id: 101,
        productId: 1,
        contentType: 'title',
        contentText: JSON.stringify({
          v: 1,
          texts: ['模拟标题1 · 商品#1', '模拟标题2 · 商品#1', '模拟标题3 · 商品#1'],
        }),
        variantNo: 3,
        source: 'content_center',
        diagnosisReportId: null,
        createdBy: 1,
        createdAt: now,
        ...EMPTY_CONTENT_META,
        productName: '演示商品 A',
        categoryName: '日用',
        pieceCount: 3,
        previewText: '1. 模拟标题1 · 商品#1\n2. 模拟标题2 · 商品#1\n3. 模拟标题3 · 商品#1',
      },
      {
        id: 102,
        productId: 2,
        contentType: 'selling_point',
        contentText: JSON.stringify({
          v: 1,
          texts: ['卖点A', '卖点B', '卖点C', '卖点D', '卖点E'],
        }),
        variantNo: 5,
        source: 'diagnosis_plan',
        diagnosisReportId: 9,
        createdBy: 1,
        createdAt: now,
        ...EMPTY_CONTENT_META,
        productName: '演示商品 B',
        categoryName: '服装',
        pieceCount: 5,
        previewText: '1. 卖点A\n2. 卖点B\n3. 卖点C\n4. 卖点D\n5. 卖点E',
      },
      {
        id: 103,
        productId: 1,
        contentType: 'video_script',
        contentText: JSON.stringify({
          v: 1,
          texts: ['开场钩子', '卖点展示', '转化收口'],
        }),
        variantNo: 3,
        source: 'content_center',
        diagnosisReportId: null,
        createdBy: 1,
        createdAt: now,
        ...EMPTY_CONTENT_META,
        productName: '演示商品 A',
        categoryName: '日用',
        pieceCount: 3,
        previewText: '【0–3秒】开场钩子\n【3–10秒】卖点展示\n【10–15秒】转化收口',
      },
    ]
    const filtered = all.filter((item) => {
      if (params?.contentType && item.contentType !== params.contentType) return false
      if (params?.productId != null && item.productId !== params.productId) return false
      return true
    })
    return { list: filtered, total: filtered.length }
  }

  const search = new URLSearchParams({
    page: String(page),
    pageSize: String(pageSize),
  })
  if (params?.contentType) search.set('contentType', params.contentType)
  if (params?.productId != null) search.set('productId', String(params.productId))
  return request<ListContentsResult>(`/api/v1/contents?${search.toString()}`)
}

export async function fetchContentDetail(id: number): Promise<ContentListItemView> {
  if (USE_MOCK) {
    await delay(150)
    const listed = await fetchContents({ page: 1, pageSize: 100 })
    const found = listed.list.find((item) => item.id === id)
    if (!found) throw new Error('内容不存在')
    return found
  }
  return request<ContentListItemView>(`/api/v1/contents/${id}`)
}

/** 生成内容候选并落库；一次生成一条记录，candidates 为分条文案 */
export async function generateContent(body: {
  productId: number
  contentType: ContentTypeCode
  diagnosisReportId?: number
  toneCode?: string
  templateCode?: string
}): Promise<GenerateContentResult> {
  if (USE_MOCK) {
    await delay(400)
    const now = new Date().toISOString()
    let candidates: string[]
    if (body.contentType === 'video_script') {
      candidates = [
        `开场钩子：商品#${body.productId} 抓住注意力`,
        `卖点展示：商品#${body.productId} 核心卖点口述`,
        `转化收口：引导下单，商品#${body.productId}`,
      ]
    } else if (body.contentType === 'selling_point') {
      candidates = Array.from({ length: 5 }, (_, index) => `模拟卖点 ${index + 1} · 商品#${body.productId}`)
    } else if (body.contentType === 'description') {
      candidates = [
        `开篇导购 · 商品#${body.productId}`,
        `卖点详述 · 商品#${body.productId}`,
        `信任收口 · 商品#${body.productId}`,
      ]
    } else {
      candidates = Array.from({ length: 3 }, (_, index) => `模拟标题候选 ${index + 1} · 商品#${body.productId}`)
    }
    const contentText = JSON.stringify({ v: 1, texts: candidates })
    return {
      items: [
        {
          id: Math.floor(Math.random() * 10000) + 1,
          productId: body.productId,
          contentType: body.contentType,
          contentText,
          variantNo: candidates.length,
          source: 'content_center',
          diagnosisReportId: body.diagnosisReportId ?? null,
          createdBy: 1,
          createdAt: now,
          ...EMPTY_CONTENT_META,
          toneCode: body.toneCode ?? null,
          templateCode: body.templateCode ?? null,
        },
      ],
      candidates,
      llmMode: 'mock',
    }
  }
  return request<GenerateContentResult>('/api/v1/contents/generate', {
    method: 'POST',
    body: JSON.stringify(body),
  })
}

export interface ContentOptionsView {
  tones: Array<{ code: string; label: string }>
  templates: Array<{ code: string; label: string }>
}

export async function fetchContentOptions(): Promise<ContentOptionsView> {
  if (USE_MOCK) {
    await delay(80)
    return {
      tones: [
        { code: 'professional', label: '专业稳重' },
        { code: 'lively', label: '活泼种草' },
        { code: 'concise', label: '简洁转化' },
      ],
      templates: [
        { code: 'detail_standard', label: '标准详情' },
        { code: 'detail_promo', label: '促销卖点型' },
        { code: 'detail_story', label: '场景故事型' },
      ],
    }
  }
  return request<ContentOptionsView>('/api/v1/contents/options')
}

export interface ContentAdoptionStatsView {
  generated: number
  adopted: number
  rejected: number
  pending: number
  adoptionRate: number
}

export async function fetchContentAdoptionStats(params?: {
  contentType?: ContentTypeCode
  productId?: number
}): Promise<ContentAdoptionStatsView> {
  if (USE_MOCK) {
    await delay(100)
    return { generated: 10, adopted: 4, rejected: 2, pending: 4, adoptionRate: 40 }
  }
  const search = new URLSearchParams()
  if (params?.contentType) search.set('contentType', params.contentType)
  if (params?.productId != null) search.set('productId', String(params.productId))
  const qs = search.toString()
  return request<ContentAdoptionStatsView>(
    `/api/v1/contents/stats/adoption${qs ? `?${qs}` : ''}`,
  )
}

export async function updateContentAdoption(
  id: number,
  status: 'adopted' | 'rejected' | 'pending',
): Promise<ContentListItemView> {
  if (USE_MOCK) {
    await delay(150)
    const listed = await fetchContents({ page: 1, pageSize: 100 })
    const found = listed.list.find((item) => item.id === id)
    if (!found) throw new Error('内容不存在')
    found.adoptionStatus = status
    found.adoptedAt = status === 'adopted' ? new Date().toISOString() : null
    found.adoptedBy = status === 'adopted' ? 1 : null
    return found
  }
  return request<ContentListItemView>(`/api/v1/contents/${id}/adoption`, {
    method: 'PATCH',
    body: JSON.stringify({ status }),
  })
}

export interface OptimizationPlanView {
  id: number
  diagnosisReportId: number
  productId: number
  planTitle: string
  planContent: {
    summary?: string
    actions?: Array<{
      title?: string
      detail?: string
      ownerHint?: string
      priority?: string
    }>
    expectedEffect?: string
    sourceSuggestions?: string[]
    [key: string]: unknown
  }
  createdBy?: number | null
  createdAt: string
}

export interface CreateOptimizationPlanResult {
  planId: number
  plan: OptimizationPlanView
  llmMode: string | null
}

export async function createOptimizationPlan(
  reportId: number,
): Promise<CreateOptimizationPlanResult> {
  if (USE_MOCK) {
    await delay(350)
    const plan: OptimizationPlanView = {
      id: 7001,
      diagnosisReportId: reportId,
      productId: 1,
      planTitle: '模拟优化方案',
      planContent: {
        summary: '基于诊断建议生成的模拟方案',
        actions: [
          {
            title: '优化主图',
            detail: '突出核心卖点',
            ownerHint: '运营',
            priority: 'high',
          },
        ],
        expectedEffect: '转化率提升',
      },
      createdBy: 1,
      createdAt: new Date().toISOString(),
    }
    return { planId: plan.id, plan, llmMode: 'mock' }
  }
  return request<CreateOptimizationPlanResult>(
    `/api/v1/diagnoses/${reportId}/optimization-plans`,
    { method: 'POST', body: JSON.stringify({}) },
  )
}

export interface CreateOptimizationPackageResult {
  planId: number
  taskId: number
  stepCount: number
  criticalStepCount: number
  plan: OptimizationPlanView
  llmMode: string | null
}

export async function createOptimizationPackage(
  reportId: number,
  body: {
    assigneeId?: number
    dueAt?: string
    title?: string
    allowNonHigh?: boolean
  } = {},
): Promise<CreateOptimizationPackageResult> {
  if (USE_MOCK) {
    await delay(400)
    const planResult = await createOptimizationPlan(reportId)
    return {
      planId: planResult.planId,
      taskId: 8801,
      stepCount: 3,
      criticalStepCount: 1,
      plan: planResult.plan,
      llmMode: planResult.llmMode,
    }
  }
  return request<CreateOptimizationPackageResult>(
    `/api/v1/diagnoses/${reportId}/optimization-packages`,
    { method: 'POST', body: JSON.stringify(body) },
  )
}

export interface ProductWritePolicyView {
  enabled: boolean
  allowActions: string[]
  allowConnectionIds: string[] | '*'
  envKillSwitch: boolean
  canApply: boolean
  priceFloorCent: number | null
  priceCeilingCent: number | null
  note: string
}

export interface ProductWriteRequestView {
  id: number
  productId: number
  connectionId: number
  actionType: string
  status: string
  before: Record<string, unknown>
  after: Record<string, unknown>
  contentItemId: number | null
  adapterName: string
  mode: 'mock_local'
  appliedAt: string | null
  rolledBackAt: string | null
  createdBy: number | null
  createdAt: string
}

export async function fetchProductWritePolicy(): Promise<ProductWritePolicyView> {
  if (USE_MOCK) {
    await delay(120)
    return {
      enabled: false,
      allowActions: ['title', 'price'],
      allowConnectionIds: '*',
      envKillSwitch: false,
      canApply: false,
      priceFloorCent: 100,
      priceCeilingCent: null,
      note: '当前为 Mock 本地镜像写，不会调用真实平台发布接口',
    }
  }
  return request<ProductWritePolicyView>('/api/v1/products/write-policy')
}

export async function fetchProductWrites(
  productId: number,
): Promise<{ policy: ProductWritePolicyView; list: ProductWriteRequestView[] }> {
  if (USE_MOCK) {
    await delay(150)
    return {
      policy: await fetchProductWritePolicy(),
      list: [],
    }
  }
  return request(`/api/v1/products/${productId}/writes`)
}

export async function createProductWritePreview(
  productId: number,
  body: {
    actionType: 'title' | 'main_image' | 'detail' | 'price'
    proposedValue?: string
    contentItemId?: number
    pricingStrategy?: 'manual' | 'align_competitor_min' | 'align_competitor_median'
  },
): Promise<ProductWriteRequestView> {
  if (USE_MOCK) {
    await delay(200)
    return {
      id: 9001,
      productId,
      connectionId: 1,
      actionType: body.actionType,
      status: 'preview',
      before: { productName: '旧标题', priceCent: 8900 },
      after: {
        productName: body.actionType === 'title' ? body.proposedValue || '新标题' : '旧标题',
        priceCent: body.actionType === 'price' ? 7990 : 8900,
      },
      contentItemId: body.contentItemId ?? null,
      adapterName: 'mock_write',
      mode: 'mock_local',
      appliedAt: null,
      rolledBackAt: null,
      createdBy: 1,
      createdAt: new Date().toISOString(),
    }
  }
  return request(`/api/v1/products/${productId}/writes/preview`, {
    method: 'POST',
    body: JSON.stringify(body),
  })
}

export async function applyProductWrite(
  productId: number,
  requestId: number,
): Promise<ProductWriteRequestView> {
  if (USE_MOCK) {
    await delay(200)
    return {
      id: requestId,
      productId,
      connectionId: 1,
      actionType: 'title',
      status: 'applied',
      before: { productName: '旧标题' },
      after: { productName: '新标题' },
      contentItemId: null,
      adapterName: 'mock_write',
      mode: 'mock_local',
      appliedAt: new Date().toISOString(),
      rolledBackAt: null,
      createdBy: 1,
      createdAt: new Date().toISOString(),
    }
  }
  return request(`/api/v1/products/${productId}/writes/${requestId}/apply`, {
    method: 'POST',
    body: JSON.stringify({}),
  })
}

export async function rollbackProductWrite(
  productId: number,
  requestId: number,
): Promise<ProductWriteRequestView> {
  if (USE_MOCK) {
    await delay(200)
    return {
      id: requestId,
      productId,
      connectionId: 1,
      actionType: 'title',
      status: 'rolled_back',
      before: { productName: '旧标题' },
      after: { productName: '新标题' },
      contentItemId: null,
      adapterName: 'mock_write',
      mode: 'mock_local',
      appliedAt: new Date().toISOString(),
      rolledBackAt: new Date().toISOString(),
      createdBy: 1,
      createdAt: new Date().toISOString(),
    }
  }
  return request(`/api/v1/products/${productId}/writes/${requestId}/rollback`, {
    method: 'POST',
    body: JSON.stringify({}),
  })
}

export async function fetchProductData(productId: number): Promise<ProductDataView> {
  if (USE_MOCK) {
    await delay(200)
    return {
      id: productId,
      connectionId: 1,
      externalProductId: `MOCK-${productId}`,
      productName: '模拟商品',
      categoryName: '日用百货',
      priceCent: 8900,
      aiScore: 72,
      status: 'on_sale',
      metricsSummary: {
        rangeStart: '2026-08-04',
        rangeEnd: '2026-08-10',
        salesAmountCent: 56000,
        salesQty: 28,
        conversionRate: 0.032,
        searchTraffic: 1200,
        trendFlag: 'up',
        dataUpdatedAt: new Date().toISOString(),
        metricsMissing: false,
      },
      reviewSummary: null,
      competitorSnapshots: [],
    }
  }
  return request<ProductDataView>(`/api/v1/data/products/${productId}`)
}

export async function fetchPlatformSyncJob(jobId: number): Promise<PlatformSyncJobView> {
  if (USE_MOCK) {
    await delay(150)
    return {
      jobId,
      status: 'success',
      jobType: 'full',
      title: '抖音「驾驶舱官方旗舰店」全量同步',
      connectionId: 1,
      platformCode: 'douyin',
      storeName: '驾驶舱官方旗舰店',
      startedAt: new Date().toISOString(),
      finishedAt: new Date().toISOString(),
      errorMessage: null,
      stats: {
        adapter: 'mock',
        salesDays: 7,
        products: 3,
        dataUpdatedAt: new Date().toISOString(),
      },
    }
  }
  return request<PlatformSyncJobView>(`/api/v1/platform/sync/jobs/${jobId}`)
}

export interface AdWritePolicyView {
  enabled: boolean
  allowActions: string[]
  allowConnectionIds: string[] | '*'
  maxDailyBudgetCent: number | null
  minTargetRoas: number | null
  envKillSwitch: boolean
  canApply: boolean
  note: string
}

export interface AdCampaignView {
  id: number
  connectionId: number
  productId: number | null
  name: string
  status: string
  dailyBudgetCent: number
  targetRoas: number | null
  mockRealizedRoas: number | null
  externalRef: string | null
  mode: 'mock_local'
  createdAt: string
  updatedAt: string
}

export interface AdWriteRequestView {
  id: number
  campaignId: number | null
  connectionId: number
  productId: number | null
  actionType: string
  status: string
  before: Record<string, unknown>
  after: Record<string, unknown>
  adapterName: string
  mode: 'mock_local'
  appliedAt: string | null
  rolledBackAt: string | null
  createdBy: number | null
  createdAt: string
}

export async function fetchAdWritePolicy(): Promise<AdWritePolicyView> {
  if (USE_MOCK) {
    await delay(120)
    return {
      enabled: false,
      allowActions: ['create_plan', 'adjust_budget'],
      allowConnectionIds: '*',
      maxDailyBudgetCent: 500000,
      minTargetRoas: 2,
      envKillSwitch: false,
      canApply: false,
      note: '当前为 Mock 本地投放镜像，不会调用真实广告平台接口',
    }
  }
  return request<AdWritePolicyView>('/api/v1/ads/write-policy')
}

export async function fetchAdCampaigns(): Promise<{
  policy: AdWritePolicyView
  list: AdCampaignView[]
}> {
  if (USE_MOCK) {
    await delay(150)
    return { policy: await fetchAdWritePolicy(), list: [] }
  }
  return request('/api/v1/ads/campaigns')
}

export async function fetchAdWrites(): Promise<{
  policy: AdWritePolicyView
  list: AdWriteRequestView[]
}> {
  if (USE_MOCK) {
    await delay(150)
    return { policy: await fetchAdWritePolicy(), list: [] }
  }
  return request('/api/v1/ads/writes')
}

export async function createAdWritePreview(body: {
  actionType: 'create_plan' | 'adjust_budget'
  connectionId: number
  productId?: number
  campaignId?: number
  name?: string
  dailyBudgetCent: number
  targetRoas?: number
}): Promise<AdWriteRequestView> {
  if (USE_MOCK) {
    await delay(200)
    return {
      id: 9101,
      campaignId: body.campaignId ?? null,
      connectionId: body.connectionId,
      productId: body.productId ?? null,
      actionType: body.actionType,
      status: 'preview',
      before: {},
      after: {
        name: body.name || 'Mock计划',
        dailyBudgetCent: body.dailyBudgetCent,
        targetRoas: body.targetRoas ?? null,
      },
      adapterName: 'mock_ad_write',
      mode: 'mock_local',
      appliedAt: null,
      rolledBackAt: null,
      createdBy: 1,
      createdAt: new Date().toISOString(),
    }
  }
  return request('/api/v1/ads/writes/preview', {
    method: 'POST',
    body: JSON.stringify(body),
  })
}

export async function applyAdWrite(requestId: number): Promise<AdWriteRequestView> {
  if (USE_MOCK) {
    await delay(200)
    return {
      id: requestId,
      campaignId: 101,
      connectionId: 1,
      productId: null,
      actionType: 'create_plan',
      status: 'applied',
      before: {},
      after: { name: 'Mock计划', dailyBudgetCent: 8000, mockRealizedRoas: 3.2 },
      adapterName: 'mock_ad_write',
      mode: 'mock_local',
      appliedAt: new Date().toISOString(),
      rolledBackAt: null,
      createdBy: 1,
      createdAt: new Date().toISOString(),
    }
  }
  return request(`/api/v1/ads/writes/${requestId}/apply`, {
    method: 'POST',
    body: JSON.stringify({}),
  })
}

export async function rollbackAdWrite(requestId: number): Promise<AdWriteRequestView> {
  if (USE_MOCK) {
    await delay(200)
    return {
      id: requestId,
      campaignId: 101,
      connectionId: 1,
      productId: null,
      actionType: 'create_plan',
      status: 'rolled_back',
      before: {},
      after: { name: 'Mock计划', dailyBudgetCent: 8000 },
      adapterName: 'mock_ad_write',
      mode: 'mock_local',
      appliedAt: new Date().toISOString(),
      rolledBackAt: new Date().toISOString(),
      createdBy: 1,
      createdAt: new Date().toISOString(),
    }
  }
  return request(`/api/v1/ads/writes/${requestId}/rollback`, {
    method: 'POST',
    body: JSON.stringify({}),
  })
}

export interface AutoExecPolicyView {
  mode: 'suggest_only' | 'semi' | 'auto'
  allowActions: string[]
  allowConnectionIds: string[] | '*'
  note: string
}

export interface AutoExecRunView {
  id: number
  mode: string
  status: string
  writeKind: string
  productId: number | null
  connectionId: number | null
  diagnosisReportId: number | null
  taskId: number | null
  writeRequestId: number | null
  errorMessage: string | null
  input: Record<string, unknown> | null
  result: Record<string, unknown> | null
  createdBy: number | null
  confirmedBy: number | null
  confirmedAt: string | null
  createdAt: string
}

export async function fetchAutoExecPolicy(): Promise<AutoExecPolicyView> {
  if (USE_MOCK) {
    await delay(100)
    return {
      mode: 'suggest_only',
      allowActions: ['product_title'],
      allowConnectionIds: '*',
      note: '默认仅建议；半自动需确认后写；自动在白名单内预览并应用 Mock 写',
    }
  }
  return request('/api/v1/auto-exec/policy')
}

export async function fetchAutoExecRuns(): Promise<{
  policy: AutoExecPolicyView
  list: AutoExecRunView[]
}> {
  if (USE_MOCK) {
    await delay(120)
    return { policy: await fetchAutoExecPolicy(), list: [] }
  }
  return request('/api/v1/auto-exec/runs')
}

export async function createAutoExecRun(body: {
  writeKind: 'product_title' | 'product_price' | 'ad_create_plan'
  productId?: number
  diagnosisReportId?: number
  connectionId?: number
  proposedValue?: string
  name?: string
  dailyBudgetCent?: number
  targetRoas?: number
}): Promise<AutoExecRunView> {
  if (USE_MOCK) {
    await delay(200)
    return {
      id: 9201,
      mode: 'semi',
      status: 'pending_confirm',
      writeKind: body.writeKind,
      productId: body.productId ?? null,
      connectionId: body.connectionId ?? 1,
      diagnosisReportId: body.diagnosisReportId ?? null,
      taskId: 8801,
      writeRequestId: 9001,
      errorMessage: null,
      input: body as unknown as Record<string, unknown>,
      result: { previewId: 9001, applied: false },
      createdBy: 1,
      confirmedBy: null,
      confirmedAt: null,
      createdAt: new Date().toISOString(),
    }
  }
  return request('/api/v1/auto-exec/runs', {
    method: 'POST',
    body: JSON.stringify(body),
  })
}

export async function confirmAutoExecRun(runId: number): Promise<AutoExecRunView> {
  if (USE_MOCK) {
    await delay(200)
    return {
      id: runId,
      mode: 'semi',
      status: 'applied',
      writeKind: 'product_title',
      productId: 3,
      connectionId: 1,
      diagnosisReportId: null,
      taskId: 8801,
      writeRequestId: 9001,
      errorMessage: null,
      input: null,
      result: { applied: true, via: 'human_confirm' },
      createdBy: 1,
      confirmedBy: 1,
      confirmedAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
    }
  }
  return request(`/api/v1/auto-exec/runs/${runId}/confirm`, {
    method: 'POST',
    body: JSON.stringify({}),
  })
}

export interface AgentCollabPolicyView {
  enabled: boolean
  maxRounds: number
  note: string
}

export interface AgentCollabMessageView {
  id: number
  runId: number
  roundNo: number
  agentCode: string
  role: string
  content: string
  payload: Record<string, unknown> | null
  createdAt: string
}

export interface AgentCollabRunView {
  id: number
  status: string
  question: string
  productId: number | null
  sessionId: number | null
  plan: Record<string, unknown> | null
  result: Record<string, unknown> | null
  consensus: Record<string, unknown> | null
  errorMessage: string | null
  messages: AgentCollabMessageView[]
  createdBy: number | null
  createdAt: string
}

export async function fetchAgentCollabPolicy(): Promise<AgentCollabPolicyView> {
  if (USE_MOCK) {
    await delay(120)
    return {
      enabled: true,
      maxRounds: 4,
      note: 'mock',
    }
  }
  return request('/api/v1/agent-collab/policy')
}

export async function createAgentCollabRun(body: {
  question: string
  productId?: number
  sessionId?: number
}): Promise<AgentCollabRunView> {
  if (USE_MOCK) {
    await delay(300)
    return {
      id: 1,
      status: 'completed',
      question: body.question,
      productId: body.productId ?? null,
      sessionId: body.sessionId ?? null,
      plan: { agents: ['sales_analyst', 'content_advisor'] },
      result: { content: '协作完成' },
      consensus: {
        conflict: true,
        chosenAction: '复盘近 7 日 GMV',
        summary: '已消解冲突',
      },
      errorMessage: null,
      messages: [
        {
          id: 1,
          runId: 1,
          roundNo: 0,
          agentCode: 'planner',
          role: 'planner',
          content: '已规划销售与内容专家',
          payload: null,
          createdAt: new Date().toISOString(),
        },
      ],
      createdBy: 1,
      createdAt: new Date().toISOString(),
    }
  }
  return request('/api/v1/agent-collab/runs', {
    method: 'POST',
    body: JSON.stringify(body),
  })
}

export interface AgentCatalogItem {
  id: number
  agentCode: string
  name: string
  description: string | null
  tools: string[]
  keywords: string[]
  enabled: boolean
  quotaDaily: number
  sortOrder: number
  provider: 'local' | 'coze' | 'dify' | string
  providerConfig: Record<string, unknown>
  credentialRef: string | null
  hasProviderApiKey: boolean
  hasLocalProviderApiKey: boolean
  todayUsage: number
  remainingQuota: number | null
  updatedAt: string
}

export async function fetchAgentMarketCatalog(): Promise<{ list: AgentCatalogItem[] }> {
  if (USE_MOCK) {
    await delay(120)
    return {
      list: [
        {
          id: 1,
          agentCode: 'sales_analyst',
          name: '销售分析 Agent',
          description: '分析销售、订单与流量波动',
          tools: ['get_sales', 'get_orders', 'get_traffic'],
          keywords: ['销售', 'gmv'],
          enabled: true,
          quotaDaily: 200,
          sortOrder: 10,
          provider: 'local',
          providerConfig: {},
          credentialRef: null,
          hasProviderApiKey: false,
          hasLocalProviderApiKey: false,
          todayUsage: 0,
          remainingQuota: 200,
          updatedAt: new Date().toISOString(),
        },
        {
          id: 2,
          agentCode: 'product_analyst',
          name: '商品分析 Agent',
          description: '诊断商品表现与优化方向',
          tools: ['get_product', 'get_sales', 'get_traffic'],
          keywords: ['商品', 'sku'],
          enabled: true,
          quotaDaily: 200,
          sortOrder: 20,
          provider: 'local',
          providerConfig: {},
          credentialRef: null,
          hasProviderApiKey: false,
          hasLocalProviderApiKey: false,
          todayUsage: 0,
          remainingQuota: 200,
          updatedAt: new Date().toISOString(),
        },
        {
          id: 3,
          agentCode: 'content_advisor',
          name: '内容建议 Agent',
          description: '标题/卖点等内容建议（不发布到平台）',
          tools: ['get_product'],
          keywords: ['标题', '文案'],
          enabled: true,
          quotaDaily: 200,
          sortOrder: 30,
          provider: 'local',
          providerConfig: {},
          credentialRef: null,
          hasProviderApiKey: false,
          hasLocalProviderApiKey: false,
          todayUsage: 0,
          remainingQuota: 200,
          updatedAt: new Date().toISOString(),
        },
        {
          id: 4,
          agentCode: 'dify_ops_assistant',
          name: 'Dify 运营助手',
          description: '外部 Dify Chat 应用',
          tools: [],
          keywords: ['dify'],
          enabled: false,
          quotaDaily: 100,
          sortOrder: 200,
          provider: 'dify',
          providerConfig: { mode: 'chat' },
          credentialRef: 'external_workflow.dify.api_key',
          hasProviderApiKey: false,
          hasLocalProviderApiKey: false,
          todayUsage: 0,
          remainingQuota: 100,
          updatedAt: new Date().toISOString(),
        },
        {
          id: 5,
          agentCode: 'coze_ops_assistant',
          name: 'Coze 运营助手',
          description: '外部 Coze/扣子 Bot',
          tools: [],
          keywords: ['coze', '扣子'],
          enabled: false,
          quotaDaily: 100,
          sortOrder: 210,
          provider: 'coze',
          providerConfig: { workflowId: '' },
          credentialRef: 'external_workflow.coze.api_key',
          hasProviderApiKey: false,
          hasLocalProviderApiKey: false,
          todayUsage: 0,
          remainingQuota: 100,
          updatedAt: new Date().toISOString(),
        },
      ],
    }
  }
  return request('/api/v1/agent-market/agents')
}

export async function updateAgentMarketCatalog(
  agentCode: string,
  body: {
    enabled?: boolean
    quotaDaily?: number
    sortOrder?: number
    provider?: 'local' | 'coze' | 'dify'
    providerConfig?: Record<string, unknown>
    credentialRef?: string | null
  },
): Promise<AgentCatalogItem> {
  if (USE_MOCK) {
    await delay(150)
    return {
      id: 1,
      agentCode,
      name: agentCode,
      description: null,
      tools: [],
      keywords: [],
      enabled: body.enabled ?? true,
      quotaDaily: body.quotaDaily ?? 200,
      sortOrder: body.sortOrder ?? 100,
      provider: body.provider ?? 'local',
      providerConfig: body.providerConfig ?? {},
      credentialRef: body.credentialRef ?? null,
      hasProviderApiKey: Boolean(
        body.providerConfig &&
          typeof body.providerConfig.apiKey === 'string' &&
          body.providerConfig.apiKey,
      ),
      hasLocalProviderApiKey: Boolean(
        body.providerConfig &&
          typeof body.providerConfig.apiKey === 'string' &&
          body.providerConfig.apiKey,
      ),
      todayUsage: 0,
      remainingQuota: body.quotaDaily ?? 200,
      updatedAt: new Date().toISOString(),
    }
  }
  return request(`/api/v1/agent-market/agents/${encodeURIComponent(agentCode)}`, {
    method: 'PATCH',
    body: JSON.stringify(body),
  })
}

export interface ProviderProbeResult {
  ok: boolean
  provider: string
  agentCode: string
  latencyMs: number | null
  message: string
  mocked: boolean
  providerEnabled: boolean
  target: {
    mode: string | null
    botId: string | null
    workflowId?: string | null
    runPath: string | null
    summary: string
  }
}

export async function probeAgentMarketProvider(
  agentCode: string,
  options?: { forceMock?: boolean },
): Promise<ProviderProbeResult> {
  if (USE_MOCK) {
    await delay(120)
    return {
      ok: true,
      provider: 'dify',
      agentCode,
      latencyMs: 8,
      message: '[mock] probe ok',
      mocked: true,
      providerEnabled: true,
      target: {
        mode: 'chat',
        botId: null,
        workflowId: null,
        runPath: null,
        summary: 'mode=chat · 目标=App API Key 所绑定的 Chat 应用',
      },
    }
  }
  const query = options?.forceMock ? '?forceMock=1' : ''
  return request(
    `/api/v1/agent-market/agents/${encodeURIComponent(agentCode)}/probe${query}`,
    { method: 'POST', body: '{}' },
  )
}

async function request<T>(path: string, options: RequestInit & { auth?: boolean } = {}): Promise<T> {
  const headers = new Headers(options.headers || {})
  headers.set('Content-Type', 'application/json')
  if (options.auth !== false) {
    const token = getStoredToken()
    if (token) headers.set('Authorization', `Bearer ${token}`)
  }

  let response: Response
  try {
    response = await fetch(`${API_BASE}${path}`, { ...options, headers })
  } catch {
    throw new Error('无法连接后端服务，请确认已执行 npm run start:dev')
  }

  const contentType = response.headers.get('content-type') || ''
  const isJson = contentType.includes('application/json')
  const envelope = isJson
    ? ((await response.json()) as ApiEnvelope<T>)
    : null

  if (response.status === 401) {
    const isLoginRequest = path.includes('/auth/login')
    const isChangePasswordRequest = path.includes('/auth/change-password')
    if (!isLoginRequest && !isChangePasswordRequest) {
      clearSession()
      window.location.href = '/login'
      throw new Error(envelope?.message || '登录已过期')
    }
    throw new Error(envelope?.message || (isLoginRequest ? '用户名或密码错误' : '当前密码不正确'))
  }

  if (!isJson || !envelope) {
    throw new Error(
      response.status >= 500
        ? '后端服务未就绪或代理失败，请确认 Nest 已启动（端口 3000）'
        : `请求失败（HTTP ${response.status}）`,
    )
  }

  if (envelope.code !== 0) {
    throw new Error(envelope.message || '请求失败')
  }
  return envelope.data
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export { USE_MOCK }
