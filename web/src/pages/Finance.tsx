/* Finance (v1 vFinance): journals, budget, funding (CAF, loans, grants), equipment, surplus Art. 69. */
import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useI18n } from '../i18n';
import { useCrud, useDaira, useDomainAction, useList } from '../lib/data';
import { fmtD, fmtM, round2, surplus69Preview, thisYear, today } from '../lib/domain';
import type { BudgetRec, DividendRec, EquipmentRec, FinanceOpRec, GrantRec, LoanRec } from '../lib/types';
import { CrudTable } from '../ui/CrudTable';
import { Async, Button, Chip, Empty, Input, Modal, PageHeader, Section, Segmented, Select, Stat, Tabs, errorText, useConfirm, useToast } from '../ui/kit';

type Tab = 'journal' | 'budget' | 'funding' | 'equipment' | 'surplus';
interface Summary { year: string; sales: number; otherIncome: number; expenses: number; net: number; depreciation: number; caf: number; capital: number; legal_reserve_built: number }
const useSummary = (year: number) => useDaira<Summary>(['finance-summary', year], 'finance/summary', { year: String(year) });
const years = () => { const y = thisYear(); return [y, y - 1, y - 2, y - 3]; };

export default function Finance() {
  const { t } = useI18n();
  const { tab = 'journal' } = useParams();
  const nav = useNavigate();
  return (
    <>
      <PageHeader title={t('fin_t')} />
      <Tabs<Tab> label={t('fin_t')} value={tab as Tab} onChange={(v) => nav('/finance/' + (v === 'journal' ? '' : v), { replace: true })}
        options={[
          { value: 'journal', label: t('fin_journal') }, { value: 'budget', label: t('fin_budget') }, { value: 'funding', label: t('fin_funding') },
          { value: 'equipment', label: t('fin_equip') }, { value: 'surplus', label: t('fin_surplus') },
        ]} />
      {tab === 'budget' ? <Budget /> : tab === 'funding' ? <Funding /> : tab === 'equipment' ? <Equipment /> : tab === 'surplus' ? <Surplus /> : <Journal />}
    </>
  );
}

