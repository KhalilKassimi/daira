/* Settings (v1 vSettings): language, install, cooperative profile (manager), accounts (manager),
   change password, backup export, sign out. */
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { useSession } from '../auth/session';
import { LANGS, useI18n, type Lang } from '../i18n';
import { daira, pb, toApiError } from '../lib/pb';
import { useCrud, useList } from '../lib/data';
import { BRAND_COLORS, BRAND_EMOJIS, SECTORS, isCIN, isEmail, isICE, isPhoneMA } from '../lib/domain';
import { downloadExport } from '../lib/download';
import type { UserRec } from '../lib/types';
import { usePendingSales } from '../pos/queue';
import { InstallCard } from '../ui/InstallCard';
import { Async, Button, Chip, Input, Modal, PageHeader, Section, Select, Textarea, errorText, useConfirm, useToast } from '../ui/kit';

export default function Settings() {
  const { t, lang, setLang } = useI18n();
  const { can, isPlatform, user, logout, tenant } = useSession();
  const pending = usePendingSales(user?.id);
  const nav = useNavigate();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const exp = async () => {
    setBusy(true);
    try { await downloadExport(undefined, tenant?.code); } catch (e) { toast(errorText(e, t), 'err'); } finally { setBusy(false); }
  };
  return (
    <>
      <PageHeader title={t('set_t')} sub={user ? <>{user.name} · <span className="ltr">{user.username}</span> · {t('role_' + user.role)}</> : undefined} />
      <div className="grid gap-6 lg:grid-cols-2">
        <Section title={t('set_lang')}>
          <div className="seg" role="group" aria-label={t('set_lang')}>
            {LANGS.map((l) => <button key={l.code} type="button" aria-pressed={lang === l.code} onClick={() => setLang(l.code as Lang)}>{l.label}</button>)}
          </div>
        </Section>
        <Password />
      </div>
      <InstallCard auto={false} />
      {!isPlatform && can('tenant.configure') && <CoopProfile />}
      {!isPlatform && user?.role === 'manager' && <Accounts />}
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        {!isPlatform && can('data.export') && (
          <Section title={t('data_t')}>
            <p className="mb-3 text-sm text-muted">{t('v2_export_note')}</p>
            <Button kind="ghost" icon="download" loading={busy} onClick={exp}>{t('download_backup')}</Button>
          </Section>
        )}
        <Section title={t('set_logout')}>
          <Button kind="danger" icon="logout" onClick={() => { if (pending) toast(t('v2_logout_pending', { n: pending })); logout(); nav('/login'); }}>{t('set_logout')}</Button>
        </Section>
      </div>
    </>
  );
}

