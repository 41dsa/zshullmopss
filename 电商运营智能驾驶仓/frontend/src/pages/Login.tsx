import { useEffect, useState, type FormEvent } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '@/auth/AuthContext'
import { USE_MOCK } from '@/lib/api'

const DEMO_ACCOUNTS = [
  { username: 'admin', role: '管理员' },
  { username: 'liujie', role: '运营主管' },
  { username: 'operator1', role: '运营人员' },
  { username: 'boss1', role: '老板' },
]

const LOGIN_PREFILL_STORAGE_KEY = 'cockpit_login_prefill'

interface LoginLocationState {
  tip?: string
  username?: string
  password?: string
}

function readLoginLocationState(state: unknown): LoginLocationState {
  if (!state || typeof state !== 'object') return {}
  const record = state as Record<string, unknown>
  return {
    tip: typeof record.tip === 'string' ? record.tip : '',
    username: typeof record.username === 'string' ? record.username : '',
    password: typeof record.password === 'string' ? record.password : '',
  }
}

function readLoginPrefill(locationState: unknown): LoginLocationState {
  const fromRoute = readLoginLocationState(locationState)
  if (fromRoute.username || fromRoute.password) {
    sessionStorage.removeItem(LOGIN_PREFILL_STORAGE_KEY)
    return fromRoute
  }
  try {
    const raw = sessionStorage.getItem(LOGIN_PREFILL_STORAGE_KEY)
    if (!raw) return {}
    sessionStorage.removeItem(LOGIN_PREFILL_STORAGE_KEY)
    return readLoginLocationState(JSON.parse(raw) as unknown)
  } catch {
    sessionStorage.removeItem(LOGIN_PREFILL_STORAGE_KEY)
    return {}
  }
}

export default function Login() {
  const { login, logout, isAuthenticated } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [initialPrefill] = useState(() => readLoginPrefill(location.state))
  const hasPrefill = Boolean(initialPrefill.username || initialPrefill.password)
  const [username, setUsername] = useState(initialPrefill.username || '')
  const [password, setPassword] = useState(initialPrefill.password || '')
  const [error, setError] = useState('')
  const [tip, setTip] = useState(initialPrefill.tip || '')
  const [loading, setLoading] = useState(false)

  // 仅挂载时清掉改密跳转残留会话；不可依赖 isAuthenticated，否则登录成功会被立刻 logout
  useEffect(() => {
    if (hasPrefill) {
      logout()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount-only
  }, [])

  if (isAuthenticated && !hasPrefill) {
    return <Navigate to="/" replace />
  }

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setError('')
    setTip('')
    setLoading(true)
    try {
      await login(username.trim(), password)
      navigate('/', { replace: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : '登录失败')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-[#f8f9fa] flex items-center justify-center p-6">
      <div className="w-full max-w-md bg-white border border-[#e5e7eb] rounded-2xl p-8 shadow-sm">
        <div className="flex items-center gap-3 mb-6">
          <div className="w-10 h-10 rounded-xl bg-[#2563eb] flex items-center justify-center">
            <svg width="18" height="18" viewBox="0 0 14 14" fill="none">
              <path d="M7 1.5L11 4v6L7 12.5 3 10V4L7 1.5z" fill="white" opacity=".9"/>
              <path d="M7 4.5L9.5 6v3L7 10.5 4.5 9V6L7 4.5z" fill="white"/>
            </svg>
          </div>
          <div>
            <h1 className="text-[18px] font-bold text-[#0f1117]">电商运营智能驾驶舱</h1>
            <p className="text-[12px] text-[#6b7280]">
              登录后进入运营工作台{USE_MOCK ? '（Mock）' : ''}
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="text-[12px] font-medium text-[#6b7280] block mb-1.5">用户名</label>
            <input
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              className="w-full px-3 py-2.5 text-[13px] border border-[#e5e7eb] rounded-lg bg-[#f8f9fa] focus:outline-none focus:border-[#2563eb] focus:ring-2 focus:ring-[#2563eb]/15"
              autoComplete="username"
            />
          </div>
          <div>
            <label className="text-[12px] font-medium text-[#6b7280] block mb-1.5">密码</label>
            <input
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="w-full px-3 py-2.5 text-[13px] border border-[#e5e7eb] rounded-lg bg-[#f8f9fa] focus:outline-none focus:border-[#2563eb] focus:ring-2 focus:ring-[#2563eb]/15"
              autoComplete="current-password"
            />
          </div>

          {tip ? (
            <div className="text-[12px] text-[#16a34a] bg-[#f0fdf4] border border-[#bbf7d0] rounded-lg px-3 py-2">
              {tip}
            </div>
          ) : null}
          {error ? (
            <div className="text-[12px] text-[#dc2626] bg-[#fff1f2] border border-[#fecdd3] rounded-lg px-3 py-2">
              {error}
            </div>
          ) : null}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 bg-[#2563eb] text-white text-[13px] font-semibold rounded-lg hover:bg-[#1d4ed8] disabled:opacity-50 transition-colors"
          >
            {loading ? '登录中...' : '登录'}
          </button>
        </form>

        <div className="mt-6 pt-4 border-t border-[#f3f4f6]">
          <div className="text-[11px] text-[#9ca3af] mb-2">
            演示账号快捷填入用户名（默认密码 Passw0rd!；若已改密请手动输入）
          </div>
          <div className="grid grid-cols-2 gap-2">
            {DEMO_ACCOUNTS.map((account) => (
              <button
                key={account.username}
                type="button"
                onClick={() => {
                  setUsername(account.username)
                  setPassword('')
                  setError('')
                  setTip(`已填入用户名 ${account.username}，请输入该账号密码`)
                }}
                className="text-left text-[11px] px-2.5 py-2 rounded-md border border-[#e5e7eb] hover:border-[#2563eb] hover:bg-[#eff6ff] transition-colors"
              >
                <div className="font-medium text-[#0f1117]">{account.username}</div>
                <div className="text-[#9ca3af]">{account.role}</div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