/* ---------- journals ---------- */
type Kind = FinanceOpRec['kind'];
function Journal() {
  const { t } = useI18n();
  const toast = useToast();
  const { ask, node } = useConfirm();
  const [kind, setKind] = useState<Kind>('cash');
  const ops = useList<FinanceOpRec>('finance_ops', { filter: 'kind = {:k}', params: { k: kind }, sort: 'date,created' });
  const crud = useCrud('finance_ops', ['daira']);
  const blank = { type: 'in' as 'in' | 'out', category: '', label: '', amount: '', date: today(), ref: '' };
  const [f, setF] = useState(blank);
  const [open, setOpen] = useState(false);
  const [err, setErr] = useState('');
  const rows = (ops.data ?? []).reduce<{ o: FinanceOpRec; bal: number }[]>((acc, o) => {
    const prev = acc.length ? acc[acc.length - 1].bal : 0;
    acc.push({ o, bal: round2(prev + (o.type === 'in' ? o.amount : -o.amount)) });
    return acc;
  }, []);
  const tin = (ops.data ?? []).filter((o) => o.type === 'in').reduce((s, o) => s + o.amount, 0);
  const tout = (ops.data ?? []).filter((o) => o.type === 'out').reduce((s, o) => s + o.amount, 0);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!f.label.trim() || !(Number(f.amount) > 0)) { setErr(t('v2_err_check')); return; }
    try {
      await crud.create.mutateAsync({ kind, type: f.type, category: f.category || t(f.type === 'in' ? 'fin_in' : 'fin_out'), label: f.label.trim(), amount: Number(f.amount), date: f.date + ' 12:00:00.000Z', ref: f.ref });
      setOpen(false); setF(blank); toast(t('v2_saved'));
    } catch (er) { setErr(errorText(er, t)); }
  };
  const del = async (o: FinanceOpRec) => {
    if (!(await ask(t('v2_del_q', { x: o.label })))) return;
    try { await crud.remove.mutateAsync(o.id); toast(t('v2_deleted')); } catch (er) { toast(errorText(er, t), 'err'); }
  };

  return (
    <div className="space-y-6">
      {node}
      <Segmented<Kind> label={t('fin_kind')} value={kind} onChange={setKind}
        options={[{ value: 'cash', label: t('fin_cash') }, { value: 'bank', label: t('fin_bank') }, { value: 'od', label: t('fin_od') }]} />
      <div className="grid grid-cols-3 gap-3">
        <Stat label={t('fin_total_in')} value={fmtM(tin)} />
        <Stat label={t('fin_total_out')} value={fmtM(tout)} />
        <Stat label={t('fin_balance')} value={fmtM(round2(tin - tout))} tone={tin - tout < 0 ? 'warn' : undefined} />
      </div>
      <Section title={t('fin_journal')} actions={<Button size="sm" icon="plus" onClick={() => { setErr(''); setOpen(true); }}>{t('v2_add')}</Button>}>
        <Async q={ops} empty={(d) => d.length === 0 && <Empty title={t('v2_none')} icon="finance" />}>
          {() => (
            <div className="overflow-x-auto">
              <table className="tbl stack">
                <thead><tr><th>{t('fin_date')}</th><th>{t('fin_label')}</th><th>{t('fin_in')}</th><th>{t('fin_out')}</th><th>{t('fin_balance')}</th><th><span className="sr-only">{t('v2_actions')}</span></th></tr></thead>
                <tbody>
                  {rows.slice().reverse().map(({ o, bal: b }) => (
                    <tr key={o.id}>
                      <td data-l={t('fin_date')}><span className="ltr">{fmtD(o.date)}</span></td>
                      <td data-l="">{o.label}<div className="text-sm text-muted">{o.category}{o.ref && <> · <span className="ltr">{o.ref}</span></>}</div></td>
                      <td data-l={t('fin_in')} className="num text-green">{o.type === 'in' ? fmtM(o.amount) : ''}</td>
                      <td data-l={t('fin_out')} className="num">{o.type === 'out' ? fmtM(o.amount) : ''}</td>
                      <td data-l={t('fin_balance')} className="num font-semibold">{fmtM(b)}</td>
                      <td data-l="">{o.ref?.startsWith('BC-') || o.ref?.includes('-BC-') ? null : <Button size="sm" kind="quiet" icon="trash" aria-label={t('v2_delete') + ' ' + o.label} onClick={() => del(o)} />}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Async>
      </Section>
      <Modal open={open} onClose={() => setOpen(false)} title={t('fin_journal') + ' · ' + t(kind === 'cash' ? 'fin_cash' : kind === 'bank' ? 'fin_bank' : 'fin_od')}
        footer={<><Button kind="quiet" onClick={() => setOpen(false)}>{t('v2_cancel')}</Button><Button type="submit" form="op-form" loading={crud.create.isPending}>{t('v2_save')}</Button></>}>
        <form id="op-form" onSubmit={save} noValidate className="space-y-4">
          <Segmented<'in' | 'out'> label={t('fin_status')} value={f.type} onChange={(v) => setF({ ...f, type: v })}
            options={[{ value: 'in', label: t('fin_in') }, { value: 'out', label: t('fin_out') }]} />
          <Input label={t('fin_label') + ' *'} value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} />
          <Input label={t('v2_category')} value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} />
          <div className="grid grid-cols-2 gap-3">
            <Input label={t('fin_amount') + ' *'} type="number" inputMode="decimal" min="0" step="any" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} />
            <Input label={t('fin_date')} type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} />
          </div>
          <Input label={t('c_ref')} value={f.ref} onChange={(e) => setF({ ...f, ref: e.target.value })} />
          {err && <p role="alert" className="ferr">{err}</p>}
        </form>
      </Modal>
    </div>
  );
}

