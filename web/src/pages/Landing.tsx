/* Public landing — Apple-like: one hero (copy + the daïra ring), then one idea per section.
   Every figure comes from the seeded demo cooperative (GET /api/daira/demo-summary),
   labelled as demo; nothing is invented. */
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { useI18n } from '../i18n';
import { useSession } from '../auth/session';
import { daira } from '../lib/pb';
import { fmtM, fmtN } from '../lib/domain';
import { Icon, Mark } from '../ui/icons';
import { LangSwitch } from '../ui/LangSwitch';
import { Ring } from '../ui/Ring';
import { errorText, useToast } from '../ui/kit';
import { InstallCard } from '../ui/InstallCard';

interface DemoSummary {
  season: string; intake_kg: number; produced: number; in_stock: number; sales_mad: number; members: number; lot_code: string;
  ristourne_example: { member_name: string; share_pct: number; amount: number }[];
}
interface PassportPayload {
  lot: { code: string; product: string; product_ar: string };
  members: string[]; member_fair_value: number; certifications: { type: string }[];
}

export default function Landing() {
  const { t, pick } = useI18n();
  const { login, status } = useSession();
  const nav = useNavigate();
  const toast = useToast();
  const [demoBusy, setDemoBusy] = useState(false);

  const demo = useQuery({ queryKey: ['public', 'demo-summary'], queryFn: async () => (await daira<DemoSummary>('demo-summary')).data, retry: 1, staleTime: 300_000 });
  const pp = useQuery({
    queryKey: ['public', 'passport', demo.data?.lot_code],
    enabled: !!demo.data?.lot_code,
    queryFn: async () => (await daira<PassportPayload>('passport/' + encodeURIComponent(demo.data!.lot_code))).data,
    staleTime: 300_000,
  });
  const d = demo.data;
  const values = d ? [
    `${fmtN(d.intake_kg, 0)} ${t('v2_unit_kg')}`, `${fmtN(d.produced, 1)} ${t('v2_unit_fl')}`, `${fmtN(d.in_stock, 1)} ${t('v2_unit_fl')}`,
    fmtN(d.sales_mad) + ' ' + t('v2_cur'), `${d.members} ${t('v2_unit_members')}`,
  ] : null;

  // v1 demoLogin(): the public demo cooperative, credentials shown on the login page (T001 / 123456)
  const tryDemo = async () => {
    if (status === 'ready') { nav('/dash'); return; }
    setDemoBusy(true);
    try { await login('T001', '123456'); nav('/dash'); }
    catch (e) { toast(errorText(e, t), 'err'); }
    finally { setDemoBusy(false); }
  };

  return (
    <div className="min-h-dvh">
      <header className="frost sticky top-0 z-30 border-b border-ink/5">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-6 px-4 sm:px-6">
          <Link to="/" className="flex items-center gap-2.5 text-lg font-bold tracking-tight no-underline"><Mark />Daira</Link>
          <nav className="ms-auto hidden gap-6 text-[15px] text-muted md:flex">
            <a href="#features" className="no-underline hover:text-ink">{t('v2_nav_features')}</a>
            <a href="#how" className="no-underline hover:text-ink">{t('v2_nav_how')}</a>
          </nav>
          <LangSwitch className="ms-auto md:ms-0" />
          <Link to="/login" className="btn btn-ghost btn-sm hidden sm:inline-flex">{t('cta_login')}</Link>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 sm:px-6">
        {/* hero */}
        <section className="grid items-center gap-10 pb-12 pt-10 md:grid-cols-[1.05fr_.95fr] md:gap-12 md:pt-[72px]">
          <div className="hero-in">
            <p className="eyebrow mb-4">{t('tagline')}</p>
            <h1 className="text-[40px] leading-[1.04] tracking-[-.035em] sm:text-[56px] lg:text-[68px] rtl:text-[36px] rtl:leading-[1.3] rtl:sm:text-[52px]">{t('hero_title')}</h1>
            <p className="mt-5 max-w-[34ch] text-lg text-muted sm:text-xl rtl:max-w-[40ch]">{t('f1d')}</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link to="/onboard" className="btn btn-primary">{t('cta_start')}</Link>
              <button type="button" className="btn btn-ghost" onClick={tryDemo} disabled={demoBusy} aria-busy={demoBusy || undefined}>
                {demoBusy && <span className="spinner" aria-hidden="true" />}{t('cta_demo')}
              </button>
            </div>
            <p className="mt-7 flex items-center gap-2 text-sm text-muted"><Icon name="check" size={16} className="text-green" />{t('badge_trust')}</p>
          </div>
          <div className="relative aspect-square rounded-[32px] bg-white p-7 shadow-[var(--shadow-card)]">
            <span className="absolute end-5 top-5 rounded-full bg-saffron-soft px-2.5 py-1 text-xs font-semibold text-saffron-text">{t('v2_demo_label')}</span>
            <Ring values={values} season={d?.season ?? String(new Date().getFullYear())} />
          </div>
        </section>

        {/* real feature counts (v1 stats; "3 langues" per brief §7) */}
        <section className="grid grid-cols-2 gap-3 border-t border-line py-10 sm:grid-cols-4" aria-label={t('v2_nav_features')}>
          {[['15', 'st_docs'], ['7', 'st_actes'], ['6', 'st_sectors'], [t('v2_st_lang_n'), 'st_lang']].map(([n, k]) => (
            <div key={k}><div className="num text-4xl font-bold tracking-tight">{n}</div><div className="mt-1 text-[15px] text-muted">{t(k)}</div></div>
          ))}
        </section>

        <div id="features">
          {/* traceability */}
          <Feature title={t('f1t')} text={t('f1d')}>
            <div className="reveal aspect-[4/3] overflow-hidden rounded-[28px] bg-sage">
              <img src="/coop-women.jpg" alt={t('ph_coop_t')} className="h-full w-full object-cover" loading="lazy" />
            </div>
          </Feature>

          {/* passport — the real demo passport */}
          <Feature title={t('f3t')} text={t('f3d')} flip>
            <div className="reveal flex min-h-[320px] items-center justify-center rounded-[28px] bg-sage p-7">
              <div className="card w-full max-w-[360px]">
                {pp.data ? (
                  <>
                    <div className="flex items-center justify-between gap-3">
                      <b className="ltr font-mono text-[15px]">{pp.data.lot.code}</b><span className="chip">✓ {t('v2_pp_verified')}</span>
                    </div>
                    <dl className="mt-2 text-[15px]">
                      <Row k={t('v2_product')} v={pick(pp.data.lot.product, pp.data.lot.product_ar)} />
                      <Row k={t('q_members')} v={String(pp.data.members.length)} />
                      <Row k={t('v2_pp_fair_share')} v={<b className="num">{fmtM(pp.data.member_fair_value)}</b>} />
                      <Row k={t('q_certs')} v={<span className="flex flex-wrap justify-end gap-1.5">{pp.data.certifications.map((c) => <span key={c.type} className="chip chip-muted">{c.type}</span>)}</span>} />
                    </dl>
                    <Link to={'/p/' + encodeURIComponent(pp.data.lot.code)} className="btn btn-ghost btn-sm mt-3 w-full">{t('q_t')}</Link>
                  </>
                ) : <div className="skeleton h-48" aria-hidden="true" />}
              </div>
            </div>
          </Feature>

          {/* ristournes — real formula on the demo intakes */}
          <Feature title={t('f6t')} text={t('f6d')}>
            <div className="reveal flex min-h-[320px] items-center justify-center rounded-[28px] bg-sage p-7">
              <div className="card w-full max-w-[380px]">
                <div className="font-semibold">{t('v2_div_preview', { y: d?.season ?? '' })}</div>
                {d?.ristourne_example.length ? d.ristourne_example.map((a) => (
                  <div key={a.member_name} className="list-row text-[15px]">
                    <span>{a.member_name}<span className="num ms-2 text-[13px] text-muted">{fmtN(a.share_pct)} %</span></span>
                    <b className="num">{fmtM(a.amount)}</b>
                  </div>
                )) : <div className="skeleton mt-3 h-32" aria-hidden="true" />}
                <p className="mt-3 text-[13px] text-muted">{t('v2_div_note')}</p>
              </div>
            </div>
          </Feature>

          {/* the other three v1 features */}
          <section className="grid gap-4 border-t border-line py-14 md:grid-cols-3">
            {([['f2t', 'f2d', 'production'], ['f4t', 'f4d', 'pos'], ['f5t', 'f5d', 'gov']] as const).map(([a, b, ic]) => (
              <div key={a} className="card">
                <span className="grid h-11 w-11 place-items-center rounded-full bg-sage text-green"><Icon name={ic} /></span>
                <h3 className="mt-4 text-xl">{t(a)}</h3><p className="mt-1.5 text-muted">{t(b)}</p>
              </div>
            ))}
          </section>

          {/* photos (v1 gallery) */}
          <section className="border-t border-line py-14">
            <h2 className="text-[30px] leading-tight sm:text-[40px]">{t('ph_t')}</h2>
            <div className="mt-8 grid gap-4 sm:grid-cols-3">
              {([['argan-nuts.jpg', 'ph_argan_t', 'ph_argan_d'], ['coop-women.jpg', 'ph_coop_t', 'ph_coop_d'], ['olive-oil.jpg', 'ph_olive_t', 'ph_olive_d']] as const).map(([img, a, b]) => (
                <figure key={img} className="card overflow-hidden !p-0">
                  <img src={'/' + img} alt="" className="aspect-[4/3] w-full object-cover" loading="lazy" />
                  <figcaption className="p-4"><b>{t(a)}</b><div className="mt-1 text-[15px] text-muted">{t(b)}</div></figcaption>
                </figure>
              ))}
            </div>
            <p className="mt-4 text-[13px] text-muted">{t('ph_credit')}</p>
          </section>
        </div>

        {/* how it works — moderated onboarding, honest */}
        <section id="how" className="border-t border-line py-14">
          <h2 className="text-[30px] leading-tight sm:text-[40px]">{t('how_t')}</h2>
          <div className="mt-8 grid gap-4 md:grid-cols-3">
            {[['how_1t', 'how_1d'], ['how_2t', 'how_2d'], ['how_3t', 'how_3d']].map(([a, b], i) => (
              <div key={a} className="card">
                <div className="num text-sm font-bold text-saffron-text">0{i + 1}</div>
                <h3 className="mb-1.5 mt-2 text-xl">{t(a).replace(/^\d\.\s*/, '')}</h3>
                <p className="text-muted">{t(b)}</p>
              </div>
            ))}
          </div>
          <p className="mt-5 max-w-[70ch] rounded-xl border-s-[3px] border-saffron bg-white px-5 py-4 text-[15px]">{t('v2_honest')}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link to="/onboard" className="btn btn-primary">{t('request_access')}</Link>
            <Link to="/login/admin" className="btn btn-quiet">{t('admin_portal')}</Link>
          </div>
        </section>

        <InstallCard />
      </main>

      <footer className="mt-10 border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-10 text-sm text-muted sm:px-6">
          <span>{t('made_in')}</span><span>{t('badge_trust')}</span>
        </div>
      </footer>
    </div>
  );
}

function Feature({ title, text, flip, children }: { title: string; text: string; flip?: boolean; children: React.ReactNode }) {
  return (
    <section className="grid items-center gap-8 border-t border-line py-14 md:grid-cols-2 md:gap-14 md:py-[72px]">
      <div className={flip ? 'md:order-2' : ''}>
        <h2 className="text-[30px] leading-[1.08] sm:text-[44px] rtl:leading-[1.35]">{title}</h2>
        <p className="mt-3.5 max-w-[40ch] text-lg text-muted">{text}</p>
      </div>
      {children}
    </section>
  );
}
function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return <div className="flex justify-between gap-3 border-b border-line py-2.5 last:border-0"><dt className="text-muted">{k}</dt><dd className="text-end">{v}</dd></div>;
}
