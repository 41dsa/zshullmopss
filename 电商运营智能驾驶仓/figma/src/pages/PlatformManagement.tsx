import { useState } from 'react'
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts'

const platforms = [
  {
    id: 'douyin',
    name: '抖音',
    color: '#000000',
    accent: '#fe2c55',
    status: 'connected',
    storeName: '驾驶舱官方旗舰店',
    storeId: 'DY-8821447',
    gmv7d: 542000,
    orders7d: 1420,
    listings: 312,
    healthScore: 94,
    lastSync: '2 分钟前',
    metrics: [
      { label: '直播时长', value: '24小时/周' },
      { label: '短视频 CTR', value: '4.2%' },
      { label: '店铺粉丝', value: '12.8万' },
      { label: '广告 ROAS', value: '3.8x' },
    ],
    chart: [
      { day: '一', v: 72000 }, { day: '二', v: 88000 }, { day: '三', v: 78000 },
      { day: '四', v: 95000 }, { day: '五', v: 104000 }, { day: '六', v: 62000 }, { day: '日', v: 43000 },
    ],
  },
  {
    id: 'pinduoduo',
    name: '拼多多',
    color: '#e02020',
    accent: '#e02020',
    status: 'connected',
    storeName: '驾驶舱品牌旗舰店',
    storeId: 'PDD-3349021',
    gmv7d: 389000,
    orders7d: 1840,
    listings: 198,
    healthScore: 81,
    lastSync: '8 分钟前',
    metrics: [
      { label: '拼团转化率', value: '11.2%' },
      { label: '退款率', value: '2.1%' },
      { label: '店铺评分', value: '4.87/5' },
      { label: 'DSR 评分', value: '4.9' },
    ],
    chart: [
      { day: '一', v: 48000 }, { day: '二', v: 55000 }, { day: '三', v: 61000 },
      { day: '四', v: 58000 }, { day: '五', v: 72000 }, { day: '六', v: 58000 }, { day: '日', v: 37000 },
    ],
  },
  {
    id: 'xiaohongshu',
    name: '小红书',
    color: '#ff2442',
    accent: '#ff2442',
    status: 'connected',
    storeName: '驾驶舱生活方式店',
    storeId: 'XHS-1130288',
    gmv7d: 271000,
    orders7d: 890,
    listings: 87,
    healthScore: 88,
    lastSync: '15 分钟前',
    metrics: [
      { label: '笔记曝光', value: '240万/周' },
      { label: '互动率', value: '6.8%' },
      { label: '达人合作', value: '12 个进行中' },
      { label: '收藏率', value: '9.1%' },
    ],
    chart: [
      { day: '一', v: 34000 }, { day: '二', v: 41000 }, { day: '三', v: 38000 },
      { day: '四', v: 45000 }, { day: '五', v: 52000 }, { day: '六', v: 39000 }, { day: '日', v: 22000 },
    ],
  },
]

const aiAlerts = [
  { platform: '抖音', alert: '今晚 20:00 有直播排期 — 根据热搜趋势，AI 建议将护肤套装作为主推商品。', level: '信息' },
  { platform: '拼多多', alert: '智能保温杯本周退款率升至 4.1%（超过 2% 阈值），请立即复盘用户评价。', level: '警告' },
  { platform: '小红书', alert: '#便携充电宝 正在热门 — 目录中有 3 个 SKU 匹配。AI 已起草 2 条笔记活动待审批。', level: '机会' },
]

const alertLevelStyle: Record<string, { card: string; badge: string }> = {
  '警告': { card: 'bg-[#fffbeb] border-[#fde68a]', badge: 'bg-[#fef3c7] text-[#92400e]' },
  '机会': { card: 'bg-[#f0fdf4] border-[#bbf7d0]', badge: 'bg-[#dcfce7] text-[#166534]' },
  '信息': { card: 'bg-[#eff6ff] border-[#bfdbfe]', badge: 'bg-[#dbeafe] text-[#1e40af]' },
}

