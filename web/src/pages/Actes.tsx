/* Official acts (v1 vActes): the Loi 112-12 paperwork, printed A4 / PDF.
   Daira prepares the documents; filing them stays with ODCO / the court registry. */
import { useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router';
import { useSession } from '../auth/session';
import { useI18n } from '../i18n';
import { useCrud, useList } from '../lib/data';
import { useMembers, usePCtx } from '../lib/hooks';
import { SECTORS, fmtD, fmtM, today } from '../lib/domain';
import type { AssemblyRec, MemberRec, ProxyRec } from '../lib/types';
import {
  attendanceDoc, convocationDoc, denomDoc, greffeDoc, proxyDoc, pvDoc, regLocalDoc, registerDoc, shareCertDoc, statutsDoc, subsDoc,
  type GreffeKind, type PDoc, type StatutsType,
} from '../print/templates';
import { usePrint } from '../print/PrintProvider';
import { Async, Button, Empty, Input, Loading, PageHeader, Section, Select, Tabs, errorText, useToast } from '../ui/kit';

type Tab = 'denom' | 'statuts' | 'subs' | 'shares' | 'greffe' | 'ag' | 'register';
const TABS: [Tab, string][] = [['denom', 'act_denom'], ['statuts', 'act_statuts'], ['subs', 'act_subs'], ['shares', 'act_shares'], ['greffe', 'act_greffe'], ['ag', 'act_ag'], ['register', 'act_register']];

export default function Actes() {
  const { t } = useI18n();
  const { tab = 'denom' } = useParams();
  const nav = useNavigate();
  const pctx = usePCtx();
  const print = usePrint();
  const show = (d: PDoc) => print.open(d.title, d.body, d.dir);
  return (
    <>
      <PageHeader title={t('act_t')} sub={t('v2_actes_sub')} />
      <Tabs<Tab> label={t('act_t')} value={tab as Tab} onChange={(v) => nav('/actes/' + (v === 'denom' ? '' : v), { replace: true })}
        options={TABS.map(([v, k]) => ({ value: v, label: t(k) }))} />
      {!pctx ? <Loading /> : tab === 'statuts' ? <Statuts show={show} /> : tab === 'subs' ? <Subs show={show} /> : tab === 'shares' ? <Shares show={show} />
        : tab === 'greffe' ? <Greffe show={show} /> : tab === 'ag' ? <AgFile show={show} /> : tab === 'register' ? <Register show={show} /> : <Denom show={show} />}
    </>
  );
}
type P = { show: (d: PDoc) => void };
const PrintBtn = ({ onClick, label }: { onClick: () => void; label?: string }) => {
  const { t } = useI18n();
  return <Button icon="print" onClick={onClick}>{label ?? t('act_print')}</Button>;
};

function Denom({ show }: P) {
  const { t } = useI18n();
  const { tenant, user } = useSession();
  const pctx = usePCtx();
  const [names, setNames] = useState([{ ar: tenant?.name_ar ?? '', lat: tenant?.name ?? '' }, { ar: '', lat: '' }, { ar: '', lat: '' }]);
  const [f, setF] = useState({ sector: tenant?.sector || SECTORS[0][0], province: tenant?.province ?? '', applicant: user?.name ?? '', cin: tenant?.cin ?? '', phone: tenant?.phone ?? '', capital: String(tenant?.capital_liberated || '') });
  if (!pctx) return null;
  return (
    <Section title={t('act_denom')}>
      <div className="space-y-4">
        {names.map((n, i) => (
          <div key={i} className="grid gap-3 sm:grid-cols-2">
            <Input label={`${t('act_name' + (i + 1))} (AR)`} dir="rtl" value={n.ar} onChange={(e) => setNames(names.map((x, j) => (j === i ? { ...x, ar: e.target.value } : x)))} />
            <Input label={`${t('act_name' + (i + 1))} · ${t('act_name_lat')}`} value={n.lat} onChange={(e) => setNames(names.map((x, j) => (j === i ? { ...x, lat: e.target.value } : x)))} />
          </div>
        ))}
        <div className="grid gap-3 sm:grid-cols-2">
          <Select label={t('ob_sector')} value={f.sector} onChange={(e) => setF({ ...f, sector: e.target.value })}>{SECTORS.map(([fr, ar]) => <option key={fr} value={fr}>{fr} / {ar}</option>)}</Select>
          <Input label={t('ob_province')} value={f.province} onChange={(e) => setF({ ...f, province: e.target.value })} />
          <Input label={t('act_applicant')} value={f.applicant} onChange={(e) => setF({ ...f, applicant: e.target.value })} />
          <Input label={t('gm_cin')} dir="ltr" value={f.cin} onChange={(e) => setF({ ...f, cin: e.target.value })} />
          <Input label={t('ob_phone')} dir="ltr" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
          <Input label={t('ob_capital_lib')} type="number" min="0" value={f.capital} onChange={(e) => setF({ ...f, capital: e.target.value })} />
        </div>
        <p className="text-sm text-muted">{t('v2_founders_min', { n: pctx.members.length })}</p>
        <PrintBtn onClick={() => show(denomDoc(pctx, { names, ...f, capital: Number(f.capital) || 0 }))} />
      </div>
    </Section>
  );
}

function Statuts({ show }: P) {
  const { t } = useI18n();
  const pctx = usePCtx();
  const [ty, setTy] = useState<StatutsType>('general');
  if (!pctx) return null;
  return (
    <Section title={t('act_statuts')}>
      <div className="max-w-md space-y-4">
        <Select label={t('act_coop_type')} value={ty} onChange={(e) => setTy(e.target.value as StatutsType)}>
          <option value="general">{t('act_type_general')}</option><option value="housing">{t('act_type_housing')}</option><option value="harmon">{t('act_type_harmon')}</option>
        </Select>
        <p className="text-sm text-muted">{t('v2_statuts_note')}</p>
        <PrintBtn onClick={() => show(statutsDoc(pctx, ty))} />
      </div>
    </Section>
  );
}

function Subs({ show }: P) {
  const { t } = useI18n();
  const pctx = usePCtx();
  if (!pctx) return null;
  const sv = pctx.tenant.share_value || 100;
  return (
    <Section title={t('act_subs')} actions={<PrintBtn onClick={() => show(subsDoc(pctx))} />}>
      <MemberTable ms={pctx.members} cols={[
        [t('act_shares_sub'), (m) => m.shares || 0], [t('act_shares_paid'), (m) => m.shares_paid || 0], [t('fin_amount'), (m) => fmtM((m.shares_paid || 0) * sv)],
      ]} />
    </Section>
  );
}

function Shares({ show }: P) {
  const { t } = useI18n();
  const pctx = usePCtx();
  const [mid, setMid] = useState('');
  if (!pctx) return null;
  const m = pctx.members.find((x) => x.id === mid) ?? pctx.members[0];
  return (
    <Section title={t('act_share_cert')}>
      {!pctx.members.length ? <Empty title={t('v2_none')} icon="users" /> : (
        <div className="max-w-md space-y-4">
          <Select label={t('v_member')} value={m?.id ?? ''} onChange={(e) => setMid(e.target.value)}>
            {pctx.members.map((x) => <option key={x.id} value={x.id}>{x.name} {x.firstname} — {x.shares || 0} {t('pr_parts')}</option>)}
          </Select>
          {m && <PrintBtn onClick={() => show(shareCertDoc(pctx, m))} />}
        </div>
      )}
    </Section>
  );
}

function Greffe({ show }: P) {
  const { t } = useI18n();
  const pctx = usePCtx();
  const [mod, setMod] = useState('');
  const [rad, setRad] = useState('');
  if (!pctx) return null;
  const g = (k: GreffeKind, x = '') => show(greffeDoc(pctx, k, x));
  return (
    <Section title={<>{t('act_greffe')} <span className="text-sm font-normal text-muted">— Arrêté 1369.16</span></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Input label={t('act_greffe_mod')} placeholder={t('v2_greffe_mod_ph')} value={mod} onChange={(e) => setMod(e.target.value)} />
        <Input label={t('act_greffe_rad')} placeholder={t('v2_greffe_rad_ph')} value={rad} onChange={(e) => setRad(e.target.value)} />
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <PrintBtn onClick={() => g('imm')} label={t('act_greffe_imm')} />
        <Button kind="ghost" icon="print" onClick={() => g('mod', mod)}>{t('act_greffe_mod')}</Button>
        <Button kind="ghost" icon="print" onClick={() => g('rad', rad)}>{t('act_greffe_rad')}</Button>
        <Button kind="ghost" icon="print" onClick={() => show(regLocalDoc(pctx))}>{t('act_greffe_official')}</Button>
      </div>
    </Section>
  );
}

function AgFile({ show }: P) {
  const { t, pick } = useI18n();
  const toast = useToast();
  const pctx = usePCtx();
  const asm = useList<AssemblyRec>('assemblies', { sort: '-held_at' });
  const members = useMembers();
  const [aid, setAid] = useState('');
  const a = asm.data?.find((x) => x.id === aid) ?? asm.data?.[0];
  const proxies = useList<ProxyRec>('proxies', { filter: a ? 'assembly = {:a}' : '', params: a ? { a: a.id } : undefined, sort: 'date' });
  const crud = useCrud('proxies');
  const [px, setPx] = useState({ member: '', proxy_to: '' });
  const addProxy = async (e: FormEvent) => {
    e.preventDefault();
    const m: MemberRec | undefined = members.data?.find((x) => x.id === (px.member || members.data?.[0]?.id));
    if (!m || !px.proxy_to.trim()) { toast(t('v2_err_check'), 'err'); return; }
    try {
      await crud.create.mutateAsync({ assembly: a?.id ?? '', member: m.id, member_name: `${m.name} ${m.firstname}`.trim(), proxy_to: px.proxy_to.trim(), date: today() + ' 12:00:00.000Z' });
      setPx({ member: '', proxy_to: '' }); toast(t('v2_saved'));
    } catch (er) { toast(errorText(er, t), 'err'); }
  };
  if (!pctx) return null;
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Section title={t('act_ag')}>
        <Async q={asm} empty={(d) => d.length === 0 && <Empty title={t('v2_none')} icon="gov">{t('v2_vote_need_asm')}</Empty>}>
          {(d) => a && (
            <div className="space-y-4">
              <Select label={t('g_assembly')} value={a.id} onChange={(e) => setAid(e.target.value)}>
                {d.map((x) => <option key={x.id} value={x.id}>{pick(x.title, x.title_ar)} — {fmtD(x.held_at)}</option>)}
              </Select>
              <div className="flex flex-wrap gap-2">
                <PrintBtn onClick={() => show(convocationDoc(pctx, a))} label={t('act_ag_conv')} />
                <Button kind="ghost" icon="print" onClick={() => show(attendanceDoc(pctx, a, proxies.data?.length ?? 0))}>{t('act_ag_att')}</Button>
                <Button kind="ghost" icon="print" onClick={() => show(pvDoc(pctx, a))}>{t('act_ag_pv')}</Button>
              </div>
            </div>
          )}
        </Async>
      </Section>
      <Section title={t('act_ag_proxy')} actions={a && <Button size="sm" kind="ghost" icon="print" onClick={() => show(proxyDoc(pctx, proxies.data ?? []))}>{t('act_print')}</Button>}>
        {a ? (
          <>
            {(proxies.data ?? []).map((p) => <div key={p.id} className="list-row"><span>{p.member_name} → <b>{p.proxy_to}</b></span><span className="ltr text-sm text-muted">{fmtD(p.date)}</span></div>)}
            {proxies.data && !proxies.data.length && <p className="py-2 text-muted">—</p>}
            <form onSubmit={addProxy} noValidate className="mt-4 grid gap-3 sm:grid-cols-2">
              <Select label={t('v_member')} value={px.member || members.data?.[0]?.id || ''} onChange={(e) => setPx({ ...px, member: e.target.value })}>
                {(members.data ?? []).map((m) => <option key={m.id} value={m.id}>{m.name} {m.firstname}</option>)}
              </Select>
              <Input label={t('v2_proxy_to')} value={px.proxy_to} onChange={(e) => setPx({ ...px, proxy_to: e.target.value })} />
              <Button type="submit" className="sm:col-span-2" loading={crud.create.isPending}>{t('v2_save')}</Button>
            </form>
          </>
        ) : <p className="text-muted">—</p>}
      </Section>
    </div>
  );
}

function Register({ show }: P) {
  const { t } = useI18n();
  const pctx = usePCtx();
  if (!pctx) return null;
  return (
    <Section title={t('act_register')} actions={<PrintBtn onClick={() => show(registerDoc(pctx))} />}>
      <MemberTable ms={pctx.members} cols={[
        [t('gm_fonction'), (m) => (m.fonction && m.fonction !== 'member' ? t('fo_' + m.fonction) : '—')], [t('act_shares_sub'), (m) => m.shares || 0],
        [t('gm_status'), (m) => t(m.status === 'active' ? 'st_active' : m.status === 'left' ? 'st_left' : 'v2_st_inactive')],
      ]} />
      <p className="mt-3 text-sm text-muted">{t('v2_register_note')}</p>
    </Section>
  );
}

function MemberTable({ ms, cols }: { ms: MemberRec[]; cols: [string, (m: MemberRec) => string | number][] }) {
  const { t } = useI18n();
  if (!ms.length) return <Empty title={t('v2_none')} icon="users" />;
  return (
    <div className="overflow-x-auto">
      <table className="tbl stack">
        <thead><tr><th>#</th><th>{t('gm_lastname')}</th><th>{t('gm_cin')}</th>{cols.map(([l]) => <th key={l}>{l}</th>)}</tr></thead>
        <tbody>
          {ms.map((m) => (
            <tr key={m.id}>
              <td data-l="#"><span className="ltr">{m.code}</span></td>
              <td data-l="" className="font-semibold">{m.name} {m.firstname}</td>
              <td data-l={t('gm_cin')}><span className="ltr">{m.cin || '—'}</span></td>
              {cols.map(([l, f]) => <td key={l} data-l={l} className="num">{f(m)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
