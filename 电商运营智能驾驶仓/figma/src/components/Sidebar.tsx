import type { PageId } from '../App'

interface NavItem {
  id: PageId
  label: string
  icon: React.ReactNode
  badge?: number
}

const LayoutDashboard = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
    <rect x="1" y="1" width="6" height="6" rx="1.5" fill="currentColor" opacity=".3"/>
    <rect x="9" y="1" width="6" height="6" rx="1.5" fill="currentColor"/>
    <rect x="1" y="9" width="6" height="6" rx="1.5" fill="currentColor"/>
    <rect x="9" y="9" width="6" height="6" rx="1.5" fill="currentColor" opacity=".3"/>
  </svg>
)

const SparklesIcon = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
    <path d="M8 1l1.5 3.5L13 6l-3.5 1.5L8 11l-1.5-3.5L3 6l3.5-1.5L8 1z" fill="currentColor"/>
    <path d="M13 10l.75 1.75L15.5 12.5l-1.75.75L13 15l-.75-1.75L10.5 12.5l1.75-.75L13 10z" fill="currentColor" opacity=".6"/>
    <path d="M3.5 11l.5 1.25L5.25 12.75l-1.25.5L3.5 14.5l-.5-1.25L1.75 12.75l1.25-.5L3.5 11z" fill="currentColor" opacity=".4"/>
  </svg>
)

const PackageIcon = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
    <path d="M13.5 4.5L8 2 2.5 4.5v7L8 14l5.5-2.5v-7z" stroke="currentColor" strokeWidth="1.2" fill="none"/>
    <path d="M2.5 4.5L8 7l5.5-2.5M8 7v7" stroke="currentColor" strokeWidth="1.2"/>
    <path d="M5.25 3.25L10.75 5.75" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round"/>
  </svg>
)

const PenLineIcon = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
    <path d="M9.5 3L13 6.5l-7 7H2.5V10l7-7z" stroke="currentColor" strokeWidth="1.2" fill="none"/>
    <path d="M8 4.5L11.5 8" stroke="currentColor" strokeWidth="1.2"/>
    <path d="M1 15h14" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" opacity=".4"/>
  </svg>
)

const CheckSquareIcon = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
    <rect x="1.5" y="1.5" width="13" height="13" rx="2" stroke="currentColor" strokeWidth="1.2" fill="none"/>
    <path d="M4.5 8L7 10.5L11.5 5.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>
)

const GlobeIcon = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
    <circle cx="8" cy="8" r="6.5" stroke="currentColor" strokeWidth="1.2" fill="none"/>
    <ellipse cx="8" cy="8" rx="2.5" ry="6.5" stroke="currentColor" strokeWidth="1.2" fill="none"/>
    <path d="M1.5 8h13M2.5 5h11M2.5 11h11" stroke="currentColor" strokeWidth="1.2"/>
  </svg>
)

const navItems: NavItem[] = [
  { id: 'dashboard', label: '首页工作台', icon: <LayoutDashboard /> },
  { id: 'ai-assistant', label: 'AI 运营助手', icon: <SparklesIcon />, badge: 3 },
  { id: 'product-center', label: '商品中心', icon: <PackageIcon /> },
  { id: 'content-center', label: '内容中心', icon: <PenLineIcon /> },
  { id: 'task-center', label: '任务中心', icon: <CheckSquareIcon />, badge: 7 },
  { id: 'platform-management', label: '平台管理', icon: <GlobeIcon /> },
]

interface Props {
  currentPage: PageId
  onNavigate: (page: PageId) => void
}

export default function Sidebar({ currentPage, onNavigate }: Props) {
  return (
    <aside className="flex flex-col w-56 h-full bg-white border-r border-[#e5e7eb] shrink-0">
      {/* Logo */}
      <div className="flex items-center gap-2.5 px-5 py-4 border-b border-[#e5e7eb]">
        <div className="w-7 h-7 rounded-lg bg-[#2563eb] flex items-center justify-center shrink-0">
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
            <path d="M7 1.5L11 4v6L7 12.5 3 10V4L7 1.5z" fill="white" opacity=".9"/>
            <path d="M7 4.5L9.5 6v3L7 10.5 4.5 9V6L7 4.5z" fill="white"/>
          </svg>
        </div>
        <div>
          <div className="text-[11px] font-bold text-[#0f1117] leading-tight tracking-tight">智能驾驶舱</div>
          <div className="text-[9px] text-[#6b7280] leading-tight">电商运营助手</div>
        </div>
      </div>

      {/* Nav */}
      <nav className="flex-1 py-3 px-2 space-y-0.5 overflow-y-auto">
        <div className="px-2 py-1.5">
          <span className="text-[10px] font-semibold text-[#9ca3af] uppercase tracking-widest">运营中心</span>
        </div>
        {navItems.map((item) => {
          const active = currentPage === item.id
          return (
            <button
              key={item.id}
              onClick={() => onNavigate(item.id)}
              className={`
                w-full flex items-center gap-2.5 px-2.5 py-2 rounded-md text-left transition-all duration-150 text-sm
                ${active
                  ? 'bg-[#eff6ff] text-[#2563eb] font-medium'
                  : 'text-[#374151] hover:bg-[#f4f5f7] hover:text-[#0f1117]'
                }
              `}
            >
              <span className={active ? 'text-[#2563eb]' : 'text-[#6b7280]'}>
                {item.icon}
              </span>
              <span className="flex-1 text-[13px]">{item.label}</span>
              {item.badge && (
                <span className={`
                  text-[10px] font-semibold px-1.5 py-0.5 rounded-full min-w-[18px] text-center
                  ${active ? 'bg-[#2563eb] text-white' : 'bg-[#e5e7eb] text-[#6b7280]'}
                `}>
                  {item.badge}
                </span>
              )}
            </button>
          )
        })}
      </nav>

      {/* Bottom user */}
      <div className="px-3 py-3 border-t border-[#e5e7eb]">
        <div className="flex items-center gap-2.5 px-2 py-1.5 rounded-md hover:bg-[#f4f5f7] cursor-pointer transition-colors">
          <div className="w-6 h-6 rounded-full bg-gradient-to-br from-[#2563eb] to-[#7c3aed] flex items-center justify-center text-white text-[10px] font-bold shrink-0">
            刘
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-[12px] font-medium text-[#0f1117] truncate">刘洁</div>
            <div className="text-[10px] text-[#9ca3af] truncate">运营主管</div>
          </div>
          <svg width="12" height="12" viewBox="0 0 12 12" fill="none" className="text-[#9ca3af] shrink-0">
            <path d="M3 5l3 3 3-3" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round"/>
          </svg>
        </div>
      </div>
    </aside>
  )
}
