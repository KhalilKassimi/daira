/// <reference path="../.tmp_pb_data/types.d.ts" />
/* ============================================================
   DAIRA v2 — server-side invariants that hold for EVERY write,
   whatever the path (REST API, custom route, admin UI, script).
   ============================================================ */

// ---- append-only ledgers: never updated, never deleted ----
// (the only exception is the sanctioned demo-tenant purge)
onRecordUpdate((e) => {
  throw new BadRequestError('LEDGER_APPEND_ONLY: ' + e.record.collection().name + ' entries cannot be modified');
}, 'member_ledger', 'inv_ledger');

onRecordDelete((e) => {
  const purging = $app.store().get('daira.purge');
  if (!purging || purging !== e.record.getString('tenant')) {
    throw new BadRequestError('LEDGER_APPEND_ONLY: ' + e.record.collection().name + ' entries cannot be deleted');
  }
  e.next();
}, 'member_ledger', 'inv_ledger');

// ---- Moroccan field validations (same regexes as v1) ----
onRecordValidate((e) => {
  const D = require(`${__hooks}/lib/daira.js`);
  const r = e.record;
  const errs = {};
  const cin = String(r.getString('cin') || '').trim().toUpperCase();
  if (cin) { r.set('cin', cin); if (!D.isCIN(cin)) errs.cin = 'CIN invalide (ex: AB123456)'; }
  const phone = D.normPhone(r.getString('phone'));
  if (phone) { r.set('phone', phone); if (!D.isPhoneMA(phone)) errs.phone = 'Téléphone marocain invalide (05/06/07 + 8 chiffres)'; }
  if (Object.keys(errs).length) {
    throw new BadRequestError('VALIDATION', errs);
  }
  e.next();
}, 'members');

onRecordValidate((e) => {
  const D = require(`${__hooks}/lib/daira.js`);
  const r = e.record;
  const errs = {};
  for (const f of ['phone', 'adminPhone']) {
    if (!r.collection().fields.getByName(f)) continue;
    const v = D.normPhone(r.getString(f));
    if (v) { r.set(f, v); if (!D.isPhoneMA(v)) errs[f] = 'Téléphone marocain invalide'; }
  }
  const ice = String(r.getString('ice') || '').trim();
  if (ice && /^[0-9]+$/.test(ice) && !D.isICE(ice)) errs.ice = 'ICE: 15 chiffres';
  const email = String(r.getString('email') || '').trim();
  if (email && !D.isEmail(email)) errs.email = 'Email invalide';
  const cin = String(r.getString('cin') || '').trim().toUpperCase();
  if (cin) { r.set('cin', cin); if (!D.isCIN(cin)) errs.cin = 'CIN invalide'; }
  if (Object.keys(errs).length) throw new BadRequestError('VALIDATION', errs);
  e.next();
}, 'tenants', 'access_requests');

onRecordValidate((e) => {
  const D = require(`${__hooks}/lib/daira.js`);
  const r = e.record;
  const phone = D.normPhone(r.getString('phone'));
  if (phone) {
    r.set('phone', phone);
    if (!D.isPhoneMA(phone)) throw new BadRequestError('VALIDATION', { phone: 'Téléphone marocain invalide' });
  }
  // platform admins have no tenant; everyone else must belong to one
  if (r.getString('role') !== 'super_admin' && !r.getString('tenant')) {
    throw new BadRequestError('VALIDATION', { tenant: 'tenant required' });
  }
  e.next();
}, 'users');

// a new public onboarding request always starts as pending
onRecordCreateRequest((e) => {
  e.record.set('status', 'pending');
  e.record.set('tenant_code', '');
  e.next();
}, 'access_requests');

// manager-created users always land in the manager's tenant
onRecordCreateRequest((e) => {
  const auth = e.auth;
  if (auth && auth.collection().name === 'users' && auth.getString('role') !== 'super_admin') {
    e.record.set('tenant', auth.getString('tenant'));
  }
  e.next();
}, 'users');
