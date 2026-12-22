/// <reference path="../../.tmp_pb_data/types.d.ts" />
/* ============================================================
   DAIRA v2 — domain layer (server side)
   Port of v1 `domain.js`: same rules, same formulas, same codes.
   Every function takes `app` (usually a transaction app) and a
   context { tenant: Record, user: Record } resolved from the
   authenticated request — the tenant is NEVER taken from the
   client for non-platform users.
   Loaded with require() inside each hook handler (PocketBase runs
   every handler in its own JS VM).
   ============================================================ */
'use strict';

/* ---------------- errors ---------------- */
function DairaError(status, code, message, data) {
  this.status = status; this.code = code; this.message = message; this.data = data;
}
const fail = (status, code, message, data) => { throw new DairaError(status, code, message, data); };

/* ---------------- utils (identical to v1) ---------------- */
const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const round3 = (n) => Math.round((Number(n) + Number.EPSILON) * 1000) / 1000;
const pad = (n, w) => String(n).padStart(w || 4, '0');
const nowIso = () => new Date().toISOString();
// PocketBase date fields store "YYYY-MM-DD HH:MM:SS.sssZ"
const pbDate = (d) => (d instanceof Date ? d : new Date(d)).toISOString().replace('T', ' ');

function getJSON(rec, field, fallback) {
  const s = rec.getString(field);
  if (!s || s === 'null') return fallback === undefined ? null : fallback;
  try { return JSON.parse(s); } catch (_) { return fallback === undefined ? null : fallback; }
}

/* ---------------- RBAC (identical matrix to v1) ---------------- */
// viewer = read-only (the public demo accounts): reads only, no write of any kind
const ROLES = ['super_admin', 'manager', 'supervisor', 'member', 'viewer'];
const PERMISSIONS = {
  'tenant.provision': ['super_admin'],
  'tenant.configure': ['super_admin', 'manager'],
  'member.create': ['super_admin', 'manager'],
  'member.read': ['super_admin', 'manager', 'supervisor', 'member', 'viewer'],
  'intake.create': ['super_admin', 'manager', 'supervisor'],
  'recipe.manage': ['super_admin', 'manager'],
  'production.run': ['super_admin', 'manager', 'supervisor'],
  'inventory.adjust': ['super_admin', 'manager'],
  'sale.create': ['super_admin', 'manager', 'supervisor'],
  'cert.manage': ['super_admin', 'manager'],
  'assembly.manage': ['super_admin', 'manager'],
  'vote.manage': ['super_admin', 'manager'],
  'dividend.run': ['super_admin', 'manager'],
  'finance.manage': ['super_admin', 'manager'],
  'legal.manage': ['super_admin', 'manager'],
  'passport.generate': ['super_admin', 'manager', 'supervisor'],
  'data.export': ['super_admin', 'manager'],
};
function can(user, action) {
  if (!user) return false;
  const role = user.getString('role');
  if (role === 'super_admin') return true; // platform scope: allowed everywhere
  return (PERMISSIONS[action] || []).indexOf(role) >= 0;
}
function requirePerm(ctx, action) {
  if (!can(ctx.user, action)) fail(403, 'FORBIDDEN', 'role "' + ctx.user.getString('role') + '" cannot ' + action);
}

/* ---------------- grade table (identical to v1) ---------------- */
const GRADE_TABLE = {
  A: { priceFactor: 1.15, qualityFactor: 1.20, label: 'Excellent' },
  B: { priceFactor: 1.00, qualityFactor: 1.00, label: 'Bon' },
  C: { priceFactor: 0.85, qualityFactor: 0.80, label: 'Moyen' },
};

/* ---------------- validations (identical regexes to v1) ---------------- */
const normPhone = (v) => String(v || '').replace(/[\s-]/g, '');
const isPhoneMA = (v) => /^(05|06|07)[0-9]{8}$/.test(normPhone(v));
const isCIN = (v) => /^[A-Z]{1,2}[0-9]{5,6}$/.test(String(v || '').trim().toUpperCase());
const isICE = (v) => /^[0-9]{15}$/.test(String(v || '').trim());
const isEmail = (v) => /^\S+@\S+\.\S+$/.test(String(v || '').trim());

/* ---------------- tenant guard ----------------
   Resolves the tenant a request acts on. Non-platform users are pinned
   to their own tenant: naming another one is a TENANT_ISOLATION error. */
function resolveContext(app, e, body) {
  const user = e.auth;
  if (!user || user.collection().name !== 'users') fail(401, 'UNAUTHENTICATED', 'login required');
  const role = user.getString('role');
  const own = user.getString('tenant');
  const asked = body && body.tenant ? String(body.tenant) : '';
  let tenantId;
  if (role === 'super_admin') {
    tenantId = asked || own;
    if (!tenantId) fail(400, 'VALIDATION', 'super_admin must pass "tenant"');
  } else {
    if (!own) fail(403, 'TENANT_ISOLATION', 'user has no tenant');
    if (asked && asked !== own) fail(403, 'TENANT_ISOLATION', 'cross-tenant access blocked');
    tenantId = own;
  }
  let tenant;
  try { tenant = app.findRecordById('tenants', tenantId); } catch (_) { fail(404, 'NOT_FOUND', 'unknown tenant'); }
  if (tenant.getString('status') !== 'active' && role !== 'super_admin') fail(403, 'TENANT_DISABLED', 'tenant disabled');
  return { tenant, user };
}

