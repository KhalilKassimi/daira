/* First login of a manager who logs in by email: after the temporary code (WhatsApp)
   and the emailed code, the manager chooses a password before using Daira.
   The server refuses every other request of this session until it is done. */
import { useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { useSession } from '../auth/session';
import { useI18n } from '../i18n';
import { daira } from '../lib/pb';
import type { UserRec } from '../lib/types';
import { Button, Input, errorText } from '../ui/kit';
import { Logo } from '../ui/icons';
import { LangSwitch } from '../ui/LangSwitch';

export default function Welcome() {
  const { t } = useI18n();
  const { user, status, adopt, logout } = useSession();
  const nav = useNavigate();
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  if (status === 'loading') return null;
  if (status === 'anon') return <Navigate to="/login" replace />;
  if (status === 'ready' && user && !user.must_set_password) return <Navigate to="/dash" replace />;

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setErr('');
    if (pw.length < 6) { setErr(t('v2_password')); return; }
    if (pw !== pw2) { setErr(t('v2_pw_mismatch')); return; }
    setBusy(true);
    try {
      const { data } = await daira<{ token: string; record: UserRec }>('account/first-password', { method: 'POST', body: { password: pw, passwordConfirm: pw2 } });
      await adopt(data.token, data.record);
      nav('/dash', { replace: true });
    } catch (e2) { setErr(errorText(e2, t)); } finally { setBusy(false); }
  };

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-4 py-4 sm:px-6">
        <Logo />
        <LangSwitch />
      </header>
      <main className="flex flex-1 items-start justify-center px-4 pb-16 pt-6 sm:items-center">
        <form onSubmit={save} className="card w-full max-w-[440px] space-y-4 !p-7" noValidate>
          <h1 className="text-[26px]">{t('v2_setpw_t')}</h1>
          {user?.email && <p className="ltr text-muted">{user.email}</p>}
          <p className="rounded-xl bg-sage px-4 py-3 text-[14px] text-green">{t('v2_setpw_sub')}</p>
          <Input label={t('set_newpin')} hint={t('v2_password')} type="password" autoComplete="new-password" autoFocus value={pw} onChange={(e) => setPw(e.target.value)} />
          <Input label={t('v2_pw_again')} type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} />
          {err && <p role="alert" className="rounded-xl bg-danger-soft px-4 py-3 text-[14px] text-danger">{err}</p>}
          <Button type="submit" block loading={busy}>{t('v2_setpw_go')}</Button>
          <Button kind="quiet" block onClick={() => { logout(); nav('/login', { replace: true }); }}>{t('set_logout')}</Button>
        </form>
      </main>
    </div>
  );
}