function Password() {
  const { t } = useI18n();
  const { user, adopt } = useSession();
  const toast = useToast();
  const [f, setF] = useState({ old: '', pw: '', pw2: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (f.pw.length < 6) { setErr(t('v2_password')); return; }
    if (f.pw !== f.pw2) { setErr(t('v2_pw_mismatch')); return; }
    setBusy(true); setErr('');
    try {
      // the server checks the current password, ends the other sessions and returns a fresh one
      const { data } = await daira<{ token: string; record: UserRec }>('account/password', { method: 'POST', body: { oldPassword: f.old, password: f.pw, passwordConfirm: f.pw2 } });
      await adopt(data.token, data.record);
      setF({ old: '', pw: '', pw2: '' }); toast(t('pin_changed'));
    } catch (er) {
      const a = toApiError(er);
      setErr(a.code === 'OLD_PASSWORD' ? t('login_err') : a.status === 429 ? t('v2_err_rate') : errorText(a, t));
    } finally { setBusy(false); }
  };
  return (
    <Section title={t('set_pin_t')}>
      <form onSubmit={save} noValidate className="space-y-3">
        <Input label={t('set_oldpin')} type="password" autoComplete="current-password" value={f.old} onChange={(e) => setF({ ...f, old: e.target.value })} />
        <Input label={t('set_newpin')} hint={t('v2_password')} type="password" autoComplete="new-password" value={f.pw} onChange={(e) => setF({ ...f, pw: e.target.value })} />
        <Input label={t('v2_pw_again')} type="password" autoComplete="new-password" value={f.pw2} onChange={(e) => setF({ ...f, pw2: e.target.value })} />
        {err && <p role="alert" className="ferr">{err}</p>}
        <Button type="submit" loading={busy}>{t('v2_save')}</Button>
      </form>
    </Section>
  );
}

/* ---------- cooperative profile (manager) ---------- */
function CoopProfile() {
  const { t } = useI18n();
  const { tenant, refresh } = useSession();
  const toast = useToast();
  const tn = tenant;
  const [f, setF] = useState(() => ({
    name: tn?.name ?? '', name_ar: tn?.name_ar ?? '', region: tn?.region ?? '', province: tn?.province ?? '', sector: tn?.sector ?? '',
    phone: tn?.phone ?? '', email: tn?.email ?? '', ice: tn?.ice ?? '', cin: tn?.cin ?? '', odco: tn?.odco ?? '', category: tn?.category ?? '',
    purpose: tn?.purpose ?? '', share_value: String(tn?.share_value || 100), capital_liberated: String(tn?.capital_liberated || 0),
    denom_cert_date: (tn?.denom_cert_date ?? '').slice(0, 10), primary: tn?.branding?.primary ?? BRAND_COLORS[0], emoji: tn?.branding?.logo_emoji ?? BRAND_EMOJIS[0],
  }));
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  if (!tn) return null;
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const save = async (e: FormEvent) => {
    e.preventDefault();
    const er: Record<string, string> = {};
    if (!f.name.trim()) er.name = t('v_required');
    if (f.phone && !isPhoneMA(f.phone)) er.phone = t('v_phone');
    if (f.email && !isEmail(f.email)) er.email = t('v_email');
    if (f.ice && !isICE(f.ice)) er.ice = t('v_ice');
    if (f.cin && !isCIN(f.cin)) er.cin = t('v_cin');
    setErrs(er);
    if (Object.keys(er).length) return;
    setBusy(true);
    try {
      await pb.collection('tenants').update(tn.id, {
        name: f.name.trim(), name_ar: f.name_ar.trim(), region: f.region, province: f.province, sector: f.sector, phone: f.phone, email: f.email,
        ice: f.ice, cin: f.cin.toUpperCase(), odco: f.odco, category: f.category, purpose: f.purpose, share_value: Number(f.share_value) || 100,
        capital_liberated: Number(f.capital_liberated) || 0, denom_cert_date: f.denom_cert_date ? f.denom_cert_date + ' 12:00:00.000Z' : '',
        branding: { ...(tn.branding ?? {}), primary: f.primary, logo_emoji: f.emoji },
      });
      await refresh(); toast(t('v2_saved'));
    } catch (er2) { toast(errorText(toApiError(er2), t), 'err'); } finally { setBusy(false); }
  };
  return (
    <Section className="mt-6" title={<>{t('v2_coop_profile')} <span className="ltr text-sm font-normal text-muted">{tn.code}</span></>}>
      <form onSubmit={save} noValidate className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Input label={t('cat_name') + ' *'} value={f.name} error={errs.name} onChange={set('name')} />
        <Input label={t('cat_name_ar')} dir="rtl" value={f.name_ar} onChange={set('name_ar')} />
        <Select label={t('ob_sector')} value={f.sector} onChange={set('sector')}><option value="">—</option>{SECTORS.map(([fr, ar]) => <option key={fr} value={fr}>{fr} / {ar}</option>)}</Select>
        <Input label={t('v2_region')} value={f.region} onChange={set('region')} />
        <Input label={t('ob_province')} value={f.province} onChange={set('province')} />
        <Select label={t('odco_category')} value={f.category} onChange={set('category')}><option value="">—</option>{['1', '2', '3'].map((c) => <option key={c} value={c}>صنف {c}</option>)}</Select>
        <Input label={t('ob_phone')} dir="ltr" value={f.phone} error={errs.phone} onChange={set('phone')} />
        <Input label="Email" dir="ltr" type="email" value={f.email} error={errs.email} onChange={set('email')} />
        <Input label="ICE" dir="ltr" inputMode="numeric" value={f.ice} error={errs.ice} onChange={set('ice')} />
        <Input label={t('gm_cin') + ' — ' + t('fo_president')} dir="ltr" value={f.cin} error={errs.cin} onChange={set('cin')} />
        <Input label={t('v2_odco_no')} dir="ltr" value={f.odco} onChange={set('odco')} />
        <Input label={t('odco_denom')} type="date" value={f.denom_cert_date} onChange={set('denom_cert_date')} />
        <Input label={t('v2_share_value')} type="number" min="1" value={f.share_value} onChange={set('share_value')} />
        <Input label={t('odco_capital_lib')} type="number" min="0" value={f.capital_liberated} onChange={set('capital_liberated')} />
        <div className="field">
          <span className="lbl">{t('set_brand')}</span>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t('set_brand')}>
            {BRAND_COLORS.map((c) => <button key={c} type="button" role="radio" aria-checked={f.primary === c} aria-label={c} onClick={() => setF({ ...f, primary: c })}
              className={`h-9 w-9 rounded-full ${f.primary === c ? 'ring-[3px] ring-saffron ring-offset-2' : ''}`} style={{ background: c }} />)}
          </div>
          <div className="mt-2 flex flex-wrap gap-1" role="radiogroup" aria-label="Logo">
            {BRAND_EMOJIS.map((em) => <button key={em} type="button" role="radio" aria-checked={f.emoji === em} onClick={() => setF({ ...f, emoji: em })}
              className={`grid h-10 w-10 place-items-center rounded-xl text-xl ${f.emoji === em ? 'bg-sage ring-2 ring-green' : ''}`}>{em}</button>)}
          </div>
        </div>
        <Textarea className="sm:col-span-2 lg:col-span-3" label={t('ob_purpose')} rows={3} value={f.purpose} onChange={set('purpose')} />
        <div className="sm:col-span-2 lg:col-span-3"><Button type="submit" loading={busy}>{t('v2_save')}</Button></div>
      </form>
    </Section>
  );
}