// Load a record and enforce it belongs to the context tenant. A record of
// another tenant is reported as NOT_FOUND (no existence leak).
function getScoped(app, ctx, collection, id, label) {
  let r = null;
  try { r = app.findRecordById(collection, String(id || '')); } catch (_) { r = null; }
  if (!r || r.getString('tenant') !== ctx.tenant.id) fail(404, 'NOT_FOUND', 'unknown ' + (label || collection));
  return r;
}

function actorName(ctx) {
  return ctx.user.getString('name') || ctx.user.getString('username');
}

/* ---------------- sequences (human codes) ---------------- */
function nextSeq(app, scope, entity, width) {
  let c;
  try {
    c = app.findFirstRecordByFilter('counters', 'scope = {:s} && entity = {:e}', { s: scope, e: entity });
  } catch (_) {
    c = new Record(app.findCollectionByNameOrId('counters'));
    c.set('scope', scope); c.set('entity', entity); c.set('value', 0);
  }
  const v = c.getInt('value') + 1;
  c.set('value', v);
  app.save(c);
  return pad(v, width || 4);
}

function newRecord(app, collection, data) {
  const r = new Record(app.findCollectionByNameOrId(collection));
  for (const k in data) r.set(k, data[k]);
  app.save(r);
  return r;
}

/* ---------------- Phase 1: intake ---------------- */
function ingestContribution(app, ctx, input) {
  requirePerm(ctx, 'intake.create');
  const member = getScoped(app, ctx, 'members', input.memberId, 'member');
  const material = getScoped(app, ctx, 'materials', input.materialId, 'material');
  const qty = Number(input.qty);
  if (!(qty > 0)) fail(400, 'VALIDATION', 'qty must be > 0');
  const grade = GRADE_TABLE[input.grade] ? input.grade : 'B';
  const unitPrice = round2(material.getFloat('base_price') * GRADE_TABLE[grade].priceFactor);
  const totalCredit = round2(unitPrice * qty);
  const t = ctx.tenant;
  const year = input.receivedAt ? new Date(input.receivedAt).getUTCFullYear() : new Date().getFullYear();
  const batchCode = t.getString('code') + '-MP-' + year + '-' + nextSeq(app, t.id, 'rawBatch');
  const batch = newRecord(app, 'raw_batches', {
    tenant: t.id, batch_code: batchCode,
    member: member.id, member_name: member.getString('name'),
    material: material.id, material_name: material.getString('name'),
    qty, unit: material.getString('unit'), grade,
    quality: { moisture: input.moisture || null, acidity: input.acidity || null },
    unit_price: unitPrice, total_credit: totalCredit,
    received_at: pbDate(input.receivedAt || new Date()),
    received_by: input.receivedBy || actorName(ctx),
    note: input.note || '',
    status: 'available', qty_remaining: qty,
  });
  // credit the member's cooperative account (append-only ledger)
  newRecord(app, 'member_ledger', {
    tenant: t.id, member: member.id, kind: 'CREDIT', amount: totalCredit,
    ref: batchCode, ref_id: batch.id,
    label: 'Apport ' + material.getString('name') + ' (' + qty + ' ' + material.getString('unit') + ', grade ' + grade + ')',
  });
  return batch;
}

/* ---------------- Phase 2: transformation (BOM) ----------------
   output = Σinput × per_input_unit × (1 − loss%)   (v1 formula)    */
