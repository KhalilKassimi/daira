/// <reference path="../.tmp_pb_data/types.d.ts" />
/* ============================================================
   DAIRA v2 — security headers on every API response
   (security audit M-01 / M-02). The API serves JSON only, so its
   CSP forbids everything; the PocketBase admin UI (/_/) gets a
   policy that lets its own bundle run. `Server: Fly/...` is added
   by the Fly proxy after the app answers and cannot be removed here.
   ============================================================ */

routerUse((e) => {
  const h = e.response.header();
  const path = e.request.url.path || '';
  h.set('Strict-Transport-Security', 'max-age=63072000; includeSubDomains');
  h.set('X-Content-Type-Options', 'nosniff');
  h.set('X-Frame-Options', 'DENY');
  h.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  h.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  h.set('Cross-Origin-Opener-Policy', 'same-origin');
  if (path === '/_' || path.indexOf('/_/') === 0) {
    h.set('Content-Security-Policy',
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; " +
      "font-src 'self' data:; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'");
  } else if (path.indexOf('/api/files/') === 0) {
    // uploaded certificates (PDF / images) open in a browser tab: a deny-all
    // policy would stop the browser's own PDF/image viewer from showing them
    h.set('Content-Security-Policy', "frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
  } else {
    h.set('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
  }
  return e.next();
});
