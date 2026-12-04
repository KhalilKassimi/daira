/* PWA install (v1 parity): native prompt on Android/Chrome, step-by-step help on iPhone. */
import { useEffect, useState } from 'react';
import { useI18n } from '../i18n';
import { Button, Modal, useToast } from './kit';

interface BIPEvent extends Event { prompt: () => Promise<void>; userChoice: Promise<unknown> }
let deferred: BIPEvent | null = null;
const subs = new Set<() => void>();
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e as BIPEvent; subs.forEach((f) => f()); });
  window.addEventListener('appinstalled', () => { deferred = null; subs.forEach((f) => f()); });
}
const DISMISS = 'daira_pwa_install_dismissed';

export const isStandalone = () =>
  (typeof window !== 'undefined' && window.matchMedia?.('(display-mode: standalone)').matches) || !!(navigator as { standalone?: boolean }).standalone;
const isIos = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isAndroid = () => /Android/i.test(navigator.userAgent);
const platform = () => (isIos() ? 'ios' : isAndroid() ? 'android' : 'mobile');

export function useInstall() {
  const [, force] = useState(0);
  useEffect(() => { const f = () => force((n) => n + 1); subs.add(f); return () => { subs.delete(f); }; }, []);
  const canNative = !!deferred && !isIos();
  const install = async () => {
    if (!deferred) return false;
    const ev = deferred; deferred = null;
    try { await ev.prompt(); await ev.userChoice; } catch { /* dismissed */ }
    subs.forEach((f) => f());
    return true;
  };
  return { canNative, install, standalone: isStandalone() };
}

export function InstallHelp({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useI18n();
  const { canNative, install } = useInstall();
  const p = platform();
  const k = (s: string) => `install_${p}_${s}`;
  return (
    <Modal open={open} onClose={onClose} title={t(k('t'))}
      footer={<>
        <Button kind="quiet" onClick={() => { try { localStorage.setItem(DISMISS, '1'); } catch { /* ignore */ } onClose(); }}>{t('install_dismiss')}</Button>
        {canNative ? <Button onClick={async () => { await install(); onClose(); }}>{t('install_now')}</Button> : <Button onClick={onClose}>{t('install_ok')}</Button>}
      </>}>
      <div className="flex items-center gap-3">
        <img src="/apple-touch-icon.png" alt="" width={48} height={48} className="rounded-xl" />
        <p className="text-[15px] text-muted">{t(k('sub'))}</p>
      </div>
      <ol className="mt-4 space-y-3">
        {['s1', 's2', 's3'].map((s, i) => (
          <li key={s} className="flex items-start gap-3">
            <span className="num grid h-7 w-7 flex-none place-items-center rounded-full bg-green text-sm font-bold text-white">{i + 1}</span>
            <span className="pt-0.5">{t(k(s))}</span>
          </li>
        ))}
      </ol>
    </Modal>
  );
}

/** the landing / settings card; on phones the help opens once by itself (v1 behaviour) */
export function InstallCard({ auto = true }: { auto?: boolean }) {
  const { t } = useI18n();
  const toast = useToast();
  const { canNative, install, standalone } = useInstall();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!auto || standalone) return;
    let dismissed = false;
    try { dismissed = localStorage.getItem(DISMISS) === '1'; } catch { /* ignore */ }
    if (dismissed || !(isIos() || isAndroid())) return;
    const h = setTimeout(() => setOpen(true), 1800);
    return () => clearTimeout(h);
  }, [auto, standalone]);
  const p = platform();
  const desc = standalone ? t('install_done') : p === 'ios' ? t('install_card_d_ios') : p === 'android' ? t('install_card_d_android') : t('install_card_d');
  return (
    <section className="card my-10 flex flex-wrap items-center justify-between gap-4">
      <div className="min-w-[220px] flex-1">
        <b>{t('install_card_t')}</b>
        <p className="mt-1 text-[15px] text-muted">{desc}</p>
      </div>
      {!standalone && (
        <div className="flex gap-2">
          {canNative && <Button size="sm" onClick={async () => { if (await install()) toast(t('install_done')); }}>{t('install_now')}</Button>}
          <Button size="sm" kind={canNative ? 'quiet' : 'ghost'} onClick={() => setOpen(true)}>{t('install_btn')}</Button>
        </div>
      )}
      <InstallHelp open={open} onClose={() => setOpen(false)} />
    </section>
  );
}
