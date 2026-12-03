import type { IconName } from '../ui/icons';

/** the v1 navigation (app.js NAV), same order, same permission per entry */
export const NAV: { to: string; label: string; icon: IconName; perm: string | null }[] = [
  { to: '/dash', label: 'nav_dash', icon: 'dash', perm: null },
  { to: '/intake', label: 'nav_intake', icon: 'intake', perm: 'intake.create' },
  { to: '/production', label: 'nav_prod', icon: 'production', perm: 'production.run' },
  { to: '/catalog', label: 'nav_catalog', icon: 'catalog', perm: 'recipe.manage' },
  { to: '/stock', label: 'nav_stock', icon: 'stock', perm: 'sale.create' },
  { to: '/finance', label: 'nav_finance', icon: 'finance', perm: 'finance.manage' },
  { to: '/certs', label: 'nav_certs', icon: 'certs', perm: 'cert.manage' },
  { to: '/passport', label: 'nav_pass', icon: 'passport', perm: 'passport.generate' },
  { to: '/gov', label: 'nav_gov', icon: 'gov', perm: 'assembly.manage' },
  { to: '/actes', label: 'nav_actes', icon: 'actes', perm: 'legal.manage' },
  { to: '/dividends', label: 'nav_div', icon: 'dividends', perm: 'dividend.run' },
  { to: '/docs', label: 'nav_docs', icon: 'docs', perm: null },
  { to: '/settings', label: 'nav_settings', icon: 'settings', perm: null },
];

/** platform owner (super_admin) sees the console, docs and settings only (as in v1) */
export const PLATFORM_NAV: typeof NAV = [
  { to: '/platform', label: 'plat_t', icon: 'platform', perm: null },
  { to: '/docs', label: 'nav_docs', icon: 'docs', perm: null },
  { to: '/settings', label: 'nav_settings', icon: 'settings', perm: null },
];

/** phone tab bar: the field jobs first, everything else under "Plus" */
export const TABBAR = ['/dash', '/intake', '/stock', '/passport'];