function runTransformation(app, ctx, input) {
  requirePerm(ctx, 'production.run');
  const recipe = getScoped(app, ctx, 'recipes', input.recipeId, 'recipe');
  if (!input.allocations || !input.allocations.length) fail(400, 'VALIDATION', 'no input batches');

  // 1) validate everything first (we are inside a DB transaction)
  let totalInputQty = 0;
  const seen = {};
  const reservations = input.allocations.map((a) => {
    const b = getScoped(app, ctx, 'raw_batches', a.rawBatchId, 'batch');
    if (seen[b.id]) fail(400, 'VALIDATION', 'batch listed twice: ' + b.getString('batch_code'));
    seen[b.id] = true;
    if (b.getString('status') === 'consumed') fail(409, 'STOCK_INSUFFICIENT', 'batch ' + b.getString('batch_code') + ' already consumed');
    const q = Number(a.qty);
    if (!(q > 0) || q > b.getFloat('qty_remaining') + 1e-9) fail(409, 'STOCK_INSUFFICIENT', 'insufficient qty in ' + b.getString('batch_code'));
    totalInputQty += q;
    return { batch: b, qty: q };
  });

  // 2) compute outputs
  const lossPct = recipe.getFloat('loss_pct') || 0;
  const t = ctx.tenant;
  const year = new Date().getFullYear();
  const runCode = t.getString('code') + '-PR-' + year + '-' + nextSeq(app, t.id, 'run');
  const producedAt = pbDate(new Date());
  const outputsDef = getJSON(recipe, 'outputs', []);
  if (!outputsDef.length) fail(400, 'VALIDATION', 'recipe has no outputs');
  const memberNames = [];
  reservations.forEach((r) => { const n = r.batch.getString('member_name'); if (memberNames.indexOf(n) < 0) memberNames.push(n); });
  const outputs = outputsDef.map((o) => {
    const product = getScoped(app, ctx, 'products', o.product_id, 'product');
    const netQty = round3(totalInputQty * Number(o.per_input_unit) * (1 - lossPct / 100));
    const lotCode = t.getString('code') + '-LOT-' + year + '-' + nextSeq(app, t.id, 'lot');
    return { product, netQty, lotCode };
  });

  // 3) commit
  reservations.forEach((r) => {
    const rem = round3(r.batch.getFloat('qty_remaining') - r.qty);
    r.batch.set('qty_remaining', rem);
    r.batch.set('status', rem <= 1e-9 ? 'consumed' : 'partial');
    app.save(r.batch);
  });
  const actor = actorName(ctx);
  const run = newRecord(app, 'runs', {
    tenant: t.id, run_code: runCode, recipe: recipe.id, recipe_name: recipe.getString('name'),
    inputs: reservations.map((r) => ({ raw_batch_id: r.batch.id, batch_code: r.batch.getString('batch_code'), qty: r.qty })),
    total_input_qty: round3(totalInputQty), loss_pct: lossPct,
    outputs: [], checkpoints: getJSON(recipe, 'checkpoints', []),
    note: input.note || '', created_by: actor, status: 'completed',
  });
  const lots = outputs.map((o) => {
    const lot = newRecord(app, 'finished_lots', {
      tenant: t.id, lot_code: o.lotCode, product: o.product.id, product_name: o.product.getString('name'),
      run: run.id, qty_produced: o.netQty, qty_available: o.netQty, unit: o.product.getString('unit'),
      produced_at: producedAt, source_batches: reservations.map((r) => r.batch.getString('batch_code')),
      source_members: memberNames, status: o.netQty > 1e-9 ? 'in_stock' : 'sold_out',
    });
    newRecord(app, 'inv_ledger', {
      tenant: t.id, lot: lot.id, change: o.netQty, reason: 'production', ref: runCode, ref_id: run.id, actor,
    });
    return lot;
  });
  run.set('outputs', lots.map((l, i) => ({ lot_id: l.id, lot_code: l.getString('lot_code'), product_id: outputs[i].product.id, qty: outputs[i].netQty })));
  app.save(run);
  return { run, lots };
}

/* ---------------- Phase 4: inventory (concurrency-safe) ----------------
   The append-only inv_ledger is the source of truth; qty_available is
   a cache, validated against the ledger before every commit.          */
function ledgerQty(app, lotId) {
  const m = new DynamicModel({ s: -0 });
  app.db().newQuery('SELECT COALESCE(SUM([[change]]), 0) AS s FROM {{inv_ledger}} WHERE [[lot]] = {:lot}')
    .bind({ lot: lotId }).one(m);
  return round3(m.s);
}
function verifiedAvailable(app, lot) {
  const fromLedger = ledgerQty(app, lot.id);
  const cached = round3(lot.getFloat('qty_available'));
  if (Math.abs(fromLedger - cached) > 1e-6) {
    // cache drifted: the ledger wins, the cache is repaired and the drift logged
    app.logger().warn('inv cache drift repaired', 'lot', lot.getString('lot_code'), 'cached', cached, 'ledger', fromLedger);
    lot.set('qty_available', Math.max(0, fromLedger));
  }
  return fromLedger;
}

function findSaleByKey(app, tenantId, key) {
  try {
    return app.findFirstRecordByFilter('sales', 'tenant = {:t} && idempotency_key = {:k}', { t: tenantId, k: key });
  } catch (_) { return null; }
}

