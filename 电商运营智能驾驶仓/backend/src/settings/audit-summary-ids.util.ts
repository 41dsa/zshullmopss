/** 从审计摘要（kv 或 JSON）提取业务 ID，供列表补全对象名称 */

function parseFields(text: string | null | undefined): Record<string, string> {
  if (!text?.trim()) return {};
  const trimmed = text.trim();
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as Record<string, unknown>;
      const out: Record<string, string> = {};
      for (const [key, value] of Object.entries(parsed)) {
        if (value == null) continue;
        out[key] = String(value);
      }
      return out;
    } catch {
      return {};
    }
  }
  const out: Record<string, string> = {};
  for (const part of trimmed.split(';')) {
    const index = part.indexOf('=');
    if (index <= 0) continue;
    out[part.slice(0, index).trim()] = part.slice(index + 1).trim();
  }
  return out;
}

function pushId(bucket: Set<string>, raw: string | undefined): void {
  if (!raw) return;
  if (!/^\d+$/.test(raw)) return;
  bucket.add(raw);
}

export interface AuditSummaryIdBuckets {
  taskIds: Set<string>;
  contentIds: Set<string>;
  productIds: Set<string>;
  reportIds: Set<string>;
  planIds: Set<string>;
}

export function collectAuditSummaryIds(
  rows: Array<{ action: string; inputSummary: string | null; outputSummary: string | null }>,
): AuditSummaryIdBuckets {
  const buckets: AuditSummaryIdBuckets = {
    taskIds: new Set(),
    contentIds: new Set(),
    productIds: new Set(),
    reportIds: new Set(),
    planIds: new Set(),
  };

  for (const row of rows) {
    const fields = {
      ...parseFields(row.inputSummary),
      ...parseFields(row.outputSummary),
    };
    pushId(buckets.taskIds, fields.taskId);
    pushId(buckets.productIds, fields.productId);
    pushId(buckets.reportIds, fields.reportId);
    pushId(buckets.reportIds, fields.reuseOf);
    pushId(buckets.planIds, fields.planId);
    // 内容生成摘要里的 id= 为 content_item.id
    if (row.action.startsWith('content.')) {
      pushId(buckets.contentIds, fields.id);
    }
  }

  return buckets;
}
