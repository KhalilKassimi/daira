/* Ristournes (v1 vDividends): season + surplus → allocations pro rata to points,
   confirm (credits the members' ledger), individual slip, WhatsApp notice. */
import { useState } from 'react';
import { Link } from 'react-router';
import { useSession } from '../auth/session';
import { useI18n } from '../i18n';
import { useDomainAction, useList } from '../lib/data';
import { useMembers, usePCtx } from '../lib/hooks';
import { fmtM, fmtN, thisYear, waLink } from '../lib/domain';
import type { Allocation, DividendRec, RawBatchRec } from '../lib/types';
import { ficheDoc } from '../print/templates';
import { usePrint } from '../print/PrintProvider';
import { Async, Button, Chip, Empty, Input, PageHeader, Section, errorText, useConfirm, useToast } from '../ui/kit';

/** v1 waDividend text (Arabic), unchanged */
function noticeText(coop: string, season: string, a: Allocation) {
  return 'السلام عليكم،\nتنهي إدارة تعاونية ' + coop + ' إلى علمكم أنه تم حصر الفوائض السنوية (' + season +
    ')، وبلغت قيمة مردوداتكم الصافية: ' + a.amount + ' درهم.\nيرجى الحضور لمقر التعاونية لاستلام مستحقاتكم مصحوبين ببطاقة التعريف الوطنية.';
}

export default function Dividends() {
  const { t } = useI18n();
  const { tenant } = useSession();
  const toast = useToast();
  const print = usePrint();
  const pctx = usePCtx();
  const { ask, node } = useConfirm();
  const members = useMembers();
  const camps = useList<DividendRec>('dividend_campaigns', { filter: 'status != "cancelled"', sort: '-season,-created' });
  const [season, setSeason] = useState(String(thisYear()));
  const [surplus, setSurplus] = useState('');
  const batches = useList<RawBatchRec>('raw_batches', { filter: 'received_at >= {:a} && received_at <= {:b}', params: { a: season + '-01-01 00:00:00', b: season + '-12-31 23:59:59' }, enabled: /^\d{4}$/.test(season) });
  const calc = useDomainAction<{ season: string; surplus: number }, DividendRec>('dividends');
  const confirm = useDomainAction<{ id: string }>((v) => 'dividends/' + v.id + '/confirm');
  const cancel = useDomainAction<{ id: string }>((v) => 'dividends/' + v.id + '/cancel');
  const [cur, setCur] = useState('');
  const camp = camps.data?.find((c) => c.id === cur) ?? camps.data?.[0];

  const run = async () => {
    if (!(Number(surplus) > 0)) { toast(t('v2_err_check'), 'err'); return; }
    try { const c = await calc.mutateAsync({ season, surplus: Number(surplus) }); setCur(c.id); toast(t('v2_div_calculated')); }
    catch (e) { toast(errorText(e, t), 'err'); }
  };
  const doConfirm = async (c: DividendRec) => {
    if (!(await ask(t('v2_div_confirm_q', { y: c.season, amount: fmtM(c.surplus) })))) return;
    try { await confirm.mutateAsync({ id: c.id }); toast(t('v_confirmed')); } catch (e) { toast(errorText(e, t), 'err'); }
  };
  const doCancel = async (c: DividendRec) => {
    if (!(await ask(t('v2_div_cancel_q', { y: c.season })))) return;
    try { await cancel.mutateAsync({ id: c.id }); setCur(''); toast(t('v2_saved')); } catch (e) { toast(errorText(e, t), 'err'); }
  };
  const fiche = (c: DividendRec, a: Allocation) => {
    if (!pctx) return;
    const own = (batches.data ?? []).filter((b) => b.member === a.member_id && c.season === season);
    const d = ficheDoc(pctx, c, a, own);
    print.open(d.title, d.body, d.dir);
  };
  const phone = (id: string) => members.data?.find((m) => m.id === id)?.phone ?? '';

  return (
    <>
      {node}
      <PageHeader title={t('v_t')} />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,340px)_minmax(0,1fr)]">
        <div className="space-y-6">
          <Section>
            <div className="space-y-4">
              <Input label={t('v_season')} inputMode="numeric" maxLength={4} value={season} onChange={(e) => setSeason(e.target.value.replace(/\D/g, ''))} />
              <Input label={t('v_surplus')} type="number" inputMode="decimal" min="0" step="any" value={surplus} onChange={(e) => setSurplus(e.target.value)} />
              <Button block icon="dividends" loading={calc.isPending} onClick={run}>{t('v_calc')}</Button>
              <p className="text-sm text-muted">{t('v_how')}</p>
              <p className="text-sm text-muted">{t('v2_div_art69')} <Link className="font-semibold text-green" to="/finance/surplus">{t('fin_surplus')}</Link></p>
            </div>
          </Section>
          {(camps.data?.length ?? 0) > 1 && (
            <Section title={t('v2_campaigns')}>
              {camps.data?.map((c) => (
                <button key={c.id} type="button" onClick={() => setCur(c.id)} aria-pressed={camp?.id === c.id}
                  className={`list-row w-full cursor-pointer text-start ${camp?.id === c.id ? 'font-semibold' : ''}`}>
                  <span>{c.season}</span><span className="num">{fmtM(c.surplus)}</span>
                </button>
              ))}
            </Section>
          )}
        </div>
        <Section title={camp ? <span className="flex flex-wrap items-center gap-2">{t('v_season')} {camp.season} · <span className="num">{fmtM(camp.surplus)}</span><Chip tone={camp.status === 'confirmed' ? undefined : 'warn'}>{t('v2_camp_' + camp.status)}</Chip></span> : t('v_t')}
          actions={camp?.status === 'calculated' && (
            <div className="flex gap-2">
              <Button size="sm" kind="quiet" loading={cancel.isPending} onClick={() => doCancel(camp)}>{t('v2_cancel')}</Button>
              <Button size="sm" icon="check" loading={confirm.isPending} onClick={() => doConfirm(camp)}>{t('v_confirm')}</Button>
            </div>
          )}>
          <Async q={camps} empty={(d) => d.length === 0 && <Empty title={t('v2_none')} icon="dividends">{t('v_how')}</Empty>}>
            {() => camp && (
              <div className="overflow-x-auto">
                <table className="tbl stack">
                  <thead><tr><th>{t('v_member')}</th><th>{t('v_points')}</th><th>{t('v_share')}</th><th>{t('v_amount')}</th><th><span className="sr-only">{t('v2_actions')}</span></th></tr></thead>
                  <tbody>
                    {(camp.allocations ?? []).map((a) => (
                      <tr key={a.member_id}>
                        <td data-l="" className="font-semibold">{a.member_name}</td>
                        <td data-l={t('v_points')} className="num">{fmtN(a.points)}</td>
                        <td data-l={t('v_share')} className="num">{a.share_pct} %</td>
                        <td data-l={t('v_amount')} className="num font-semibold">{fmtM(a.amount)}</td>
                        <td data-l="">
                          <div className="flex justify-end gap-1">
                            <Button size="sm" kind="quiet" icon="print" aria-label={t('pr_fiche_t') + ' ' + a.member_name} onClick={() => fiche(camp, a)} />
                            {camp.status === 'confirmed' && (
                              <a className="btn btn-wa btn-sm" target="_blank" rel="noreferrer" href={waLink(phone(a.member_id), noticeText(tenant?.name ?? '', camp.season, a))}
                                aria-label={t('wa_dividend') + ' ' + a.member_name}>WA</a>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Async>
        </Section>
      </div>
    </>
  );
}
