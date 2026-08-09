import { useState } from 'react'
import { useAuth } from '@/auth/AuthContext'

type SettingsTab = 'platform' | 'members' | 'ai' | 'audit'

const members = [
  { id: 1, username: 'admin', displayName: '管理员', roles: ['admin'] },
  { id: 2, username: 'liujie', displayName: '刘洁', roles: ['ops_lead', 'operator'] },
  { id: 3, username: 'operator1', displayName: '运营小王', roles: ['operator'] },
  { id: 4, username: 'boss1', displayName: '老板', roles: ['boss'] },
]

const auditLogs = [
  { id: 1, time: '2026-08-09 23:40', actor: 'admin', action: 'platform.sync', detail: '触发全量同步，写入模拟经营数据' },
  { id: 2, time: '2026-08-09 22:15', actor: 'liujie', action: 'diagnosis.create', detail: '商品 DY-2847 诊断成功，priority=high' },
  { id: 3, time: '2026-08-09 21:02', actor: 'liujie', action: 'assistant.message', detail: '场景 analyze_sales，traceId=tr_8f2a' },
  { id: 4, time: '2026-08-09 20:30', actor: 'operator1', action: 'task.update_step', detail: '任务 #12 步骤「修改标题」完成' },
]

export default function Settings() {
  const { hasRole } = useAuth()
  const [tab, setTab] = useState<SettingsTab>('platform')
  const [syncing, setSyncing] = useState(false)
  const [lastSync, setLastSync] = useState('2 分钟前')
  const [connectionStatus, setConnectionStatus] = useState<'connected' | 'disconnected'>('connected')
  const [platformCode, setPlatformCode] = useState('douyin')
  const [credential, setCredential] = useState('')
  const [aiModel, setAiModel] = useState('gpt-compatible')
  const [temperature, setTemperature] = useState('0.3')
  const [savedTip, setSavedTip] = useState('')

  const tabs: { id: SettingsTab; label: string; adminOnly?: boolean }[] = [
    { id: 'platform', label: '平台连接', adminOnly: true },
    { id: 'members', label: '权限管理', adminOnly: true },
    { id: 'ai', label: 'AI 配置', adminOnly: true },
    { id: 'audit', label: '审计日志', adminOnly: true },
  ]

  const visibleTabs = tabs.filter((item) => !item.adminOnly || hasRole('admin'))

  const handleSync = () => {
    setSyncing(true)
    setTimeout(() => {
      setSyncing(false)
      setLastSync('刚刚')
      setConnectionStatus('connected')
      setSavedTip('同步任务已完成（MVP 模拟数据）')
    }, 1200)
  }

  const handleSaveConnection = () => {
    setConnectionStatus('connected')
    setSavedTip('平台连接已保存（凭证已加密存储示意）')
  }

  return (
    <div className="space-y-4 max-w-[1400px]">
      <div className="flex items-center gap-1 bg-white border border-[#e5e7eb] rounded-xl p-1">
        {visibleTabs.map((item) => (
          <button
            key={item.id}
            onClick={() => setTab(item.id)}
            className={`flex-1 py-2 rounded-lg text-[12px] font-medium transition-all ${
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

      {!hasRole('admin') ? (
        <div className="bg-white border border-[#e5e7eb] rounded-xl p-8 text-center text-[13px] text-[#6b7280]">
          系统设置中的平台连接、权限、AI 配置与审计日志仅管理员可操作。
        </div>
      ) : null}

      {hasRole('admin') && tab === 'platform' ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 bg-white border border-[#e5e7eb] rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-[14px] font-semibold text-[#0f1117]">平台连接（MVP 单平台）</h2>
                <p className="text-[11px] text-[#9ca3af] mt-0.5">授权凭证加密存储；同步写入数据中心</p>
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
                  onChange={(event) => setPlatformCode(event.target.value)}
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
                  defaultValue="驾驶舱官方旗舰店"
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
                placeholder="粘贴 Access Token / App Secret（前端仅示意，不会明文落日志）"
                className="w-full text-[12px] px-3 py-2 bg-[#f8f9fa] border border-[#e5e7eb] rounded-md resize-none"
              />
            </div>

            <div className="flex gap-2">
              <button
                onClick={handleSaveConnection}
                className="px-4 py-2 text-[12px] font-semibold bg-[#2563eb] text-white rounded-lg hover:bg-[#1d4ed8]"
              >
                保存连接
              </button>
              <button
                onClick={handleSync}
                disabled={syncing}
                className="px-4 py-2 text-[12px] font-semibold border border-[#e5e7eb] rounded-lg hover:bg-[#f8f9fa] disabled:opacity-50"
              >
                {syncing ? '同步中...' : '触发同步'}
              </button>
            </div>
          </div>

          <div className="bg-white border border-[#e5e7eb] rounded-xl p-5 space-y-3">
            <h3 className="text-[13px] font-semibold text-[#0f1117]">同步状态</h3>
            <div className="text-[12px] text-[#374151] flex justify-between"><span>最近同步</span><span className="font-mono">{lastSync}</span></div>
            <div className="text-[12px] text-[#374151] flex justify-between"><span>状态</span><span className="text-[#16a34a]">success</span></div>
            <div className="text-[12px] text-[#374151] flex justify-between"><span>写入范围</span><span>销售/订单/流量/商品</span></div>
            <div className="text-[11px] text-[#9ca3af] pt-2 border-t border-[#f3f4f6]">
              MVP 可使用模拟经营数据联调，无平台写操作。
            </div>
          </div>
        </div>
      ) : null}

      {hasRole('admin') && tab === 'members' ? (
        <div className="bg-white border border-[#e5e7eb] rounded-xl overflow-hidden">
          <table className="w-full">
            <thead>
              <tr className="border-b border-[#e5e7eb] bg-[#fafafa]">
                {['用户名', '显示名', '角色', '操作'].map((header) => (
                  <th key={header} className="text-left text-[11px] font-semibold text-[#6b7280] px-4 py-3">{header}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {members.map((member) => (
                <tr key={member.id} className="border-b border-[#f3f4f6]">
                  <td className="px-4 py-3 text-[12px] font-mono text-[#374151]">{member.username}</td>
                  <td className="px-4 py-3 text-[13px] text-[#0f1117]">{member.displayName}</td>
                  <td className="px-4 py-3">
                    <div className="flex gap-1 flex-wrap">
                      {member.roles.map((role) => (
                        <span key={role} className="text-[10px] bg-[#f4f5f7] text-[#374151] px-2 py-0.5 rounded">{role}</span>
                      ))}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <button className="text-[11px] text-[#2563eb] hover:underline">分配角色</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {hasRole('admin') && tab === 'ai' ? (
        <div className="bg-white border border-[#e5e7eb] rounded-xl p-5 max-w-xl space-y-4">
          <h2 className="text-[14px] font-semibold text-[#0f1117]">AI 配置（P1）</h2>
          <div>
            <label className="text-[11px] font-medium text-[#6b7280] block mb-1.5">模型</label>
            <select
              value={aiModel}
              onChange={(event) => setAiModel(event.target.value)}
              className="w-full text-[12px] px-3 py-2 bg-[#f8f9fa] border border-[#e5e7eb] rounded-md"
            >
              <option value="gpt-compatible">兼容 OpenAI 协议模型</option>
              <option value="qwen">通义千问</option>
              <option value="deepseek">DeepSeek</option>
            </select>
          </div>
          <div>
            <label className="text-[11px] font-medium text-[#6b7280] block mb-1.5">Temperature</label>
            <input
              value={temperature}
              onChange={(event) => setTemperature(event.target.value)}
              className="w-full text-[12px] px-3 py-2 bg-[#f8f9fa] border border-[#e5e7eb] rounded-md"
            />
          </div>
          <button
            onClick={() => setSavedTip('AI 配置已保存（本地示意）')}
            className="px-4 py-2 text-[12px] font-semibold bg-[#2563eb] text-white rounded-lg"
          >
            保存配置
          </button>
        </div>
      ) : null}

      {hasRole('admin') && tab === 'audit' ? (
        <div className="bg-white border border-[#e5e7eb] rounded-xl overflow-hidden">
          <table className="w-full">
            <thead>
              <tr className="border-b border-[#e5e7eb] bg-[#fafafa]">
                {['时间', '操作者', '动作', '摘要'].map((header) => (
                  <th key={header} className="text-left text-[11px] font-semibold text-[#6b7280] px-4 py-3">{header}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {auditLogs.map((log) => (
                <tr key={log.id} className="border-b border-[#f3f4f6]">
                  <td className="px-4 py-3 text-[12px] font-mono text-[#374151] whitespace-nowrap">{log.time}</td>
                  <td className="px-4 py-3 text-[12px] text-[#0f1117]">{log.actor}</td>
                  <td className="px-4 py-3 text-[12px] font-mono text-[#7c3aed]">{log.action}</td>
                  <td className="px-4 py-3 text-[12px] text-[#6b7280]">{log.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  )
}
