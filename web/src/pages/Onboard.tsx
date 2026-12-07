/* Moderated onboarding (v1 wizard, same fields and validations):
   request → stored as `pending` on the server → WhatsApp to the platform owner →
   owner approves in the console → credentials issued. NO self-service tenant creation. */
import { useState } from 'react';
import { Link } from 'react-router';
import { useI18n, LANGS, type Lang } from '../i18n';
import { pb, toApiError } from '../lib/pb';
import { BRAND_COLORS, BRAND_EMOJIS, OWNER_WA, SECTORS, isCIN, isEmail, isPhoneMA, normPhone, pbDate } from '../lib/domain';
import { Button, Input, Select, errorText } from '../ui/kit';
import { Icon, Logo } from '../ui/icons';
import { LangSwitch } from '../ui/LangSwitch';

interface Data {
  name: string; sector: string; category: string; purpose: string; region: string; province: string; phone: string;
  denom_cert_date: string; share_value: string; capital_liberated: string;
  adminName: string; cin: string; adminPhone: string; email: string;
  primaryColor: string; logoEmoji: string; locale: Lang;
}
const BLANK: Data = {
  name: '', sector: '', category: '', purpose: '', region: '', province: '', phone: '', denom_cert_date: '', share_value: '100', capital_liberated: '',
  adminName: '', cin: '', adminPhone: '', email: '', primaryColor: BRAND_COLORS[0], logoEmoji: BRAND_EMOJIS[0], locale: 'fr',
};

