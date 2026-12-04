/* Governance (v1 vGov): members register, assemblies + PV, votes, ODCO dashboard. */
import { useState, type FormEvent, type ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router';
import { useSession } from '../auth/session';
import { useI18n } from '../i18n';
import { pb, toApiError } from '../lib/pb';
import { useCrud, useDomainAction, useList } from '../lib/data';
import { useMembers, usePCtx } from '../lib/hooks';
import { fmtD, fmtM, fmtN, isCIN, isPhoneMA, round2, today } from '../lib/domain';
import type { AssemblyRec, CertRec, DividendRec, MemberRec, RawBatchRec, SaleRec, VoteRec } from '../lib/types';
import { LEGAL_DOCS, capitalSubscribed, denomValidity, odcoDoc, pvDoc } from '../print/templates';
import { usePrint } from '../print/PrintProvider';
import { CrudTable } from '../ui/CrudTable';
import { Async, Button, Chip, Empty, Input, Modal, PageHeader, Section, Select, Stat, Tabs, Textarea, errorText, useConfirm, useToast } from '../ui/kit';

type Tab = 'members' | 'assemblies' | 'votes' | 'odco';
const FONCTIONS = ['member', 'president', 'vp', 'secretary', 'vsecretary', 'treasurer', 'vtreasurer', 'advisor'];

export default function Gov() {
  const { t } = useI18n();
  const { tab = 'members' } = useParams();
  const nav = useNavigate();
  return (
    <>
      <PageHeader title={t('g_t')} />
      <Tabs<Tab> label={t('g_t')} value={tab as Tab} onChange={(v) => nav('/gov/' + (v === 'members' ? '' : v), { replace: true })}
        options={[{ value: 'members', label: t('g_members') }, { value: 'assemblies', label: t('g_asm') }, { value: 'votes', label: t('g_votes') }, { value: 'odco', label: t('odco_t') }]} />
      {tab === 'assemblies' ? <Assemblies /> : tab === 'votes' ? <Votes /> : tab === 'odco' ? <Odco /> : <Members />}
    </>
  );
}

/* ---------- members ---------- */
const stKey = (s: string) => (s === 'active' ? 'st_active' : s === 'left' ? 'st_left' : 'v2_st_inactive');
function Members() {
  const { t } = useI18n();
  return (
    <CrudTable<MemberRec> collection="members" title={t('g_members')} icon="users" list={{ sort: 'code' }} wide noDelete
      createExtra={{ code: 'auto' }} blank={{ status: 'active', gender: 'f', fonction: 'member', shares: '1', shares_paid: '0', joined_at: today() }}
      validate={(v) => (v.cin && !isCIN(v.cin) ? t('v_cin') : v.phone && !isPhoneMA(v.phone) ? t('v_phone') : null)}
      fields={[
        { key: 'name', label: t('gm_lastname'), required: true },
        { key: 'firstname', label: t('gm_firstname') },
        { key: 'name_ar', label: t('cat_name_ar'), dir: 'rtl' },
        { key: 'cin', label: t('gm_cin'), dir: 'ltr', hint: 'AB123456' },
        { key: 'phone', label: t('gm_phone'), dir: 'ltr', hint: '06XXXXXXXX' },
        { key: 'gender', label: t('gm_gender'), type: 'select', options: [{ value: 'f', label: t('gender_f') }, { value: 'm', label: t('gender_m') }] },
        { key: 'fonction', label: t('gm_fonction'), type: 'select', options: FONCTIONS.map((f) => ({ value: f, label: t('fo_' + f) })) },
        { key: 'village', label: t('v2_village') },
        { key: 'plot_ref', label: t('v2_plot') },
        { key: 'shares', label: t('gm_shares'), type: 'number' },
        { key: 'shares_paid', label: t('act_shares_paid'), type: 'number' },
        { key: 'joined_at', label: t('gm_joindate'), type: 'date' },
        { key: 'status', label: t('gm_status'), type: 'select', options: [{ value: 'active', label: t('st_active') }, { value: 'inactive', label: t('v2_st_inactive') }, { value: 'left', label: t('st_left') }] },
      ]}
      cols={[
        { label: t('gm_lastname'), cell: (m) => <>{m.name} {m.firstname}<div className="text-sm font-normal text-muted"><span className="ltr">{m.code}</span>{m.fonction && m.fonction !== 'member' ? ' · ' + t('fo_' + m.fonction) : ''}</div></> },
        { label: t('gm_cin'), cell: (m) => <span className="ltr">{m.cin || '—'}</span> },
        { label: t('gm_phone'), cell: (m) => <span className="ltr">{m.phone || '—'}</span> },
        { label: t('gm_shares'), cell: (m) => fmtN(m.shares), num: true },
        { label: t('gm_status'), cell: (m) => <Chip tone={m.status === 'active' ? undefined : m.status === 'left' ? 'danger' : 'warn'}>{t(stKey(m.status))}</Chip> },
      ]} />
  );
}

/* ---------- assemblies ---------- */
function Assemblies() {
  const { t, pick } = useI18n();
  const toast = useToast();
  const print = usePrint();
  const pctx = usePCtx();
  const asm = useList<AssemblyRec>('assemblies', { sort: '-held_at' });
  const crud = useCrud('assemblies');
  const blank = { type: 'AG' as AssemblyRec['type'], title: '', title_ar: '', held_at: today(), attendees: '', decisions: '', status: 'draft' as AssemblyRec['status'] };
  const [edit, setEdit] = useState<{ id: string | null; f: typeof blank } | null>(null);
  const [err, setErr] = useState('');
  const lines = (s: string) => s.split('\n').map((x) => x.trim()).filter(Boolean);
  const open = (a?: AssemblyRec) => {
    setErr('');
    setEdit(a ? { id: a.id, f: { type: a.type, title: a.title, title_ar: a.title_ar, held_at: fmtD(a.held_at), attendees: (a.attendees ?? []).join('\n'), decisions: (a.decisions ?? []).join('\n'), status: a.status } } : { id: null, f: blank });
  };
  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!edit) return;
    const f = edit.f;
    if (!f.title.trim()) { setErr(t('v_required') + ' : ' + t('ga_title')); return; }
    const data = { type: f.type, title: f.title.trim(), title_ar: f.title_ar.trim(), held_at: f.held_at + ' 12:00:00.000Z', attendees: lines(f.attendees), decisions: lines(f.decisions), status: f.status };
    try {
      if (edit.id) await crud.update.mutateAsync({ id: edit.id, data }); else await crud.create.mutateAsync({ ...data, pv_ref: 'auto' });
      setEdit(null); toast(t('v2_saved'));
    } catch (er) { setErr(errorText(er, t)); }
  };
  const pv = (a: AssemblyRec) => { if (pctx) { const d = pvDoc(pctx, a); print.open(d.title, d.body, d.dir); } };
  const upd = (p: Partial<typeof blank>) => setEdit((x) => (x ? { ...x, f: { ...x.f, ...p } } : x));
  const members = useMembers();
  const fillAll = () => upd({ attendees: (members.data ?? []).filter((m) => m.status === 'active').map((m) => `${m.name} ${m.firstname}`.trim()).join('\n') });

  return (
    <Section title={t('g_asm')} actions={<Button size="sm" icon="plus" onClick={() => open()}>{t('g_new_asm')}</Button>}>
      <Async q={asm} empty={(d) => d.length === 0 && <Empty title={t('v2_none')} icon="gov" />}>
        {(d) => d.map((a) => (
          <div key={a.id} className="list-row">
            <div className="min-w-0">
              <b>{pick(a.title, a.title_ar)}</b> <Chip tone="muted">{a.type}</Chip> <Chip tone={a.status === 'signed' ? undefined : 'warn'}>{t('v2_asm_' + a.status)}</Chip>
              <div className="text-sm text-muted"><span className="ltr">{a.pv_ref}</span> · <span className="ltr">{fmtD(a.held_at)}</span> · {t('g_attendees')} <span className="num">{a.attendees?.length ?? 0}</span> · {t('g_decisions')} <span className="num">{a.decisions?.length ?? 0}</span></div>
            </div>
            <div className="flex flex-none gap-1">
              <Button size="sm" kind="ghost" icon="print" onClick={() => pv(a)}><span className="hidden sm:inline">{t('act_ag_pv')}</span></Button>
              <Button size="sm" kind="quiet" icon="edit" aria-label={t('v2_edit') + ' ' + a.title} onClick={() => open(a)} />
            </div>
          </div>
        ))}
      </Async>
      <Modal open={!!edit} onClose={() => setEdit(null)} title={t('g_asm')} wide
        footer={<><Button kind="quiet" onClick={() => setEdit(null)}>{t('v2_cancel')}</Button><Button type="submit" form="asm-form" loading={crud.create.isPending || crud.update.isPending}>{t('v2_save')}</Button></>}>
        {edit && (
          <form id="asm-form" onSubmit={save} noValidate className="grid gap-4 sm:grid-cols-2">
            <Select label={t('c_type')} value={edit.f.type} onChange={(e) => upd({ type: e.target.value as AssemblyRec['type'] })}>
              {(['AG', 'AGE', 'CA'] as const).map((x) => <option key={x} value={x}>{t('v2_asm_type_' + x)}</option>)}
            </Select>
            <Input label={t('ga_date')} type="date" value={edit.f.held_at} onChange={(e) => upd({ held_at: e.target.value })} />
            <Input label={t('ga_title') + ' *'} value={edit.f.title} onChange={(e) => upd({ title: e.target.value })} />
            <Input label={t('ga_title') + ' (AR)'} dir="rtl" value={edit.f.title_ar} onChange={(e) => upd({ title_ar: e.target.value })} />
            <div className="sm:col-span-2">
              <Textarea label={t('g_attendees') + ' — ' + t('v2_one_per_line')} rows={5} value={edit.f.attendees} onChange={(e) => upd({ attendees: e.target.value })} />
              <Button type="button" size="sm" kind="quiet" icon="users" onClick={fillAll}>{t('v2_fill_members')}</Button>
            </div>
            <Textarea className="sm:col-span-2" label={t('g_decisions') + ' — ' + t('v2_one_per_line')} rows={5} value={edit.f.decisions} onChange={(e) => upd({ decisions: e.target.value })} />
            <Select label={t('gm_status')} value={edit.f.status} onChange={(e) => upd({ status: e.target.value as AssemblyRec['status'] })}>
              <option value="draft">{t('v2_asm_draft')}</option><option value="signed">{t('v2_asm_signed')}</option>
            </Select>
            {err && <p role="alert" className="ferr sm:col-span-2">{err}</p>}
          </form>
        )}
      </Modal>
    </Section>
  );
}

