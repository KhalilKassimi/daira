#!/usr/bin/env node
/* DAIRA v2 backend smoke test — run against a local or deployed PocketBase.
   Usage: node backend/scripts/smoke-test.mjs [baseUrl]
   Needs the demo seed (T001) and the platform admin password in
   DAIRA_ADMIN_PASSWORD (required, no default).
   Creates one extra test cooperative through the moderated flow. */
const B = (process.argv[2] || process.env.DAIRA_API || 'http://127.0.0.1:8090').replace(/\/$/, '');
const ADMIN_PW = process.env.DAIRA_ADMIN_PASSWORD;
if (!ADMIN_PW) { console.error('set DAIRA_ADMIN_PASSWORD'); process.exit(2); }
const results = [];
const ok = (name, cond, detail) => { results.push({ name, pass: !!cond, detail }); console.log((cond ? 'PASS ' : 'FAIL ') + name + (detail && !cond ? '  → ' + detail : '')); };

async function req(method, path, { token, body, raw } = {}) {
  const res = await fetch(B + path, {
    method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: token } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null; try { json = JSON.parse(text); } catch { /* not json */ }
  return { status: res.status, json, text };
}
const login = async (identity, password) => {
  let r = await req('POST', '/api/collections/users/auth-with-password', { body: { identity, password } });
  // logins are limited to 10 per minute per IP: wait instead of failing
  for (let i = 0; i < 5 && r.status === 429; i++) {
    await new Promise((res) => setTimeout(res, 15000));
    r = await req('POST', '/api/collections/users/auth-with-password', { body: { identity, password } });
  }
  if (r.status === 401 && r.json?.mfaId) return adminSecondStep(r.json.mfaId);
  return r.json && r.json.token;
};
// The platform admin also needs an emailed code (docs/PLATFORM-ADMIN-OTP.md).
// Local runs: DAIRA_OTP_CAPTURE_DIR = folder where a local-only mail hook writes
// otp_<otpId>.json; otherwise the code is asked for on the terminal.
async function adminSecondStep(mfaId) {
  const o = await req('POST', '/api/daira/login-code', { body: { mfaId } });
  const otpId = o.json?.data?.otpId;
  if (!otpId) return null;
  let code = '';
  const dir = process.env.DAIRA_OTP_CAPTURE_DIR;
  if (dir) {
    const { readFileSync, existsSync } = await import('node:fs');
    const f = dir.replace(/[\\/]$/, '') + '/otp_' + otpId + '.json';
    for (let i = 0; i < 40 && !existsSync(f); i++) await new Promise((r) => setTimeout(r, 250));
    code = existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')).code : '';
  } else {
    const rl = (await import('node:readline/promises')).createInterface({ input: process.stdin, output: process.stdout });
    code = (await rl.question('emailed admin code: ')).trim();
    rl.close();
  }
  const r = await req('POST', '/api/collections/users/auth-with-otp', { body: { otpId, password: code, mfaId } });
  return r.json && r.json.token;
}
const list = async (token, col, filter = '') =>
  (await req('GET', `/api/collections/${col}/records?perPage=500${filter ? '&filter=' + encodeURIComponent(filter) : ''}`, { token })).json;
const near = (a, b) => Math.abs(a - b) < 1e-6;

(async () => {
  // ---- health ----
  const h = await req('GET', '/health');
  ok('health endpoint returns DB ok', h.status === 200 && h.json.db === 'ok', h.text);

  // ---- start from a fresh demo tenant so the run is repeatable ----
  const sa0 = await login('admin', ADMIN_PW);
  const rs = await req('POST', '/api/daira/console/demo-reset', { token: sa0 });
  ok('demo reset (repeatable run)', rs.status === 200 && rs.json?.data?.tenant === 'T001', rs.text);
  const ds = await req('GET', '/api/daira/demo-summary');
  ok('public demo summary = seeded figures (1 215 kg, 12 members, 950 MAD)',
    ds.status === 200 && near(ds.json.data.intake_kg, 1215) && ds.json.data.members === 12 && near(ds.json.data.sales_mad, 950), ds.text);

  // ---- logins ----
  // The public demo logins (printed on the login page) are read-only viewers
  // (security audit H-01). Write tests run as a temporary manager + supervisor
  // that the platform admin creates in T001 and deletes at the end.
  const demo = await login('T001', '123456');
  const demoSup = await login('T001-sup', '123456');
  const sa = sa0; // one admin login: auth is rate-limited to 10/min per IP
  ok('demo login T001 works', !!demo);
  ok('demo login T001-sup works', !!demoSup);
  ok('platform admin login works', !!sa);
  const dme = await req('GET', '/api/daira/me', { token: demo });
  ok('demo users are read-only viewers (only member.read)', dme.json?.data?.user?.role === 'viewer' && dme.json.data.permissions.join() === 'member.read', JSON.stringify(dme.json?.data?.permissions));
  const T1 = dme.json.data.tenant.id;
  const tmpPw = 'Smk-' + crypto.randomUUID();
  const stamp = Date.now().toString(36);
  const mkUser = (role) => req('POST', '/api/collections/users/records', { token: sa, body: { username: 'smoke-' + role + '-' + stamp, name: 'Smoke ' + role, role, tenant: T1, password: tmpPw, passwordConfirm: tmpPw } });
  const tmpM = await mkUser('manager'), tmpS = await mkUser('supervisor');
  ok('platform admin creates temporary test accounts in T001', tmpM.status === 200 && tmpS.status === 200, tmpM.text + tmpS.text);
  const mgr = await login(tmpM.json.username, tmpPw);
  const sup = await login(tmpS.json.username, tmpPw);
  const me = await req('GET', '/api/daira/me', { token: mgr });
  ok('/me returns tenant T001 + permissions', me.json?.data?.tenant?.code === 'T001' && me.json.data.permissions.includes('dividend.run'));

  // ---- read-only demo (H-01) ----
  const dMembers = await list(demo, 'members');
  ok('demo can read its cooperative (12 members)', dMembers.totalItems === 12, String(dMembers.totalItems));
  const dLots = (await list(demo, 'finished_lots')).items;
  const w1 = await req('POST', '/api/collections/members/records', { token: demo, body: { tenant: T1, code: 'X', name: 'Intrus démo', status: 'active' } });
  const w2 = await req('PATCH', '/api/collections/members/records/' + dMembers.items[0].id, { token: demo, body: { name: 'Modifié' } });
  const w3 = await req('DELETE', '/api/collections/members/records/' + dMembers.items[0].id, { token: demo });
  ok('demo cannot create / update / delete a member', w1.status >= 400 && w2.status >= 400 && w3.status >= 400, [w1.status, w2.status, w3.status].join());
  const w4 = await req('POST', '/api/daira/sales', { token: demoSup, body: { items: [{ lotId: dLots[0].id, qty: 1 }], idempotencyKey: 'demo-' + stamp } });
  const w5 = await req('POST', '/api/daira/intake', { token: demo, body: { memberId: dMembers.items[0].id, qty: 1, grade: 'A' } });
  ok('demo cannot sell or record an intake (403)', w4.status === 403 && w5.status === 403, [w4.status, w5.status].join());
  const dUsers = (await list(demo, 'users')).items;
  const w6 = await req('PATCH', '/api/collections/users/records/' + dme.json.data.user.id, { token: demo, body: { oldPassword: '123456', password: 'hijack123', passwordConfirm: 'hijack123' } });
  const supRec = dUsers.find((u) => u.username === 'T001-sup');
  const w7 = supRec ? await req('PATCH', '/api/collections/users/records/' + supRec.id, { token: demo, body: { password: 'hijack123', passwordConfirm: 'hijack123' } }) : { status: 0 };
  const w8 = await req('POST', '/api/collections/users/records', { token: demo, body: { username: 'x-' + stamp, role: 'member', tenant: T1, password: 'hijack123', passwordConfirm: 'hijack123' } });
  ok('demo cannot change its password, reset another, or add a user', w6.status >= 400 && w7.status >= 400 && w8.status >= 400, [w6.status, w7.status, w8.status].join());
  const w9 = await req('PATCH', '/api/collections/tenants/records/' + T1, { token: demo, body: { name: 'Hacked' } });
  const w10 = await req('GET', '/api/daira/export', { token: demo });
  ok('demo cannot edit the cooperative or export it', w9.status >= 400 && w10.status === 403, [w9.status, w10.status].join());
  ok('demo still logs in with the public password after the attempts', !!(await login('T001', '123456')) && !!(await login('T001-sup', '123456')));

  // ---- seed sanity ----
  const members = await list(mgr, 'members');
  const batches = await list(mgr, 'raw_batches');
  const lots = await list(mgr, 'finished_lots');
  ok('seed: 12 members, ≥12 intake batches', members.totalItems === 12 && batches.totalItems >= 12, `${members.totalItems}/${batches.totalItems}`);
  // 6 × 60 kg × 0.22 × (1 − 8%) = 72.864 flacons, minus the 10 sold at the souk
  const lot = lots.items.find((l) => /-LOT-\d{4}-0001$/.test(l.lot_code));
  const souk = (await list(mgr, 'inv_ledger', `lot = "${lot.id}" && reason = "sale" && change = -10`)).totalItems;
  ok('seed: run output = 6×60 kg × 0.22 × (1 − 8%) = 72.864, souk sale −10', near(lot.qty_produced, 72.864) && souk >= 1, `${lot.qty_produced} / ${souk}`);

  // ---- idempotency ----
  const key = 'smoke-' + Date.now();
  const s1 = await req('POST', '/api/daira/sales', { token: mgr, body: { items: [{ lotId: lot.id, qty: 2 }], channel: 'POS', payment: 'CASH', idempotencyKey: key } });
  const s2 = await req('POST', '/api/daira/sales', { token: mgr, body: { items: [{ lotId: lot.id, qty: 2 }], channel: 'POS', payment: 'CASH', idempotencyKey: key } });
  const lotAfter = (await req('GET', `/api/collections/finished_lots/records/${lot.id}`, { token: mgr })).json;
  ok('sale created (201)', s1.status === 201, s1.text);
  ok('duplicate idempotency key returns the ORIGINAL sale', s2.status === 200 && s2.json?.data?.id === s1.json?.data?.id && s2.json.meta.duplicate === true, s2.text);
  ok('duplicate key decremented stock only once', near(lotAfter.qty_available, lot.qty_available - 2), String(lotAfter.qty_available));

  // ---- negative stock ----
  const big = await req('POST', '/api/daira/sales', { token: mgr, body: { items: [{ lotId: lot.id, qty: 100000 }], idempotencyKey: 'neg-' + Date.now() } });
  const lotAfter2 = (await req('GET', `/api/collections/finished_lots/records/${lot.id}`, { token: mgr })).json;
  ok('negative stock rejected with 409 STOCK_INSUFFICIENT', big.status === 409 && big.json?.error?.code === 'STOCK_INSUFFICIENT', big.text);
  ok('rejected sale left stock untouched', near(lotAfter2.qty_available, lotAfter.qty_available));
  const inv = (await req('GET', '/api/daira/inventory', { token: mgr })).json.data;
  ok('stock cache matches the append-only ledger', inv.every((l) => near(l.qty_available, l.ledger_qty)));

  // ---- append-only ledger ----
  const led = await list(mgr, 'inv_ledger');
  const patch = await req('PATCH', `/api/collections/inv_ledger/records/${led.items[0].id}`, { token: mgr, body: { change: 999 } });
  ok('ledger cannot be edited through the API', patch.status === 403 || patch.status === 404 || patch.status === 400, patch.text);
  const directBatch = await req('POST', '/api/collections/raw_batches/records', { token: mgr, body: { tenant: T1, batch_code: 'X', member: members.items[0].id, material: batches.items[0].material, grade: 'A', status: 'available', received_at: '2026-01-01 00:00:00Z' } });
  ok('raw batches cannot be created bypassing /intake', directBatch.status >= 400, directBatch.text);

  // ---- RBAC ----
  const supDiv = await req('POST', '/api/daira/dividends', { token: sup, body: { season: '2026', surplus: 1000 } });
  ok('supervisor cannot run dividends (403)', supDiv.status === 403, supDiv.text);
  const supIntake = await req('POST', '/api/daira/intake', { token: sup, body: { memberId: members.items[0].id, materialId: batches.items[0].material, qty: 10, grade: 'A' } });
  ok('supervisor can record an intake (201)', supIntake.status === 201, supIntake.text);
  const credit = (await list(mgr, 'member_ledger', `ref = "${supIntake.json?.data?.batch_code}"`)).items[0];
  ok('intake credits member ledger = qty × base × priceFactor(A)', credit && near(credit.amount, 10 * 25.3), JSON.stringify(credit));

  // ---- moderated onboarding + tenant isolation ----
  const selfApprove = await req('POST', '/api/collections/access_requests/records', { body: { name: 'Coop Fake', phone: '0612345678', adminName: 'X', status: 'approved' } });
  ok('a request cannot approve itself (status in body rejected)', selfApprove.status === 400, selfApprove.text);
  const noEmail = await req('POST', '/api/collections/access_requests/records', { body: { name: 'Coop No Email', phone: '0612345678', adminName: 'X' } });
  ok('an access request needs the manager email', noEmail.status === 400, noEmail.text);
  const ownerEmail = 'smoke-owner-' + stamp + '@daira.local';
  const anonReq = await req('POST', '/api/collections/access_requests/records', { body: { name: 'Coopérative Test Isolation', phone: '0612345678', adminName: 'Test Owner', email: ownerEmail } });
  ok('public can submit an access request', anonReq.status === 200, anonReq.text);
  const anonList = await req('GET', '/api/collections/access_requests/records');
  ok('public cannot list access requests', (anonList.json?.items || []).length === 0);
  const pending = (await list(sa, 'access_requests', `id = "${anonReq.json?.id}"`)).items[0];
  ok('submitted request is forced to pending (no self-approval)', pending?.status === 'pending', JSON.stringify(pending));
  const appr = await req('POST', `/api/daira/console/requests/${anonReq.json.id}/approve`, { token: sa, body: { pin: 'test123456' } });
  ok('owner approves in console → tenant + credentials', appr.status === 201 && appr.json.data.credentials.username, appr.text);
  const mgrApproveTry = await req('POST', `/api/daira/console/requests/${anonReq.json.id}/approve`, { token: mgr });
  ok('a cooperative manager cannot use the console (403)', mgrApproveTry.status === 403);
  // first login of the new manager: email + temporary code → emailed code → own password
  ok('new owner cannot log in with the cooperative code', !(await login(appr.json.data.credentials.username, 'test123456')));
  const firstTok = await login(ownerEmail, 'test123456');
  const ownerPw = 'smoke-' + stamp + '-pw';
  const fp = firstTok && await req('POST', '/api/daira/account/first-password', { token: firstTok, body: { password: ownerPw, passwordConfirm: ownerPw } });
  ok('new owner: first login by email + codes, then own password', fp?.status === 200, fp?.text);
  const other = await login(ownerEmail, ownerPw);
  ok('new cooperative owner can log in (email + password)', !!other);
  const guessMember = await req('GET', `/api/collections/members/records/${members.items[0].id}`, { token: other });
  const guessSale = await req('GET', `/api/collections/sales/records/${s1.json.data.id}`, { token: other });
  ok('isolation: guessed T001 member id → 404 for another tenant', guessMember.status === 404, guessMember.text);
  ok('isolation: guessed T001 sale id → 404 for another tenant', guessSale.status === 404, guessSale.text);
  const otherList = await list(other, 'members');
  ok('isolation: other tenant lists 0 members', otherList.totalItems === 0, String(otherList.totalItems));
  const crossCreate = await req('POST', '/api/collections/members/records', { token: other, body: { tenant: T1, code: 'MBR-999', name: 'Intrus', status: 'active' } });
  ok('isolation: cannot create a record inside T001', crossCreate.status >= 400, crossCreate.text);
  const crossIntake = await req('POST', '/api/daira/intake', { token: other, body: { tenant: T1, memberId: members.items[0].id, materialId: batches.items[0].material, qty: 1 } });
  ok('isolation: cross-tenant domain call → 403 TENANT_ISOLATION', crossIntake.status === 403 && crossIntake.json.error.code === 'TENANT_ISOLATION', crossIntake.text);
  const crossSale = await req('POST', '/api/daira/sales', { token: other, body: { items: [{ lotId: lot.id, qty: 1 }], idempotencyKey: 'x-' + Date.now() } });
  ok('isolation: selling another tenant\'s lot → 404', crossSale.status === 404, crossSale.text);
  const crossTenant = await req('GET', `/api/collections/tenants/records/${T1}`, { token: other });
  ok('isolation: cannot read T001 tenant record', crossTenant.status === 404);

  // ---- validations ----
  const badCin = await req('POST', '/api/collections/members/records', { token: mgr, body: { tenant: T1, code: 'MBR-998', name: 'X', status: 'active', cin: '12AB', phone: '0812345678' } });
  ok('CIN and MA phone validations enforced server-side', badCin.status === 400 && /cin|phone/i.test(badCin.text), badCin.text);

  // ---- dividends (formula from DATA-MODEL.md) ----
  const season = String(new Date().getFullYear());
  const allB = (await list(mgr, 'raw_batches')).items;
  const F = { A: 1.15 * 1.2, B: 1, C: 0.85 * 0.8 };
  const pts = {}; allB.filter((b) => b.received_at.startsWith(season)).forEach((b) => { pts[b.member] = (pts[b.member] || 0) + b.qty * F[b.grade]; });
  const tot = Object.values(pts).reduce((a, b) => a + b, 0);
  const div = await req('POST', '/api/daira/dividends', { token: mgr, body: { season, surplus: 10000 } });
  const alloc = div.json?.data?.allocations || [];
  ok('dividends: points = Σ qty × qualityFactor × priceFactor', div.status === 201 && alloc.every((a) => Math.abs(a.amount - Math.round(10000 * pts[a.member_id] / tot * 100) / 100) < 0.011), div.text.slice(0, 300));
  const again = await req('POST', '/api/daira/dividends', { token: mgr, body: { season, surplus: 5000 } });
  ok('one live campaign per season (409)', again.status === 409);
  const conf = await req('POST', `/api/daira/dividends/${div.json.data.id}/confirm`, { token: mgr });
  const divLed = await list(mgr, 'member_ledger', `kind = "DIVIDEND" && ref_id = "${div.json.data.id}"`);
  ok('confirm appends one DIVIDEND ledger entry per member', conf.status === 200 && divLed.totalItems === alloc.length);

  // ---- governance ----
  const vote = await req('POST', '/api/collections/votes/records', { token: mgr, body: { tenant: T1, question: 'Test ?', results: { yes: 0, no: 0, abstain: 0 }, status: 'open' } });
  await req('POST', `/api/daira/votes/${vote.json.id}/cast`, { token: mgr, body: { choice: 'yes' } });
  const cast2 = await req('POST', `/api/daira/votes/${vote.json.id}/cast`, { token: mgr, body: { choice: 'no' } });
  const hack = await req('PATCH', `/api/collections/votes/records/${vote.json.id}`, { token: mgr, body: { results: { yes: 99, no: 0, abstain: 0 } } });
  ok('vote cast increments results', cast2.json?.data?.results?.yes === 1 && cast2.json.data.results.no === 1, cast2.text);
  ok('vote results cannot be edited by hand', hack.status >= 400, hack.text);

  // ---- finance ----
  const fin = await req('GET', `/api/daira/finance/summary?year=${season}`, { token: mgr });
  ok('finance summary: net = sales + income − expenses, CAF = net + depreciation', fin.status === 200 && near(fin.json.data.net, Math.round((fin.json.data.sales + fin.json.data.otherIncome - fin.json.data.expenses) * 100) / 100) && near(fin.json.data.caf, Math.round((fin.json.data.net + fin.json.data.depreciation) * 100) / 100), fin.text);

  // ---- public passport ----
  const pp = await req('GET', `/api/daira/passport/${lot.lot_code}`);
  ok('public passport works without login', pp.status === 200 && pp.json.data.tenant.code === 'T001' && pp.json.data.members.length === 6, pp.text.slice(0, 200));
  ok('anonymous passport read does not leak the signature', pp.json.meta.sig === undefined);
  const ppOwn = await req('GET', `/api/daira/passport/${lot.lot_code}`, { token: mgr });
  const ppOther = await req('GET', `/api/daira/passport/${lot.lot_code}`, { token: other });
  ok('signature goes to the lot\'s own cooperative only', typeof ppOwn.json.meta.sig === 'string' && ppOther.json.meta.sig === undefined, JSON.stringify(ppOther.json && ppOther.json.meta));
  const v1 = await req('GET', `/api/daira/passport/${lot.lot_code}?sig=${ppOwn.json.meta.sig}`);
  const v2 = await req('GET', `/api/daira/passport/${lot.lot_code}?sig=deadbeef`);
  ok('passport signature verifies; a forged one does not', v1.json.meta.verified === true && v2.json.meta.verified === false);
  const ppMissing = await req('GET', '/api/daira/passport/T001-LOT-1999-9999');
  ok('unknown lot → 404', ppMissing.status === 404);

  // ---- export / import ----
  const exp = await req('GET', '/api/daira/export', { token: mgr });
  ok('export of own tenant (JSON backup)', exp.status === 200 && exp.json.members.length === 12, exp.text.slice(0, 200));
  const imp = await req('POST', '/api/daira/console/import', { token: sa, body: exp.json });
  ok('import restores the export as a new tenant', imp.status === 201, imp.text.slice(0, 300));
  if (imp.status === 201) {
    const impTok = await login(imp.json.data.credentials.username, imp.json.data.credentials.password);
    const impLots = (await list(impTok, 'finished_lots')).items;
    const impInv = (await req('GET', '/api/daira/inventory', { token: impTok })).json.data;
    ok('imported tenant keeps stock consistent with its ledger', impLots.length === lots.totalItems && impInv.every((l) => near(l.qty_available, l.ledger_qty)), JSON.stringify(impInv).slice(0, 200));
  }

  // ---- server-assigned human codes ----
  const nm = await req('POST', '/api/collections/members/records', { token: mgr, body: { tenant: T1, code: 'HACK-1', name: 'Nouvelle Membre', status: 'active' } });
  ok('member code is assigned by the server (next free MBR-NNN)', nm.status === 200 && /^MBR-\d{3}$/.test(nm.json.code) && nm.json.code !== 'HACK-1', nm.text.slice(0, 200));
  const poBad = await req('POST', '/api/collections/purchase_orders/records', { token: mgr, body: { tenant: T1, po_code: 'x', vendor_name: 'V', qty: 2, unit_price: 5, status: 'received' } });
  ok('a purchase order cannot be created as "received" (expense must be booked)', poBad.status === 400, poBad.text.slice(0, 200));
  const po = await req('POST', '/api/collections/purchase_orders/records', { token: mgr, body: { tenant: T1, po_code: 'x', vendor_name: 'V', qty: 2, unit_price: 5, total: 999, status: 'ordered' } });
  ok('PO gets BC-YYYY-NNN and a server-computed total', po.status === 200 && /^BC-\d{4}-\d{3}$/.test(po.json.po_code) && near(po.json.total, 10), po.text.slice(0, 200));
  if (po.status === 200) {
    const rcv = await req('POST', `/api/daira/purchase-orders/${po.json.id}/receive`, { token: mgr, body: {} });
    ok('receiving the PO books the expense', rcv.status === 200 && !!rcv.json.data.expense_id, rcv.text.slice(0, 200));
  }

  // ---- cleanup: temporary accounts gone, demo back to its seeded state ----
  for (const u of [tmpM, tmpS]) if (u.json?.id) await req('DELETE', '/api/collections/users/records/' + u.json.id, { token: sa });
  const rs2 = await req('POST', '/api/daira/console/demo-reset', { token: sa });
  ok('cleanup: demo reset back to the seeded figures', rs2.status === 200, rs2.text);

  const pass = results.filter((r) => r.pass).length;
  console.log(`\n${pass}/${results.length} passed`);
  process.exit(pass === results.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(2); });
