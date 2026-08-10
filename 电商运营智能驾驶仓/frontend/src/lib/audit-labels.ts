import type { AuditLogItem, AuditLogSubjects } from '@/lib/api'

const MODULE_LABELS: Record<string, string> = {
  product: '商品中心',
  content: '内容中心',
  assistant: 'AI 助手',
  task: '任务中心',
  settings: '系统设置',
  platform: '平台接入',
  ads: '投放中心',
  auto_exec: '自动执行',
  agent_market: 'Agent 市场',
  auth: '登录鉴权',
}

const ACTION_LABELS: Record<string, string> = {
  'content.generate.title': '生成标题',
  'content.generate.selling_point': '生成卖点',
  'content.generate.video_script': '生成短视频脚本',
  'content.generate.description': '生成详情文案',
  'content.adoption.adopted': '采用内容',
  'content.adoption.rejected': '弃用内容',
  'content.adoption.pending': '重置内容待定',
  approve_task: '审批通过任务',
  reject_task: '驳回任务',
  'assistant.session.create': '创建助手会话',
  'assistant.message': '助手问答',
  'assistant.message.create_task': '助手结果转任务',
  'product.diagnose.create': '创建商品诊断',
  'product.diagnose.reuse': '复用商品诊断',
  'product.diagnose.patch': '更新诊断报告',
  'product.diagnose.create_task': '诊断结果转任务',
  'product.plan.create': '生成优化方案',
  'product.package.create': '一键生成优化包',
  'product.write.preview': '商品写入预览',
  'product.write.apply': '应用商品写入',
  'product.write.rollback': '回滚商品写入',
  'ad.write.preview': '广告写入预览',
  'ad.write.apply': '应用广告写入',
  'ad.write.rollback': '回滚广告写入',
  'auto_exec.run.create': '创建自动执行',
  'auto_exec.task.create': '自动执行建任务',
  'auto_exec.write.apply': '自动执行应用写入',
  'auto_exec.fallback': '自动执行回退人工',
  'ai_config.update': '更新 AI 配置',
  'agent_market.catalog.update': '更新 Agent 目录',
}

const FIELD_LABELS: Record<string, string> = {
  productId: '商品',
  contentType: '内容类型',
  diagnosisReportId: '诊断报告',
  reportId: '诊断报告',
  planId: '优化方案',
  taskId: '任务',
  messageId: '消息',
  sessionId: '会话',
  assigneeId: '负责人',
  count: '条数',
  pieces: '片段数',
  id: '内容',
  source: '来源',
  llm: '模型模式',
  status: '状态',
  priority: '优先级',
  error: '错误',
  sceneCode: '场景',
  hasQuestion: '含提问',
  contentLen: '提问字数',
  structure: '结构校验',
  forceRefresh: '强制刷新',
  reuseOf: '复用报告',
  fields: '变更字段',
  problemLen: '问题描述字数',
  keys: '配置项',
  success: '结果',
}

const VALUE_LABELS: Record<string, string> = {
  title: '标题',
  selling_point: '卖点',
  video_script: '短视频脚本',
  done: '已完成',
  in_progress: '进行中',
  todo: '待办',
  succeeded: '已完成',
  failed: '失败',
  reused: '已复用',
  ok: '正常',
  error: '异常',
  high: '高',
  medium: '中',
  low: '低',
  true: '是',
  false: '否',
  content_center: '内容中心',
  ai_suggestion: 'AI 建议',
  http: '在线模型',
  mock: '模拟模式',
  analyze_sales: '分析销售',
  free_text: '自由提问',
}

const CONTENT_TYPE_ACTION: Record<string, string> = {
  title: '标题',
  selling_point: '卖点',
  video_script: '短视频脚本',
}

const ID_ONLY_FIELD_KEYS = new Set([
  'productId',
  'contentType',
  'diagnosisReportId',
  'reportId',
  'planId',
  'taskId',
  'messageId',
  'sessionId',
  'id',
  'reuseOf',
])