export default function Onboard() {
  const { t, lang, setLang } = useI18n();
  const [step, setStep] = useState(1);
  const [d, setD] = useState<Data>({ ...BLANK, locale: lang });
  const [errs, setErrs] = useState<Partial<Record<keyof Data, string>>>({});
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<(Data & { id: string }) | null>(null);
  const [serverErr, setServerErr] = useState('');
  const set = <K extends keyof Data>(k: K) => (e: { target: { value: string } }) => setD((x) => ({ ...x, [k]: e.target.value }));

  // v1 obValidate()
  const validate = (s: number) => {
    const e: Partial<Record<keyof Data, string>> = {};
    if (s === 1) {
      if (!d.name.trim()) e.name = t('v_required');
      if (!d.sector) e.sector = t('v_required');
      if (!d.category) e.category = t('v_required');
      if (!d.region.trim()) e.region = t('v_required');
      if (d.phone.trim() && !isPhoneMA(d.phone)) e.phone = t('v_phone');
    }
    if (s === 2) {
      if (!d.adminName.trim()) e.adminName = t('v_required');
      if (!d.cin.trim()) e.cin = t('v_required'); else if (!isCIN(d.cin)) e.cin = t('v_cin');
      if (!isPhoneMA(d.adminPhone)) e.adminPhone = t('v_phone');
      if (!isEmail(d.email)) e.email = t('v_email');
    }
    setErrs(e);
    return Object.keys(e).length === 0;
  };
  const next = () => { if (validate(step)) setStep(step + 1); };

  const finish = async () => {
    setServerErr('');
    setBusy(true);
    try {
      const rec = await pb.collection('access_requests').create({
        name: d.name.trim(), region: d.region.trim(), province: d.province.trim(), sector: d.sector, category: d.category,
        purpose: d.purpose.trim(), phone: normPhone(d.phone) || normPhone(d.adminPhone), email: d.email.trim(),
        cin: d.cin.trim().toUpperCase(), share_value: Number(d.share_value) || 0, capital_liberated: Number(d.capital_liberated) || 0,
        denom_cert_date: d.denom_cert_date ? pbDate(d.denom_cert_date) : '', adminName: d.adminName.trim(), adminPhone: normPhone(d.adminPhone),
        primaryColor: d.primaryColor, logoEmoji: d.logoEmoji, locale: d.locale,
      });
      setSent({ ...d, id: rec.id });
      setLang(d.locale);
      setStep(4);
    } catch (e) {
      const err = toApiError(e);
      setServerErr(err.status === 429 ? t('v2_err_rate') : err.fields && 'email' in err.fields ? t('v2_email_used') : errorText(err, t));
    } finally { setBusy(false); }
  };

  const waText = (r: Data & { id: string }) => [
    '🌿 Daira — Demande d’accès / طلب ولوج',
    '🏢 ' + r.name,
    '📍 ' + r.region + (r.province ? ' · ' + r.province : '') + ' · ' + r.sector + (r.category ? ' · صنف ' + r.category : ''),
    '📞 ' + (r.phone || r.adminPhone),
    '👤 ' + r.adminName + ' (' + r.adminPhone + ')',
    '',
    'المرجو منحي حق الوصول إلى فضائي — Merci de m’ouvrir mon espace.',
    '',
    '🔑 Réf: ' + r.id,
  ].join('\n');

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-4 py-4 sm:px-6">
        <Link to="/" className="flex items-center no-underline"><Logo /></Link>
        <LangSwitch />
      </header>
      <main className="flex flex-1 justify-center px-4 pb-16 pt-4">
        <div className="card w-full max-w-[560px] !p-7">
          {step < 4 && (
            <>
              <h1 className="text-[28px]">{t('ob_t')}</h1>
              <p className="mt-2 rounded-xl border-s-[3px] border-saffron bg-paper px-4 py-3 text-[14px]">{t('v2_ob_no_odco')}</p>
              <ol className="mt-5 flex gap-2" aria-label={t('ob_t')}>
                {[1, 2, 3].map((i) => (
                  <li key={i} aria-current={i === step ? 'step' : undefined} className="flex flex-1 items-center gap-2 text-[13px] font-semibold">
                    <span className={`num grid h-7 w-7 flex-none place-items-center rounded-full ${i < step ? 'bg-green text-white' : i === step ? 'bg-ink text-white' : 'bg-sage text-muted'}`}>
                      {i < step ? <Icon name="check" size={14} strokeWidth={3} /> : i}
                    </span>
                    <span className={i === step ? '' : 'text-muted'}>{t('ob_st' + i)}</span>
                  </li>
                ))}
              </ol>
            </>
          )}

          <div className="mt-6 space-y-4">
            {step === 1 && (
              <>
                <Input label={t('ob_name')} value={d.name} onChange={set('name')} placeholder="Coopérative …" error={errs.name} required />
                <Select label={t('ob_sector')} value={d.sector} onChange={set('sector')} error={errs.sector} required>
                  <option value="">—</option>
                  {SECTORS.map(([fr, ar]) => <option key={fr} value={fr}>{fr} / {ar}</option>)}
                </Select>
                <Select label={t('ob_category')} value={d.category} onChange={set('category')} error={errs.category} required>
                  <option value="">—</option>
                  <option value="1">{t('ob_cat1')}</option><option value="2">{t('ob_cat2')}</option><option value="3">{t('ob_cat3')}</option>
                </Select>
                <Input label={t('ob_purpose')} value={d.purpose} onChange={set('purpose')} />
                <div className="grid gap-4 sm:grid-cols-2">
                  <Input label={t('ob_region')} value={d.region} onChange={set('region')} placeholder="Souss-Massa" error={errs.region} required />
                  <Input label={t('ob_province')} value={d.province} onChange={set('province')} />
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Input label={t('ob_phone')} type="tel" inputMode="tel" value={d.phone} onChange={set('phone')} placeholder="05…" error={errs.phone} />
                  <Input label={t('ob_denom_date')} type="date" value={d.denom_cert_date} onChange={set('denom_cert_date')} />
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Input label={t('ob_share_value')} type="number" min={0} step={1} inputMode="numeric" value={d.share_value} onChange={set('share_value')} />
                  <Input label={t('ob_capital_lib')} type="number" min={0} step={1} inputMode="numeric" value={d.capital_liberated} onChange={set('capital_liberated')} />
                </div>
              </>
            )}
            {step === 2 && (
              <>
                <Input label={t('ob_president')} value={d.adminName} onChange={set('adminName')} error={errs.adminName} required autoComplete="name" />
                <div className="grid gap-4 sm:grid-cols-2">
                  <Input label={t('ob_cin')} value={d.cin} onChange={set('cin')} error={errs.cin} required autoCapitalize="characters" placeholder="AB123456" />
                  <Input label={t('ob_admin_phone')} type="tel" inputMode="tel" value={d.adminPhone} onChange={set('adminPhone')} placeholder="06…" error={errs.adminPhone} required autoComplete="tel" />
                </div>
                <Input label={t('ob_email')} type="email" value={d.email} onChange={set('email')} error={errs.email} required autoComplete="email" hint={t('v2_ob_email_hint')} />
              </>
            )}
            {step === 3 && (
              <>
                <fieldset>
                  <legend className="mb-2 text-sm font-semibold">{t('ob_color')}</legend>
                  <div className="flex flex-wrap gap-2.5">
                    {BRAND_COLORS.map((c) => (
                      <button key={c} type="button" aria-label={c} aria-pressed={d.primaryColor === c} onClick={() => setD((x) => ({ ...x, primaryColor: c }))}
                        className={`h-11 w-11 rounded-full transition-transform active:scale-95 ${d.primaryColor === c ? 'ring-[3px] ring-ink ring-offset-2' : ''}`} style={{ background: c }} />
                    ))}
                  </div>
                </fieldset>
                <fieldset>
                  <legend className="mb-2 text-sm font-semibold">{t('ob_emoji')}</legend>
                  <div className="flex flex-wrap gap-2.5">
                    {BRAND_EMOJIS.map((em) => (
                      <button key={em} type="button" aria-pressed={d.logoEmoji === em} onClick={() => setD((x) => ({ ...x, logoEmoji: em }))}
                        className={`grid h-11 w-11 place-items-center rounded-full bg-sage text-xl ${d.logoEmoji === em ? 'ring-[3px] ring-ink ring-offset-2' : ''}`}>{em}</button>
                    ))}
                  </div>
                </fieldset>
                <Select label={t('set_lang')} value={d.locale} onChange={(e) => setD((x) => ({ ...x, locale: e.target.value as Lang }))}>
                  {LANGS.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
                </Select>
                {serverErr && <p role="alert" className="rounded-xl bg-danger-soft px-4 py-3 text-[14px] text-danger">{serverErr}</p>}
              </>
            )}
            {step === 4 && sent && (
              <div className="text-center">
                <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-sage text-green"><Icon name="check" size={28} strokeWidth={2.4} /></span>
                <h1 className="mt-4 text-[26px]">{t('ob_req_t')}</h1>
                <p className="mt-2 text-muted">{t('ob_req_d')}</p>
                <p className="mt-2 text-[15px]">{t('v2_ob_sent_server')}</p>
                <div className="card mt-5 !bg-paper text-start !shadow-none">
                  <b>{sent.logoEmoji} {sent.name}</b>
                  <div className="text-[14px] text-muted">{sent.region} · {sent.sector} · <span className="ltr">{sent.phone || sent.adminPhone}</span></div>
                </div>
                <a className="btn btn-wa mt-5 w-full" target="_blank" rel="noopener noreferrer" href={`https://wa.me/${OWNER_WA}?text=${encodeURIComponent(waText(sent))}`}>
                  <Icon name="wa" size={18} />{t('ob_wa_btn')}
                </a>
                <p className="mt-4 text-[14px] text-muted">{t('v2_ob_no_odco')}</p>
                <Link to="/" className="btn btn-quiet mt-3">{t('nav_home')}</Link>
              </div>
            )}
          </div>

          {step < 4 && (
            <div className="mt-7 flex gap-3">
              {step > 1 && <Button kind="ghost" className="flex-1" onClick={() => setStep(step - 1)} disabled={busy}>{t('ob_back')}</Button>}
              {step < 3 && <Button className="flex-[2]" onClick={next}>{t('ob_next')}</Button>}
              {step === 3 && <Button className="flex-[2]" onClick={finish} loading={busy}>{t('ob_finish')}</Button>}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
