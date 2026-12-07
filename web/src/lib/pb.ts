/* PocketBase client + Daira domain-route caller.
   Domain routes answer { data, meta } or { error: { code, message } }. */
import PocketBase, { ClientResponseError } from 'pocketbase';

export const API_URL: string = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') || 'http://127.0.0.1:8090';

export const pb = new PocketBase(API_URL);
pb.autoCancellation(false);

export class ApiError extends Error {
  code: string;
  status: number;
  fields?: Record<string, string>;
  constructor(status: number, code: string, message: string, fields?: Record<string, string>) {
    super(message);
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

/** normalise any thrown thing into an ApiError (offline → code NETWORK) */
/** the password was right but this account (platform admin) also needs an emailed code */
export class MfaRequired extends Error {
  mfaId: string;
  constructor(mfaId: string) { super('MFA_REQUIRED'); this.mfaId = mfaId; }
}

export function toApiError(e: unknown): ApiError {
  if (e instanceof ApiError) return e;
  if (e instanceof ClientResponseError) {
    const d = (e.response ?? {}) as { error?: { code?: string; message?: string }; message?: string; data?: Record<string, { message?: string }> };
    if (e.status === 0) return new ApiError(0, 'NETWORK', e.message);
    if (d.error) return new ApiError(e.status, d.error.code || 'ERROR', d.error.message || e.message);
    const fields: Record<string, string> = {};
    for (const k in d.data ?? {}) fields[k] = d.data?.[k]?.message ?? '';
    return new ApiError(e.status, e.status === 403 ? 'FORBIDDEN' : e.status === 404 ? 'NOT_FOUND' : 'VALIDATION',
      d.message || e.message, Object.keys(fields).length ? fields : undefined);
  }
  if (e instanceof Error) return new ApiError(0, 'ERROR', e.message);
  return new ApiError(0, 'ERROR', String(e));
}

/** call a /api/daira/* route and unwrap the envelope */
export async function daira<T = unknown>(path: string, opts: { method?: string; body?: unknown; query?: Record<string, string> } = {}): Promise<{ data: T; meta: Record<string, unknown> }> {
  try {
    const res = await pb.send<{ data: T; meta?: Record<string, unknown> }>('/api/daira/' + path.replace(/^\//, ''), {
      method: opts.method ?? (opts.body === undefined ? 'GET' : 'POST'),
      body: opts.body,
      query: opts.query,
    });
    return { data: res.data, meta: res.meta ?? {} };
  } catch (e) {
    throw toApiError(e);
  }
}

/** URL of a protected file (certifications) — needs a short-lived file token */
export async function fileUrl(record: { collectionId: string; id: string }, filename: string): Promise<string> {
  const token = await pb.files.getToken();
  return pb.files.getURL(record, filename, { token });
}