export const AUDIT_MODULE_FILTER_OPTIONS: { value: string; label: string }[] = [
  { value: '', label: '全部模块' },
  { value: 'product', label: '商品中心' },
  { value: 'content', label: '内容中心' },
  { value: 'assistant', label: 'AI 助手' },
  { value: 'task', label: '任务中心' },
  { value: 'settings', label: '系统设置' },
  { value: 'agent_market', label: 'Agent 市场' },
]

export function auditModuleLabel(moduleCode: string): string {
  return MODULE_LABELS[moduleCode] ?? moduleCode
}

export function auditActionLabel(actionCode: string): string {
  return ACTION_LABELS[actionCode] ?? actionCode
}

function emptySubjects(): AuditLogSubjects {
  return {
    taskTitle: null,
    contentPreview: null,
    contentType: null,
    productName: null,
    reportProblem: null,
    planTitle: null,
  }
}

function quote(text: string): string {
  const trimmed = text.replace(/\s+/g, ' ').trim()
  if (!trimmed) return '「（空）」'
  return `「${trimmed}」`
}

function labelValue(raw: string): string {
  const trimmed = raw.trim()
  if (VALUE_LABELS[trimmed] != null) return VALUE_LABELS[trimmed]
  if (trimmed.includes(',')) {
    return trimmed
      .split(',')
      .map((part) => VALUE_LABELS[part.trim()] ?? part.trim())
      .join('、')
  }
  return trimmed
}

function parseKvSummary(text: string): Record<string, string> | null {
  if (!text.includes('=') || text.trim().startsWith('{')) return null
  const result: Record<string, string> = {}
  for (const part of text.split(';')) {
    const index = part.indexOf('=')
    if (index <= 0) continue
    const key = part.slice(0, index).trim()
    const value = part.slice(index + 1).trim()
    if (key) result[key] = value
  }
  return Object.keys(result).length > 0 ? result : null
}

function parseJsonSummary(text: string): Record<string, unknown> | null {
  const trimmed = text.trim()
  if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) return null
  try {
    const parsed = JSON.parse(trimmed) as unknown
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>
    }
  } catch {
    return null
  }
  return null
}

function formatPairs(pairs: Record<string, string>): string {
  return Object.entries(pairs)
    .filter(([key]) => !ID_ONLY_FIELD_KEYS.has(key))
    .map(([key, value]) => `${FIELD_LABELS[key] ?? key} ${labelValue(value)}`)
    .join('；')
}

function formatContentSummary(
  fields: Record<string, string>,
  subjects: AuditLogSubjects,
): string | null {
  const pieces = fields.pieces
  const llm = fields.llm
  const contentType = subjects.contentType || fields.contentType
  const typeLabel = contentType ? CONTENT_TYPE_ACTION[contentType] ?? contentType : null
  const parts: string[] = []
  if (typeLabel) parts.push(`生成${typeLabel}`)
  else parts.push('生成内容')
  if (pieces) parts.push(`共 ${pieces} 段`)
  if (subjects.contentPreview) parts.push(`内容 ${quote(subjects.contentPreview)}`)
  if (subjects.productName) parts.push(`商品 ${quote(subjects.productName)}`)
  if (llm && llm !== 'n/a') parts.push(`调用${labelValue(llm)}`)
  if (fields.error) parts.push(`失败原因：${fields.error}`)
  return parts.join('，')
}

function formatTaskSummary(
  fields: Record<string, string>,
  subjects: AuditLogSubjects,
): string | null {
  if (!fields.taskId && !fields.status && !subjects.taskTitle) return null
  const parts: string[] = []
  if (subjects.taskTitle) parts.push(`任务 ${quote(subjects.taskTitle)}`)
  else if (fields.taskId) parts.push('任务')
  if (fields.status) parts.push(`状态变为${labelValue(fields.status)}`)
  return parts.join('，')
}

