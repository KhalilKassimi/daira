/* Session: PocketBase auth (username + password) + /api/daira/me
   (user, tenant, permissions). The last /me answer is cached so the
   field POS keeps working when the phone is offline. */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ClientResponseError } from 'pocketbase';
import { ApiError, MfaRequired, pb, daira, toApiError } from '../lib/pb';
import { roleCan } from '../lib/domain';
import type { TenantRec, UserRec } from '../lib/types';

interface Me { user: UserRec; tenant: TenantRec | null; permissions: string[] }

interface SessionCtx {
  status: 'loading' | 'anon' | 'ready';
  user: UserRec | null;
  tenant: TenantRec | null;
  isPlatform: boolean;
  can: (perm: string) => boolean;
  /** may this module be OPENED? = can(), except the read-only demo (viewer)
      browses every cooperative module; its writes are refused by the server */
  canSee: (perm: string) => boolean;
  isViewer: boolean;
  login: (username: string, password: string) => Promise<Me>;
  /** second step of the platform-admin login: the emailed code */
  loginWithCode: (otpId: string, code: string, mfaId: string) => Promise<Me>;
  /** take a session the server issued directly (first password, password change) */
  adopt: (token: string, record: UserRec) => Promise<Me>;
  logout: () => void;
  /** why the server ended this session (i18n key), shown on the login page; '' if it did not */
  ended: string;
  refresh: () => Promise<void>;
}
const Ctx = createContext<SessionCtx | null>(null);
const ME_KEY = 'daira_me_v2';

function cachedMe(): Me | null {
  try { const s = localStorage.getItem(ME_KEY); return s ? (JSON.parse(s) as Me) : null; } catch { return null; }
}

/** sign-in refused with 403: the password was right, but the cooperative is disabled (users.authRule) */
function signInError(e: unknown): ApiError {
  const err = toApiError(e);
  return err.status === 403 ? new ApiError(403, 'TENANT_DISABLED', err.message) : err;
}
/** the server no longer accepts this session (i18n key), or '' for any other error */
function endReason(err: ApiError): string {
  if (err.code === 'TENANT_DISABLED' || err.status === 403) return 'v2_err_disabled';
  return err.status === 401 ? 'v2_session_ended' : '';
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(() => (pb.authStore.isValid ? cachedMe() : null));
  const [status, setStatus] = useState<SessionCtx['status']>(pb.authStore.isValid ? (cachedMe() ? 'ready' : 'loading') : 'anon');

  const [ended, setEnded] = useState('');
  const qc = useQueryClient();

  const loadMe = useCallback(async () => {
    const { data } = await daira<Me>('me');
    setMe(data);
    try { localStorage.setItem(ME_KEY, JSON.stringify(data)); } catch { /* quota */ }
    setStatus('ready');
    setEnded('');
    return data;
  }, []);

  const logout = useCallback(() => {
    pb.authStore.clear(); // the onChange below does the rest
    setEnded('');
  }, []);

  // on start: refresh the token + /me; offline keeps the cached session
  useEffect(() => {
    if (!pb.authStore.isValid) return;
    let alive = true;
    (async () => {
      try {
        await pb.collection('users').authRefresh();
        if (alive) await loadMe();
      } catch (e) {
        const err = toApiError(e);
        if (!alive) return;
        if (err.code === 'NETWORK') { if (cachedMe()) setStatus('ready'); else setStatus('anon'); }
        else { logout(); setEnded(endReason(err)); }
      }
    })();
    return () => { alive = false; };
  }, [loadMe, logout]);

  // A session the server has ended (cooperative disabled, password changed) gets EMPTY lists, not
  // errors. So an empty list or a refusal asks /me, at most every 10 s. Only on such answers, never
  // on a timer: the API machine must be able to sleep. On a 401 the SDK then clears the session.
  useEffect(() => {
    if (status !== 'ready') return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let last = 0;
    const check = async () => {
      last = Date.now();
      try { await daira('me'); } catch { /* a 401 is handled in afterSend */ } finally { timer = undefined; }
    };
    pb.afterSend = (res, data) => {
      if (res.status === 401) { setEnded('v2_session_ended'); return data; }
      const empty = res.ok && Array.isArray(data?.items) && data.items.length === 0;
      if ((empty || [400, 403, 404].includes(res.status)) && !timer) {
        timer = setTimeout(() => { void check(); }, Math.max(0, last + 10_000 - Date.now()));
      }
      return data;
    };
    return () => { clearTimeout(timer); pb.afterSend = undefined; };
  }, [status]);

  // the session is over: logout, refused by the server, or closed in another tab
  useEffect(() => pb.authStore.onChange((token) => {
    if (token) return;
    try { localStorage.removeItem(ME_KEY); } catch { /* ignore */ }
    qc.clear(); // nothing of this account stays in memory for the next one
    setMe(null);
    setStatus('anon');
  }), [qc]);

  const login = useCallback(async (username: string, password: string) => {
    try {
      await pb.collection('users').authWithPassword(username.trim(), password);
    } catch (e) {
      const mfaId = e instanceof ClientResponseError && e.status === 401 ? (e.response as { mfaId?: string })?.mfaId : undefined;
      if (mfaId) throw new MfaRequired(mfaId);
      throw signInError(e);
    }
    return loadMe();
  }, [loadMe]);

  const loginWithCode = useCallback(async (otpId: string, code: string, mfaId: string) => {
    try {
      await pb.collection('users').authWithOTP(otpId, code.replace(/\s/g, ''), { mfaId });
    } catch (e) { throw signInError(e); }
    return loadMe();
  }, [loadMe]);

  const adopt = useCallback(async (token: string, record: UserRec) => {
    pb.authStore.save(token, record as never);
    return loadMe();
  }, [loadMe]);

  const value = useMemo<SessionCtx>(() => ({
    status,
    user: me?.user ?? null,
    tenant: me?.tenant ?? null,
    isPlatform: me?.user.role === 'super_admin',
    // server permissions are the authority; the local table is the same matrix (offline fallback)
    can: (perm) => (me ? (me.permissions.includes(perm) || roleCan(me.user.role, perm)) : false),
    canSee: (perm) => (me ? (me.user.role === 'viewer' ? roleCan('manager', perm) : (me.permissions.includes(perm) || roleCan(me.user.role, perm))) : false),
    isViewer: me?.user.role === 'viewer',
    login,
    loginWithCode,
    adopt,
    logout,
    ended,
    refresh: async () => { await loadMe(); },
  }), [status, me, login, loginWithCode, adopt, logout, ended, loadMe]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession(): SessionCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error('useSession outside SessionProvider');
  return c;
}
