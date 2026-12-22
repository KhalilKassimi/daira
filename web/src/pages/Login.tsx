import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router';
import { useSession } from '../auth/session';
import { useI18n } from '../i18n';
import { ApiError, MfaRequired, daira } from '../lib/pb';
import { Button, Input, errorText } from '../ui/kit';
import { Logo } from '../ui/icons';
import { LangSwitch } from '../ui/LangSwitch';
import { Forgot } from './Forgot';

export default function Login() {
  const { tab } = useParams();
  const isAdmin = tab === 'admin';
  const isForgot = tab === 'forgot';
  const { t, setLang } = useI18n();
  const { login, loginWithCode, status, isPlatform, user, ended } = useSession();
  const nav = useNavigate();
  const from = (useLocation().state as { from?: string } | null)?.from;
  const [u, setU] = useState(isAdmin ? 'admin' : '');
  const [p, setP] = useState('');
  const [busy, setBusy] = useState<'' | 'login' | 'demo' | 'code' | 'resend'>('');
  const [err, setErr] = useState('');
  const [info, setInfo] = useState('');
  // platform admin, and a manager's first login: second step, the code emailed after a correct password
  const [mfa, setMfa] = useState<{ mfaId: string; otpId: string } | null>(null);
  const [code, setCode] = useState('');

  if (status === 'ready') return <Navigate to={user?.must_set_password ? '/welcome' : isPlatform ? '/platform' : from || '/dash'} replace />;

  const done = (me: Awaited<ReturnType<typeof login>>) => {
    // the cooperative's language is only a default: an explicit choice always wins (v1)
    const loc = me.tenant?.settings?.locale;
    let chosen = null; try { chosen = localStorage.getItem('daira_lang'); } catch { /* ignore */ }
    if (!chosen && (loc === 'fr' || loc === 'ar' || loc === 'darija')) setLang(loc);
    nav(me.user.must_set_password ? '/welcome' : me.user.role === 'super_admin' ? '/platform' : from || '/dash', { replace: true });
  };
  const codeErr = (e: unknown) => (e instanceof ApiError && e.status === 429 ? t('v2_err_rate')
    : e instanceof ApiError && e.code === 'MAIL' ? t('v2_otp_mail')
    : e instanceof ApiError && (e.status === 400 || e.status === 401) ? t('v2_otp_bad') : errorText(e, t));
  const sendCode = async (mfaId: string) => {
    const { data } = await daira<{ otpId: string }>('login-code', { method: 'POST', body: { mfaId } });
    setMfa({ mfaId, otpId: data.otpId });
  };
  const restart = () => { setMfa(null); setCode(''); setP(''); setErr(''); setInfo(''); };

  const go = async (username: string, password: string, kind: 'login' | 'demo') => {
    setErr(''); setInfo('');
    if (!username.trim() || !password) { setErr(t('v_required')); return; }
    setBusy(kind);
    try {
      // emails are stored in lower case and PocketBase compares them exactly
      const id = username.trim();
      done(await login(id.includes('@') ? id.toLowerCase() : id, password));
    } catch (e) {
      if (e instanceof MfaRequired) {
        try { await sendCode(e.mfaId); setCode(''); } catch (e2) { setErr(codeErr(e2)); }
        return;
      }
      setErr(e instanceof ApiError && (e.status === 400 || e.status === 401) ? t('login_err') : e instanceof ApiError && e.status === 429 ? t('v2_err_rate') : errorText(e, t));
    } finally { setBusy(''); }
  };
  const submit = (e: FormEvent) => { e.preventDefault(); void go(u, p, 'login'); };
  const submitCode = async (e: FormEvent) => {
    e.preventDefault();
    if (!mfa) return;
    setErr(''); setInfo('');
    if (!/^\d{6,10}$/.test(code.replace(/\s/g, ''))) { setErr(t('v2_otp_bad')); return; }
    setBusy('code');
    try { done(await loginWithCode(mfa.otpId, code, mfa.mfaId)); } catch (e2) { setErr(codeErr(e2)); } finally { setBusy(''); }
  };
  const resend = async () => {
    if (!mfa) return;
    setErr(''); setInfo(''); setBusy('resend');
    try { await sendCode(mfa.mfaId); setCode(''); setInfo('v2_otp_resent'); } catch (e2) { setErr(codeErr(e2)); } finally { setBusy(''); }
  };

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-4 py-4 sm:px-6">
        <Link to="/" className="flex items-center no-underline"><Logo /></Link>
        <LangSwitch />
      </header>
      <main className="flex flex-1 items-start justify-center px-4 pb-16 pt-6 sm:items-center">
        <div className="card w-full max-w-[440px] !p-7">
          <h1 className="text-[28px]">{t('login_t')}</h1>
          <p className="mt-1 text-muted">{t('login_sub')}</p>
          <div className="tabs mt-5" role="tablist" aria-label={t('login_t')}>
            <Link role="tab" aria-selected={!isAdmin} to="/login" className="flex-1 justify-center">{t('login_coop')}</Link>
            <Link role="tab" aria-selected={isAdmin} to="/login/admin" className="flex-1 justify-center">{t('login_admin')}</Link>
          </div>
          {ended && !err && !mfa && !isForgot && <p role="alert" className="mt-4 rounded-xl bg-danger-soft px-4 py-3 text-[14px] text-danger">{t(ended)}</p>}
          {isForgot && !mfa ? (
            <Forgot onDone={async (email, password) => { setU(email); nav('/login', { replace: true }); await go(email, password, 'login'); }} />
          ) : mfa ? (
            <form onSubmit={submitCode} className="mt-5 space-y-4" noValidate>
              <h2 className="text-[20px]">{t('v2_otp_t')}</h2>
              <p className="rounded-xl bg-sage px-4 py-3 text-[14px] text-green">{t('v2_otp_sent')}</p>
              <Input label={t('v2_otp_code')} autoComplete="one-time-code" inputMode="numeric" autoFocus spellCheck={false} maxLength={12}
                dir="ltr" style={{ fontFamily: 'ui-monospace, monospace', letterSpacing: '0.2em' }} value={code} onChange={(e) => setCode(e.target.value)} />
              {info && <p role="status" className="text-[14px] text-green">{t(info)}</p>}
              {err && <p role="alert" className="rounded-xl bg-danger-soft px-4 py-3 text-[14px] text-danger">{err}</p>}
              <Button type="submit" block loading={busy === 'code'} disabled={!!busy}>{t('v2_otp_go')}</Button>
              <div className="flex justify-between gap-2">
                <Button kind="quiet" size="sm" disabled={!!busy} onClick={restart}>{t('v2_otp_restart')}</Button>
                <Button kind="ghost" size="sm" loading={busy === 'resend'} disabled={!!busy} onClick={resend}>{t('v2_otp_resend')}</Button>
              </div>
            </form>
          ) : (<>
          {isAdmin && <p className="mt-4 rounded-xl bg-sage px-4 py-3 text-[14px] text-green">{t('login_hint_admin')}</p>}
          <form onSubmit={submit} className="mt-5 space-y-4" noValidate>
            <Input label={isAdmin ? t('login_user') : t('v2_login_id')} autoComplete="username" autoCapitalize="none" spellCheck={false} value={u}
              onChange={(e) => setU(e.target.value)} placeholder={isAdmin ? 'admin' : 'gerant@exemple.ma'} hint={isAdmin ? undefined : t('v2_login_id_hint')} />
            <Input label={t('login_pin')} type="password" autoComplete="current-password" value={p} onChange={(e) => setP(e.target.value)} />
            {err && <p role="alert" className="rounded-xl bg-danger-soft px-4 py-3 text-[14px] text-danger">{err}</p>}
            <Button type="submit" block loading={busy === 'login'} disabled={!!busy}>{t('login_go')}</Button>
          </form>
          {!isAdmin && <p className="mt-3 text-end text-[14px]"><Link to="/login/forgot" className="font-semibold text-green">{t('v2_forgot')}</Link></p>}
          {!isAdmin && (
            <Button kind="ghost" block className="mt-3" loading={busy === 'demo'} disabled={!!busy} onClick={() => go('T001', '123456', 'demo')}>
              {t('view_demo')} <span className="ltr text-[13px] font-medium text-muted">T001 / 123456</span>
            </Button>
          )}
          </>)}
          <p className="mt-6 text-center text-[15px] text-muted">{t('login_noaccess')} <Link to="/onboard" className="font-semibold text-green">{t('request_access')}</Link></p>
        </div>
      </main>
    </div>
  );
}
