/* Certifications vault (v1 vCerts): ONSSA / AOP / IGP / BIO / FAIR with expiry alerts and file. */
import { useI18n } from '../i18n';
import { fileUrl } from '../lib/pb';
import { daysUntil, fmtD } from '../lib/domain';
import type { CertRec } from '../lib/types';
import { CrudTable } from '../ui/CrudTable';
import { Button, Chip, PageHeader, useToast } from '../ui/kit';

const TYPES: CertRec['type'][] = ['ONSSA', 'AOP', 'IGP', 'BIO', 'FAIR'];

function certState(c: CertRec): 'expired' | 'soon' | 'valid' {
  const d = daysUntil(c.expires_at);
  if (c.status === 'expired' || c.status === 'revoked' || d < 0) return 'expired';
  return d < 60 ? 'soon' : 'valid';
}

export default function Certs() {
  const { t } = useI18n();
  const toast = useToast();
  const openFile = async (c: CertRec) => {
    const w = window.open('', '_blank');
    try { const u = await fileUrl(c, c.file); if (w) w.location.href = u; else window.location.href = u; }
    catch { w?.close(); toast(t('err'), 'err'); }
  };
  return (
    <>
      <PageHeader title={t('c_t')} sub={t('v2_certs_sub')} />
      <CrudTable<CertRec> collection="certifications" title={t('c_t')} icon="certs" list={{ sort: 'expires_at' }} blank={{ type: 'ONSSA', status: 'valid' }}
        fields={[
          { key: 'type', label: t('c_type'), type: 'select', options: TYPES.map((x) => ({ value: x, label: x })) },
          { key: 'ref_number', label: t('c_ref'), required: true, dir: 'ltr' },
          { key: 'label', label: t('fin_label') },
          { key: 'issued_at', label: t('v2_issued'), type: 'date' },
          { key: 'expires_at', label: t('c_exp'), type: 'date', required: true },
          { key: 'status', label: t('fin_status'), type: 'select', options: [{ value: 'valid', label: t('c_valid') }, { value: 'expired', label: t('c_expired') }, { value: 'revoked', label: t('v2_revoked') }] },
          { key: 'file', label: t('v2_cert_file'), type: 'file', hint: t('v2_cert_file_hint') },
        ]}
        cols={[
          { label: t('c_type'), cell: (c) => <>{c.type}<div className="text-sm font-normal text-muted">{c.label}</div></> },
          { label: t('c_ref'), cell: (c) => <span className="ltr">{c.ref_number}</span> },
          { label: t('c_exp'), cell: (c) => <span className="ltr">{fmtD(c.expires_at)}</span> },
          { label: t('fin_status'), cell: (c) => { const s = certState(c); const d = daysUntil(c.expires_at); return <Chip tone={s === 'expired' ? 'danger' : s === 'soon' ? 'warn' : undefined}>{t(s === 'expired' ? (c.status === 'revoked' ? 'v2_revoked' : 'c_expired') : s === 'soon' ? 'c_soon' : 'c_valid')}{s === 'soon' && <span className="num"> · {d} {t('odco_denom_days')}</span>}</Chip>; } },
        ]}
        extraActions={(c) => c.file ? <Button size="sm" kind="quiet" icon="download" aria-label={t('v2_cert_open') + ' ' + c.ref_number} onClick={() => openFile(c)} /> : null} />
    </>
  );
}
