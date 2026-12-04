/* Reception (v1 vIntake): member contribution with grade/price preview, ticket print,
   WhatsApp receipt; second tab = purchase orders (draft → ordered → received). */
import { useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router';
import { useSession } from '../auth/session';
import { useI18n } from '../i18n';
import { useCrud, useDomainAction, useList } from '../lib/data';
import { useMembers, useName, usePCtx } from '../lib/hooks';
import { GRADE_TABLE, fmtD, fmtM, fmtN, intakeCredit, pbDate, today, waLink, type Grade } from '../lib/domain';
import type { MaterialRec, PORec, RawBatchRec } from '../lib/types';
import { ticketDoc } from '../print/templates';
import { usePrint } from '../print/PrintProvider';
import { Async, Button, Chip, Empty, Input, Modal, PageHeader, Section, Segmented, Select, Tabs, Textarea, errorText, useConfirm, useToast } from '../ui/kit';

type Tab = 'reception' | 'po';

export default function Intake() {
  const { t } = useI18n();
  const { tab = 'reception' } = useParams();
  const nav = useNavigate();
  return (
    <>
      <PageHeader title={t('i_t')} />
      <Tabs<Tab> label={t('i_t')} value={tab as Tab} onChange={(v) => nav('/intake/' + (v === 'reception' ? '' : v), { replace: true })}
        options={[{ value: 'reception', label: t('nav_intake') }, { value: 'po', label: t('po_t') }]} />
      {tab === 'po' ? <PurchaseOrders /> : <Reception />}
    </>
  );
}

/** v1 WhatsApp receipt text (Arabic), unchanged */
function receiptText(coop: string, b: RawBatchRec) {
  return 'السلام عليكم،\nتأكيد استلام محصولكم لدى تعاونية ' + coop + '\n📅 التاريخ: ' + fmtD(b.received_at || b.created) +
    '\n⚖️ الكمية الصافية: ' + b.qty + ' ' + b.unit + ' (' + b.material_name + ')\n💰 المبلغ المقيد في حسابكم: ' + b.total_credit +
    ' درهم\n🏷️ رقم الحصة: ' + b.batch_code + '\nشكراً لمساهمتكم في نجاح تعاونيتنا!';
}

function Reception() {
  const { t } = useI18n();
  const { tenant } = useSession();
  const name = useName();
  const toast = useToast();
  const print = usePrint();
  const pctx = usePCtx();
  const members = useMembers();
  const materials = useList<MaterialRec>('materials', { sort: 'name' });
  const batches = useList<RawBatchRec>('raw_batches');
  const intake = useDomainAction<Record<string, unknown>, RawBatchRec>('intake');
  const [f, setF] = useState({ memberId: '', materialId: '', qty: '', grade: 'B' as Grade, moisture: '', acidity: '', note: '' });
  const [done, setDone] = useState<RawBatchRec | null>(null);
  const [errs, setErrs] = useState<Record<string, string>>({});
  const active = (members.data ?? []).filter((m) => m.status === 'active');
  const memberId = f.memberId || active[0]?.id || '';
  const materialId = f.materialId || materials.data?.[0]?.id || '';
  const mat = materials.data?.find((m) => m.id === materialId);
  const qty = Number(f.qty) || 0;
  const prev = mat ? intakeCredit(mat.base_price, f.grade, qty) : null;
  const memberOf = (id: string) => members.data?.find((m) => m.id === id);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const er: Record<string, string> = {};
    if (!memberId) er.member = t('v_required');
    if (!materialId) er.material = t('v_required');
    if (!(qty > 0)) er.qty = t('v2_err_qty');
    setErrs(er);
    if (Object.keys(er).length) return;
    try {
      const b = await intake.mutateAsync({
        memberId, materialId, qty, grade: f.grade,
        moisture: f.moisture === '' ? null : Number(f.moisture), acidity: f.acidity === '' ? null : Number(f.acidity), note: f.note,
      });
      setDone(b);
      setF((x) => ({ ...x, qty: '', moisture: '', acidity: '', note: '' }));
      toast(t('i_saved'));
    } catch (err) { toast(errorText(err, t), 'err'); }
  };
  const ticket = (b: RawBatchRec) => { if (pctx) { const d = ticketDoc(pctx, b); print.open(d.title, d.body, d.dir); } };
  const wa = (b: RawBatchRec) => {
    const m = memberOf(b.member);
    return waLink(m?.phone ?? '', receiptText(tenant?.name ?? '', b));
  };

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="space-y-6">
        <Section>
          {materials.data && materials.data.length === 0 ? <Empty title={t('cat_empty')} icon="catalog">{t('v2_need_material')}</Empty> : (
            <form onSubmit={submit} noValidate className="space-y-4">
              <Select label={t('i_member')} value={memberId} error={errs.member} onChange={(e) => setF({ ...f, memberId: e.target.value })}>
                {active.map((m) => <option key={m.id} value={m.id}>{m.code} · {name(m)} {m.firstname}</option>)}
              </Select>
              <Select label={t('i_material')} value={materialId} error={errs.material} onChange={(e) => setF({ ...f, materialId: e.target.value })}>
                {(materials.data ?? []).map((m) => <option key={m.id} value={m.id}>{name(m)} · {fmtM(m.base_price)}/{m.unit}</option>)}
              </Select>
              <Input label={`${t('cat_qty')} (${mat?.unit ?? 'kg'})`} inputMode="decimal" type="number" min="0" step="any" value={f.qty}
                error={errs.qty} onChange={(e) => setF({ ...f, qty: e.target.value })} required />
              <Segmented<Grade> label={t('i_grade')} value={f.grade} onChange={(g) => setF({ ...f, grade: g })}
                options={(['A', 'B', 'C'] as Grade[]).map((g) => ({ value: g, label: <><b>{g}</b> <span className="text-sm opacity-75">×{GRADE_TABLE[g].priceFactor}</span></> }))} />
              <div className="grid grid-cols-2 gap-3">
                <Input label={`${t('i_moisture')} (%)`} type="number" inputMode="decimal" step="any" value={f.moisture} onChange={(e) => setF({ ...f, moisture: e.target.value })} />
                <Input label={`${t('i_acidity')} (%)`} type="number" inputMode="decimal" step="any" value={f.acidity} onChange={(e) => setF({ ...f, acidity: e.target.value })} />
              </div>
              <Textarea label={t('i_note')} rows={2} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
              {prev && (
                <div className="flex items-center justify-between gap-3 rounded-2xl bg-sage px-4 py-3" aria-live="polite">
                  <span className="text-sm">{t('i_price')} <b className="num">{fmtM(prev.unitPrice)}</b></span>
                  <span>{t('i_credit')} <b className="num text-lg">{fmtM(prev.total)}</b></span>
                </div>
              )}
              <Button type="submit" block loading={intake.isPending} icon="check">{t('i_save')}</Button>
            </form>
          )}
        </Section>
        {done && (
          <Section title={<span className="flex items-center gap-2"><Chip>{t('i_saved')}</Chip></span>}>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-[15px]">
              <dt className="text-muted">{t('i_batch')}</dt><dd className="ltr font-semibold">{done.batch_code}</dd>
              <dt className="text-muted">{t('i_member')}</dt><dd>{done.member_name}</dd>
              <dt className="text-muted">{t('cat_qty')}</dt><dd className="num">{fmtN(done.qty)} {done.unit} · {done.grade}</dd>
              <dt className="text-muted">{t('i_credit')}</dt><dd className="num font-semibold">{fmtM(done.total_credit)}</dd>
            </dl>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button kind="ghost" icon="print" onClick={() => ticket(done)}>{t('pr_ticket_t')}</Button>
              <a className="btn btn-wa" href={wa(done)} target="_blank" rel="noreferrer">{t('wa_receipt')}</a>
            </div>
          </Section>
        )}
      </div>
      <Section title={t('d_batches')}>
        <Async q={batches} empty={(d) => d.length === 0 && <Empty title={t('v2_none')} icon="intake" />}>
          {(d) => d.slice(0, 30).map((b) => (
            <div key={b.id} className="list-row">
              <div className="min-w-0">
                <b>{b.member_name}</b> · <span className="num">{fmtN(b.qty)} {b.unit}</span> {b.material_name}
                <div className="text-sm text-muted"><span className="ltr">{b.batch_code}</span> · <span className="ltr">{fmtD(b.received_at || b.created)}</span> · {t('i_grade')} {b.grade}</div>
              </div>
              <div className="flex flex-none items-center gap-1">
                <span className="num me-2 hidden font-semibold sm:inline">{fmtM(b.total_credit)}</span>
                <Button kind="quiet" size="sm" icon="print" aria-label={t('pr_ticket_t') + ' ' + b.batch_code} onClick={() => ticket(b)} />
                <a className="btn btn-quiet btn-sm !text-[#0E7340] font-bold" href={wa(b)} target="_blank" rel="noreferrer" aria-label={t('wa_receipt') + ' ' + b.batch_code}>WA</a>
              </div>
            </div>
          ))}
        </Async>
      </Section>
    </div>
  );
}

