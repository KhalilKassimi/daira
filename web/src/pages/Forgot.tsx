/* Forgotten password, for managers who log in by email: email → 8-digit code by
   email → new password. The server answers the same whether or not the address
   has an account. Supervisors and members ask their manager (console reset). */
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { useI18n } from '../i18n';
import { ApiError, daira } from '../lib/pb';
import { Button, Input, errorText } from '../ui/kit';

export function Forgot({ onDone }: { onDone: (email: string, password: string) => Promise<void> }) {
  const { t } = useI18n();
  const [email, setEmail] = useState('');
  const [otpId, setOtpId] = useState('');
  const [code, setCode] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState<'' | 'send' | 'save'>('');
  const [err, setErr] = useState('');
  const [info, setInfo] = useState('');
  const fail = (e: unknown) => setErr(e instanceof ApiError && e.status === 429 ? t('v2_err_rate')
    : e instanceof ApiError && e.code === 'MAIL' ? t('v2_otp_mail')
    : e instanceof ApiError && e.code === 'CODE' ? t('v2_otp_bad') : errorText(e, t));

  const send = async (e?: FormEvent) => {
    e?.preventDefault();
    setErr(''); setInfo('');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) { setErr(t('v_email')); return; }
    setBusy('send');
    try {
      const { data } = await daira<{ otpId: string }>('password-forgot', { method: 'POST', body: { email: email.trim() } });
      setOtpId(data.otpId); setCode(''); setInfo('v2_forgot_sent');
    } catch (e2) { fail(e2); } finally { setBusy(''); }
  };
  const save = async (e: FormEvent) => {
    e.preventDefault();
    setErr('');
    if (!/^\d{6,10}$/.test(code.replace(/\s/g, ''))) { setErr(t('v2_otp_bad')); return; }
    if (pw.length < 6) { setErr(t('v2_password')); return; }
    if (pw !== pw2) { setErr(t('v2_pw_mismatch')); return; }
    setBusy('save');
    try {
      await daira('password-reset', { method: 'POST', body: { otpId, code: code.replace(/\s/g, ''), password: pw, passwordConfirm: pw2 } });
      await onDone(email.trim(), pw);
    } catch (e2) { fail(e2); } finally { setBusy(''); }
  };

  return (
    <div className="mt-5 space-y-4">
      <h2 className="text-[20px]">{t('v2_forgot')}</h2>
      {!otpId ? (
        <form onSubmit={send} className="space-y-4" noValidate>
          <p className="text-[14px] text-muted">{t('v2_forgot_sub')}</p>
          <Input label={t('ob_email')} type="email" autoComplete="email" dir="ltr" autoFocus value={email} onChange={(e) => setEmail(e.target.value)} />
          {err && <p role="alert" className="rounded-xl bg-danger-soft px-4 py-3 text-[14px] text-danger">{err}</p>}
          <Button type="submit" block loading={busy === 'send'} disabled={!!busy}>{t('v2_forgot_send')}</Button>
          <p className="text-[13px] text-muted">{t('v2_forgot_other')}</p>
        </form>
      ) : (
        <form onSubmit={save} className="space-y-4" noValidate>
          {info && <p role="status" className="rounded-xl bg-sage px-4 py-3 text-[14px] text-green">{t(info)}</p>}
          <Input label={t('v2_otp_code')} autoComplete="one-time-code" inputMode="numeric" autoFocus spellCheck={false} maxLength={12}
            dir="ltr" style={{ fontFamily: 'ui-monospace, monospace', letterSpacing: '0.2em' }} value={code} onChange={(e) => setCode(e.target.value)} />
          <Input label={t('set_newpin')} hint={t('v2_password')} type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} />
          <Input label={t('v2_pw_again')} type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} />
          {err && <p role="alert" className="rounded-xl bg-danger-soft px-4 py-3 text-[14px] text-danger">{err}</p>}
          <Button type="submit" block loading={busy === 'save'} disabled={!!busy}>{t('v2_setpw_go')}</Button>
          <div className="flex justify-end">
            <Button kind="ghost" size="sm" loading={busy === 'send'} disabled={!!busy} onClick={() => void send()}>{t('v2_otp_resend')}</Button>
          </div>
        </form>
      )}
      <p className="text-center text-[14px]"><Link to="/login" className="font-semibold text-green">{t('v2_back_login')}</Link></p>
    </div>
  );
}
