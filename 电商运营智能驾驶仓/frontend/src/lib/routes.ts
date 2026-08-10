import type { PageId } from '@/types'

export const PAGE_PATHS: Record<PageId, string> = {
  dashboard: '/',
  'ai-assistant': '/assistant',
  'data-center': '/data',
  'product-center': '/products',
  'ads-center': '/ads',
  'content-center': '/contents',
  'task-center': '/tasks',
  settings: '/settings',
}

export const PAGE_TITLES: Record<PageId, string> = {
  dashboard: '首页工作台',
  'ai-assistant': 'AI 运营助手',
  'data-center': '数据中心',
  'product-center': '商品中心',
  'ads-center': '投放中心',
  'content-center': '内容中心',
  'task-center': '任务中心',
  settings: '系统设置',
}

export const PAGE_SUBTITLES: Record<PageId, string> = {
  dashboard: '今日经营总览',
  'ai-assistant': 'AI 驱动的运营建议与分析',
  'data-center': '统一经营数据与指标口径',
  'product-center': '商品表现与 AI 优化',
  'ads-center': '受控投放与预算风控（Mock）',
  'content-center': 'AI 内容生成与管理',
  'task-center': '工作流与任务闭环',
  settings: '平台连接、权限、AI 配置与 Agent 市场',
}

export function pathToPageId(pathname: string): PageId {
  const entry = Object.entries(PAGE_PATHS).find(([, path]) => path === pathname)
  return (entry?.[0] as PageId) || 'dashboard'
}
