/* UI kit: every component has real states (hover, focus-visible, active,
   disabled, loading, empty, error) — see index.css for the visual tokens. */
import {
  createContext, useCallback, useContext, useEffect, useId, useRef, useState,
  type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes,
} from 'react';
import { Icon, type IconName } from './icons';
import { useI18n } from '../i18n';
import { ApiError } from '../lib/pb';

/* ---------- Button ---------- */
type BtnKind = 'primary' | 'ghost' | 'quiet' | 'danger' | 'wa';
export function Button({ kind = 'primary', size, block, loading, icon, children, className = '', disabled, ...rest }:
  ButtonHTMLAttributes<HTMLButtonElement> & { kind?: BtnKind; size?: 'sm'; block?: boolean; loading?: boolean; icon?: IconName }) {
  return (
    <button {...rest} disabled={disabled || loading} aria-busy={loading || undefined}
      className={`btn btn-${kind} ${size === 'sm' ? 'btn-sm' : ''} ${block ? 'btn-block' : ''} ${className}`}>
      {loading ? <span className="spinner" aria-hidden="true" /> : icon ? <Icon name={icon} size={18} /> : null}
      {children}
    </button>
  );
}

/* ---------- form fields (label + error wired for screen readers) ---------- */
function useFieldIds(error?: string, hint?: string) {
  const id = useId();
  return { id, errId: error ? id + '-err' : undefined, hintId: hint ? id + '-hint' : undefined };
}
interface FieldBits { label: ReactNode; error?: string; hint?: string; className?: string }
function Wrap({ label, error, hint, className = '', id, errId, hintId, children }: FieldBits & { id: string; errId?: string; hintId?: string; children: ReactNode }) {
  return (
    <div className={`field ${className}`}>
      <label className="lbl" htmlFor={id}>{label}</label>
      {children}
      {hint && <div className="hint" id={hintId}>{hint}</div>}
      {error && <div className="ferr" id={errId} role="alert">{error}</div>}
    </div>
  );
}
export function Input({ label, error, hint, className, ...rest }: FieldBits & InputHTMLAttributes<HTMLInputElement>) {
  const { id, errId, hintId } = useFieldIds(error, hint);
  return (
    <Wrap {...{ label, error, hint, className, id, errId, hintId }}>
      <input id={id} className="input" aria-invalid={error ? true : undefined}
        aria-describedby={[errId, hintId].filter(Boolean).join(' ') || undefined} {...rest} />
    </Wrap>
  );
}
export function Select({ label, error, hint, className, children, ...rest }: FieldBits & SelectHTMLAttributes<HTMLSelectElement>) {
  const { id, errId, hintId } = useFieldIds(error, hint);
  return (
    <Wrap {...{ label, error, hint, className, id, errId, hintId }}>
      <select id={id} className="input" aria-invalid={error ? true : undefined}
        aria-describedby={[errId, hintId].filter(Boolean).join(' ') || undefined} {...rest}>{children}</select>
    </Wrap>
  );
}
export function Textarea({ label, error, hint, className, ...rest }: FieldBits & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const { id, errId, hintId } = useFieldIds(error, hint);
  return (
    <Wrap {...{ label, error, hint, className, id, errId, hintId }}>
      <textarea id={id} className="input" aria-invalid={error ? true : undefined}
        aria-describedby={[errId, hintId].filter(Boolean).join(' ') || undefined} {...rest} />
    </Wrap>
  );
}

/** segmented single choice (grade A/B/C, channel, payment) */
export function Segmented<V extends string>({ label, value, options, onChange }:
  { label: string; value: V; options: { value: V; label: ReactNode }[]; onChange: (v: V) => void }) {
  return (
    <div className="field" role="group" aria-label={label}>
      <span className="lbl">{label}</span>
      <div className="seg">
        {options.map((o) => (
          <button type="button" key={o.value} aria-pressed={value === o.value} onClick={() => onChange(o.value)}>{o.label}</button>
        ))}
      </div>
    </div>
  );
}

