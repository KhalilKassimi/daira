/* Platform console (super_admin, v1 vPlatform): access requests → approve (credentials shown once)
   or reject; cooperatives enable / disable; owner password reset; export / import / demo reset.
   No self-service: a cooperative exists only after the owner approves its request here. */
import { useRef, useState } from 'react';
import { useI18n } from '../i18n';
import { daira, pb, toApiError } from '../lib/pb';
import { useDaira, useInvalidate, useList } from '../lib/data';
import { fmtD } from '../lib/domain';
import { copyText, downloadExport } from '../lib/download';
import type { AccessRequestRec, UserRec } from '../lib/types';
import { Async, Button, Chip, Empty, Modal, PageHeader, Section, errorText, useConfirm, useToast } from '../ui/kit';

interface TenantRow { id: string; code: string; name: string; name_ar: string; status: 'active' | 'disabled'; is_demo: boolean; created: string; members: number }
interface Cred { username: string; email?: string; password: string; tenantName: string; phone: string }

/** v1 credWaLink message; the login link points at this deployment */
function credWa(t: (k: string) => string, c: Cred) {
  const digits = String(c.phone || '').replace(/\D/g, '');
  const wa = digits.startsWith('0') ? '212' + digits.slice(1) : digits;
  // a manager with an email logs in with it: the PIN is a temporary code for the first login only
  const msg = c.email
    ? '🌿 Daira — ' + t('cred_t') + '\n🏢 ' + c.tenantName + '\n📧 ' + t('v2_cred_email') + ': ' + c.email + '\n🔑 ' + t('v2_cred_temp') + ': ' + c.password +
      '\nℹ️ ' + t('v2_cred_temp_note') + '\n🔗 ' + window.location.origin + '/login'
    : '🌿 Daira — ' + t('cred_t') + '\n🏢 ' + c.tenantName + '\n👤 ' + t('login_user') + ': ' + c.username + '\n🔑 ' + t('login_pin') + ': ' + c.password + '\n🔗 ' + window.location.origin + '/login';
  return 'https://wa.me/' + wa + '?text=' + encodeURIComponent(msg);
}

