import type { AssistantStructuredResult } from '@/lib/api'
import {
  formatEvidenceChangeDesc,
  formatEvidenceValue,
  metricLabel,
} from '@/lib/metric-labels'

/**
 * 助手结构化结论卡片：分层展示结论 / 影响 / 原因 / 建议 / 数据依据。
 * 仅在后端校验通过（含 evidence）时渲染；无依据结论不得走此组件。
 * 「创建任务」须人工确认，建议为空时禁用。
 */
export default function AssistantStructuredCard({
  data,
  onCreateTask,
  onOpenTaskCenter,
  createTaskLoading = false,
  createTaskMessage = '',
  createTaskError = '',
}: {
  data: AssistantStructuredResult
  onCreateTask?: () => void
  /** 创建成功后跳转任务中心 */
  onOpenTaskCenter?: () => void
  createTaskLoading?: boolean
  createTaskMessage?: string
  createTaskError?: string
}) {
  const canCreateTask =
    Boolean(data.canCreateTask) && data.suggestions.some((item) => item.trim().length > 0)

  return (
    <div className="mt-2 rounded-xl border border-[#dbeafe] bg-[#f8fbff] overflow-hidden">
      <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-[#e0e7ff] bg-white/70">
        <div className="text-[12px] font-semibold text-[#1e3a8a]">结构化分析</div>
        <span className="text-[10px] font-medium text-[#059669] bg-[#ecfdf5] border border-[#a7f3d0] px-1.5 py-0.5 rounded">
          含数据依据
        </span>
      </div>

      <div className="p-3 space-y-3 text-[12px] text-[#374151]">
        <section>
          <div className="text-[11px] font-medium text-[#6b7280] mb-1">结论</div>
          <p className="text-[13px] text-[#0f1117] leading-relaxed">
            {data.attribution || '暂无归因说明'}
          </p>
        </section>

        <section className="rounded-lg border border-[#e5e7eb] bg-white px-3 py-2">
          <div className="text-[11px] text-[#9ca3af] mb-0.5">GMV 影响</div>
          <div className="text-[13px] font-semibold text-[#0f1117]">
            {data.gmvImpact || '暂无量化影响'}
          </div>
        </section>

        {data.mainReasons.length > 0 ? (
          <section>
            <div className="text-[11px] font-medium text-[#6b7280] mb-1">主要原因</div>
            <ol className="space-y-1.5">
              {data.mainReasons.map((item, index) => (
                <li
                  key={`${item}-${index}`}
                  className="flex gap-2 rounded-lg border border-[#e5e7eb] bg-white px-2.5 py-2"
                >
                  <span className="text-[11px] text-[#2563eb] shrink-0 w-4">{index + 1}.</span>
                  <span className="leading-relaxed">{item}</span>
                </li>
              ))}
            </ol>
          </section>
        ) : null}

        {data.suggestions.length > 0 ? (
          <section>
            <div className="text-[11px] font-medium text-[#6b7280] mb-1">可执行建议</div>
            <ul className="space-y-1.5">
              {data.suggestions.map((item, index) => (
                <li
                  key={`${item}-${index}`}
                  className="flex gap-2 rounded-lg border border-[#bfdbfe] bg-[#eff6ff] px-2.5 py-2"
                >
                  <span className="text-[#2563eb] shrink-0">→</span>
                  <span className="leading-relaxed text-[#1e40af]">{item}</span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <section>
          <div className="text-[11px] font-medium text-[#6b7280] mb-1">数据依据</div>
          <div className="rounded-lg border border-[#e5e7eb] bg-white overflow-hidden">
            <table className="w-full text-left">
              <thead className="bg-[#f9fafb] text-[10px] text-[#9ca3af]">
                <tr>
                  <th className="px-2.5 py-1.5 font-medium">指标</th>
                  <th className="px-2.5 py-1.5 font-medium">数值</th>
                  <th className="px-2.5 py-1.5 font-medium">周期</th>
                  <th className="px-2.5 py-1.5 font-medium">说明</th>
                </tr>
              </thead>
              <tbody>
                {data.evidence.map((item, index) => (
                  <tr
                    key={`${item.metricName}-${index}`}
                    className="border-t border-[#f3f4f6] text-[11px]"
                  >
                    <td className="px-2.5 py-1.5 text-[#0f1117] font-medium">
                      {metricLabel(item.metricName)}
                    </td>
                    <td className="px-2.5 py-1.5 text-[#111827] tabular-nums">
                      {formatEvidenceValue(item.metricName, item.value)}
                    </td>
                    <td className="px-2.5 py-1.5 text-[#6b7280]">{item.comparePeriod || '—'}</td>
                    <td className="px-2.5 py-1.5 text-[#6b7280]">
                      {formatEvidenceChangeDesc(item.metricName, item.changeDesc) || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {onCreateTask ? (
          <section className="pt-1 border-t border-[#e0e7ff] space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={!canCreateTask || createTaskLoading}
                onClick={onCreateTask}
                className="px-3 py-1.5 rounded-lg text-[12px] font-medium bg-[#2563eb] text-white hover:bg-[#1d4ed8] disabled:opacity-45 disabled:cursor-not-allowed"
              >
                {createTaskLoading ? '创建中…' : '创建任务'}
              </button>
              <span className="text-[10px] text-[#9ca3af]">
                确认后生成任务草稿，不会自动修改平台
              </span>
            </div>
            {!canCreateTask ? (
              <p className="text-[11px] text-[#9ca3af]">无可执行建议，暂不能转任务</p>
            ) : null}
            {createTaskMessage ? (
              <p className="text-[11px] text-[#059669] flex items-center gap-2 flex-wrap">
                <span>{createTaskMessage}</span>
                {onOpenTaskCenter ? (
                  <button
                    type="button"
                    className="text-[#2563eb] hover:underline"
                    onClick={onOpenTaskCenter}
                  >
                    前往任务中心
                  </button>
                ) : null}
              </p>
            ) : null}
            {createTaskError ? (
              <p className="text-[11px] text-[#dc2626]">{createTaskError}</p>
            ) : null}
          </section>
        ) : null}
      </div>
    </div>
  )
}