export default function PlatformManagement() {
  const [active, setActive] = useState('douyin')

  const platform = platforms.find(p => p.id === active)!

  return (
    <div className="space-y-4 max-w-[1400px]">
      {/* Platform cards row */}
      <div className="grid grid-cols-3 gap-4">
        {platforms.map(p => (
          <button
            key={p.id}
            onClick={() => setActive(p.id)}
            className={`text-left p-5 bg-white border rounded-xl transition-all hover:shadow-sm ${
              active === p.id ? 'border-[#2563eb] ring-2 ring-[#2563eb]/10' : 'border-[#e5e7eb]'
            }`}
          >
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg flex items-center justify-center text-white text-[11px] font-bold" style={{ background: p.color === '#000000' ? '#111' : p.accent }}>
                  {p.name.slice(0, 1)}
                </div>
                <div>
                  <div className="text-[13px] font-semibold text-[#0f1117]">{p.name}</div>
                  <div className="text-[10px] text-[#9ca3af]">{p.storeId}</div>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-[#22c55e]"/>
                <span className="text-[10px] text-[#22c55e] font-medium">在线</span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 mb-3">
              <div>
                <div className="text-[10px] text-[#9ca3af]">近7日 GMV</div>
                <div className="text-[15px] font-bold font-mono text-[#0f1117]">¥{(p.gmv7d / 1000).toFixed(0)}K</div>
              </div>
              <div>
                <div className="text-[10px] text-[#9ca3af]">订单数</div>
                <div className="text-[15px] font-bold font-mono text-[#0f1117]">{p.orders7d.toLocaleString()}</div>
              </div>
            </div>

            <div className="flex items-center justify-between">
              <div className="flex-1 h-1.5 bg-[#f3f4f6] rounded-full overflow-hidden mr-2">
                <div className="h-full rounded-full" style={{ width: `${p.healthScore}%`, background: p.healthScore >= 90 ? '#059669' : p.healthScore >= 75 ? '#2563eb' : '#f59e0b' }}/>
              </div>
              <span className="text-[11px] font-mono font-medium text-[#374151]">{p.healthScore}</span>
            </div>
            <div className="text-[9px] text-[#9ca3af] mt-0.5">健康分 · 同步于 {p.lastSync}</div>
          </button>
        ))}
      </div>

      {/* Detail section */}
      <div className="grid grid-cols-3 gap-4">
        {/* GMV chart */}
        <div className="col-span-2 bg-white border border-[#e5e7eb] rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-[14px] font-semibold text-[#0f1117]">{platform.name} — 近7日 GMV</h3>
              <p className="text-[11px] text-[#9ca3af]">{platform.storeName}</p>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[12px] font-semibold font-mono text-[#0f1117]">¥{platform.gmv7d.toLocaleString()}</span>
              <span className="text-[11px] text-[#059669] bg-[#f0fdf4] px-2 py-0.5 rounded-full font-medium">+14.2%</span>
            </div>
          </div>
          <ResponsiveContainer width="100%" height={160}>
            <BarChart data={platform.chart} margin={{ top: 4, right: 4, left: -20, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" vertical={false}/>
              <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#9ca3af' }} axisLine={false} tickLine={false}/>
              <YAxis tick={{ fontSize: 10, fill: '#9ca3af' }} axisLine={false} tickLine={false} tickFormatter={v => `¥${(v/1000).toFixed(0)}k`}/>
              <Tooltip contentStyle={{ border: '1px solid #e5e7eb', borderRadius: 8, fontSize: 12 }} formatter={(v: number) => [`¥${v.toLocaleString()}`, 'GMV']}/>
              <Bar dataKey="v" fill="#2563eb" radius={[4, 4, 0, 0]} maxBarSize={32}/>
            </BarChart>
          </ResponsiveContainer>

          <div className="grid grid-cols-4 gap-3 mt-4 pt-4 border-t border-[#f3f4f6]">
            {platform.metrics.map(m => (
              <div key={m.label} className="text-center">
                <div className="text-[13px] font-bold font-mono text-[#0f1117]">{m.value}</div>
                <div className="text-[10px] text-[#9ca3af] mt-0.5">{m.label}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Integration settings */}
        <div className="bg-white border border-[#e5e7eb] rounded-xl p-4">
          <h3 className="text-[13px] font-semibold text-[#0f1117] mb-3">接入设置</h3>
          <div className="space-y-2.5">
            {[
              { label: '库存同步', enabled: true },
              { label: '价格自动更新', enabled: true },
              { label: '订单 Webhook', enabled: true },
              { label: '评价监控', enabled: false },
              { label: '广告效果 API', enabled: true },
              { label: '直播电商 API', enabled: platform.id === 'douyin' },
            ].map(setting => (
              <div key={setting.label} className="flex items-center justify-between py-1">
                <span className="text-[12px] text-[#374151]">{setting.label}</span>
                <div className={`w-8 h-4 rounded-full relative cursor-pointer transition-colors ${setting.enabled ? 'bg-[#2563eb]' : 'bg-[#d1d5db]'}`}>
                  <div className={`absolute top-0.5 w-3 h-3 bg-white rounded-full shadow-sm transition-all ${setting.enabled ? 'left-4' : 'left-0.5'}`}/>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-4 pt-3 border-t border-[#f3f4f6]">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[12px] font-medium text-[#374151]">API 状态</span>
              <span className="text-[11px] text-[#059669] font-medium">正常</span>
            </div>
            <div className="text-[10px] text-[#9ca3af] space-y-1">
              <div className="flex justify-between"><span>速率限制</span><span className="font-mono">1,200/1,000 次/分</span></div>
              <div className="flex justify-between"><span>最近错误</span><span className="font-mono">无（72小时）</span></div>
              <div className="flex justify-between"><span>可用性</span><span className="font-mono">99.97%</span></div>
            </div>
          </div>

          <button className="w-full mt-3 py-2 text-[12px] font-medium border border-[#e5e7eb] rounded-lg text-[#374151] hover:bg-[#f8f9fa] transition-colors">
            重新连接 / 测试 API
          </button>
        </div>
      </div>

      {/* AI Platform Alerts */}
      <div className="bg-white border border-[#e5e7eb] rounded-xl p-5">
        <div className="flex items-center gap-2 mb-4">
          <div className="w-4 h-4 rounded bg-gradient-to-br from-[#7c3aed] to-[#2563eb]"/>
          <h3 className="text-[14px] font-semibold text-[#0f1117]">AI 平台洞察</h3>
          <span className="ml-auto text-[11px] text-[#9ca3af]">跨平台监控已开启</span>
        </div>
        <div className="grid grid-cols-3 gap-3">
          {aiAlerts.map((alert, i) => {
            const style = alertLevelStyle[alert.level]
            return (
              <div key={i} className={`p-4 rounded-lg border ${style.card}`}>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[11px] font-semibold text-[#374151]">{alert.platform}</span>
                  <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded ${style.badge}`}>
                    {alert.level}
                  </span>
                </div>
                <p className="text-[12px] text-[#374151] leading-relaxed">{alert.alert}</p>
                <button className="mt-2 text-[11px] font-medium text-[#2563eb] hover:underline">立即处理 →</button>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