/* ---------- votes ---------- */
function Votes() {
  const { t, pick } = useI18n();
  const toast = useToast();
  const { ask, node } = useConfirm();
  const votes = useList<VoteRec>('votes');
  const asm = useList<AssemblyRec>('assemblies', { sort: '-held_at' });
  const crud = useCrud('votes');
  const cast = useDomainAction<{ id: string; choice: string }>((v) => 'votes/' + v.id + '/cast', ['votes']);
  const close = useDomainAction<{ id: string }>((v) => 'votes/' + v.id + '/close', ['votes']);
  const [f, setF] = useState<{ assembly: string; question: string; question_ar: string } | null>(null);
  const [err, setErr] = useState('');
  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!f) return;
    const assembly = f.assembly || asm.data?.[0]?.id || '';
    if (!f.question.trim() || !assembly) { setErr(t('v2_err_check')); return; }
    try { await crud.create.mutateAsync({ assembly, question: f.question.trim(), question_ar: f.question_ar.trim(), status: 'open' }); setF(null); toast(t('v2_saved')); }
    catch (er) { setErr(errorText(er, t)); }
  };
  const doCast = async (v: VoteRec, choice: string) => { try { await cast.mutateAsync({ id: v.id, choice }); } catch (er) { toast(errorText(er, t), 'err'); } };
  const doClose = async (v: VoteRec) => {
    if (!(await ask(t('v2_vote_close_q')))) return;
    try { await close.mutateAsync({ id: v.id }); toast(t('v2_saved')); } catch (er) { toast(errorText(er, t), 'err'); }
  };
  const asmName = (id: string) => { const a = asm.data?.find((x) => x.id === id); return a ? pick(a.title, a.title_ar) : ''; };

  return (
    <Section title={t('g_votes')} actions={<Button size="sm" icon="plus" disabled={!asm.data?.length} onClick={() => { setErr(''); setF({ assembly: '', question: '', question_ar: '' }); }}>{t('g_new_vote')}</Button>}>
      {node}
      {asm.data && !asm.data.length && <p className="mb-3 text-sm text-muted">{t('v2_vote_need_asm')}</p>}
      <Async q={votes} empty={(d) => d.length === 0 && <Empty title={t('v2_none')} icon="gov" />}>
        {(d) => (
          <div className="grid gap-4 md:grid-cols-2">
            {d.map((v) => {
              const r = v.results ?? { yes: 0, no: 0, abstain: 0 };
              const tot = r.yes + r.no + r.abstain;
              const bar = (k: 'yes' | 'no' | 'abstain', label: string) => {
                const pct = tot ? Math.round((r[k] / tot) * 100) : 0;
                return (
                  <div className="mb-2">
                    <div className="flex justify-between text-sm"><span>{label} <b className="num">{r[k]}</b></span><span className="num">{pct}%</span></div>
                    <div className="mt-1 h-2 overflow-hidden rounded-full bg-sage" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={label}>
                      <div className={`h-full rounded-full ${k === 'yes' ? 'bg-green' : k === 'no' ? 'bg-danger' : 'bg-muted'}`} style={{ width: pct + '%' }} />
                    </div>
                  </div>
                );
              };
              return (
                <article key={v.id} className="rounded-2xl border border-line bg-white p-4">
                  <div className="mb-3 flex items-start justify-between gap-2">
                    <div><h3 className="font-semibold">{pick(v.question, v.question_ar)}</h3><p className="text-sm text-muted">{asmName(v.assembly)}</p></div>
                    <Chip tone={v.status === 'open' ? 'warn' : 'muted'}>{t(v.status === 'open' ? 'g_open' : 'v2_closed')}</Chip>
                  </div>
                  {bar('yes', t('g_yes'))}{bar('no', t('g_no'))}{bar('abstain', t('g_abs'))}
                  {v.status === 'open' && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Button size="sm" onClick={() => doCast(v, 'yes')} disabled={cast.isPending}>+ {t('g_yes')}</Button>
                      <Button size="sm" kind="ghost" onClick={() => doCast(v, 'no')} disabled={cast.isPending}>+ {t('g_no')}</Button>
                      <Button size="sm" kind="quiet" onClick={() => doCast(v, 'abstain')} disabled={cast.isPending}>+ {t('g_abs')}</Button>
                      <Button size="sm" kind="danger" className="ms-auto" onClick={() => doClose(v)}>{t('g_close')}</Button>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </Async>
      <Modal open={!!f} onClose={() => setF(null)} title={t('g_new_vote')}
        footer={<><Button kind="quiet" onClick={() => setF(null)}>{t('v2_cancel')}</Button><Button type="submit" form="vote-form" loading={crud.create.isPending}>{t('v2_save')}</Button></>}>
        {f && (
          <form id="vote-form" onSubmit={save} noValidate className="space-y-4">
            <Select label={t('g_assembly')} value={f.assembly || asm.data?.[0]?.id || ''} onChange={(e) => setF({ ...f, assembly: e.target.value })}>
              {(asm.data ?? []).map((a) => <option key={a.id} value={a.id}>{pick(a.title, a.title_ar)} · {fmtD(a.held_at)}</option>)}
            </Select>
            <Input label={t('v2_question') + ' *'} value={f.question} onChange={(e) => setF({ ...f, question: e.target.value })} />
            <Input label={t('v2_question') + ' (AR)'} dir="rtl" value={f.question_ar} onChange={(e) => setF({ ...f, question_ar: e.target.value })} />
            {err && <p role="alert" className="ferr">{err}</p>}
          </form>
        )}
      </Modal>
    </Section>
  );
}

/* ---------- ODCO dashboard (Loi 112-12) ---------- */
function Odco() {
  const { t } = useI18n();
  const { tenant, refresh } = useSession();
  const toast = useToast();
  const print = usePrint();
  const pctx = usePCtx();
  const y = new Date().getFullYear();
  const members = useMembers();
  const asm = useList<AssemblyRec>('assemblies', { sort: '-held_at' });
  const batches = useList<RawBatchRec>('raw_batches', { filter: 'received_at >= {:a}', params: { a: (y - 1) + '-01-01 00:00:00' } });
  const camps = useList<DividendRec>('dividend_campaigns', { filter: 'status != "cancelled"', sort: '-created' });
  const sales = useList<SaleRec>('sales', { filter: 'created >= {:a}', params: { a: y + '-01-01 00:00:00' } });
  const certs = useList<CertRec>('certifications');
  const [busy, setBusy] = useState('');
  if (!tenant || !pctx) return <Section><Async q={members}>{() => null}</Async></Section>;

  const ms = members.data ?? [];
  const nM = ms.filter((m) => m.gender === 'm').length;
  const last = asm.data?.[0];
  const particip = last && ms.length ? Math.round(((last.attendees?.length ?? 0) / ms.length) * 100) : 0;
  const volOf = (yr: number) => (batches.data ?? []).filter((b) => String(b.received_at).startsWith(String(yr))).reduce((s, b) => s + b.qty, 0);
  const vol = volOf(y), volPrev = volOf(y - 1);
  const dVol = volPrev ? Math.round(((vol - volPrev) / volPrev) * 100) : null;
  const lastDiv = camps.data?.[0];
  const reserve = lastDiv ? (lastDiv.net_surplus > 0 ? lastDiv.legal_reserve : round2(lastDiv.surplus * 0.1)) : null;
  const totalShares = ms.reduce((s, m) => s + (Number(m.shares) || 0), 0);
  const dv = denomValidity(tenant);
  const docs = tenant.legal_docs ?? {};
  const done = LEGAL_DOCS.filter((k) => docs[k]).length;

  const toggle = async (k: string) => {
    setBusy(k);
    try { await pb.collection('tenants').update(tenant.id, { legal_docs: { ...docs, [k]: !docs[k] } }); await refresh(); }
    catch (e) { toast(errorText(toApiError(e), t), 'err'); }
    finally { setBusy(''); }
  };
  const report = () => {
    const d = odcoDoc(pctx, { y, vol, sales: (sales.data ?? []).reduce((s, x) => s + x.total, 0), reserve, assemblies: asm.data?.length ?? 0, certs: (certs.data ?? []).filter((c) => c.status === 'valid').length });
    print.open(d.title, d.body, d.dir);
  };
  const row = (l: string, v: ReactNode) => <div className="list-row"><span>{l}</span><b className="text-end">{v}</b></div>;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={<>{t('odco_members')} <span className="text-xs">({t('gender_m')} {nM} · {t('gender_f')} {ms.length - nM})</span></>} value={ms.length} />
        <Stat label={<>{t('odco_particip')}{last ? <span className="block truncate text-xs">{last.title}</span> : null}</>} value={particip + '%'} />
        <Stat label={<>{t('odco_volume')} <span className="text-xs">{dVol === null ? y : `${dVol >= 0 ? '+' : ''}${dVol}% vs ${y - 1}`}</span></>} value={fmtN(Math.round(vol))} unit="kg" />
        <Stat label={<>{t('odco_reserve')}{lastDiv && <span className="block text-xs">{t('v_season')} {lastDiv.season}</span>}</>} value={reserve === null ? '—' : fmtM(reserve)} />
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Section title={t('v2_law_card')}>
          {row(t('odco_category'), tenant.category ? 'صنف ' + tenant.category : '—')}
          {row(t('odco_capital_sub'), <span className="num">{fmtM(capitalSubscribed(pctx))}</span>)}
          <p className="-mt-1 pb-2 text-sm text-muted">{t('gm_shares')} : <span className="num">{totalShares} × {tenant.share_value || 100} MAD</span></p>
          {row(t('odco_capital_lib'), <span className="num">{fmtM(tenant.capital_liberated || 0)}</span>)}
          {row(t('odco_founders'), <Chip tone={ms.length >= 5 ? undefined : 'warn'}>{ms.length} / 5</Chip>)}
          {row(t('odco_denom'), dv ? (dv.expired ? <Chip tone="danger">{t('odco_denom_expired')}</Chip> : <span><span className="ltr">{dv.until}</span> · <span className="num">{dv.left}</span> {t('odco_denom_days')}</span>) : '—')}
          <p className="mt-3 text-sm text-muted">{t('v2_honest')}</p>
        </Section>
        <Section title={<>{t('odco_docs')} <span className="text-sm font-normal text-muted">({done}/{LEGAL_DOCS.length})</span></>}>
          {LEGAL_DOCS.map((k) => (
            <label key={k} className="list-row cursor-pointer">
              <span>{t(k)}</span>
              <input type="checkbox" className="h-5 w-5 accent-[var(--color-green)]" checked={!!docs[k]} disabled={busy === k} onChange={() => toggle(k)} />
            </label>
          ))}
        </Section>
      </div>
      <Button icon="print" onClick={report}>{t('odco_export').replace('🖨️ ', '')}</Button>
    </div>
  );
}
