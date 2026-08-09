import { useState } from 'react'
import Sidebar from './components/Sidebar'
import Header from './components/Header'
import Dashboard from './pages/Dashboard'
import AIAssistant from './pages/AIAssistant'
import ProductCenter from './pages/ProductCenter'
import ContentCenter from './pages/ContentCenter'
import TaskCenter from './pages/TaskCenter'
import PlatformManagement from './pages/PlatformManagement'

export type PageId = 'dashboard' | 'ai-assistant' | 'product-center' | 'content-center' | 'task-center' | 'platform-management'

const PAGE_TITLES: Record<PageId, string> = {
  'dashboard': '首页工作台',
  'ai-assistant': 'AI 运营助手',
  'product-center': '商品中心',
  'content-center': '内容中心',
  'task-center': '任务中心',
  'platform-management': '平台管理',
}

export default function App() {
  const [currentPage, setCurrentPage] = useState<PageId>('dashboard')

  const renderPage = () => {
    switch (currentPage) {
      case 'dashboard': return <Dashboard />
      case 'ai-assistant': return <AIAssistant />
      case 'product-center': return <ProductCenter />
      case 'content-center': return <ContentCenter />
      case 'task-center': return <TaskCenter />
      case 'platform-management': return <PlatformManagement />
    }
  }

  return (
    <div className="flex h-screen bg-[#f8f9fa] overflow-hidden">
      <Sidebar currentPage={currentPage} onNavigate={setCurrentPage} />
      <div className="flex flex-col flex-1 min-w-0 overflow-hidden">
        <Header title={PAGE_TITLES[currentPage]} currentPage={currentPage} />
        <main className="flex-1 overflow-y-auto p-6">
          {renderPage()}
        </main>
      </div>
    </div>
  )
}