/* ---------- budget: planned vs actual ---------- */
function Budget() {
  const { t } = useI18n();
  const [year, setYear] = useState(thisYear());
  const sum = useSummary(year);
  const ops = useList<FinanceOpRec>('finance_ops', { filter: 'date >= {:a} && date <= {:b}', params: { a: year + '-01-01 00:00:00', b: year + '-12-31 23:59:59' } });
  const actualOf = (b: BudgetRec) => round2((ops.data ?? []).filter((o) => o.type === (b.kind === 'rev' ? 'in' : 'out') && o.category.trim().toLowerCase() === b.label.trim().toLowerCase()).reduce((s, o) => s + o.amount, 0));
  return (
    <div className="space-y-6">
      <div className="max-w-[200px]"><Select label={t('fin_year')} value={year} onChange={(e) => setYear(Number(e.target.value))}>{years().map((y) => <option key={y}>{y}</option>)}</Select></div>
      {sum.data && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label={t('d_sales')} value={fmtM(sum.data.sales)} />
          <Stat label={t('fin_total_in')} value={fmtM(sum.data.otherIncome)} />
          <Stat label={t('fin_total_out')} value={fmtM(sum.data.expenses)} />
          <Stat label={t('fin_net')} value={fmtM(sum.data.net)} tone={sum.data.net < 0 ? 'warn' : undefined} />
        </div>
      )}
      <CrudTable<BudgetRec> collection="budgets" title={`${t('fin_budget')} ${year}`} icon="finance" list={{ filter: 'year = {:y}', params: { y: year }, sort: 'kind,label' }}
        blank={{ year: String(year), kind: 'exp' }}
        sub={<p className="mb-3 text-sm text-muted">{t('v2_budget_note')}</p>}
        fields={[
          { key: 'label', label: t('fin_label'), required: true },
          { key: 'kind', label: t('fin_status'), type: 'select', options: [{ value: 'rev', label: t('fin_in') }, { value: 'exp', label: t('fin_out') }] },
          { key: 'planned', label: t('fin_planned'), type: 'number', required: true },
          { key: 'year', label: t('fin_year'), type: 'number' },
        ]}
        cols={[
          { label: t('fin_label'), cell: (b) => <>{b.label} <Chip tone="muted">{t(b.kind === 'rev' ? 'fin_in' : 'fin_out')}</Chip></> },
          { label: t('fin_planned'), cell: (b) => fmtM(b.planned), num: true },
          { label: t('fin_actual'), cell: (b) => fmtM(actualOf(b)), num: true },
          { label: t('fin_variance'), cell: (b) => { const v = round2(actualOf(b) - b.planned); const bad = b.kind === 'exp' ? v > 0 : v < 0; return <span className={bad ? 'text-danger' : 'text-green'}>{v > 0 ? '+' : ''}{fmtM(v)}</span>; }, num: true },
        ]} />
    </div>
  );
}

