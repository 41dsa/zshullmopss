import { failEnvelope, okEnvelope } from './api-response';

describe('api-response envelope', () => {
  it('builds success envelope with code 0', () => {
    expect(okEnvelope({ id: 1 })).toEqual({
      code: 0,
      message: 'ok',
      data: { id: 1 },
    });
  });

  it('builds failure envelope', () => {
    expect(failEnvelope(401, 'unauthorized')).toEqual({
      code: 401,
      message: 'unauthorized',
      data: null,
    });
  });
});
