import { parseExpiresInToSeconds } from './jwt-expires.util';

describe('parseExpiresInToSeconds', () => {
  it('parses day / hour / minute / second units', () => {
    expect(parseExpiresInToSeconds('7d')).toBe(604800);
    expect(parseExpiresInToSeconds('12h')).toBe(43200);
    expect(parseExpiresInToSeconds('30m')).toBe(1800);
    expect(parseExpiresInToSeconds('90')).toBe(90);
  });

  it('falls back for empty or invalid values', () => {
    expect(parseExpiresInToSeconds(undefined)).toBe(604800);
    expect(parseExpiresInToSeconds('abc')).toBe(604800);
  });
});
