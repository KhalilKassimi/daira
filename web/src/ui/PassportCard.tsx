/* Digital Product Passport card — shared by the public page (/p/…) and the
   internal Passport module. Data comes from GET /api/daira/passport/{lot}. */
import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { useI18n } from '../i18n';
import { fmtD, fmtM } from '../lib/domain';
import type { PassportData } from '../print/templates';
import { Chip } from './kit';
import { Icon } from './icons';

export function passportUrl(pp: PassportData, sig?: string) {
  return `${window.location.origin}/p/${encodeURIComponent(pp.tenant.code)}/${encodeURIComponent(pp.lot.code)}${sig ? '?sig=' + sig : ''}`;
}

export function QR({ text, size = 132 }: { text: string; size?: number }) {
  const [svg, setSvg] = useState('');
  useEffect(() => {
    let alive = true;
    QRCode.toString(text, { type: 'svg', errorCorrectionLevel: 'M', margin: 1 })
      .then((s) => { if (alive) setSvg(s); })
      .catch(() => { if (alive) setSvg(''); });
    return () => { alive = false; };
  }, [text]);
  return svg
    ? <span role="img" aria-label={text} className="block bg-white [&>svg]:h-full [&>svg]:w-full" style={{ width: size, height: size }} dangerouslySetInnerHTML={{ __html: svg }} />
    : <span className="ltr block break-all text-xs text-muted" style={{ width: size }}>{text}</span>;
}

export function PassportCard({ pp, verified, qr }: { pp: PassportData; verified?: boolean | null; qr?: string }) {
  const { t, pick } = useI18n();
  const pct = Math.max(0, Math.min(100, pp.fair_share_pct));
  return (
    <article className="card overflow-hidden !p-0">
      <header className="bg-green px-6 py-5 text-white">
        <div className="text-sm opacity-85">{t('q_coop')}</div>
        <h2 className="text-xl font-bold">{pick(pp.tenant.name, pp.tenant.name_ar)}</h2>
        <div className="text-sm opacity-85">{pick(pp.tenant.name_ar, pp.tenant.name)} · {pp.tenant.region}</div>
      </header>
      <div className="space-y-5 p-6">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h3 className="text-2xl font-bold">{pick(pp.lot.product, pp.lot.product_ar)}</h3>
            <p className="mt-1 text-[15px] text-muted"><span className="ltr">{pp.lot.code}</span> · {t('q_produced')} <span className="ltr">{fmtD(pp.lot.produced_at)}</span></p>
            {verified !== undefined && verified !== null && (
              <div className="mt-2"><Chip tone={verified ? undefined : 'danger'}><Icon name={verified ? 'check' : 'alert'} size={14} />{t(verified ? 'v2_pp_verified' : 'v2_pp_unverified')}</Chip></div>
            )}
          </div>
          {qr && <div className="flex-none rounded-xl border border-line p-1.5"><QR text={qr} size={112} /></div>}
        </div>

        <section>
          <h4 className="mb-2 font-semibold">{t('q_members')}</h4>
          <ul className="flex flex-wrap gap-2">{pp.members.map((m) => <li key={m}><Chip>{m}</Chip></li>)}</ul>
        </section>

        <section className="rounded-2xl bg-sage p-4">
          <div className="flex items-center justify-between gap-3"><span>{t('q_fair')}</span><b className="num">{fmtM(pp.member_fair_value)}</b></div>
          <div className="my-3 h-2.5 overflow-hidden rounded-full bg-white" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={t('v2_pp_fair_share')}>
            <div className="h-full rounded-full bg-saffron" style={{ width: pct + '%' }} />
          </div>
          <div className="text-sm text-muted"><span className="num">{pp.fair_share_pct}%</span> {t('q_of_sale')}</div>
        </section>

        {pp.certifications.length > 0 && (
          <section>
            <h4 className="mb-2 font-semibold">{t('q_certs')}</h4>
            <ul className="space-y-1.5">
              {pp.certifications.map((c) => (
                <li key={c.type + c.ref} className="flex items-center gap-2"><span className="text-green"><Icon name="check" size={16} /></span><b>{c.type}</b><span className="ltr text-sm text-muted">{c.ref}</span></li>
              ))}
            </ul>
          </section>
        )}
        {pp.checkpoints.length > 0 && (
          <p className="text-sm text-muted">{t('p_checkpoints')} : {pp.checkpoints.join(' → ')}</p>
        )}
      </div>
    </article>
  );
}