function formatDiagnosisSummary(
  fields: Record<string, string>,
  subjects: AuditLogSubjects,
): string | null {
  const parts: string[] = []
  if (subjects.productName) parts.push(`商品 ${quote(subjects.productName)}`)
  if (subjects.reportProblem) parts.push(`诊断 ${quote(subjects.reportProblem)}`)
  if (subjects.planTitle) parts.push(`方案 ${quote(subjects.planTitle)}`)
  if (subjects.taskTitle) parts.push(`已转任务 ${quote(subjects.taskTitle)}`)
  if (fields.status) parts.push(labelValue(fields.status))
  if (fields.priority) parts.push(`优先级${labelValue(fields.priority)}`)
  if (fields.llm && fields.llm !== 'n/a') parts.push(`调用${labelValue(fields.llm)}`)
  if (fields.error) parts.push(`失败：${fields.error}`)
  return parts.length > 0 ? parts.join('，') : null
}

function formatAssistantSummary(
  fields: Record<string, string>,
  subjects: AuditLogSubjects,
): string | null {
  const parts: string[] = []
  if (fields.sceneCode) parts.push(`场景「${labelValue(fields.sceneCode)}」`)
  if (subjects.taskTitle) parts.push(`已转任务 ${quote(subjects.taskTitle)}`)
  if (fields.structure) parts.push(`结构${labelValue(fields.structure)}`)
  if (fields.llm && fields.llm !== 'n/a') parts.push(`调用${labelValue(fields.llm)}`)
  if (fields.status && fields.status !== 'ok') parts.push(labelValue(fields.status))
  return parts.length > 0 ? parts.join('，') : null
}

function formatSettingsSummary(fields: Record<string, string>): string | null {
  if (fields.keys) {
    const keyLabels = fields.keys
      .split(',')
      .map((key) => {
        const trimmed = key.trim()
        if (trimmed.startsWith('llm.')) {
          const map: Record<string, string> = {
            'llm.mode': '调用模式',
            'llm.model': '模型',
            'llm.temperature': '温度',
            'llm.base_url': '接口地址',
            'llm.api_key': 'API Key',
            'llm.timeout_seconds': '超时',
          }
          return map[trimmed] ?? trimmed
        }
        return trimmed
      })
      .join('、')
    return `已更新：${keyLabels}`
  }
  return null
}

function formatFromFields(
  action: string,
  fields: Record<string, string>,
  subjects: AuditLogSubjects,
): string {
  if (action.startsWith('content.generate')) {
    return formatContentSummary(fields, subjects) ?? formatPairs(fields)
  }
  if (action === 'approve_task' || action === 'reject_task') {
    return formatTaskSummary(fields, subjects) ?? formatPairs(fields)
  }
  if (action.startsWith('product.')) {
    return formatDiagnosisSummary(fields, subjects) ?? formatPairs(fields)
  }
  if (action.startsWith('assistant.')) {
    return formatAssistantSummary(fields, subjects) ?? formatPairs(fields)
  }
  if (action === 'ai_config.update') {
    return formatSettingsSummary(fields) ?? formatPairs(fields)
  }
  return formatPairs(fields)
}

/** 将审计摘要转为可读中文；优先展示对象名称，不展示纯编号 */
export function auditSummaryLabel(log: AuditLogItem): string {
  const raw = log.outputSummary || log.inputSummary || log.toolResultSummary
  if (!raw) return '无详细说明'
  const subjects = log.subjects ?? emptySubjects()

  const json = parseJsonSummary(raw)
  if (json) {
    const fields: Record<string, string> = {}
    for (const [key, value] of Object.entries(json)) {
      fields[key] = String(value)
    }
    return formatFromFields(log.action, fields, subjects)
  }

  const kv = parseKvSummary(raw)
  if (kv) {
    return formatFromFields(log.action, kv, subjects)
  }

  return raw
}