export default function Platform() {
  const { t } = useI18n();
  const toast = useToast();
  const { ask, node } = useConfirm();
  const invalidate = useInvalidate();
  const reqs = useList<AccessRequestRec>('access_requests', { filter: 'status = "pending"', sort: 'created' });
  const tenants = useDaira<TenantRow[]>(['console-tenants'], 'console/tenants');
  const [cred, setCred] = useState<Cred | null>(null);
  const [busy, setBusy] = useState('');
  const file = useRef<HTMLInputElement>(null);
  const refresh = () => invalidate(['access_requests', 'daira']);
  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    try { await fn(); } catch (e) { toast(errorText(toApiError(e), t), 'err'); } finally { setBusy(''); }
  };

  const approve = (r: AccessRequestRec) => run('a' + r.id, async () => {
    const { data } = await daira<{ tenant: { name: string }; credentials: { username: string; email?: string; password: string } }>('console/requests/' + r.id + '/approve', { method: 'POST', body: {} });
    setCred({ ...data.credentials, tenantName: data.tenant?.name || r.name, phone: r.adminPhone || r.phone });
    await refresh();
  });
  const reject = async (r: AccessRequestRec) => {
    if (!(await ask(t('v2_reject_q', { x: r.name })))) return;
    await run('r' + r.id, async () => { await daira('console/requests/' + r.id + '/reject', { method: 'POST', body: {} }); toast(t('v2_saved')); await refresh(); });
  };
  const setStatus = async (tn: TenantRow) => {
    const status = tn.status === 'active' ? 'disabled' : 'active';
    if (status === 'disabled' && !(await ask(t('v2_disable_q', { x: tn.code })))) return;
    await run('s' + tn.id, async () => { await daira('console/tenants/' + tn.id + '/status', { method: 'POST', body: { status } }); await refresh(); });
  };
  // irreversible: only offered for a disabled, non-demo cooperative; the code must be typed again
  const remove = async (tn: TenantRow) => {
    const typed = window.prompt(t('v2_delete_prompt', { x: tn.code }));
    if (typed === null) return;
    if (typed.trim() !== tn.code) { toast(t('v2_delete_prompt', { x: tn.code }), 'err'); return; }
    await run('d' + tn.id, async () => {
      await daira('console/tenants/' + tn.id + '/delete', { method: 'POST', body: { confirm: tn.code } });
      toast(t('v2_delete_done', { x: tn.code }));
      await refresh();
    });
  };
  const resetOwner = async (tn: TenantRow) => {
    if (!(await ask(t('v2_reset_owner_q', { x: tn.code })))) return;
    await run('p' + tn.id, async () => {
      const owner = await pb.collection('users').getFirstListItem<UserRec>(pb.filter('tenant = {:t} && is_owner = true', { t: tn.id }));
      const { data } = await daira<{ username: string; email?: string; password: string }>('console/users/' + owner.id + '/reset-password', { method: 'POST', body: {} });
      setCred({ ...data, tenantName: tn.name, phone: owner.phone });
    });
  };
  const doImport = (f: File) => run('import', async () => {
    let dump: unknown;
    try { dump = JSON.parse(await f.text()); } catch { throw new Error(t('req_import_err')); }
    const { data } = await daira<{ tenant: { name: string }; credentials: { username: string; password: string } }>('console/import', { method: 'POST', body: dump });
    setCred({ ...data.credentials, tenantName: data.tenant?.name ?? '', phone: '' });
    await refresh();
  });
  const demoReset = async () => {
    if (!(await ask(t('v2_demo_reset_note')))) return;
    await run('demo', async () => { await daira('console/demo-reset', { method: 'POST', body: {} }); toast(t('v2_saved')); await refresh(); });
  };

  return (
    <>
      {node}
      <PageHeader title={t('plat_t')} sub={t('plat_sub')} />
      <Section title={<>{t('plat_req')} {reqs.data && reqs.data.length > 0 && <Chip tone="warn">{reqs.data.length}</Chip>}</>}>
        <Async q={reqs} empty={(d) => d.length === 0 && <Empty title={t('v2_requests_none')} icon="platform" />}>
          {(d) => d.map((r) => (
            <div key={r.id} className="list-row flex-wrap">
              <div className="min-w-0 flex-1">
                <b>{r.name}</b>{r.name_ar && <span className="ms-2 text-muted" dir="rtl">{r.name_ar}</span>}
                <div className="text-sm text-muted">{r.sector} · {r.region}{r.province ? ' · ' + r.province : ''} · <span className="ltr">{fmtD(r.created)}</span></div>
                <div className="text-sm text-muted">{r.adminName} · <span className="ltr">{r.adminPhone || r.phone}</span>{r.email && <> · <span className="ltr">{r.email}</span></>}{r.email_used && <> <Chip tone="warn">{t('v2_email_dup')}</Chip></>}</div>
              </div>
              <div className="flex flex-none gap-2">
                <Button size="sm" kind="quiet" loading={busy === 'r' + r.id} onClick={() => reject(r)}>{t('plat_reject')}</Button>
                <Button size="sm" icon="check" loading={busy === 'a' + r.id} onClick={() => approve(r)}>{t('plat_approve')}</Button>
              </div>
            </div>
          ))}
        </Async>
      </Section>

      <Section className="mt-6" title={t('plat_sub')}>
        <Async q={tenants} empty={(d) => d.length === 0 && <Empty title={t('v2_none')} icon="platform" />}>
          {(d) => (
            <div className="overflow-x-auto">
              <table className="tbl stack">
                <thead><tr><th>{t('v2_code')}</th><th>{t('cat_name')}</th><th>{t('d_members')}</th><th>{t('fin_status')}</th><th><span className="sr-only">{t('v2_actions')}</span></th></tr></thead>
                <tbody>
                  {d.map((tn) => (
                    <tr key={tn.id}>
                      <td data-l=""><span className="ltr font-semibold">{tn.code}</span>{tn.is_demo && <Chip tone="muted">{t('v2_demo_chip')}</Chip>}</td>
                      <td data-l={t('cat_name')}>{tn.name}<div className="text-sm text-muted" dir="rtl">{tn.name_ar}</div></td>
                      <td data-l={t('d_members')} className="num">{tn.members}</td>
                      <td data-l={t('fin_status')}><Chip tone={tn.status === 'active' ? undefined : 'danger'}>{t(tn.status === 'active' ? 'v2_tenant_active' : 'v2_tenant_disabled')}</Chip></td>
                      <td data-l="">
                        <div className="flex flex-wrap justify-end gap-1">
                          <Button size="sm" kind="quiet" icon="download" aria-label={t('v2_export_tenant') + ' ' + tn.code} loading={busy === 'x' + tn.id}
                            onClick={() => run('x' + tn.id, () => downloadExport(tn.id, tn.code))} />
                          <Button size="sm" kind="quiet" icon="key" aria-label={t('plat_reset') + ' ' + tn.code} loading={busy === 'p' + tn.id} onClick={() => resetOwner(tn)} />
                          <Button size="sm" kind={tn.status === 'active' ? 'danger' : 'ghost'} loading={busy === 's' + tn.id} onClick={() => setStatus(tn)}>
                            {t(tn.status === 'active' ? 'v2_tenant_disable' : 'v2_tenant_enable')}
                          </Button>
                          {tn.status === 'disabled' && !tn.is_demo && (
                            <Button size="sm" kind="danger" icon="trash" loading={busy === 'd' + tn.id} onClick={() => remove(tn)}>{t('v2_tenant_delete')}</Button>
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

      <Section className="mt-6" title={t('data_t')}>
        <div className="grid gap-6 md:grid-cols-2">
          <div>
            <h3 className="font-semibold">{t('v2_import_new')}</h3>
            <p className="mb-3 text-sm text-muted">{t('v2_import_note')}</p>
            <input ref={file} type="file" accept="application/json,.json" className="sr-only" id="imp" tabIndex={-1} aria-label={t('v2_import_new')} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void doImport(f); }} />
            <Button kind="ghost" icon="upload" loading={busy === 'import'} onClick={() => file.current?.click()}>{t('data_import')}</Button>
          </div>
          <div>
            <h3 className="font-semibold">{t('data_reset')}</h3>
            <p className="mb-3 text-sm text-muted">{t('v2_demo_reset_note')}</p>
            <Button kind="danger" icon="sync" loading={busy === 'demo'} onClick={demoReset}>{t('data_reset')}</Button>
          </div>
        </div>
      </Section>
      <CredModal cred={cred} onClose={() => setCred(null)} />
    </>
  );
}

function CredModal({ cred, onClose }: { cred: Cred | null; onClose: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const copy = async () => {
    if (!cred) return;
    const text = cred.email
      ? `${t('v2_cred_email')}: ${cred.email}\n${t('v2_cred_temp')}: ${cred.password}`
      : `${t('login_user')}: ${cred.username}\n${t('login_pin')}: ${cred.password}`;
    toast((await copyText(text)) ? t('cred_copied') : t('err'), 'ok');
  };
  return (
    <Modal open={!!cred} onClose={onClose} title={t('cred_t')}
      footer={<>
        <Button kind="quiet" onClick={onClose}>{t('v2_close')}</Button>
        <Button kind="ghost" icon="copy" onClick={copy}>{t('v2_copy')}</Button>
        {cred && <a className="btn btn-wa" href={credWa(t, cred)} target="_blank" rel="noreferrer">{t('cred_send')}</a>}
      </>}>
      {cred && (
        <div className="space-y-3">
          <p className="rounded-2xl bg-saffron-soft px-4 py-3 text-[15px] text-saffron-text" role="alert">{t('v2_cred_once')}</p>
          <p className="font-semibold">{cred.tenantName}</p>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
            {cred.email
              ? <><dt className="text-muted">{t('v2_cred_email')}</dt><dd className="ltr break-all font-mono text-lg font-semibold">{cred.email}</dd></>
              : <><dt className="text-muted">{t('login_user')}</dt><dd className="ltr font-mono text-lg font-semibold">{cred.username}</dd></>}
            <dt className="text-muted">{cred.email ? t('v2_cred_temp') : t('login_pin')}</dt><dd className="ltr font-mono text-lg font-semibold">{cred.password}</dd>
          </dl>
          {cred.email && <p className="text-sm text-muted">{t('v2_cred_temp_note')} <span className="ltr">({t('v2_code')}: {cred.username})</span></p>}
        </div>
      )}
    </Modal>
  );
}