function createSale(app, ctx, input) {
  requirePerm(ctx, 'sale.create');
  const key = String(input.idempotencyKey || '').trim();
  if (!key) fail(400, 'VALIDATION', 'idempotencyKey required');
  const dup = findSaleByKey(app, ctx.tenant.id, key);
  if (dup) return { sale: dup, duplicate: true }; // safe retry → original sale
  if (!input.items || !input.items.length) fail(400, 'VALIDATION', 'no items');

  // atomic check (inside the transaction): all lines validated before any write
  const wanted = {};
  const lines = input.items.map((it) => {
    const lot = getScoped(app, ctx, 'finished_lots', it.lotId, 'lot');
    const q = Number(it.qty);
    if (!(q > 0)) fail(400, 'VALIDATION', 'qty must be > 0');
    wanted[lot.id] = (wanted[lot.id] || 0) + q;
    const available = verifiedAvailable(app, lot);
    if (wanted[lot.id] > available + 1e-9) {
      fail(409, 'STOCK_INSUFFICIENT', 'only ' + available + ' ' + lot.getString('unit') + ' left of ' + lot.getString('lot_code'),
        { lot: lot.getString('lot_code'), available });
    }
    const product = getScoped(app, ctx, 'products', lot.getString('product'), 'product');
    const unitPrice = product.getFloat('sale_price');
    return { lot, product, qty: q, unitPrice, lineTotal: round2(q * unitPrice) };
  });

  const t = ctx.tenant;
  const saleCode = t.getString('code') + '-V-' + new Date().getFullYear() + '-' + nextSeq(app, t.id, 'sale');
  const actor = actorName(ctx);
  const payment = input.payment || 'CASH';
  const sale = newRecord(app, 'sales', {
    tenant: t.id, sale_code: saleCode, idempotency_key: key,
    channel: input.channel || 'POS', payment,
    items: lines.map((l) => ({ lot_id: l.lot.id, lot_code: l.lot.getString('lot_code'), product_name: l.product.getString('name'), qty: l.qty, unit_price: l.unitPrice, line_total: l.lineTotal })),
    total: round2(lines.reduce((s, l) => s + l.lineTotal, 0)),
    status: payment === 'COD' ? 'pending_delivery' : 'paid',
    // reaching the server means it is synced; offline POS queues locally and replays
    synced: true,
    note: input.note || '', created_by: actor,
  });
  lines.forEach((l) => {
    const left = round3(l.lot.getFloat('qty_available') - l.qty);
    if (left < -1e-9) fail(409, 'STOCK_INSUFFICIENT', 'negative stock rejected for ' + l.lot.getString('lot_code'));
    l.lot.set('qty_available', Math.max(0, left));
    if (left <= 1e-9) l.lot.set('status', 'sold_out');
    app.save(l.lot);
    newRecord(app, 'inv_ledger', { tenant: t.id, lot: l.lot.id, change: -l.qty, reason: 'sale', ref: saleCode, ref_id: sale.id, actor });
  });
  return { sale, duplicate: false };
}

function adjustInventory(app, ctx, input) {
  requirePerm(ctx, 'inventory.adjust');
  const lot = getScoped(app, ctx, 'finished_lots', input.lotId, 'lot');
  const q = Number(input.change);
  if (!q) fail(400, 'VALIDATION', 'change must be a non-zero number');
  const available = verifiedAvailable(app, lot);
  if (available + q < -1e-9) fail(409, 'STOCK_INSUFFICIENT', 'adjustment would go negative');
  const left = round3(available + q);
  lot.set('qty_available', left);
  lot.set('status', left <= 1e-9 ? 'sold_out' : 'in_stock');
  app.save(lot);
  newRecord(app, 'inv_ledger', {
    tenant: ctx.tenant.id, lot: lot.id, change: q, reason: 'adjustment',
    ref: 'ADJ' + (input.reason ? ': ' + String(input.reason).slice(0, 50) : ''), ref_id: '', actor: actorName(ctx),
  });
  return lot;
}

/* ---------------- Phase 5: patronage dividends ----------------
   points(member) = Σ qty × qualityFactor(grade) × priceFactor(grade)
   amount = surplus × points / Σpoints                    (DATA-MODEL.md) */
function computeAllocations(app, ctx, season, surplus) {
  const batches = app.findRecordsByFilter('raw_batches',
    'tenant = {:t} && received_at >= {:a} && received_at <= {:b}', '', 0, 0,
    { t: ctx.tenant.id, a: season + '-01-01 00:00:00.000Z', b: season + '-12-31 23:59:59.999Z' });
  const points = {}; const names = {};
  batches.forEach((b) => {
    const g = GRADE_TABLE[b.getString('grade')] || GRADE_TABLE.B;
    const m = b.getString('member');
    points[m] = (points[m] || 0) + b.getFloat('qty') * g.qualityFactor * g.priceFactor;
    names[m] = b.getString('member_name');
  });
  const totalPoints = Object.keys(points).reduce((s, k) => s + points[k], 0);
  if (!(totalPoints > 0)) fail(400, 'DIVIDEND', 'no contributions in season ' + season);
  const allocations = Object.keys(points).map((m) => ({
    member_id: m, member_name: names[m] || '?', points: round3(points[m]),
    share_pct: round2(points[m] / totalPoints * 100), amount: round2(surplus * points[m] / totalPoints),
  })).sort((a, b) => b.amount - a.amount);
  return { totalPoints, allocations };
}

function assertNoLiveCampaign(app, ctx, season) {
  try {
    const ex = app.findFirstRecordByFilter('dividend_campaigns', 'tenant = {:t} && season = {:s} && status != "cancelled"', { t: ctx.tenant.id, s: season });
    fail(409, 'DIVIDEND', 'campaign for ' + season + ' already exists (' + ex.getString('status') + ')');
  } catch (err) { if (err instanceof DairaError) throw err; }
}

