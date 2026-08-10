import { redactAuditText } from './audit-redact.util';

describe('redactAuditText', () => {
  it('masks api key / bearer / sk- secrets', () => {
    const raw =
      'api_key=sk-secret-abcdef Authorization: Bearer abc.def.ghi password: hunter2';
    const redacted = redactAuditText(raw);
    expect(redacted).not.toContain('sk-secret-abcdef');
    expect(redacted).not.toContain('abc.def.ghi');
    expect(redacted).not.toContain('hunter2');
    expect(redacted).toContain('****');
  });

  it('truncates long summaries', () => {
    const raw = `ok ${'x'.repeat(2500)}`;
    const redacted = redactAuditText(raw)!;
    expect(redacted.length).toBeLessThanOrEqual(2001);
    expect(redacted.endsWith('…')).toBe(true);
  });
});
