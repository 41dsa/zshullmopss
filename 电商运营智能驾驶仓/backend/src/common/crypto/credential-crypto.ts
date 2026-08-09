import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'crypto';

const ALGORITHM = 'aes-256-gcm';

function keyFromHex(hexKey: string): Buffer {
  const key = Buffer.from(hexKey, 'hex');
  if (key.length === 32) {
    return key;
  }
  // 开发容错：非 32 字节时派生固定长度密钥（生产必须配置 64 位 hex）
  return createHash('sha256').update(hexKey).digest();
}

/** 加密平台凭证，输出 base64(iv + tag + ciphertext) */
export function encryptCredential(plainText: string, hexKey: string): string {
  const key = keyFromHex(hexKey);
  const iv = randomBytes(12);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, encrypted]).toString('base64');
}

export function decryptCredential(payload: string, hexKey: string): string {
  const key = keyFromHex(hexKey);
  const raw = Buffer.from(payload, 'base64');
  const iv = raw.subarray(0, 12);
  const tag = raw.subarray(12, 28);
  const data = raw.subarray(28);
  const decipher = createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
}