/* ---------- page structure ---------- */
export function PageHeader({ title, sub, actions }: { title: ReactNode; sub?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-[28px] leading-tight sm:text-[32px]">{title}</h1>
        {sub && <p className="mt-1 text-[15px] text-muted">{sub}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}
export function Section({ title, actions, children, className = '' }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`card ${className}`}>
      {(title || actions) && (
        <div className="mb-3 flex items-center justify-between gap-3">
          {title && <h2 className="text-lg font-semibold tracking-normal">{title}</h2>}
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}
export function Stat({ label, value, unit, tone }: { label: ReactNode; value: ReactNode; unit?: ReactNode; tone?: 'warn' }) {
  return (
    <div className="card">
      <div className="text-sm text-muted">{label}</div>
      <div className={`num mt-1.5 text-[28px] font-bold tracking-tight sm:text-[32px] ${tone === 'warn' ? 'text-saffron-text' : ''}`}>
        {value}{unit && <span className="ms-1 text-sm font-medium text-muted">{unit}</span>}
      </div>
    </div>
  );
}

/* ---------- async states ---------- */
export function Loading({ rows = 3 }: { rows?: number }) {
  const { t } = useI18n();
  return (
    <div role="status" aria-live="polite" className="space-y-3">
      <span className="sr-only">{t('v2_loading')}</span>
      {Array.from({ length: rows }, (_, i) => <div key={i} className="skeleton h-14" />)}
    </div>
  );
}
export function Empty({ title, children, icon = 'docs' }: { title: ReactNode; children?: ReactNode; icon?: IconName }) {
  return (
    <div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
      <span className="grid h-12 w-12 place-items-center rounded-full bg-sage text-green"><Icon name={icon} /></span>
      <p className="font-semibold">{title}</p>
      {children && <div className="max-w-[44ch] text-[15px] text-muted">{children}</div>}
    </div>
  );
}
export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const { t } = useI18n();
  return (
    <div role="alert" className="flex flex-col items-center gap-3 px-4 py-10 text-center">
      <span className="grid h-12 w-12 place-items-center rounded-full bg-danger-soft text-danger"><Icon name="alert" /></span>
      <p className="font-semibold">{errorText(error, t)}</p>
      {onRetry && <Button kind="ghost" size="sm" icon="sync" onClick={onRetry}>{t('v2_retry')}</Button>}
    </div>
  );
}
/** human message for an API error */
export function errorText(e: unknown, t: (k: string) => string): string {
  if (e instanceof ApiError) {
    if (e.code === 'NETWORK') return t('v2_err_network');
    if (e.code === 'TENANT_DISABLED') return t('v2_err_disabled');
    if (e.code === 'FORBIDDEN' || e.code === 'TENANT_ISOLATION') return t('no_perm');
    if (e.code === 'NOT_FOUND') return t('v2_err_notfound');
    if (e.code === 'STOCK_INSUFFICIENT') return t('v2_err_stock') + ' — ' + e.message;
    if (e.fields) return t('v2_err_check') + ' (' + Object.keys(e.fields).join(', ') + ')';
    return t('err') + (e.message ? ' — ' + e.message : '');
  }
  return t('err');
}

/** render the three states of a query, then the data */
export function Async<T>({ q, empty, children, rows }: {
  q: { data: T | undefined; isPending: boolean; error: unknown; refetch: () => unknown };
  empty?: (d: T) => ReactNode | false; rows?: number; children: (d: T) => ReactNode;
}) {
  if (q.isPending) return <Loading rows={rows} />;
  if (q.error || q.data === undefined) return <ErrorState error={q.error} onRetry={() => { void q.refetch(); }} />;
  const e = empty?.(q.data);
  if (e) return <>{e}</>;
  return <>{children(q.data)}</>;
}

/* ---------- toasts ---------- */
interface ToastMsg { id: number; text: string; kind: 'ok' | 'err' }
const ToastCtx = createContext<(text: string, kind?: 'ok' | 'err') => void>(() => {});
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastMsg[]>([]);
  const show = useCallback((text: string, kind: 'ok' | 'err' = 'ok') => {
    const id = Date.now() + Math.random();
    setItems((a) => [...a.slice(-2), { id, text, kind }]);
    setTimeout(() => setItems((a) => a.filter((x) => x.id !== id)), kind === 'err' ? 6000 : 3500);
  }, []);
  return (
    <ToastCtx.Provider value={show}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-24 z-50 flex flex-col items-center gap-2 px-4 lg:bottom-8" aria-live="polite">
        {items.map((m) => (
          <div key={m.id} role={m.kind === 'err' ? 'alert' : 'status'}
            className={`pointer-events-auto flex max-w-md items-center gap-3 rounded-2xl px-4 py-3 text-[15px] text-white shadow-lg ${m.kind === 'err' ? 'bg-danger' : 'bg-ink'}`}>
            <span className={`grid h-6 w-6 flex-none place-items-center rounded-full ${m.kind === 'err' ? 'bg-white/20' : 'bg-saffron'}`}>
              <Icon name={m.kind === 'err' ? 'alert' : 'check'} size={14} strokeWidth={3} />
            </span>
            {m.text}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);

/* ---------- modal (native <dialog>: focus trap + Escape for free) ---------- */
export function Modal({ open, onClose, title, children, footer, wide }: {
  open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode; wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const { t } = useI18n();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} onClose={onClose} onCancel={(e) => { e.preventDefault(); onClose(); }}
      className={`m-auto w-[calc(100%-24px)] rounded-[24px] bg-white p-0 text-ink shadow-2xl backdrop:bg-ink/40 backdrop:backdrop-blur-sm ${wide ? 'max-w-3xl' : 'max-w-lg'}`}>
      {open && (
        <div className="flex max-h-[85vh] flex-col">
          <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
            <h2 className="text-lg font-semibold">{title}</h2>
            <button type="button" className="btn btn-quiet btn-sm !min-h-10 !px-2.5" onClick={onClose} aria-label={t('v2_close')}><Icon name="close" /></button>
          </div>
          <div className="overflow-y-auto px-5 py-4">{children}</div>
          {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-line px-5 py-3">{footer}</div>}
        </div>
      )}
    </dialog>
  );
}

/** a confirm step before destructive actions */
export function useConfirm() {
  const [state, setState] = useState<{ text: string; resolve: (ok: boolean) => void } | null>(null);
  const { t } = useI18n();
  const ask = (text: string) => new Promise<boolean>((resolve) => setState({ text, resolve }));
  const close = (ok: boolean) => { state?.resolve(ok); setState(null); };
  const node = (
    <Modal open={!!state} onClose={() => close(false)} title={t('v2_confirm_t')}
      footer={<><Button kind="quiet" onClick={() => close(false)}>{t('v2_cancel')}</Button><Button kind="danger" onClick={() => close(true)}>{t('v2_confirm_go')}</Button></>}>
      <p>{state?.text}</p>
    </Modal>
  );
  return { ask, node };
}

export function Chip({ tone, children }: { tone?: 'warn' | 'danger' | 'muted'; children: ReactNode }) {
  return <span className={`chip ${tone ? 'chip-' + tone : ''}`}>{children}</span>;
}

/** a small tab bar driven by state (for module sub-sections) */
export function Tabs<V extends string>({ value, options, onChange, label }: { value: V; options: { value: V; label: ReactNode }[]; onChange: (v: V) => void; label: string }) {
  return (
    <div className="tabs mb-5" role="tablist" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" role="tab" aria-selected={value === o.value} onClick={() => onChange(o.value)}>{o.label}</button>
      ))}
    </div>
  );
}