/* ---------- funding: CAF + loans + grants ---------- */
function Funding() {
  const { t } = useI18n();
  const sum = useSummary(thisYear());
  const gst = (s: string) => t(s === 'received' ? 'fin_received' : s === 'rejected' ? 'v2_rejected' : 'v2_applied');
  return (
    <div className="space-y-6">
      {sum.data && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label={t('fin_net')} value={fmtM(sum.data.net)} />
          <Stat label={t('fin_dep')} value={fmtM(sum.data.depreciation)} />
          <Stat label={t('fin_caf')} value={fmtM(sum.data.caf)} tone={sum.data.caf < 0 ? 'warn' : undefined} />
          <Stat label={t('fin_capital')} value={fmtM(sum.data.capital)} />
        </div>
      )}
      <CrudTable<LoanRec> collection="loans" title={t('fin_loan')} icon="finance" blank={{ status: 'active' }}
        fields={[
          { key: 'lender', label: t('fin_lender'), required: true },
          { key: 'amount', label: t('fin_amount'), type: 'number', required: true },
          { key: 'rate', label: t('fin_rate'), type: 'number' },
          { key: 'start_date', label: t('fin_date'), type: 'date' },
          { key: 'duration_months', label: t('v2_months'), type: 'number' },
          { key: 'monthly_payment', label: t('fin_monthly'), type: 'number' },
          { key: 'remaining', label: t('fin_remaining'), type: 'number' },
          { key: 'status', label: t('fin_status'), type: 'select', options: [{ value: 'active', label: t('v2_loan_active') }, { value: 'closed', label: t('v2_loan_closed') }] },
        ]}
        cols={[
          { label: t('fin_lender'), cell: (l) => l.lender },
          { label: t('fin_amount'), cell: (l) => fmtM(l.amount), num: true },
          { label: t('fin_rate'), cell: (l) => l.rate + ' %', num: true },
          { label: t('fin_monthly'), cell: (l) => fmtM(l.monthly_payment), num: true },
          { label: t('fin_remaining'), cell: (l) => fmtM(l.remaining), num: true },
        ]} />
      <CrudTable<GrantRec> collection="grants" title={t('fin_grant')} icon="finance" blank={{ status: 'applied' }}
        fields={[
          { key: 'program', label: t('fin_grant'), required: true },
          { key: 'source', label: t('fin_source') },
          { key: 'amount_requested', label: t('fin_requested'), type: 'number' },
          { key: 'amount_received', label: t('fin_received'), type: 'number' },
          { key: 'status', label: t('fin_status'), type: 'select', options: [{ value: 'applied', label: t('v2_applied') }, { value: 'received', label: t('fin_received') }, { value: 'rejected', label: t('v2_rejected') }] },
          { key: 'date', label: t('fin_date'), type: 'date' },
          { key: 'note', label: t('i_note'), type: 'textarea' },
        ]}
        cols={[
          { label: t('fin_grant'), cell: (g) => <>{g.program}<div className="text-sm font-normal text-muted">{g.source}</div></> },
          { label: t('fin_requested'), cell: (g) => fmtM(g.amount_requested), num: true },
          { label: t('fin_received'), cell: (g) => fmtM(g.amount_received), num: true },
          { label: t('fin_status'), cell: (g) => <Chip tone={g.status === 'received' ? undefined : g.status === 'rejected' ? 'danger' : 'muted'}>{gst(g.status)}</Chip> },
        ]} />
    </div>
  );
}

/* ---------- equipment: straight-line net value ---------- */
function netValue(e: EquipmentRec) {
  const years = e.acquired_at ? (Date.now() - new Date(e.acquired_at.replace(' ', 'T')).getTime()) / (365.25 * 86400000) : 0;
  return Math.max(0, round2(e.value * (1 - (e.dep_rate * Math.max(0, years)) / 100)));
}
function Equipment() {
  const { t } = useI18n();
  return (
    <CrudTable<EquipmentRec> collection="equipment" title={t('fin_equip')} icon="finance" blank={{ dep_rate: '10', status: 'active' }} also={['daira']}
      fields={[
        { key: 'name', label: t('fin_equip_name'), required: true },
        { key: 'acquired_at', label: t('fin_acquired'), type: 'date' },
        { key: 'value', label: t('fin_value'), type: 'number', required: true },
        { key: 'dep_rate', label: t('fin_dep_rate'), type: 'number' },
      ]}
      cols={[
        { label: t('fin_equip_name'), cell: (e) => e.name },
        { label: t('fin_acquired'), cell: (e) => <span className="ltr">{fmtD(e.acquired_at)}</span> },
        { label: t('fin_value'), cell: (e) => fmtM(e.value), num: true },
        { label: t('fin_dep_rate'), cell: (e) => e.dep_rate + ' %', num: true },
        { label: t('fin_net_value'), cell: (e) => fmtM(netValue(e)), num: true },
      ]} />
  );
}

