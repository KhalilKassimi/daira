import { lazy, Suspense, useEffect, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router';
import { useSession } from './auth/session';
import { useI18n } from './i18n';
import { Shell } from './app/Shell';
import { Loading, useToast } from './ui/kit';
import { useAutoFlush } from './pos/queue';
import { useInvalidate } from './lib/data';
import Landing from './pages/Landing';
import Login from './pages/Login';

const Onboard = lazy(() => import('./pages/Onboard'));
const PublicPassport = lazy(() => import('./pages/PublicPassport'));
const Dashboard = lazy(() => import('./pages/Dashboard'));
const Intake = lazy(() => import('./pages/Intake'));
const Production = lazy(() => import('./pages/Production'));
const Catalog = lazy(() => import('./pages/Catalog'));
const Stock = lazy(() => import('./pages/Stock'));
const Finance = lazy(() => import('./pages/Finance'));
const Certs = lazy(() => import('./pages/Certs'));
const Passport = lazy(() => import('./pages/Passport'));
const Gov = lazy(() => import('./pages/Gov'));
const Actes = lazy(() => import('./pages/Actes'));
const Dividends = lazy(() => import('./pages/Dividends'));
const Docs = lazy(() => import('./pages/Docs'));
const Settings = lazy(() => import('./pages/Settings'));
const Platform = lazy(() => import('./pages/Platform'));
const Welcome = lazy(() => import('./pages/Welcome'));

/** v1 used hash routes (#/p/T001/LOT…, #/dash). Old links and printed QR codes keep working. */
function LegacyHash() {
  const nav = useNavigate();
  const loc = useLocation();
  useEffect(() => {
    if (loc.hash.startsWith('#/')) nav(loc.hash.slice(1) || '/', { replace: true });
  }, [loc.hash, nav]);
  return null;
}

function RequireAuth({ children }: { children: ReactNode }) {
  const { status, user } = useSession();
  const loc = useLocation();
  if (status === 'loading') return <div className="mx-auto max-w-md p-8"><Loading /></div>;
  if (status === 'anon') return <Navigate to="/login" replace state={{ from: loc.pathname }} />;
  // a manager's first login is not finished until the password is chosen
  if (user?.must_set_password) return <Navigate to="/welcome" replace />;
  return <>{children}</>;
}

/** a module the role can't use sends back to the dashboard (v1 guard()) */
function Perm({ perm, children }: { perm: string; children: ReactNode }) {
  const { canSee, isPlatform } = useSession();
  const { t } = useI18n();
  const toast = useToast();
  const ok = !isPlatform && canSee(perm);
  useEffect(() => { if (!ok) toast(t('no_perm'), 'err'); }, [ok, toast, t]);
  return ok ? <>{children}</> : <Navigate to={isPlatform ? '/platform' : '/dash'} replace />;
}
function TenantOnly({ children }: { children: ReactNode }) {
  const { isPlatform } = useSession();
  return isPlatform ? <Navigate to="/platform" replace /> : <>{children}</>;
}
function PlatformOnly({ children }: { children: ReactNode }) {
  const { isPlatform } = useSession();
  return isPlatform ? <>{children}</> : <Navigate to="/dash" replace />;
}

/** drains the offline sales queue from anywhere in the app */
function SalesSync() {
  const toast = useToast();
  const { t } = useI18n();
  const invalidate = useInvalidate();
  const { user } = useSession();
  useAutoFlush(user?.id, undefined, (r) => {
    void invalidate(['sales', 'finished_lots', 'inv_ledger', 'daira']);
    if (r.sent) toast(t('v2_synced'));
    if (r.failed) toast(t('v2_err_stock'), 'err');
  });
  return null;
}

export default function App() {
  const { status } = useSession();
  return (
    <BrowserRouter>
      <LegacyHash />
      {status === 'ready' && <SalesSync />}
      <Suspense fallback={<div className="mx-auto max-w-md p-8"><Loading /></div>}>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/login" element={<Login />} />
          <Route path="/login/:tab" element={<Login />} />
          <Route path="/onboard" element={<Onboard />} />
          <Route path="/welcome" element={<Welcome />} />
          <Route path="/p/:code/:lot" element={<PublicPassport />} />
          <Route path="/p/:lot" element={<PublicPassport />} />
          <Route element={<RequireAuth><Shell /></RequireAuth>}>
            <Route path="/dash" element={<TenantOnly><Dashboard /></TenantOnly>} />
            <Route path="/intake/:tab?" element={<Perm perm="intake.create"><Intake /></Perm>} />
            <Route path="/production" element={<Perm perm="production.run"><Production /></Perm>} />
            <Route path="/catalog/:tab?" element={<Perm perm="recipe.manage"><Catalog /></Perm>} />
            <Route path="/stock/:tab?" element={<Perm perm="sale.create"><Stock /></Perm>} />
            <Route path="/finance/:tab?" element={<Perm perm="finance.manage"><Finance /></Perm>} />
            <Route path="/certs" element={<Perm perm="cert.manage"><Certs /></Perm>} />
            <Route path="/passport" element={<Perm perm="passport.generate"><Passport /></Perm>} />
            <Route path="/gov/:tab?" element={<Perm perm="assembly.manage"><Gov /></Perm>} />
            <Route path="/actes/:tab?" element={<Perm perm="legal.manage"><Actes /></Perm>} />
            <Route path="/dividends" element={<Perm perm="dividend.run"><Dividends /></Perm>} />
            <Route path="/docs" element={<Docs />} />
            <Route path="/settings" element={<Settings />} />
            <Route path="/platform" element={<PlatformOnly><Platform /></PlatformOnly>} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}
