/** 内置语气与模板（代码枚举，后续可迁配置表） */
export const CONTENT_TONE_OPTIONS = [
  { code: 'professional', label: '专业稳重' },
  { code: 'lively', label: '活泼种草' },
  { code: 'concise', label: '简洁转化' },
] as const;

export const CONTENT_TEMPLATE_OPTIONS = [
  { code: 'detail_standard', label: '标准详情' },
  { code: 'detail_promo', label: '促销卖点型' },
  { code: 'detail_story', label: '场景故事型' },
] as const;

export type ContentToneCode = (typeof CONTENT_TONE_OPTIONS)[number]['code'];
export type ContentTemplateCode = (typeof CONTENT_TEMPLATE_OPTIONS)[number]['code'];

export const CONTENT_TONE_CODES = CONTENT_TONE_OPTIONS.map((item) => item.code);
export const CONTENT_TEMPLATE_CODES = CONTENT_TEMPLATE_OPTIONS.map((item) => item.code);

export function isContentToneCode(value: string): value is ContentToneCode {
  return (CONTENT_TONE_CODES as readonly string[]).includes(value);
}

export function isContentTemplateCode(value: string): value is ContentTemplateCode {
  return (CONTENT_TEMPLATE_CODES as readonly string[]).includes(value);
}
