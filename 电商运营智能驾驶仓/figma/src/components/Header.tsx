import type { PageId } from '../App'
import { useState } from 'react'

interface Props {
  title: string
  currentPage: PageId
}

const dateStr = new Date().toLocaleDateString('zh-CN', { weekday: 'long', month: 'long', day: 'numeric' })

export default function Header({ title, currentPage }: Props) {
  const [search, setSearch] = useState('')

  const subtitles: Record<PageId, string> = {
    'dashboard': '今日经营总览',
    'ai-assistant': 'AI 驱动的运营建议与分析',
    'product-center': '商品表现与 AI 优化',
    'content-center': 'AI 内容生成与管理',
    'task-center': '工作流与任务自动化',
    'platform-management': '多平台接入与同步状态',
  }

  return (
    <header className="flex items-center h-14 px-6 bg-white border-b border-[#e5e7eb] shrink-0 gap-4">
      {/* Title */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <h1 className="text-[15px] font-semibold text-[#0f1117] leading-none">{title}</h1>
          <span className="text-[#d1d5db]">·</span>
          <span className="text-[12px] text-[#9ca3af] hidden sm:block truncate">{subtitles[currentPage]}</span>
        </div>
      </div>

      {/* Search */}
      <div className="relative hidden md:flex items-center">
        <svg className="absolute left-2.5 text-[#9ca3af]" width="13" height="13" viewBox="0 0 13 13" fill="none">
          <circle cx="5.5" cy="5.5" r="4" stroke="currentColor" strokeWidth="1.2"/>
          <path d="M8.5 8.5L11.5 11.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round"/>
        </svg>
        <input
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="搜索..."
          className="pl-7 pr-3 py-1.5 text-[12px] bg-[#f4f5f7] border border-[#e5e7eb] rounded-md w-44 focus:outline-none focus:ring-2 focus:ring-[#2563eb]/20 focus:border-[#2563eb] transition-all placeholder:text-[#9ca3af]"
        />
      </div>

      {/* Date */}
      <span className="text-[11px] text-[#9ca3af] hidden lg:block shrink-0">{dateStr}</span>

      {/* Notification bell */}
      <button className="relative w-8 h-8 flex items-center justify-center rounded-md hover:bg-[#f4f5f7] transition-colors text-[#6b7280]">
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
          <path d="M8 1.5A4.5 4.5 0 003.5 6v3L2 10.5h12L12.5 9V6A4.5 4.5 0 008 1.5z" stroke="currentColor" strokeWidth="1.2" fill="none"/>
          <path d="M6.5 12.5a1.5 1.5 0 003 0" stroke="currentColor" strokeWidth="1.2"/>
        </svg>
        <span className="absolute top-1 right-1 w-2 h-2 bg-[#2563eb] rounded-full border-2 border-white" />
      </button>

      {/* Status pill */}
      <div className="flex items-center gap-1.5 px-2.5 py-1 bg-[#f0fdf4] border border-[#bbf7d0] rounded-full">
        <span className="w-1.5 h-1.5 rounded-full bg-[#22c55e] animate-pulse" />
        <span className="text-[11px] font-medium text-[#16a34a]">AI 运行中</span>
      </div>
    </header>
  )
}
