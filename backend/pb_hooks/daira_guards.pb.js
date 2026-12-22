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

// relations must stay inside the record's own tenant (audit A4-08)
onRecordValidate((e) => {
  const REL = {
    proxies: { assembly: 'assemblies', member: 'members' },
    votes: { assembly: 'assemblies' },
    purchase_orders: { member: 'members', material: 'materials' },
  }[e.record.collection().name] || {};
  for (const field in REL) {
    const id = e.record.getString(field);
    if (!id) continue;
    let ok = false;
    try { ok = e.app.findRecordById(REL[field], id).getString('tenant') === e.record.getString('tenant'); } catch (_) {}
    if (!ok) throw new BadRequestError('VALIDATION', { [field]: 'unknown record' });
  }
  e.next();
}, 'proxies', 'votes', 'purchase_orders');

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

// ---- human codes are assigned by the server (never by the client) ----
// next free number in the tenant, so concurrent devices never collide and
// codes seeded or imported earlier are respected.
onRecordCreateRequest((e) => {
  const D = require(`${__hooks}/lib/daira.js`);
  const r = e.record;
  const col = r.collection().name;
  const tid = r.getString('tenant');
  const year = new Date().getFullYear();
  const spec = {
    members: { field: 'code', prefix: 'MBR-', width: 3 },
    purchase_orders: { field: 'po_code', prefix: 'BC-' + year + '-', width: 3 },
    assemblies: { field: 'pv_ref', prefix: 'PV-AG-' + year + '-', width: 2 },
  }[col];
  if (spec && tid) {
    let n = $app.countRecords(col, $dbx.hashExp({ tenant: tid })) + 1;
    for (let guard = 0; guard < 10000; guard++, n++) {
      const code = spec.prefix + D.pad(n, spec.width);
      if ($app.countRecords(col, $dbx.hashExp({ tenant: tid, [spec.field]: code })) === 0) { r.set(spec.field, code); break; }
    }
  }
  if (col === 'purchase_orders') {
    // "received" books an expense atomically: only POST /api/daira/purchase-orders/{id}/receive may set it
    if (r.getString('status') === 'received') throw new BadRequestError('VALIDATION', { status: 'create as ordered, then receive' });
    r.set('expense_id', '');
    r.set('total', D.round2(r.getFloat('qty') * r.getFloat('unit_price')));
  }
  e.next();
}, 'members', 'purchase_orders', 'assemblies');
