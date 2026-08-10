const SECRET_VALUE_PATTERN =
  /(api[_-]?key|token|secret|password|credential|auth)\s*[:=]\s*["']?[^\s"',}\]]+/gi;
const BEARER_PATTERN = /Bearer\s+[A-Za-z0-9._\-]+/gi;
const SK_KEY_PATTERN = /\bsk-[A-Za-z0-9]{8,}\b/g;

const MAX_SUMMARY_LENGTH = 2000;

/** 审计摘要脱敏：去掉密钥类明文并截断长度 */
export function redactAuditText(text: string | null | undefined): string | null {
  if (text == null) return null;
  let out = text;
  out = out.replace(SECRET_VALUE_PATTERN, '$1=****');
  out = out.replace(BEARER_PATTERN, 'Bearer ****');
  out = out.replace(SK_KEY_PATTERN, 'sk-****');
  if (out.length > MAX_SUMMARY_LENGTH) {
    out = `${out.slice(0, MAX_SUMMARY_LENGTH)}…`;
  }
  return out;
}
