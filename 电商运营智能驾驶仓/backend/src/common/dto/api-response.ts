export interface ApiResponseEnvelope<T> {
  code: number;
  message: string;
  data: T;
}

export function okEnvelope<T>(data: T, message = 'ok'): ApiResponseEnvelope<T> {
  return { code: 0, message, data };
}

export function failEnvelope(code: number, message: string, data: unknown = null): ApiResponseEnvelope<unknown> {
  return { code, message, data };
}