const ART69_FIELDS = ['net_surplus', 'legal_reserve', 'levy_dev', 'special_reserve', 'training_fund', 'reinvestment', 'ristourne_total', 'breakdown'];
// art69: internal argument, passed only by allocateSurplus69 (never request data)
function allocateDividends(app, ctx, input, art69) {
  requirePerm(ctx, 'dividend.run');
  const surplus = Number(input.surplus);
  if (!(surplus > 0)) fail(400, 'VALIDATION', 'surplus must be > 0');
  const season = String(input.season || new Date().getFullYear());
  if (!/^[0-9]{4}$/.test(season)) fail(400, 'VALIDATION', 'season must be a year');
  assertNoLiveCampaign(app, ctx, season);
  const a = computeAllocations(app, ctx, season, surplus);
  const data = {};
  if (art69) ART69_FIELDS.forEach((k) => { if (k in art69) data[k] = art69[k]; });
  // server fields last: nothing above can override them
  return newRecord(app, 'dividend_campaigns', Object.assign(data, {
    tenant: ctx.tenant.id, season, surplus: round2(surplus), total_points: round3(a.totalPoints),
    allocations: a.allocations, status: 'calculated', note: String(input.note || ''), created_by: actorName(ctx),
  }));
}

function confirmDividends(app, ctx, campaignId) {
  requirePerm(ctx, 'dividend.run');
  const c = getScoped(app, ctx, 'dividend_campaigns', campaignId, 'campaign');
  if (c.getString('status') !== 'calculated') fail(409, 'DIVIDEND', 'campaign not in calculable state');
  c.set('status', 'confirmed');
  c.set('confirmed_at', pbDate(new Date()));
  app.save(c);
  const season = c.getString('season');
  getJSON(c, 'allocations', []).forEach((a) => {
    const m = getScoped(app, ctx, 'members', a.member_id, 'member'); // only this cooperative's members
    newRecord(app, 'member_ledger', {
      tenant: ctx.tenant.id, member: m.id, kind: 'DIVIDEND', amount: a.amount,
      ref: 'DIV-' + season, ref_id: c.id, label: 'Excédent / فائض ' + season + ' (' + a.share_pct + '%)',
    });
  });
  return c;
}

/* ---------------- finance: surplus Art. 69 & CAF ---------------- */
function sumWhere(app, sql, params) {
  const m = new DynamicModel({ s: -0 });
  app.db().newQuery(sql).bind(params).one(m);
  return round2(m.s);
}
function capitalSubscribed(app, ctx) {
  const sv = ctx.tenant.getFloat('share_value') || 100;
  return round2(sumWhere(app, 'SELECT COALESCE(SUM([[shares]]),0) AS s FROM {{members}} WHERE [[tenant]] = {:t}', { t: ctx.tenant.id }) * sv);
}
function legalReserveBuilt(app, ctx) {
  return sumWhere(app, "SELECT COALESCE(SUM([[legal_reserve]]),0) AS s FROM {{dividend_campaigns}} WHERE [[tenant]] = {:t} AND [[status]] != 'cancelled'", { t: ctx.tenant.id });
}
function computeSurplus(app, ctx, year) {
  const y = String(year);
  const p = { t: ctx.tenant.id, y: y + '%' };
  const sales = sumWhere(app, 'SELECT COALESCE(SUM([[total]]),0) AS s FROM {{sales}} WHERE [[tenant]] = {:t} AND [[created]] LIKE {:y}', p);
  const finIn = sumWhere(app, "SELECT COALESCE(SUM([[amount]]),0) AS s FROM {{finance_ops}} WHERE [[tenant]] = {:t} AND [[date]] LIKE {:y} AND [[type]] = 'in'", p);
  const finOut = sumWhere(app, "SELECT COALESCE(SUM([[amount]]),0) AS s FROM {{finance_ops}} WHERE [[tenant]] = {:t} AND [[date]] LIKE {:y} AND [[type]] = 'out'", p);
  return { year: y, sales, otherIncome: finIn, expenses: finOut, net: round2(sales + finIn - finOut) };
}
function annualDepreciation(app, ctx) {
  return sumWhere(app, 'SELECT COALESCE(SUM([[value]] * [[dep_rate]] / 100.0),0) AS s FROM {{equipment}} WHERE [[tenant]] = {:t}', { t: ctx.tenant.id });
}
function computeCAF(app, ctx, year) {
  const s = computeSurplus(app, ctx, year);
  const dep = annualDepreciation(app, ctx);
  return Object.assign({}, s, {
    depreciation: dep, caf: round2(s.net + dep),
    capital: capitalSubscribed(app, ctx), legal_reserve_built: legalReserveBuilt(app, ctx),
  });
}
// Art. 69: 10% legal reserve (capped at capital − reserve already built),
// 2% cooperative development levy, discretionary %, remainder → ristournes
function allocateSurplus69(app, ctx, input) {
  requirePerm(ctx, 'dividend.run');
  const season = String(input.season || new Date().getFullYear());
  const s = computeSurplus(app, ctx, season);
  if (!(s.net > 0)) fail(400, 'SURPLUS69', 'no net surplus for ' + season + ' (' + s.net + ' MAD)');
  const capital = capitalSubscribed(app, ctx);
  const room = Math.max(0, round2(capital - legalReserveBuilt(app, ctx)));
  const legal = Math.min(round2(s.net * 0.10), room);
  const levy = round2(s.net * 0.02);
  const special = round2(s.net * (Number(input.specialPct) || 0) / 100);
  const training = round2(s.net * (Number(input.trainingPct) || 0) / 100);
  const reinvest = round2(s.net * (Number(input.reinvestPct) || 0) / 100);
  const remainder = round2(s.net - legal - levy - special - training - reinvest);
  if (!(remainder > 0)) fail(400, 'SURPLUS69', 'nothing left for ristournes — lower the discretionary %');
  return allocateDividends(app, ctx, { season, surplus: remainder, note: input.note || 'Art. 69 — ' + season }, {
    net_surplus: s.net, legal_reserve: legal, levy_dev: levy, special_reserve: special,
    training_fund: training, reinvestment: reinvest, ristourne_total: remainder,
    breakdown: { sales: s.sales, otherIncome: s.otherIncome, expenses: s.expenses, capital, reserve_room: room },
  });
}