/* ---------- accounts of the cooperative (manager issues supervisor / member logins) ---------- */
function Accounts() {
  const { t } = useI18n();
  const { user } = useSession();
  const toast = useToast();
  const { ask, node } = useConfirm();
  const users = useList<UserRec>('users', { sort: 'role,username' });
  const crud = useCrud('users');
  const [f, setF] = useState<{ username: string; name: string; role: 'supervisor' | 'member'; phone: string; password: string } | null>(null);
  const [reset, setReset] = useState<{ u: UserRec; pw: string } | null>(null);
  const [err, setErr] = useState('');
  const create = async (e: FormEvent) => {
    e.preventDefault();
    if (!f) return;
    if (!/^[A-Za-z0-9._-]{2,40}$/.test(f.username)) { setErr(t('v2_username_rule')); return; }
    if (f.password.length < 6) { setErr(t('v2_password')); return; }
    if (f.phone && !isPhoneMA(f.phone)) { setErr(t('v_phone')); return; }
    try {
      await crud.create.mutateAsync({ username: f.username, name: f.name || f.username, role: f.role, phone: f.phone, password: f.password, passwordConfirm: f.password, emailVisibility: false });
      setF(null); toast(t('v2_saved'));
    } catch (er) { setErr(errorText(er, t)); }
  };
  const doReset = async (e: FormEvent) => {
    e.preventDefault();
    if (!reset) return;
    if (reset.pw.length < 6) { setErr(t('v2_password')); return; }
    try { await crud.update.mutateAsync({ id: reset.u.id, data: { password: reset.pw, passwordConfirm: reset.pw } }); setReset(null); toast(t('pin_changed')); }
    catch (er) { setErr(errorText(er, t)); }
  };
  const del = async (u: UserRec) => {
    if (!(await ask(t('v2_del_q', { x: u.username })))) return;
    try { await crud.remove.mutateAsync(u.id); toast(t('v2_deleted')); } catch (er) { toast(errorText(er, t), 'err'); }
  };
  const editable = (u: UserRec) => u.id !== user?.id && (u.role === 'supervisor' || u.role === 'member');
  return (
    <Section className="mt-6" title={t('v2_users_t')} actions={<Button size="sm" icon="plus" onClick={() => { setErr(''); setF({ username: '', name: '', role: 'supervisor', phone: '', password: '' }); }}>{t('v2_user_new')}</Button>}>
      {node}
      <Async q={users}>
        {(d) => d.map((u) => (
          <div key={u.id} className="list-row">
            <div className="min-w-0"><b>{u.name}</b> <span className="ltr text-sm text-muted">{u.username}</span><div><Chip tone="muted">{t('role_' + u.role)}</Chip></div></div>
            {editable(u) && (
              <div className="flex flex-none gap-1">
                <Button size="sm" kind="ghost" icon="key" onClick={() => { setErr(''); setReset({ u, pw: '' }); }}>{t('v2_reset_pw')}</Button>
                <Button size="sm" kind="quiet" icon="trash" aria-label={t('v2_delete') + ' ' + u.username} onClick={() => del(u)} />
              </div>
            )}
          </div>
        ))}
      </Async>
      <Modal open={!!f} onClose={() => setF(null)} title={t('v2_user_new')}
        footer={<><Button kind="quiet" onClick={() => setF(null)}>{t('v2_cancel')}</Button><Button type="submit" form="user-form" loading={crud.create.isPending}>{t('v2_save')}</Button></>}>
        {f && (
          <form id="user-form" onSubmit={create} noValidate className="space-y-4">
            <Input label={t('login_user')} dir="ltr" autoComplete="off" value={f.username} onChange={(e) => setF({ ...f, username: e.target.value.trim() })} hint={t('v2_username_rule')} />
            <Input label={t('cat_name')} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
            <Select label={t('v2_role_lbl')} value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as 'supervisor' | 'member' })}>
              <option value="supervisor">{t('role_supervisor')}</option><option value="member">{t('role_member')}</option>
            </Select>
            <Input label={t('gm_phone')} dir="ltr" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
            <Input label={t('login_pin')} hint={t('v2_password')} type="password" autoComplete="new-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
            {err && <p role="alert" className="ferr">{err}</p>}
          </form>
        )}
      </Modal>
      <Modal open={!!reset} onClose={() => setReset(null)} title={`${t('v2_reset_pw')} · ${reset?.u.username ?? ''}`}
        footer={<><Button kind="quiet" onClick={() => setReset(null)}>{t('v2_cancel')}</Button><Button type="submit" form="reset-form" loading={crud.update.isPending}>{t('v2_save')}</Button></>}>
        {reset && (
          <form id="reset-form" onSubmit={doReset} noValidate className="space-y-4">
            <Input label={t('set_newpin')} hint={t('v2_password')} type="password" autoComplete="new-password" value={reset.pw} onChange={(e) => setReset({ ...reset, pw: e.target.value })} />
            {err && <p role="alert" className="ferr">{err}</p>}
          </form>
        )}
      </Modal>
    </Section>
  );
}
