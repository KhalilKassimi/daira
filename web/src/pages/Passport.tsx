/* Passport QR (v1 vPassport): pick a finished lot → passport card + signed QR + A4 poster. */
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useI18n } from '../i18n';
import { useList } from '../lib/data';
import { daira } from '../lib/pb';
import type { LotRec } from '../lib/types';
import { afficheDoc, type PassportData } from '../print/templates';
import { usePrint } from '../print/PrintProvider';
import { PassportCard, passportUrl } from '../ui/PassportCard';
import { Button, Empty, ErrorState, Loading, PageHeader, Section, Select, useToast } from '../ui/kit';

export default function Passport() {
  const { t } = useI18n();
  const print = usePrint();
  const toast = useToast();
  const lots = useList<LotRec>('finished_lots');
  const [pick, setPick] = useState('');
  const code = pick || lots.data?.[0]?.lot_code || '';
  const pp = useQuery({
    queryKey: ['daira', 'passport', code],
    enabled: !!code,
    queryFn: () => daira<PassportData>('passport/' + encodeURIComponent(code)),
  });
  const url = pp.data ? passportUrl(pp.data.data, String(pp.data.meta.sig ?? '')) : '';
  const [busy, setBusy] = useState(false);
  const poster = async () => {
    if (!pp.data) return;
    setBusy(true);
    try { const d = await afficheDoc(t, pp.data.data, url); print.open(d.title, d.body, d.dir); }
    catch { toast(t('err'), 'err'); }
    finally { setBusy(false); }
  };

  return (
    <>
      <PageHeader title={t('q_t')} />
      {lots.isPending ? <Loading /> : lots.error ? <ErrorState error={lots.error} onRetry={() => { void lots.refetch(); }} />
        : !lots.data?.length ? <Section><Empty title={t('v2_none')} icon="passport">{t('v2_pp_need_lot')}</Empty></Section> : (
          <div className="grid gap-6 xl:grid-cols-[minmax(0,320px)_minmax(0,1fr)]">
            <Section>
              <Select label={t('q_pick')} value={code} onChange={(e) => setPick(e.target.value)}>
                {lots.data.map((l) => <option key={l.id} value={l.lot_code}>{l.lot_code} · {l.product_name}</option>)}
              </Select>
              {pp.data && (
                <div className="mt-4 space-y-3">
                  <p className="text-sm text-muted">{t('q_scan')}</p>
                  <a className="ltr block break-all text-sm font-semibold text-green" href={url} target="_blank" rel="noreferrer">{url}</a>
                  <Button kind="ghost" block icon="print" loading={busy} onClick={poster}>{t('pr_affiche_t').replace('🖨️ ', '')}</Button>
                </div>
              )}
            </Section>
            <div>
              {pp.isPending && <Loading rows={4} />}
              {pp.error && <Section><ErrorState error={pp.error} onRetry={() => { void pp.refetch(); }} /></Section>}
              {pp.data && <PassportCard pp={pp.data.data} qr={url} />}
            </div>
          </div>
        )}
    </>
  );
}