/* ---------------- governance ---------------- */
function recordVote(app, ctx, voteId, choice) {
  requirePerm(ctx, 'vote.manage');
  if (['yes', 'no', 'abstain'].indexOf(choice) < 0) fail(400, 'VALIDATION', 'choice must be yes|no|abstain');
  const v = getScoped(app, ctx, 'votes', voteId, 'vote');
  if (v.getString('status') !== 'open') fail(409, 'VOTE', 'session not open');
  const r = getJSON(v, 'results', {}) || {};
  r[choice] = (Number(r[choice]) || 0) + 1;
  v.set('results', { yes: r.yes || 0, no: r.no || 0, abstain: r.abstain || 0 });
  app.save(v);
  return v;
}
function closeVote(app, ctx, voteId) {
  requirePerm(ctx, 'vote.manage');
  const v = getScoped(app, ctx, 'votes', voteId, 'vote');
  if (v.getString('status') !== 'open') fail(409, 'VOTE', 'session not open');
  v.set('status', 'closed'); v.set('closed_at', pbDate(new Date()));
  app.save(v);
  return v;
}

/* ---------------- operations: purchase order receipt ---------------- */
function receivePurchaseOrder(app, ctx, poId) {
  requirePerm(ctx, 'finance.manage');
  const p = getScoped(app, ctx, 'purchase_orders', poId, 'purchase order');
  if (p.getString('status') === 'received') fail(409, 'PO', 'already received');
  if (p.getString('status') === 'cancelled') fail(409, 'PO', 'cancelled');
  // auto-expense on receipt (v3 behaviour), in the same transaction
  const fin = newRecord(app, 'finance_ops', {
    tenant: ctx.tenant.id, kind: 'cash', type: 'out', category: 'dépense',
    label: 'Achat: ' + p.getString('vendor_name') + ' — ' + p.getString('po_code'),
    amount: p.getFloat('total'), date: pbDate(new Date()), ref: p.getString('po_code'),
  });
  p.set('status', 'received'); p.set('expense_id', fin.id);
  app.save(p);
  return p;
}

/* ---------------- passport (public, signed) ---------------- */
function passportSecret() {
  const s = $os.getenv('DAIRA_PASSPORT_SECRET');
  if (s) return s;
  // never sign production passports with a known key
  if ($os.getenv('FLY_APP_NAME')) fail(500, 'CONFIG', 'DAIRA_PASSPORT_SECRET is not set');
  return 'dev-only-passport-secret-change-me';
}
function buildPassport(app, lotCode) {
  let lot;
  try { lot = app.findFirstRecordByData('finished_lots', 'lot_code', String(lotCode || '')); } catch (_) { fail(404, 'NOT_FOUND', 'unknown lot'); }
  const t = app.findRecordById('tenants', lot.getString('tenant'));
  if (t.getString('status') !== 'active') fail(404, 'NOT_FOUND', 'unknown lot');
  let product = null, run = null;
  try { product = app.findRecordById('products', lot.getString('product')); } catch (_) {}
  try { if (lot.getString('run')) run = app.findRecordById('runs', lot.getString('run')); } catch (_) {}
  // fair-price breakdown: member credits behind this lot
  let memberCost = 0;
  const memberShares = {};
  if (run) {
    const total = run.getFloat('total_input_qty') || 1;
    getJSON(run, 'inputs', []).forEach((inp) => {
      let b = null;
      try { b = app.findRecordById('raw_batches', inp.raw_batch_id); } catch (_) {}
      if (!b || b.getString('tenant') !== t.id) return;
      const cost = b.getFloat('total_credit') * (Number(inp.qty) / total);
      memberCost += cost;
      const n = b.getString('member_name');
      memberShares[n] = round2((memberShares[n] || 0) + cost);
    });
  }
  const salePrice = product ? product.getFloat('sale_price') : 0;
  const saleValue = round2(lot.getFloat('qty_produced') * salePrice);
  const today = pbDate(new Date());
  const certs = app.findRecordsByFilter('certifications', 'tenant = {:t} && status = "valid" && (expires_at = "" || expires_at >= {:d})', 'type', 0, 0, { t: t.id, d: today })
    .map((c) => ({ type: c.getString('type'), ref: c.getString('ref_number'), label: c.getString('label'), expires_at: c.getString('expires_at') }));
  return {
    tenant: { code: t.getString('code'), name: t.getString('name'), name_ar: t.getString('name_ar'), region: t.getString('region') },
    lot: {
      code: lot.getString('lot_code'), product: product ? product.getString('name') : lot.getString('product_name'),
      product_ar: product ? product.getString('name_ar') : '', qty: lot.getFloat('qty_produced'), unit: lot.getString('unit'),
      produced_at: lot.getString('produced_at'),
    },
    members: getJSON(lot, 'source_members', []),
    source_batches: getJSON(lot, 'source_batches', []),
    checkpoints: run ? getJSON(run, 'checkpoints', []) : [],
    member_fair_value: round2(memberCost),
    member_shares: memberShares,
    estimated_sale_value: saleValue,
    fair_share_pct: saleValue > 0 ? round2(memberCost / saleValue * 100) : 0,
    certifications: certs,
  };
}
// canonical JSON (sorted keys) so the signature is stable
function canonical(v) {
  if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']';
  if (v && typeof v === 'object') return '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + canonical(v[k])).join(',') + '}';
  return JSON.stringify(v === undefined ? null : v);
}
function signPassport(payload) {
  return $security.hs256(canonical(payload), passportSecret());
}