/* ---------- purchase orders ---------- */
function PurchaseOrders() {
  const { t } = useI18n();
  const name = useName();
  const toast = useToast();
  const { ask, node } = useConfirm();
  const pos = useList<PORec>('purchase_orders');
  const members = useMembers();
  const materials = useList<MaterialRec>('materials', { sort: 'name' });
  const crud = useCrud('purchase_orders');
  const receive = useDomainAction<{ id: string }>((v) => 'purchase-orders/' + v.id + '/receive', ['purchase_orders', 'finance_ops', 'daira']);
  const blank = { vendor_type: 'supplier' as PORec['vendor_type'], vendor_name: '', member: '', material: '', qty: '', unit: 'kg', unit_price: '', date: today(), note: '' };
  const [f, setF] = useState(blank);
  const [open, setOpen] = useState(false);
  const [err, setErr] = useState('');
  const stLabel = (s: string) => t(s === 'draft' ? 'po_draft' : s === 'received' ? 'po_received' : 'v2_po_' + s);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    const m = members.data?.find((x) => x.id === f.member);
    const vendor = f.vendor_type === 'member' ? (m ? `${m.name} ${m.firstname}`.trim() : '') : f.vendor_name.trim();
    if (!vendor || !(Number(f.qty) > 0)) { setErr(t('v2_err_check')); return; }
    setErr('');
    try {
      await crud.create.mutateAsync({
        po_code: 'auto', vendor_type: f.vendor_type, vendor_name: vendor, member: f.vendor_type === 'member' ? f.member : '',
        material: f.material, qty: Number(f.qty), unit: f.unit, unit_price: Number(f.unit_price) || 0,
        status: 'draft', date: pbDate(f.date), note: f.note,
      });
      setOpen(false); setF(blank); toast(t('v2_saved'));
    } catch (er) { setErr(errorText(er, t)); }
  };
  const setStatus = async (p: PORec, status: PORec['status']) => {
    try { await crud.update.mutateAsync({ id: p.id, data: { status } }); } catch (er) { toast(errorText(er, t), 'err'); }
  };
  const doReceive = async (p: PORec) => {
    if (!(await ask(t('v2_po_receive_q', { code: p.po_code, amount: fmtM(p.total) })))) return;
    try { await receive.mutateAsync({ id: p.id }); toast(t('po_received') + ' ✓'); } catch (er) { toast(errorText(er, t), 'err'); }
  };
  const del = async (p: PORec) => {
    if (!(await ask(t('v2_del_q', { x: p.po_code })))) return;
    try { await crud.remove.mutateAsync(p.id); toast(t('v2_deleted')); } catch (er) { toast(errorText(er, t), 'err'); }
  };

  return (
    <Section title={t('po_t')} actions={<Button size="sm" icon="plus" onClick={() => setOpen(true)}>{t('v2_add')}</Button>}>
      {node}
      <Async q={pos} empty={(d) => d.length === 0 && <Empty title={t('v2_none')} icon="intake" />}>
        {(d) => (
          <table className="tbl stack">
            <thead><tr><th>{t('v2_code')}</th><th>{t('po_vendor')}</th><th>{t('cat_qty')}</th><th>{t('s_total')}</th><th>{t('po_status')}</th><th><span className="sr-only">{t('v2_actions')}</span></th></tr></thead>
            <tbody>
              {d.map((p) => (
                <tr key={p.id}>
                  <td data-l={t('v2_code')}><span className="ltr font-semibold">{p.po_code}</span><div className="text-sm text-muted ltr">{fmtD(p.date)}</div></td>
                  <td data-l={t('po_vendor')}>{p.vendor_name}<div className="text-sm text-muted">{t(p.vendor_type === 'member' ? 'po_member' : 'po_supplier')}{p.material ? ' · ' + name(materials.data?.find((m) => m.id === p.material)) : ''}</div></td>
                  <td data-l={t('cat_qty')} className="num">{fmtN(p.qty)} {p.unit}</td>
                  <td data-l={t('s_total')} className="num font-semibold">{fmtM(p.total)}</td>
                  <td data-l={t('po_status')}><Chip tone={p.status === 'received' ? undefined : p.status === 'cancelled' ? 'danger' : 'muted'}>{stLabel(p.status)}</Chip></td>
                  <td>
                    <div className="flex flex-wrap justify-end gap-1">
                      {p.status === 'draft' && <Button size="sm" kind="ghost" onClick={() => setStatus(p, 'ordered')}>{t('v2_po_order')}</Button>}
                      {(p.status === 'draft' || p.status === 'ordered') && <Button size="sm" icon="check" loading={receive.isPending} onClick={() => doReceive(p)}>{t('v2_po_receive')}</Button>}
                      {p.status === 'ordered' && <Button size="sm" kind="quiet" onClick={() => setStatus(p, 'cancelled')}>{t('v2_cancel')}</Button>}
                      {p.status !== 'received' && <Button size="sm" kind="quiet" icon="trash" aria-label={t('v2_delete') + ' ' + p.po_code} onClick={() => del(p)} />}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Async>
      <Modal open={open} onClose={() => setOpen(false)} title={t('po_t')}
        footer={<><Button kind="quiet" onClick={() => setOpen(false)}>{t('v2_cancel')}</Button><Button form="po-form" type="submit" loading={crud.create.isPending}>{t('v2_save')}</Button></>}>
        <form id="po-form" onSubmit={save} className="space-y-4" noValidate>
          <Segmented<PORec['vendor_type']> label={t('po_vendor')} value={f.vendor_type} onChange={(v) => setF({ ...f, vendor_type: v })}
            options={[{ value: 'supplier', label: t('po_supplier') }, { value: 'member', label: t('po_member') }]} />
          {f.vendor_type === 'member'
            ? <Select label={t('po_member')} value={f.member} onChange={(e) => setF({ ...f, member: e.target.value })}>
                <option value="">—</option>{(members.data ?? []).map((m) => <option key={m.id} value={m.id}>{m.code} · {m.name} {m.firstname}</option>)}
              </Select>
            : <Input label={t('po_supplier')} value={f.vendor_name} onChange={(e) => setF({ ...f, vendor_name: e.target.value })} />}
          <Select label={t('i_material')} value={f.material} onChange={(e) => {
            const m = materials.data?.find((x) => x.id === e.target.value);
            setF({ ...f, material: e.target.value, unit: m?.unit || f.unit, unit_price: f.unit_price || (m ? String(m.base_price) : '') });
          }}>
            <option value="">—</option>{(materials.data ?? []).map((m) => <option key={m.id} value={m.id}>{name(m)}</option>)}
          </Select>
          <div className="grid grid-cols-3 gap-3">
            <Input label={t('cat_qty')} type="number" inputMode="decimal" min="0" step="any" value={f.qty} onChange={(e) => setF({ ...f, qty: e.target.value })} />
            <Input label={t('cat_unit')} value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value })} />
            <Input label={t('i_price')} type="number" inputMode="decimal" min="0" step="any" value={f.unit_price} onChange={(e) => setF({ ...f, unit_price: e.target.value })} />
          </div>
          <Input label={t('fin_date')} type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} />
          <Textarea label={t('i_note')} rows={2} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
          <p className="text-sm text-muted">{t('s_total')} : <b className="num">{fmtM((Number(f.qty) || 0) * (Number(f.unit_price) || 0))}</b> · {t('po_draft')}</p>
          {err && <p role="alert" className="ferr">{err}</p>}
        </form>
      </Modal>
    </Section>
  );
}
