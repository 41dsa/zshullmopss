import { decryptCredential, encryptCredential } from './credential-crypto';

describe('credential-crypto', () => {
  const key = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

  it('encrypts and decrypts credentials', () => {
    const plain = 'platform-token-secret';
    const enc = encryptCredential(plain, key);
    expect(enc).not.toContain(plain);
    expect(decryptCredential(enc, key)).toBe(plain);
  });
});