/* ---------------- platform console ---------------- */
function nextTenantCode(app) {
  // platform scope counter; never reuses a code
  let max = 0;
  app.findRecordsByFilter('tenants', '', '', 0, 0).forEach((t) => {
    const n = parseInt(String(t.getString('code')).slice(1), 10);
    if (n > max) max = n;
  });
  let c;
  try { c = app.findFirstRecordByFilter('counters', 'scope = "*" && entity = "tenant"'); }
  catch (_) { c = new Record(app.findCollectionByNameOrId('counters')); c.set('scope', '*'); c.set('entity', 'tenant'); c.set('value', 0); }
  let v = Math.max(c.getInt('value'), max) + 1;
  // the code becomes the owner's username: skip a code some account already uses (audit F-01)
  while (app.countRecords('users', $dbx.exp('lower(username) = {:u}', { u: ('T' + pad(v, 3)).toLowerCase() }))) v++;
  c.set('value', v); app.save(c);
  return 'T' + pad(v, 3);
}
function genPassword() {
  // readable, no ambiguous characters
  return $security.randomStringWithAlphabet(10, 'abcdefghjkmnpqrstuvwxyz23456789');
}
function createUser(app, data) {
  const users = app.findCollectionByNameOrId('users');
  const u = new Record(users);
  u.set('username', data.username);
  u.set('name', data.name || data.username);
  u.set('role', data.role);
  if (data.tenant) u.set('tenant', data.tenant);
  u.set('phone', normPhone(data.phone || ''));
  u.set('is_owner', !!data.is_owner);
  u.set('emailVisibility', false);
  // a manager with an email logs in with it: first login = temporary code from
  // WhatsApp + a code sent to that email, then a password of their own
  if (data.email) {
    u.setEmail(String(data.email).trim().toLowerCase());
    u.setVerified(false);
    u.set('must_set_password', true);
  }
  u.setPassword(data.password);
  app.save(u);
  return u;
}
function provisionTenant(app, input) {
  if (!input.name || !input.adminName) fail(400, 'VALIDATION', 'name and adminName required');
  const code = input.code || nextTenantCode(app);
  const t = newRecord(app, 'tenants', {
    code, name: input.name, name_ar: input.name_ar || input.name,
    region: input.region || '', sector: input.sector || '', phone: normPhone(input.phone || ''),
    odco: input.odco || '', ice: input.ice || '', email: input.email || '', cin: String(input.cin || '').toUpperCase(),
    category: input.category || '', purpose: input.purpose || '', province: input.province || '',
    share_value: Number(input.share_value) || 100, capital_liberated: Number(input.capital_liberated) || 0,
    denom_cert_date: input.denom_cert_date ? pbDate(input.denom_cert_date) : '',
    legal_docs: input.legal_docs || {}, status: 'active', plan: 'coop_free',
    branding: { primary: input.primaryColor || '#14532D', logo_emoji: input.logoEmoji || '🌿' },
    settings: { locale: input.locale || 'fr', currency: 'MAD', timezone: 'Africa/Casablanca' },
    is_demo: !!input.is_demo,
  });
  const password = input.password || genPassword();
  const username = input.username || code;
  if (app.countRecords('users', $dbx.exp('lower(username) = {:u}', { u: String(username).toLowerCase() }))) {
    fail(409, 'USERNAME', 'username "' + username + '" is already used by another account');
  }
  const owner = createUser(app, {
    username, name: input.adminName, phone: input.adminPhone,
    role: 'manager', tenant: t.id, is_owner: true, password, email: input.managerEmail || '',
  });
  return { tenant: t, owner, password };
}

