/* Stock & till (v1 vStock): offline-first POS, inventory checked against the ledger, sales by channel. */
import { useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router';
import { useSession } from '../auth/session';
import { useI18n } from '../i18n';
import { useDaira, useDomainAction, useInvalidate, useList } from '../lib/data';
import { fmtD, fmtM, fmtN, round2, uid } from '../lib/domain';
import type { LotRec, ProductRec, SaleRec } from '../lib/types';
import { dropQueued, enqueueSale, flushQueue, pendingQtyByLot, useOnline, useQueue } from '../pos/queue';
import { Async, Button, Chip, Empty, Input, Modal, PageHeader, Section, Segmented, Select, Stat, Tabs, errorText, useToast } from '../ui/kit';
import { Icon } from '../ui/icons';

type Tab = 'pos' | 'inv' | 'sales';
const CHANNELS: [string, string][] = [['POS', 'ch_pos'], ['local', 'ch_local'], ['fair', 'ch_fair'], ['shop', 'ch_shop'], ['social', 'ch_social'], ['ecom', 'ch_ecom'], ['b2b', 'ch_b2b']];
const chKey = (c: string) => CHANNELS.find(([v]) => v.toLowerCase() === c.toLowerCase())?.[1] ?? (c === 'ONLINE' ? 'ch_ecom' : c === 'FAIR' ? 'ch_fair' : '');

export default function Stock() {
  const { t } = useI18n();
  const { tab = 'pos' } = useParams();
  const nav = useNavigate();
  return (
    <>
      <PageHeader title={t('s_t')} />
      <Tabs<Tab> label={t('s_t')} value={tab as Tab} onChange={(v) => nav('/stock/' + (v === 'pos' ? '' : v), { replace: true })}
        options={[{ value: 'pos', label: t('s_pos') }, { value: 'inv', label: t('s_inv') }, { value: 'sales', label: t('s_sales') }]} />
      {tab === 'inv' ? <Inventory /> : tab === 'sales' ? <Sales /> : <Pos />}
    </>
  );
}

/* ---------- till ---------- */
function Pos() {
  const { t, pick } = useI18n();
  const { tenant, user } = useSession();
  const toast = useToast();
  const online = useOnline();
  const queue = useQueue().filter((q) => q.tenant === tenant?.id);
  const invalidate = useInvalidate();
  const lots = useList<LotRec>('finished_lots', { filter: 'qty_available > 0', sort: 'produced_at' });
  const products = useList<ProductRec>('products');
  const [cart, setCart] = useState<Record<string, number>>({});
  const [channel, setChannel] = useState('POS');
  const [payment, setPayment] = useState<'CASH' | 'COD' | 'TRANSFER'>('CASH');
  const [busy, setBusy] = useState(false);
  const pending = tenant ? pendingQtyByLot(tenant.id) : {};
  const price = (l: LotRec) => products.data?.find((p) => p.id === l.product)?.sale_price ?? 0;
  const prodName = (l: LotRec) => { const p = products.data?.find((x) => x.id === l.product); return p ? pick(p.name, p.name_ar) : l.product_name; };
  const left = (l: LotRec) => round2(l.qty_available - (pending[l.id] || 0) - (cart[l.id] || 0));
  const lines = (lots.data ?? []).filter((l) => cart[l.id] > 0);
  const total = round2(lines.reduce((s, l) => s + cart[l.id] * price(l), 0));
  const add = (l: LotRec, n: number) => setCart((c) => {
    const v = round2(Math.max(0, (c[l.id] || 0) + n));
    if (n > 0 && left(l) < n - 1e-9) return c;
    const x = { ...c, [l.id]: v }; if (!v) delete x[l.id]; return x;
  });

  const sell = async () => {
    if (!tenant || !user || !lines.length) return;
    setBusy(true);
    const key = uid();
    enqueueSale({
      key, tenant: tenant.id, user: user.id, seller: user.name || user.username, created: new Date().toISOString(), total,
      body: { idempotencyKey: key, items: lines.map((l) => ({ lotId: l.id, qty: cart[l.id] })), channel, payment },
      lines: lines.map((l) => ({ label: prodName(l), qty: cart[l.id], unit: l.unit })),
    });
    setCart({});
    if (!online) { toast(t('v2_offline_saved')); setBusy(false); return; }
    const r = await flushQueue();
    void invalidate(['sales', 'finished_lots', 'inv_ledger', 'daira']);
    setBusy(false);
    if (r.failed) toast(t('v2_err_stock'), 'err');
    else if (r.sent) toast(t('s_sold') + ' · ' + fmtM(total));
    else toast(t('v2_offline_saved'));
  };
  const retry = async () => { const r = await flushQueue(); void invalidate(['sales', 'finished_lots', 'inv_ledger', 'daira']); if (r.sent) toast(t('v2_synced')); };

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
      <Section title={t('d_stock')}>
        <Async q={lots} empty={(d) => d.length === 0 && <Empty title={t('v2_no_stock')} icon="stock" />}>
          {(d) => (
            <ul className="grid gap-3 sm:grid-cols-2">
              {d.map((l) => {
                const rest = left(l);
                return (
                  <li key={l.id} className="rounded-2xl border border-line bg-white p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0"><b>{prodName(l)}</b><div className="ltr text-xs text-muted">{l.lot_code}</div></div>
                      <span className="num flex-none font-semibold">{fmtM(price(l))}</span>
                    </div>
                    <div className="mt-3 flex items-center justify-between gap-2">
                      <span className="num text-sm text-muted">{fmtN(rest)} {l.unit}</span>
                      <div className="flex items-center gap-1">
                        {cart[l.id] > 0 && <>
                          <Button size="sm" kind="quiet" aria-label={t('v2_minus') + ' ' + prodName(l) + ' ' + l.lot_code} onClick={() => add(l, -1)}>−</Button>
                          <span className="num w-8 text-center font-bold" aria-live="polite">{fmtN(cart[l.id])}</span>
                        </>}
                        <Button size="sm" kind="ghost" icon="plus" disabled={rest < 1} aria-label={t('s_add') + ' ' + prodName(l) + ' ' + l.lot_code} onClick={() => add(l, 1)} />
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Async>
      </Section>
      <div className="space-y-6">
        <Section title={t('v2_cart')}>
          {!lines.length ? <p className="py-4 text-center text-muted">{t('s_empty')}</p> : lines.map((l) => (
            <div key={l.id} className="list-row">
              <span>{prodName(l)} <span className="num text-muted">× {fmtN(cart[l.id])}</span></span>
              <span className="num font-semibold">{fmtM(cart[l.id] * price(l))}</span>
            </div>
          ))}
          <div className="mt-3 space-y-4">
            <Select label={t('s_channel')} value={channel} onChange={(e) => setChannel(e.target.value)}>
              {CHANNELS.map(([v, k]) => <option key={v} value={v}>{t(k)}</option>)}
            </Select>
            <Segmented<'CASH' | 'COD' | 'TRANSFER'> label={t('v2_payment')} value={payment} onChange={setPayment}
              options={[{ value: 'CASH', label: t('v2_pay_cash') }, { value: 'COD', label: t('v2_pay_cod') }, { value: 'TRANSFER', label: t('v2_pay_transfer') }]} />
            <div className="flex items-baseline justify-between"><span className="text-muted">{t('s_total')}</span><b className="num text-2xl">{fmtM(total)}</b></div>
            <Button block icon="pos" disabled={!lines.length} loading={busy} onClick={sell}>{t('s_sell')}</Button>
            {!online && <p className="flex items-center gap-2 text-sm text-saffron-text"><Icon name="wifi_off" size={16} />{t('s_offline')}</p>}
          </div>
        </Section>
        {queue.length > 0 && (
          <Section title={t('v2_pending_sync', { n: queue.filter((q) => !q.error).length })}
            actions={online && queue.some((q) => !q.error && q.user === user?.id) && <Button size="sm" kind="ghost" icon="sync" onClick={retry}>{t('v2_sync_now')}</Button>}>
            {queue.map((q) => (
              <div key={q.key} className="list-row">
                <div className="min-w-0">
                  <span className="num font-semibold">{fmtM(q.total)}</span> · {q.lines.map((x) => `${x.label} ×${fmtN(x.qty)}`).join(', ')}
                  <div className="text-sm text-muted ltr">{q.created.slice(0, 16).replace('T', ' ')}</div>
                  {q.user !== user?.id && <div className="text-sm text-saffron-text">{q.user ? t('v2_other_seller', { name: q.seller ?? '' }) : t('v2_unknown_seller')}</div>}
                  {q.error && <div className="text-sm text-danger" role="alert">{q.error.code === 'STOCK_INSUFFICIENT' ? t('v2_err_stock') : t('err')} — {q.error.message}</div>}
                </div>
                {(q.error && q.user === user?.id) || !q.user ? <Button size="sm" kind="danger" icon="trash" onClick={() => dropQueued(q.key)}>{t('v2_drop')}</Button> : <Chip tone="warn">{t('v2_waiting')}</Chip>}
              </div>
            ))}
          </Section>
        )}
      </div>
    </div>
  );
}

/* ---------- inventory ---------- */
interface InvRow { id: string; lot_code: string; product_name: string; unit: string; qty_available: number; ledger_qty: number; status: string }
function Inventory() {
  const { t } = useI18n();
  const { can } = useSession();
  const toast = useToast();
  const inv = useDaira<InvRow[]>(['inventory'], 'inventory');
  const adjust = useDomainAction<{ lotId: string; change: number; reason: string }>('inventory/adjust');
  const [lot, setLot] = useState<InvRow | null>(null);
  const [f, setF] = useState({ change: '', reason: '' });
  const [err, setErr] = useState('');
  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!lot) return;
    const change = Number(f.change);
    if (!change) { setErr(t('v2_err_qty')); return; }
    if (lot.qty_available + change < 0) { setErr(t('v2_err_stock')); return; }
    try { await adjust.mutateAsync({ lotId: lot.id, change, reason: f.reason }); setLot(null); toast(t('v2_saved')); }
    catch (er) { setErr(errorText(er, t)); }
  };
  return (
    <Section title={t('s_inv')}>
      <Async q={inv} empty={(d) => d.length === 0 && <Empty title={t('v2_no_stock')} icon="stock" />}>
        {(d) => (
          <div className="overflow-x-auto">
            <table className="tbl stack">
              <thead><tr><th>{t('v2_product')}</th><th>{t('i_batch')}</th><th>{t('pkg_stock')}</th><th>{t('v2_ledger')}</th><th><span className="sr-only">{t('v2_actions')}</span></th></tr></thead>
              <tbody>
                {d.map((r) => {
                  const ok = Math.abs(r.qty_available - r.ledger_qty) < 1e-6;
                  return (
                    <tr key={r.id}>
                      <td data-l="" className="font-semibold">{r.product_name}</td>
                      <td data-l={t('i_batch')}><span className="ltr">{r.lot_code}</span></td>
                      <td data-l={t('pkg_stock')} className="num">{fmtN(r.qty_available)} {r.unit}</td>
                      <td data-l={t('v2_ledger')}>{ok ? <Chip>{t('v2_ledger_ok')}</Chip> : <Chip tone="danger">{t('v2_ledger_diff')} ({fmtN(r.ledger_qty)})</Chip>}</td>
                      <td data-l="">{can('inventory.adjust') && <Button size="sm" kind="ghost" onClick={() => { setErr(''); setF({ change: '', reason: '' }); setLot(r); }}>{t('s_adjust')}</Button>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Async>
      <Modal open={!!lot} onClose={() => setLot(null)} title={`${t('s_adjust')} · ${lot?.lot_code ?? ''}`}
        footer={<><Button kind="quiet" onClick={() => setLot(null)}>{t('v2_cancel')}</Button><Button type="submit" form="adj-form" loading={adjust.isPending}>{t('v2_save')}</Button></>}>
        <form id="adj-form" onSubmit={save} noValidate className="space-y-4">
          <p className="text-[15px]">{t('pkg_stock')} : <b className="num">{fmtN(lot?.qty_available ?? 0)} {lot?.unit}</b></p>
          <Input label={t('v2_adj_change')} hint={t('v2_adj_hint')} type="number" inputMode="decimal" step="any" value={f.change} onChange={(e) => setF({ ...f, change: e.target.value })} />
          <Input label={t('s_reason')} value={f.reason} maxLength={50} onChange={(e) => setF({ ...f, reason: e.target.value })} />
          {err && <p role="alert" className="ferr">{err}</p>}
        </form>
      </Modal>
    </Section>
  );
}

/* ---------- sales ledger ---------- */
function Sales() {
  const { t } = useI18n();
  const sales = useList<SaleRec>('sales');
  const by: Record<string, number> = {};
  for (const s of sales.data ?? []) { const k = chKey(s.channel) || s.channel; by[k] = (by[k] || 0) + s.total; }
  return (
    <div className="space-y-6">
      {sales.data && sales.data.length > 0 && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {Object.entries(by).sort((a, b) => b[1] - a[1]).map(([k, v]) => <Stat key={k} label={k.startsWith('ch_') ? t(k) : k} value={fmtM(v)} />)}
        </div>
      )}
      <Section title={t('s_sales')}>
        <Async q={sales} empty={(d) => d.length === 0 && <Empty title={t('v2_none')} icon="pos" />}>
          {(d) => (
            <div className="overflow-x-auto">
              <table className="tbl stack">
                <thead><tr><th>{t('v2_code')}</th><th>{t('fin_date')}</th><th>{t('s_channel')}</th><th>{t('v2_payment')}</th><th>{t('s_total')}</th><th>{t('s_sync')}</th></tr></thead>
                <tbody>
                  {d.map((s) => (
                    <tr key={s.id}>
                      <td data-l=""><span className="ltr font-semibold">{s.sale_code}</span><div className="text-sm text-muted">{(s.items ?? []).map((i) => `${i.product_name ?? ''} ×${fmtN(i.qty)}`).join(', ')}</div></td>
                      <td data-l={t('fin_date')}><span className="ltr">{fmtD(s.created)}</span></td>
                      <td data-l={t('s_channel')}>{chKey(s.channel) ? t(chKey(s.channel)) : s.channel}</td>
                      <td data-l={t('v2_payment')}>{t('v2_pay_' + s.payment.toLowerCase())}</td>
                      <td data-l={t('s_total')} className="num font-semibold">{fmtM(s.total)}</td>
                      <td data-l={t('s_sync')}>{s.synced ? <Chip>{t('s_sync')}</Chip> : <Chip tone="muted">{t('v2_not_acked')}</Chip>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Async>
      </Section>
    </div>
  );
}
