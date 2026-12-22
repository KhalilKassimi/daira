/* Signed-in shell: rail on desktop, frosted top bar + tab bar on phones. */
import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { AnimatePresence, motion } from 'motion/react';
import { useSession } from '../auth/session';
import { useI18n } from '../i18n';
import { Icon, Mark } from '../ui/icons';
import { LangSwitch } from '../ui/LangSwitch';
import { useToast } from '../ui/kit';
import { NAV, PLATFORM_NAV, TABBAR } from './nav';
import { useOnline, usePendingSales } from '../pos/queue';

export function Shell() {
  const { user, tenant, isPlatform, canSee, logout } = useSession();
  const { t, pick } = useI18n();
  const nav = useNavigate();
  const loc = useLocation();
  const [more, setMore] = useState(false);
  const online = useOnline();
  const pending = usePendingSales(user?.id);
  const toast = useToast();
  const links = isPlatform ? PLATFORM_NAV : NAV.filter((n) => !n.perm || canSee(n.perm));

  useEffect(() => { setMore(false); window.scrollTo(0, 0); }, [loc.pathname]);
  // cooperative branding colour drives the primary button (v1 applyBranding)
  useEffect(() => {
    const c = tenant?.branding?.primary;
    document.documentElement.style.setProperty('--brand', c && /^#[0-9a-f]{6}$/i.test(c) ? c : '#14532D');
  }, [tenant]);

  const doLogout = () => { if (pending) toast(t('v2_logout_pending', { n: pending })); logout(); nav('/', { replace: true }); };
  const name = tenant ? pick(tenant.name, tenant.name_ar) : 'Daira';
  const tabs = links.filter((l) => TABBAR.includes(l.to));

  const railLink = (l: (typeof NAV)[number]) => (
    <NavLink key={l.to} to={l.to}
      className={({ isActive }) => `flex min-h-11 items-center gap-3 rounded-xl px-3 text-[15px] font-medium no-underline transition-colors ${isActive ? 'bg-green text-white' : 'text-muted hover:bg-sage hover:text-ink'}`}>
      <Icon name={l.icon} size={18} />{t(l.label)}
    </NavLink>
  );

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[248px_1fr]">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:start-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-white focus:px-4 focus:py-2">{t('v2_skip')}</a>

      {/* desktop rail */}
      <aside className="sticky top-0 hidden h-dvh flex-col gap-0.5 overflow-y-auto border-e border-line bg-paper px-3 py-5 lg:flex" aria-label={t('v2_menu')}>
        <div className="mb-4 flex items-center gap-2.5 px-2.5">
          <Mark /><span className="truncate text-[17px] font-bold tracking-tight">{name}</span>
        </div>
        <nav className="flex flex-col gap-0.5">{links.map(railLink)}</nav>
        <div className="mt-auto border-t border-line pt-4">
          <div className="px-3 text-sm"><div className="truncate font-semibold">{user?.name}</div><div className="text-muted">{t('role_' + user?.role)}</div></div>
          <div className="mt-3 px-2"><LangSwitch /></div>
          <button type="button" onClick={doLogout} className="mt-2 flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-[15px] font-medium text-muted hover:bg-sage hover:text-ink">
            <Icon name="logout" size={18} />{t('set_logout')}
          </button>
        </div>
      </aside>

      <div className="min-w-0">
        {/* phone top bar (frosted) */}
        <header className="frost sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-ink/5 px-4 lg:hidden">
          <Mark size={24} /><span className="truncate font-bold tracking-tight">{name}</span>
          <span className="ms-auto"><NetDot online={online} /></span>
        </header>

        {(!online || pending > 0) && <SyncBanner online={online} pending={pending} />}
        {tenant?.is_demo && (
          <div className="border-b border-saffron/30 bg-saffron-soft px-4 py-2 text-center text-[13px] font-medium text-saffron-text">{t('v2_demo_banner')}</div>
        )}

        <main id="main" className="mx-auto max-w-6xl px-4 pb-28 pt-6 sm:px-6 lg:px-10 lg:pb-16 lg:pt-10">
          <Outlet />
          <footer className="mt-16 border-t border-line pt-6 text-[13px] text-muted">{t('made_in')} · {t('law')}</footer>
        </main>
      </div>

      {/* phone tab bar */}
      <nav aria-label={t('v2_menu')} className="frost fixed inset-x-0 bottom-0 z-30 grid border-t border-line pb-[env(safe-area-inset-bottom)] lg:hidden"
        style={{ gridTemplateColumns: `repeat(${tabs.length + 1}, 1fr)` }}>
        {tabs.map((l) => (
          <NavLink key={l.to} to={l.to} className={({ isActive }) => `flex min-h-16 flex-col items-center justify-center gap-1 text-[11px] font-semibold no-underline ${isActive ? 'text-green' : 'text-muted'}`}>
            <Icon name={l.icon} size={22} /><span className="max-w-full truncate px-1">{t(l.label)}</span>
          </NavLink>
        ))}
        <button type="button" onClick={() => setMore(true)} aria-expanded={more} className="flex min-h-16 flex-col items-center justify-center gap-1 text-[11px] font-semibold text-muted">
          <Icon name="menu" size={22} />{t('v2_more')}
        </button>
      </nav>

      {/* phone "more" sheet */}
      <AnimatePresence>
        {more && (
          <>
            <motion.div className="fixed inset-0 z-40 bg-ink/30 lg:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setMore(false)} />
            <motion.div role="dialog" aria-modal="true" aria-label={t('v2_menu')}
              className="fixed inset-x-0 bottom-0 z-50 max-h-[85dvh] overflow-y-auto rounded-t-[28px] bg-paper px-4 pb-[calc(env(safe-area-inset-bottom)+16px)] pt-3 shadow-2xl lg:hidden"
              initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={{ type: 'spring', stiffness: 420, damping: 38 }}>
              <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-line" />
              <div className="mb-3 flex items-center justify-between px-1">
                <div className="text-sm"><b>{user?.name}</b> · <span className="text-muted">{t('role_' + user?.role)}</span></div>
                <button type="button" className="btn btn-quiet btn-sm !px-2.5" onClick={() => setMore(false)} aria-label={t('v2_close')}><Icon name="close" /></button>
              </div>
              <nav className="grid grid-cols-2 gap-2">
                {links.map((l) => (
                  <NavLink key={l.to} to={l.to} className={({ isActive }) => `card card-tap flex min-h-14 items-center gap-3 !p-3 text-[15px] font-medium no-underline ${isActive ? '!bg-green text-white' : ''}`}>
                    <Icon name={l.icon} size={20} />{t(l.label)}
                  </NavLink>
                ))}
              </nav>
              <div className="mt-4 flex items-center justify-between gap-3">
                <LangSwitch />
                <button type="button" onClick={doLogout} className="btn btn-quiet btn-sm"><Icon name="logout" size={18} />{t('set_logout')}</button>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}

function NetDot({ online }: { online: boolean }) {
  const { t } = useI18n();
  return (
    <span className={`chip ${online ? '' : 'chip-warn'}`} role="status">
      <span className={`h-2 w-2 rounded-full ${online ? 'bg-green' : 'bg-saffron'}`} aria-hidden="true" />
      {online ? t('v2_online') : t('v2_offline')}
    </span>
  );
}

function SyncBanner({ online, pending }: { online: boolean; pending: number }) {
  const { t } = useI18n();
  return (
    <div role="status" className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-b border-saffron/30 bg-saffron-soft px-4 py-2 text-[13px] font-medium text-saffron-text">
      <Icon name={online ? 'sync' : 'wifi_off'} size={16} />
      {!online && <span>{t('v2_offline')}</span>}
      {pending > 0 && <span>{t('v2_pending_sync', { n: pending })}</span>}
    </div>
  );
}
