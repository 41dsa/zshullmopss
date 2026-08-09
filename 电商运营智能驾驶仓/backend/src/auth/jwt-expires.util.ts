/** 将 JWT_EXPIRES_IN（如 7d / 12h / 3600）转为秒，供 login.data.expiresIn */
export function parseExpiresInToSeconds(value: string | undefined): number {
  const DEFAULT_SECONDS = 7 * 24 * 60 * 60;
  if (!value) {
    return DEFAULT_SECONDS;
  }
  const trimmed = value.trim();
  const match = /^(\d+)([smhd])?$/i.exec(trimmed);
  if (!match) {
    return DEFAULT_SECONDS;
  }
  const amount = Number(match[1]);
  const unit = (match[2] ?? 's').toLowerCase();
  const multipliers: Record<string, number> = {
    s: 1,
    m: 60,
    h: 60 * 60,
    d: 24 * 60 * 60,
  };
  return amount * (multipliers[unit] ?? 1);
}