/* ---------- surplus Art. 69 wizard ---------- */
function Surplus() {
  const { t } = useI18n();
  const toast = useToast();
  const { ask, node } = useConfirm();
  const [year, setYear] = useState(thisYear());
  const [pct, setPct] = useState({ specialPct: '5', trainingPct: '5', reinvestPct: '10' });
  const sum = useSummary(year);
  const camps = useList<DividendRec>('dividend_campaigns', { filter: 'net_surplus > 0 && status != "cancelled"', sort: '-created' });
  const run = useDomainAction<Record<string, unknown>, DividendRec>('surplus69');
  const p = sum.data ? surplus69Preview(sum.data.net, sum.data.capital, sum.data.legal_reserve_built, { specialPct: Number(pct.specialPct), trainingPct: Number(pct.trainingPct), reinvestPct: Number(pct.reinvestPct) }) : null;
  const go = async () => {
    if (!p) return;
    if (!(await ask(t('v2_s69_q', { y: year, amount: fmtM(p.remainder) })))) return;
    try { await run.mutateAsync({ season: String(year), specialPct: Number(pct.specialPct), trainingPct: Number(pct.trainingPct), reinvestPct: Number(pct.reinvestPct) }); toast(t('v2_s69_done')); }
    catch (er) { toast(errorText(er, t), 'err'); }
  };
  const last = camps.data?.[0];
  const line = (k: string, v: number, strong?: boolean) => (
    <div className={`list-row ${strong ? 'font-semibold' : ''}`}><span>{t(k)}</span><span className="num">{fmtM(v)}</span></div>
  );
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      {node}
      <Section title={t('fin_surplus_t')}>
        <div className="space-y-4">
          <Select label={t('fin_year')} value={year} onChange={(e) => setYear(Number(e.target.value))}>{years().map((y) => <option key={y}>{y}</option>)}</Select>
          <div className="grid grid-cols-3 gap-3">
            <Input label={t('fin_special')} type="number" min="0" max="100" step="any" value={pct.specialPct} onChange={(e) => setPct({ ...pct, specialPct: e.target.value })} />
            <Input label={t('fin_training')} type="number" min="0" max="100" step="any" value={pct.trainingPct} onChange={(e) => setPct({ ...pct, trainingPct: e.target.value })} />
            <Input label={t('fin_reinvest')} type="number" min="0" max="100" step="any" value={pct.reinvestPct} onChange={(e) => setPct({ ...pct, reinvestPct: e.target.value })} />
          </div>
          <Async q={sum} rows={3}>
            {(s) => p && (
              <div aria-live="polite">
                {line('fin_net', s.net, true)}
                {line('fin_legal_reserve', p.legal)}
                <p className="-mt-1 pb-2 text-sm text-muted">{t('fin_reserve_room')} : <span className="num">{fmtM(p.room)}</span> ({t('fin_capital')} <span className="num">{fmtM(s.capital)}</span>)</p>
                {line('fin_levy', p.levy)}
                {line('fin_special', p.special)}
                {line('fin_training', p.training)}
                {line('fin_reinvest', p.reinvest)}
                {line('fin_ristournes', p.remainder, true)}
              </div>
            )}
          </Async>
          <Button block icon="check" disabled={!p || s69Blocked(sum.data?.net, p?.remainder)} loading={run.isPending} onClick={go}>{t('fin_run_wizard')}</Button>
          {sum.data && !(sum.data.net > 0) && <p className="text-sm text-saffron-text">{t('v2_s69_none')}</p>}
        </div>
      </Section>
      <Section title={t('v2_s69_last')}>
        {!last ? <Empty title={t('v2_none')} icon="dividends" /> : (
          <>
            <p className="mb-2 text-sm text-muted">{t('v_season')} {last.season} · <Chip tone={last.status === 'confirmed' ? undefined : 'muted'}>{t('v2_camp_' + last.status)}</Chip></p>
            {line('fin_net', last.net_surplus, true)}
            {line('fin_legal_reserve', last.legal_reserve)}
            {line('fin_levy', last.levy_dev)}
            {line('fin_special', last.special_reserve)}
            {line('fin_training', last.training_fund)}
            {line('fin_reinvest', last.reinvestment)}
            {line('fin_ristournes', last.ristourne_total, true)}
            <Link to="/dividends" className="btn btn-ghost mt-4">{t('nav_div')}</Link>
          </>
        )}
      </Section>
    </div>
  );
}
const s69Blocked = (net?: number, rest?: number) => !(Number(net) > 0) || !(Number(rest) > 0);
