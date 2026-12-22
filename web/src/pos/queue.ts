/* Offline-first POS (field fairs, flaky networks).
   Every sale is written to a local queue FIRST, with its idempotency_key,
   then sent. The server answers a replayed key with the original sale,
   so a sale sent twice (timeout, double tap, reconnect) is booked once.
   A phone can be shared: each sale keeps its seller and is only ever sent
   with that seller's session. The server books it under the signed-in account.
   After the server accepts a sale we call sync-ack, which sets synced=true. */
import { useEffect, useSyncExternalStore } from 'react';
import { daira, pb, ApiError } from '../lib/pb';
import type { SaleRec } from '../lib/types';

export interface QueuedSale {
  key: string;
  tenant: string;
  /** account that made the sale; missing on sales queued before this field existed */
  user?: string;
  seller?: string;
  body: { idempotencyKey: string; items: { lotId: string; qty: number }[]; channel: string; payment: string; note?: string };
  created: string;
  total: number;
  lines: { label: string; qty: number; unit: string }[];
  error?: { code: string; message: string };
}

const KEY = 'daira_pos_queue_v2';
const listeners = new Set<() => void>();
let snapshot: QueuedSale[] = read();

function read(): QueuedSale[] {
  try { return JSON.parse(localStorage.getItem(KEY) || '[]') as QueuedSale[]; } catch { return []; }
}
function write(q: QueuedSale[]) {
  snapshot = q;
  try { localStorage.setItem(KEY, JSON.stringify(q)); } catch { /* storage full: keep in memory */ }
  listeners.forEach((l) => l());
}
function subscribe(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; }
// another tab changed the queue
if (typeof window !== 'undefined') window.addEventListener('storage', (e) => { if (e.key === KEY) { snapshot = read(); listeners.forEach((l) => l()); } });

export const queueSnapshot = () => snapshot;
export function useQueue() { return useSyncExternalStore(subscribe, queueSnapshot); }
/** sales of this account still waiting to be sent */
export function usePendingSales(user?: string) { return useQueue().filter((s) => !s.error && !!user && s.user === user).length; }

export function enqueueSale(s: QueuedSale) { write([...snapshot, s]); }
export function dropQueued(key: string) { write(snapshot.filter((s) => s.key !== key)); }

let flushing: Promise<{ sent: number; failed: number }> | null = null;
/** send what the signed-in account has queued, oldest first; stops at the first network failure */
export function flushQueue(onSent?: (sale: SaleRec, duplicate: boolean) => void): Promise<{ sent: number; failed: number }> {
  if (flushing) return flushing;
  flushing = (async () => {
    let sent = 0, failed = 0;
    for (const q of [...snapshot]) {
      // checked before every send: the account can change while the loop runs
      if (q.error || !q.user || q.user !== pb.authStore.record?.id) continue;
      try {
        const { data, meta } = await daira<SaleRec>('sales', { method: 'POST', body: q.body });
        try { await daira('sales/' + data.id + '/sync-ack', { method: 'POST', body: {} }); } catch { /* the sale is booked; the flag can wait */ }
        dropQueued(q.key);
        sent++;
        onSent?.(data, !!meta.duplicate);
      } catch (e) {
        const err = e instanceof ApiError ? e : new ApiError(0, 'ERROR', String(e));
        if (err.code === 'NETWORK' || err.status >= 500 || err.status === 429 || err.status === 401) break; // retry later
        // a real refusal (stock gone, lot unknown…): keep it visible, never retry blindly
        write(snapshot.map((x) => (x.key === q.key ? { ...x, error: { code: err.code, message: err.message } } : x)));
        failed++;
      }
    }
    return { sent, failed };
  })().finally(() => { flushing = null; });
  return flushing;
}

export function useOnline() {
  return useSyncExternalStore(
    (l) => { window.addEventListener('online', l); window.addEventListener('offline', l); return () => { window.removeEventListener('online', l); window.removeEventListener('offline', l); }; },
    () => navigator.onLine,
  );
}

/** keep the queue draining: on reconnect, on start, and every 30 s while something waits */
export function useAutoFlush(user?: string, onSent?: (sale: SaleRec, duplicate: boolean) => void, onDone?: (r: { sent: number; failed: number }) => void) {
  const online = useOnline();
  const pending = usePendingSales(user);
  useEffect(() => {
    if (!online || pending === 0) return;
    const run = () => { void flushQueue(onSent).then((r) => { if (r.sent || r.failed) onDone?.(r); }); };
    run();
    const h = setInterval(run, 30000);
    return () => clearInterval(h);
  }, [online, pending, user, onSent, onDone]);
}

/** quantities already sold on this phone (by anyone) but not yet on the server, per lot */
export function pendingQtyByLot(tenant: string): Record<string, number> {
  const m: Record<string, number> = {};
  for (const q of snapshot) {
    if (q.tenant !== tenant || q.error) continue;
    for (const it of q.body.items) m[it.lotId] = (m[it.lotId] || 0) + it.qty;
  }
  return m;
}
