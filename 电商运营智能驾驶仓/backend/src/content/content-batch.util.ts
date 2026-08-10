/**
 * 一次生成任务落库结构：单行 content_item.content_text。
 * 兼容旧数据：纯文本视为单条。
 */
export interface ContentBatchPayloadV1 {
  v: 1;
  texts: string[];
}

export function buildBatchContentText(texts: string[]): string {
  const payload: ContentBatchPayloadV1 = {
    v: 1,
    texts: texts.map((text) => text.trim()).filter((text) => text.length > 0),
  };
  return JSON.stringify(payload);
}

/** 从落库文本解析出本次生成的全部条目（新 JSON 或旧单行纯文本） */
export function parseBatchTexts(contentText: string): string[] {
  const raw = String(contentText ?? '').trim();
  if (!raw) return [];
  if (raw.startsWith('{')) {
    try {
      const data = JSON.parse(raw) as Partial<ContentBatchPayloadV1>;
      if (data && data.v === 1 && Array.isArray(data.texts)) {
        return data.texts
          .map((item) => String(item ?? '').trim())
          .filter((item) => item.length > 0);
      }
    } catch {
      // 非约定 JSON，按纯文本处理
    }
  }
  return [raw];
}

/** 列表预览：多条合并为一行可读摘要 */
export function formatBatchPreview(contentText: string, contentType: string): string {
  const texts = parseBatchTexts(contentText);
  if (texts.length === 0) return '';
  if (contentType === 'video_script') {
    const labels = ['0–3秒', '3–10秒', '10–15秒'];
    return texts
      .map((text, index) => `【${labels[index] ?? `分镜${index + 1}`}】${text}`)
      .join('\n');
  }
  if (contentType === 'description') {
    const labels = ['开篇导购', '卖点详述', '信任收口'];
    return texts
      .map((text, index) => `【${labels[index] ?? `段落${index + 1}`}】${text}`)
      .join('\n');
  }
  if (texts.length === 1) return texts[0] ?? '';
  return texts.map((text, index) => `${index + 1}. ${text}`).join('\n');
}
