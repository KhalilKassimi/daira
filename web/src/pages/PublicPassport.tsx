/* Public Digital Product Passport — no login. /p/:code/:lot (also old #/p/… QR codes).
   ?sig= is checked by the server (HMAC) and shown as verified / not verified. */
import { Link, useParams, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { useI18n } from '../i18n';
import { daira } from '../lib/pb';
import type { PassportData } from '../print/templates';
import { PassportCard } from '../ui/PassportCard';
import { Empty, ErrorState, Loading } from '../ui/kit';
import { Mark } from '../ui/icons';
import { LangSwitch } from '../ui/LangSwitch';

export default function PublicPassport() {
  const { lot = '' } = useParams();
  const [sp] = useSearchParams();
  const sig = sp.get('sig') ?? '';
  const { t } = useI18n();
  const q = useQuery({
    queryKey: ['public-passport', lot, sig],
    queryFn: () => daira<PassportData>('passport/' + encodeURIComponent(lot), { query: sig ? { sig } : undefined }),
    retry: false,
  });
  const notFound = q.error && (q.error as { code?: string }).code === 'NOT_FOUND';

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="mx-auto flex w-full max-w-xl items-center justify-between px-4 py-4">
        <Link to="/" className="flex items-center gap-2.5 text-lg font-bold no-underline"><Mark />Daira</Link>
        <LangSwitch />
      </header>
      <main className="mx-auto w-full max-w-xl flex-1 px-4 pb-16">
        <h1 className="sr-only">{t('q_t')}</h1>
        {q.isPending && <Loading rows={4} />}
        {notFound && <div className="card"><Empty title={t('v2_pp_not_found')} icon="passport"><Link to="/" className="font-semibold text-green">{t('nav_home')}</Link></Empty></div>}
        {q.error && !notFound && <div className="card"><ErrorState error={q.error} onRetry={() => { void q.refetch(); }} /></div>}
        {q.data && <PassportCard pp={q.data.data} verified={sig ? q.data.meta.verified === true : null} />}
        <p className="mt-6 text-center text-sm text-muted">{t('made_in')} · Daira</p>
      </main>
    </div>
  );
}
