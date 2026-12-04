/* Documentation (v1 vDocs): the cooperator's guide + where each printable document lives. */
import { Link } from 'react-router';
import { useSession } from '../auth/session';
import { useI18n } from '../i18n';
import { PageHeader, Section } from '../ui/kit';
import { Icon } from '../ui/icons';

/** the 15 printable documents and the screen that prints each one */
const PRINTABLES: [string, string, string][] = [
  ['pr_ticket_t', '/intake', 'intake.create'],
  ['pr_pv_t', '/gov/assemblies', 'assembly.manage'],
  ['pr_affiche_t', '/passport', 'passport.generate'],
  ['pr_fiche_t', '/dividends', 'dividend.run'],
  ['odco_export', '/gov/odco', 'assembly.manage'],
  ['act_denom', '/actes', 'legal.manage'],
  ['act_statuts', '/actes/statuts', 'legal.manage'],
  ['act_subs', '/actes/subs', 'legal.manage'],
  ['act_share_cert', '/actes/shares', 'legal.manage'],
  ['act_greffe', '/actes/greffe', 'legal.manage'],
  ['act_greffe_official', '/actes/greffe', 'legal.manage'],
  ['act_ag_conv', '/actes/ag', 'legal.manage'],
  ['act_ag_att', '/actes/ag', 'legal.manage'],
  ['act_ag_proxy', '/actes/ag', 'legal.manage'],
  ['act_register', '/actes/register', 'legal.manage'],
];
const clean = (s: string) => s.replace(/^🖨️\s*/, '');

export default function Docs() {
  const { t } = useI18n();
  const { canSee, isPlatform } = useSession();
  return (
    <>
      <PageHeader title={t('docs_guide_t')} sub={t('docs_guide_d')} />
      <div className="grid gap-4 md:grid-cols-2">
        {[1, 2, 3, 4].map((n) => (
          <Section key={n} title={t('doc_g' + n)}>
            <p className="text-[15px] leading-relaxed text-muted">{t('doc_g' + n + '_d')}</p>
          </Section>
        ))}
      </div>
      <Section className="mt-6" title={t('doc_templates')}>
        <p className="mb-2 text-sm text-muted">{t('v2_docs_print_note')}</p>
        <ul>
          {PRINTABLES.map(([k, to, perm]) => {
            const ok = !isPlatform && canSee(perm);
            return (
              <li key={k} className="list-row">
                <span className="flex items-center gap-3"><span className="text-green"><Icon name="print" size={18} /></span>{clean(t(k))}</span>
                {ok ? <Link to={to} className="btn btn-ghost btn-sm">{t('v2_open')}</Link> : <span className="text-sm text-muted">{t('v2_role_needed')}</span>}
              </li>
            );
          })}
        </ul>
      </Section>
      <p className="mt-6 text-sm text-muted">{t('v2_honest')}</p>
    </>
  );
}
