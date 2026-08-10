import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  fetchNotifications,
  markNotificationRead,
  type SiteNotificationView,
} from '@/lib/api'
import type { PageId } from '@/types'
import { PAGE_SUBTITLES } from '@/lib/routes'

interface Props {
  title: string
  currentPage: PageId
}

const dateStr = new Date().toLocaleDateString('zh-CN', { weekday: 'long', month: 'long', day: 'numeric' })
const POLL_MS = 30_000

export default function Header({ title, currentPage }: Props) {
  const navigate = useNavigate()
  const [search, setSearch] = useState('')
  const [open, setOpen] = useState(false)
  const [list, setList] = useState<SiteNotificationView[]>([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const panelRef = useRef<HTMLDivElement | null>(null)

  const reload = useCallback(async () => {
    try {
      const data = await fetchNotifications({ page: 1, pageSize: 20 })
      setList(data.list)
      setUnreadCount(data.unreadCount)
      setError('')
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载提醒失败')
    }
  }, [])

  useEffect(() => {
    void reload()
    const timer = window.setInterval(() => {
      void reload()
    }, POLL_MS)
    return () => window.clearInterval(timer)
  }, [reload])

  useEffect(() => {
    if (!open) return
    function onDocClick(event: MouseEvent) {
      if (!panelRef.current?.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', onDocClick)
    return () => document.removeEventListener('mousedown', onDocClick)
  }, [open])

  async function onToggleOpen() {
    const next = !open
    setOpen(next)
    if (next) {
      setLoading(true)
      await reload()
      setLoading(false)
    }
  }

  async function onClickItem(item: SiteNotificationView) {
    try {
      if (!item.isRead) {
        await markNotificationRead(item.id)
        setList((prev) =>
          prev.map((row) => (row.id === item.id ? { ...row, isRead: true } : row)),
        )
        setUnreadCount((prev) => Math.max(0, prev - 1))
      }
      if (item.refType === 'task' && item.refId != null) {
        setOpen(false)
        navigate(`/tasks?taskId=${item.refId}`)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '标记已读失败')
    }
  }

  return (
    <header className="flex items-center h-14 px-6 bg-white border-b border-[#e5e7eb] shrink-0 gap-4">
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <h1 className="text-[15px] font-semibold text-[#0f1117] leading-none">{title}</h1>
          <span className="text-[#d1d5db]">·</span>
          <span className="text-[12px] text-[#9ca3af] hidden sm:block truncate">{PAGE_SUBTITLES[currentPage]}</span>
        </div>
      </div>

      <div className="relative hidden md:flex items-center">
        <svg className="absolute left-2.5 text-[#9ca3af]" width="13" height="13" viewBox="0 0 13 13" fill="none">
          <circle cx="5.5" cy="5.5" r="4" stroke="currentColor" strokeWidth="1.2"/>
          <path d="M8.5 8.5L11.5 11.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round"/>
        </svg>
        <input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="搜索..."
          className="pl-7 pr-3 py-1.5 text-[12px] bg-[#f4f5f7] border border-[#e5e7eb] rounded-md w-44 focus:outline-none focus:ring-2 focus:ring-[#2563eb]/20 focus:border-[#2563eb] transition-all placeholder:text-[#9ca3af]"
        />
      </div>

      <span className="text-[11px] text-[#9ca3af] hidden lg:block shrink-0">{dateStr}</span>

      <div className="relative" ref={panelRef}>
        <button
          type="button"
          onClick={() => {
            void onToggleOpen()
          }}
          className="relative w-8 h-8 flex items-center justify-center rounded-md hover:bg-[#f4f5f7] transition-colors text-[#6b7280]"
          aria-label="站内提醒"
        >
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
            <path d="M8 1.5A4.5 4.5 0 003.5 6v3L2 10.5h12L12.5 9V6A4.5 4.5 0 008 1.5z" stroke="currentColor" strokeWidth="1.2" fill="none"/>
            <path d="M6.5 12.5a1.5 1.5 0 003 0" stroke="currentColor" strokeWidth="1.2"/>
          </svg>
          {unreadCount > 0 ? (
            <span className="absolute -top-0.5 -right-0.5 min-w-[14px] h-[14px] px-0.5 bg-[#2563eb] text-white text-[9px] font-semibold rounded-full border-2 border-white flex items-center justify-center">
              {unreadCount > 99 ? '99+' : unreadCount}
            </span>
          ) : null}
        </button>

        {open ? (
          <div className="absolute right-0 top-10 w-80 bg-white border border-[#e5e7eb] rounded-xl shadow-lg z-50 overflow-hidden">
            <div className="px-3 py-2 border-b border-[#f3f4f6] flex items-center justify-between">
              <span className="text-[12px] font-semibold text-[#0f1117]">站内提醒</span>
              <span className="text-[11px] text-[#9ca3af]">未读 {unreadCount}</span>
            </div>
            <div className="max-h-80 overflow-y-auto">
              {loading ? (
                <div className="px-3 py-6 text-[12px] text-[#9ca3af] text-center">加载中…</div>
              ) : null}
              {error ? (
                <div className="px-3 py-2 text-[11px] text-[#dc2626] bg-[#fff1f2]">{error}</div>
              ) : null}
              {!loading && list.length === 0 ? (
                <div className="px-3 py-6 text-[12px] text-[#9ca3af] text-center">暂无提醒</div>
              ) : null}
              {list.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    void onClickItem(item)
                  }}
                  className={`w-full text-left px-3 py-2.5 border-b border-[#f3f4f6] hover:bg-[#f8f9fa] transition-colors ${
                    item.isRead ? 'opacity-70' : 'bg-[#eff6ff]/40'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2 mb-0.5">
                    <span className="text-[12px] font-medium text-[#0f1117]">{item.title}</span>
                    {!item.isRead ? (
                      <span className="w-1.5 h-1.5 rounded-full bg-[#2563eb] mt-1.5 shrink-0" />
                    ) : null}
                  </div>
                  <p className="text-[11px] text-[#6b7280] leading-relaxed line-clamp-2">{item.content}</p>
                  <span className="text-[10px] text-[#9ca3af] mt-1 block">
                    {new Date(item.createdAt).toLocaleString('zh-CN')}
                  </span>
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </div>

      <div className="flex items-center gap-1.5 px-2.5 py-1 bg-[#f0fdf4] border border-[#bbf7d0] rounded-full">
        <span className="w-1.5 h-1.5 rounded-full bg-[#22c55e] animate-pulse" />
        <span className="text-[11px] font-medium text-[#16a34a]">AI 运行中</span>
      </div>
    </header>
  )
}
