/* Dashboard (v1 vDash): KPIs, quick actions by permission, low stock, recent stock movements. */
import { Link } from 'react-router';
import { useSession } from '../auth/session';
import { useI18n } from '../i18n';
import { useList } from '../lib/data';
import { useMembers } from '../lib/hooks';
import { fmtD, fmtN } from '../lib/domain';
import type { InvLedgerRec, LotRec, RawBatchRec, SaleRec } from '../lib/types';
import { Async, Chip, Empty, PageHeader, Section, Stat } from '../ui/kit';
import { Icon, type IconName } from '../ui/icons';

const ACTIONS: [string, string, IconName, string][] = [
  ['/intake', 'd_new_intake', 'intake', 'intake.create'],
  ['/production', 'd_new_run', 'production', 'production.run'],
  ['/catalog', 'd_new_catalog', 'catalog', 'recipe.manage'],
  ['/finance', 'nav_finance', 'finance', 'finance.manage'],
  ['/actes', 'nav_actes', 'actes', 'legal.manage'],
  ['/stock', 'd_new_sale', 'stock', 'sale.create'],
  ['/gov/assemblies', 'd_new_assembly', 'gov', 'assembly.manage'],
];

export default function Dashboard() {
  const { t, pick } = useI18n();
  const { user, tenant, can } = useSession();
  const members = useMembers();
  const batches = useList<RawBatchRec>('raw_batches');
  const lots = useList<LotRec>('finished_lots');
  const sales = useList<SaleRec>('sales');
  const ledger = useList<InvLedgerRec>('inv_ledger');
  const lotById = new Map((lots.data ?? []).map((l) => [l.id, l]));
  const stock = (lots.data ?? []).reduce((s, l) => s + (l.qty_available || 0), 0);
  const salesTot = (sales.data ?? []).reduce((s, x) => s + (x.total || 0), 0);
  const low = (lots.data ?? []).filter((l) => l.qty_available > 0 && l.qty_available < 15);
  const acts = ACTIONS.filter((a) => can(a[3]));
  const dash = (q: { data?: unknown }, v: string) => (q.data ? v : '—');

  return (
    <>
      <PageHeader title={<>{t('d_welcome')}, {user?.name.split(' ')[0]}</>} sub={tenant ? `${pick(tenant.name, tenant.name_ar)} · ${tenant.region}` : undefined} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={t('d_members')} value={dash(members, String(members.data?.length ?? 0))} />
        <Stat label={t('d_batches')} value={dash(batches, String(batches.data?.length ?? 0))} />
        <Stat label={t('d_stock')} value={dash(lots, fmtN(Math.round(stock)))} />
        <Stat label={t('d_sales')} value={dash(sales, fmtN(Math.round(salesTot)))} />
      </div>

      {acts.length > 0 && (
        <>
          <h2 className="mb-3 mt-8 text-lg font-semibold">{t('d_actions')}</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {acts.map(([to, label, icon]) => (
              <Link key={to} to={to} className="card card-tap flex min-h-[96px] flex-col justify-between gap-3 no-underline">
                <span className="grid h-10 w-10 place-items-center rounded-full bg-sage text-green"><Icon name={icon} /></span>
                <span className="font-semibold">{t(label)}</span>
              </Link>
            ))}
          </div>
        </>
      )}

      {low.length > 0 && (
        <Section className="mt-8" title={<span className="flex items-center gap-2"><span className="text-saffron-text"><Icon name="alert" size={18} /></span>{t('d_lowstock')}</span>}>
          {low.map((l) => (
            <div key={l.id} className="list-row">
              <div><b>{l.product_name}</b><div className="ltr text-sm text-muted">{l.lot_code}</div></div>
              <Chip tone="warn"><span className="num">{fmtN(Math.round(l.qty_available))}</span> {l.unit}</Chip>
            </div>
          ))}
        </Section>
      )}

      <Section className="mt-8" title={t('d_recent')}>
        <Async q={ledger} rows={4} empty={(d) => d.length === 0 && <Empty title={t('v2_none')} icon="stock" />}>
          {(d) => d.slice(0, 6).map((e) => (
            <div key={e.id} className="list-row">
              <div className="min-w-0">
                <b className={`num ${e.change > 0 ? 'text-green' : ''}`}>{e.change > 0 ? '+' : ''}{fmtN(e.change)}</b> · {lotById.get(e.lot)?.product_name ?? ''}
                <div className="text-sm text-muted">{t('v2_reason_' + e.reason)} · <span className="ltr">{e.ref}</span> · <span className="ltr">{fmtD(e.created)}</span></div>
              </div>
              <Chip tone="muted">{e.actor}</Chip>
            </div>
          ))}
        </Async>
      </Section>
    </>
  );
}