/* ---------------- export / import (data toolbox) ---------------- */
const TENANT_COLLECTIONS = [
  'members', 'materials', 'products', 'recipes', 'raw_batches', 'member_ledger', 'runs', 'finished_lots',
  'inv_ledger', 'certifications', 'sales', 'assemblies', 'votes', 'proxies', 'dividend_campaigns',
  'purchase_orders', 'packaging', 'finance_ops', 'equipment', 'loans', 'grants', 'budgets',
];
function exportTenant(app, ctx) {
  requirePerm(ctx, 'data.export');
  const out = {
    format: 'daira-tenant-export', version: 2, exported_at: nowIso(),
    tenant: JSON.parse(JSON.stringify(ctx.tenant)),
    users: app.findRecordsByFilter('users', 'tenant = {:t}', 'created', 0, 0, { t: ctx.tenant.id })
      .map((u) => ({ id: u.id, username: u.getString('username'), name: u.getString('name'), role: u.getString('role'), phone: u.getString('phone'), is_owner: u.getBool('is_owner') })),
    counters: app.findRecordsByFilter('counters', 'scope = {:t}', '', 0, 0, { t: ctx.tenant.id })
      .map((c) => ({ entity: c.getString('entity'), value: c.getInt('value') })),
  };
  TENANT_COLLECTIONS.forEach((n) => {
    out[n] = app.findRecordsByFilter(n, 'tenant = {:t}', 'created', 0, 0, { t: ctx.tenant.id }).map((r) => JSON.parse(JSON.stringify(r)));
  });
  return out;
}

// Deletes every record of a tenant (used by the demo reset). Ledgers are
// append-only, so the guard hook is told this is a sanctioned purge.
function purgeTenantData(app, tenantId) {
  app.store().set('daira.purge', tenantId);
  try {
    TENANT_COLLECTIONS.slice().reverse().forEach((n) => {
      app.findRecordsByFilter(n, 'tenant = {:t}', '', 0, 0, { t: tenantId }).forEach((r) => app.delete(r));
    });
    app.findRecordsByFilter('users', 'tenant = {:t}', '', 0, 0, { t: tenantId }).forEach((r) => app.delete(r));
    app.findRecordsByFilter('counters', 'scope = {:t}', '', 0, 0, { t: tenantId }).forEach((r) => app.delete(r));
  } finally {
    app.store().remove('daira.purge');
  }
}

module.exports = {
  DairaError, fail, round2, round3, pad, pbDate, getJSON,
  ROLES, PERMISSIONS, can, requirePerm, GRADE_TABLE,
  normPhone, isPhoneMA, isCIN, isICE, isEmail,
  resolveContext, getScoped, nextSeq, newRecord,
  ingestContribution, runTransformation, verifiedAvailable, ledgerQty, createSale, findSaleByKey, adjustInventory,
  computeAllocations, allocateDividends, confirmDividends, computeSurplus, computeCAF, capitalSubscribed, legalReserveBuilt, annualDepreciation, allocateSurplus69,
  recordVote, closeVote, receivePurchaseOrder,
  buildPassport, signPassport, canonical,
  provisionTenant, createUser, genPassword, nextTenantCode,
  TENANT_COLLECTIONS, exportTenant, purgeTenantData,
};

/* ---------------- request plumbing ----------------
   tx(): runs fn inside a DB transaction and keeps the original
   DairaError (goja would otherwise flatten it into a Go error).   */
function tx(fn) {
  let res; let derr = null;
  try {
    $app.runInTransaction((txApp) => {
      try { res = fn(txApp); } catch (err) { if (err instanceof DairaError) derr = err; throw err; }
    });
  } catch (err) {
    if (derr) throw derr;
    throw err;
  }
  return res;
}
// Uniform envelope (API-SPEC.md): { data, meta } / { error: { code, message } }
function respond(e, fn) {
  try {
    const out = fn();
    const status = (out && out.__status) || 200;
    const body = out && out.__status ? out.body : { data: out };
    return e.json(status, body);
  } catch (err) {
    if (err instanceof DairaError) {
      return e.json(err.status, { error: { code: err.code, message: err.message, data: err.data || null } });
    }
    $app.logger().error('daira route failed', 'path', e.request.url.path, 'error', String(err));
    return e.json(500, { error: { code: 'INTERNAL', message: 'internal error' } });
  }
}
function body(e) {
  const b = e.requestInfo().body;
  return b ? JSON.parse(JSON.stringify(b)) : {};
}
function requireSuperAdmin(e) {
  if (!e.auth || e.auth.collection().name !== 'users' || e.auth.getString('role') !== 'super_admin') {
    fail(403, 'FORBIDDEN', 'platform console is super_admin only');
  }
}
module.exports.requireSuperAdmin = requireSuperAdmin;
module.exports.tx = tx;
module.exports.respond = respond;
module.exports.body = body;
