import type { ReactNode } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider, useAuth } from '@/auth/AuthContext'
import AppLayout from '@/components/AppLayout'
import Login from '@/pages/Login'
import Dashboard from '@/pages/Dashboard'
import AIAssistant from '@/pages/AIAssistant'
import DataCenter from '@/pages/DataCenter'
import ProductCenter from '@/pages/ProductCenter'
import AdsCenter from '@/pages/AdsCenter'
import ContentCenter from '@/pages/ContentCenter'
import TaskCenter from '@/pages/TaskCenter'
import Settings from '@/pages/Settings'
import type { RoleCode } from '@/types'

function ProtectedRoute({ children, roles }: { children: ReactNode; roles?: RoleCode[] }) {
  const { isAuthenticated, hasRole, bootstrapping } = useAuth()
  if (bootstrapping) {
    return (
      <div className="min-h-screen flex items-center justify-center text-[13px] text-[#6b7280]">
        正在校验登录状态...
      </div>
    )
  }
  if (!isAuthenticated) {
    return <Navigate to="/login" replace />
  }
  if (roles && !roles.some((role) => hasRole(role))) {
    return <Navigate to="/" replace />
  }
  return children
}

function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route
        element={(
          <ProtectedRoute>
            <AppLayout />
          </ProtectedRoute>
        )}
      >
        <Route index element={<Dashboard />} />
        <Route
          path="assistant"
          element={(
            <ProtectedRoute roles={['operator', 'ops_lead', 'admin']}>
              <AIAssistant />
            </ProtectedRoute>
          )}
        />
        <Route path="data" element={<DataCenter />} />
        <Route path="products" element={<ProductCenter />} />
        <Route
          path="ads"
          element={(
            <ProtectedRoute roles={['operator', 'ops_lead', 'admin', 'boss']}>
              <AdsCenter />
            </ProtectedRoute>
          )}
        />
        <Route
          path="contents"
          element={(
            <ProtectedRoute roles={['operator', 'ops_lead', 'admin']}>
              <ContentCenter />
            </ProtectedRoute>
          )}
        />
        <Route
          path="tasks"
          element={(
            <ProtectedRoute roles={['operator', 'ops_lead', 'admin']}>
              <TaskCenter />
            </ProtectedRoute>
          )}
        />
        <Route
          path="settings"
          element={(
            <ProtectedRoute roles={['operator', 'ops_lead', 'admin', 'boss']}>
              <Settings />
            </ProtectedRoute>
          )}
        />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

export default function App() {
  return (
    <AuthProvider>
      <AppRoutes />
    </AuthProvider>
  )
}
