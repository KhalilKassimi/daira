import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router';
import { useSession } from '../auth/session';
import { useI18n } from '../i18n';
import { ApiError } from '../lib/pb';
import { Button, Input, errorText } from '../ui/kit';
import { Mark } from '../ui/icons';
import { LangSwitch } from '../ui/LangSwitch';

export default function Login() {
  const { tab } = useParams();
  const isAdmin = tab === 'admin';
  const { t, setLang } = useI18n();
  const { login, status, isPlatform } = useSession();
  const nav = useNavigate();
  const from = (useLocation().state as { from?: string } | null)?.from;
  const [u, setU] = useState(isAdmin ? 'admin' : '');
  const [p, setP] = useState('');
  const [busy, setBusy] = useState<'' | 'login' | 'demo'>('');
  const [err, setErr] = useState('');

  if (status === 'ready') return <Navigate to={isPlatform ? '/platform' : from || '/dash'} replace />;

  const go = async (username: string, password: string, kind: 'login' | 'demo') => {
    setErr('');
    if (!username.trim() || !password) { setErr(t('v_required')); return; }
    setBusy(kind);
    try {
      const me = await login(username, password);
      // the cooperative's language is only a default: an explicit choice always wins (v1)
      const loc = me.tenant?.settings?.locale;
      let chosen = null; try { chosen = localStorage.getItem('daira_lang'); } catch { /* ignore */ }
      if (!chosen && (loc === 'fr' || loc === 'ar' || loc === 'darija')) setLang(loc);
      nav(me.user.role === 'super_admin' ? '/platform' : from || '/dash', { replace: true });
    } catch (e) {
      setErr(e instanceof ApiError && (e.status === 400 || e.status === 401) ? t('login_err') : e instanceof ApiError && e.status === 429 ? t('v2_err_rate') : errorText(e, t));
    } finally { setBusy(''); }
  };
  const submit = (e: FormEvent) => { e.preventDefault(); void go(u, p, 'login'); };

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-4 py-4 sm:px-6">
        <Link to="/" className="flex items-center gap-2.5 text-lg font-bold no-underline"><Mark />Daira</Link>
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
          {isAdmin && <p className="mt-4 rounded-xl bg-sage px-4 py-3 text-[14px] text-green">{t('login_hint_admin')}</p>}
          <form onSubmit={submit} className="mt-5 space-y-4" noValidate>
            <Input label={t('login_user')} autoComplete="username" autoCapitalize="none" spellCheck={false} value={u}
              onChange={(e) => setU(e.target.value)} placeholder={isAdmin ? 'admin' : 'T001'} hint={isAdmin ? undefined : t('v2_login_user_hint')} />
            <Input label={t('login_pin')} type="password" autoComplete="current-password" value={p} onChange={(e) => setP(e.target.value)} />
            {err && <p role="alert" className="rounded-xl bg-danger-soft px-4 py-3 text-[14px] text-danger">{err}</p>}
            <Button type="submit" block loading={busy === 'login'} disabled={!!busy}>{t('login_go')}</Button>
          </form>
          {!isAdmin && (
            <Button kind="ghost" block className="mt-3" loading={busy === 'demo'} disabled={!!busy} onClick={() => go('T001', '123456', 'demo')}>
              {t('view_demo')} <span className="ltr text-[13px] font-medium text-muted">T001 / 123456</span>
            </Button>
          )}
          <p className="mt-6 text-center text-[15px] text-muted">{t('login_noaccess')} <Link to="/onboard" className="font-semibold text-green">{t('request_access')}</Link></p>
        </div>
      </main>
    </div>
  );
}
