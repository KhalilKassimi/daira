/// <reference path="../.tmp_pb_data/types.d.ts" />
/* ============================================================
   DAIRA v2 — domain routes (API-SPEC.md mapped onto PocketBase).
   Plain CRUD (members, catalog, certifications, assemblies, finance
   tables…) goes through the standard /api/collections/* endpoints,
   protected by the per-record API rules in the schema migration.
   Everything that touches a ledger, a stock counter or a sequence
   runs here, inside ONE database transaction per request.
   ============================================================ */

// ---------- health: DB round-trip, no auth ----------
routerAdd('GET', '/health', (e) => {
  let db = 'ok';
  try {
    const m = new DynamicModel({ n: 0 });
    $app.db().newQuery('SELECT COUNT(*) AS n FROM {{tenants}}').one(m);
  } catch (err) { db = 'error'; }
  return e.json(db === 'ok' ? 200 : 503, { status: db === 'ok' ? 'ok' : 'degraded', db, time: new Date().toISOString() });
});

// ---------- session: who am I, which tenant, what can I do ----------
routerAdd('GET', '/api/daira/me', (e) => {
  const D = require(`${__hooks}/lib/daira.js`);
  return D.respond(e, () => {
    const u = e.auth;
    if (!u || u.collection().name !== 'users') D.fail(401, 'UNAUTHENTICATED', 'login required');
    let tenant = null;
    if (u.getString('tenant')) tenant = $app.findRecordById('tenants', u.getString('tenant'));
    const perms = Object.keys(D.PERMISSIONS).filter((a) => D.can(u, a));
    return { user: u, tenant, permissions: perms };
  });
}, $apis.requireAuth('users'));

// ---------- Phase 1: intake ----------
routerAdd('POST', '/api/daira/intake', (e) => {
  const D = require(`${__hooks}/lib/daira.js`);
  return D.respond(e, () => D.tx((app) => {
    const b = D.body(e);
    const ctx = D.resolveContext(app, e, b);
    return { __status: 201, body: { data: D.ingestContribution(app, ctx, b), meta: { tenant: ctx.tenant.getString('code') } } };
  }));
}, $apis.requireAuth('users'));

// ---------- Phase 2: production runs ----------
routerAdd('POST', '/api/daira/runs', (e) => {
  const D = require(`${__hooks}/lib/daira.js`);
  return D.respond(e, () => D.tx((app) => {
    const b = D.body(e);
    const ctx = D.resolveContext(app, e, b);
    return { __status: 201, body: { data: D.runTransformation(app, ctx, b), meta: { tenant: ctx.tenant.getString('code') } } };
  }));
}, $apis.requireAuth('users'));

// ---------- Phase 4: sales (idempotent, atomic stock) ----------
routerAdd('POST', '/api/daira/sales', (e) => {
  const D = require(`${__hooks}/lib/daira.js`);
  return D.respond(e, () => {
    const b = D.body(e);
    try {
      return D.tx((app) => {
        const ctx = D.resolveContext(app, e, b);
        const r = D.createSale(app, ctx, b);
        return { __status: r.duplicate ? 200 : 201, body: { data: r.sale, meta: { tenant: ctx.tenant.getString('code'), duplicate: r.duplicate } } };
      });
    } catch (err) {
      // two concurrent submissions with the same key: the unique index
      // rejected the second insert → answer with the sale that won
      if (!(err instanceof D.DairaError) && String(err).indexOf('idempotency_key') >= 0) {
        const ctx = D.resolveContext($app, e, b);
        const s = D.findSaleByKey($app, ctx.tenant.id, String(b.idempotencyKey));
        if (s) return { __status: 200, body: { data: s, meta: { tenant: ctx.tenant.getString('code'), duplicate: true } } };
      }
      throw err;
    }
  });
}, $apis.requireAuth('users'));

routerAdd('POST', '/api/daira/sales/{id}/sync-ack', (e) => {
  const D = require(`${__hooks}/lib/daira.js`);
  return D.respond(e, () => D.tx((app) => {
    const ctx = D.resolveContext(app, e, D.body(e));
    D.requirePerm(ctx, 'sale.create');
    const s = D.getScoped(app, ctx, 'sales', e.request.pathValue('id'), 'sale');
    s.set('synced', true); app.save(s);
    return s;
  }));
}, $apis.requireAuth('users'));

routerAdd('POST', '/api/daira/inventory/adjust', (e) => {
  const D = require(`${__hooks}/lib/daira.js`);
  return D.respond(e, () => D.tx((app) => {
    const b = D.body(e);
    return D.adjustInventory(app, D.resolveContext(app, e, b), b);
  }));
}, $apis.requireAuth('users'));

// live stock per lot, cache checked against the ledger
routerAdd('GET', '/api/daira/inventory', (e) => {
  const D = require(`${__hooks}/lib/daira.js`);
  return D.respond(e, () => {
    const ctx = D.resolveContext($app, e, { tenant: e.request.url.query().get('tenant') });
    const lots = $app.findRecordsByFilter('finished_lots', 'tenant = {:t}', '-created', 0, 0, { t: ctx.tenant.id });
    return lots.map((l) => ({
      id: l.id, lot_code: l.getString('lot_code'), product: l.getString('product'), product_name: l.getString('product_name'),
      unit: l.getString('unit'), qty_available: l.getFloat('qty_available'), ledger_qty: D.ledgerQty($app, l.id), status: l.getString('status'),
    }));
  });
}, $apis.requireAuth('users'));

// ---------- Phase 5: dividends & Art. 69 ----------
routerAdd('POST', '/api/daira/dividends', (e) => {
  const D = require(`${__hooks}/lib/daira.js`);
  return D.respond(e, () => D.tx((app) => {
    const b = D.body(e);
    return { __status: 201, body: { data: D.allocateDividends(app, D.resolveContext(app, e, b), { surplus: b.surplus, season: b.season, note: b.note }) } };
  }));
}, $apis.requireAuth('users'));

routerAdd('POST', '/api/daira/dividends/{id}/confirm', (e) => {
  const D = require(`${__hooks}/lib/daira.js`);
  return D.respond(e, () => D.tx((app) => D.confirmDividends(app, D.resolveContext(app, e, D.body(e)), e.request.pathValue('id'))));
}, $apis.requireAuth('users'));

routerAdd('POST', '/api/daira/dividends/{id}/cancel', (e) => {
  const D = require(`${__hooks}/lib/daira.js`);
  return D.respond(e, () => D.tx((app) => {
    const ctx = D.resolveContext(app, e, D.body(e));
    D.requirePerm(ctx, 'dividend.run');
    const c = D.getScoped(app, ctx, 'dividend_campaigns', e.request.pathValue('id'), 'campaign');
    if (c.getString('status') !== 'calculated') D.fail(409, 'DIVIDEND', 'only a calculated (unconfirmed) campaign can be cancelled');
    c.set('status', 'cancelled'); app.save(c);
    return c;
  }));
}, $apis.requireAuth('users'));

routerAdd('POST', '/api/daira/surplus69', (e) => {
  const D = require(`${__hooks}/lib/daira.js`);
  return D.respond(e, () => D.tx((app) => {
    const b = D.body(e);
    return { __status: 201, body: { data: D.allocateSurplus69(app, D.resolveContext(app, e, b), b) } };
  }));
}, $apis.requireAuth('users'));

routerAdd('GET', '/api/daira/finance/summary', (e) => {
  const D = require(`${__hooks}/lib/daira.js`);
  return D.respond(e, () => {
    const q = e.request.url.query();
    const ctx = D.resolveContext($app, e, { tenant: q.get('tenant') });
    return D.computeCAF($app, ctx, q.get('year') || String(new Date().getFullYear()));
  });
}, $apis.requireAuth('users'));

// ---------- governance ----------
routerAdd('POST', '/api/daira/votes/{id}/cast', (e) => {
  const D = require(`${__hooks}/lib/daira.js`);
  return D.respond(e, () => D.tx((app) => {
    const b = D.body(e);
    return D.recordVote(app, D.resolveContext(app, e, b), e.request.pathValue('id'), b.choice);
  }));
}, $apis.requireAuth('users'));

routerAdd('POST', '/api/daira/votes/{id}/close', (e) => {
  const D = require(`${__hooks}/lib/daira.js`);
  return D.respond(e, () => D.tx((app) => D.closeVote(app, D.resolveContext(app, e, D.body(e)), e.request.pathValue('id'))));
}, $apis.requireAuth('users'));

// ---------- operations ----------
routerAdd('POST', '/api/daira/purchase-orders/{id}/receive', (e) => {
  const D = require(`${__hooks}/lib/daira.js`);
  return D.respond(e, () => D.tx((app) => D.receivePurchaseOrder(app, D.resolveContext(app, e, D.body(e)), e.request.pathValue('id'))));
}, $apis.requireAuth('users'));

// ---------- public Digital Product Passport (no login) ----------
// Lot codes embed the tenant code (T001-LOT-2026-0001), so the lot code alone
// identifies the passport. `sig` is an HMAC-SHA256 of the canonical payload:
// GET …?sig=<sig> answers verified:true|false.
routerAdd('GET', '/api/daira/passport/{lotCode}', (e) => {
  const D = require(`${__hooks}/lib/daira.js`);
  return D.respond(e, () => {
    const payload = D.buildPassport($app, e.request.pathValue('lotCode'));
    const sig = D.signPassport(payload);
    const given = e.request.url.query().get('sig');
    const meta = { alg: 'HS256' };
    if (given) meta.verified = $security.equal(given, sig);
    // the signature itself goes only to a signed-in member of the lot's own
    // cooperative (or the platform owner) — handing it to anonymous callers
    // would let anyone forge the "verified" badge for any lot code.
    const u = e.auth;
    if (u && u.collection().name === 'users') {
      let own = false;
      if (u.getString('role') === 'super_admin') own = true;
      else {
        try { own = $app.findFirstRecordByData('tenants', 'code', payload.tenant.code).id === u.getString('tenant'); } catch (_) { own = false; }
      }
      if (own) meta.sig = sig;
    }
    return { __status: 200, body: { data: payload, meta } };
  });
});

// ---------- data toolbox: dated JSON export of the caller's tenant ----------
routerAdd('GET', '/api/daira/export', (e) => {
  const D = require(`${__hooks}/lib/daira.js`);
  return D.respond(e, () => {
    const ctx = D.resolveContext($app, e, { tenant: e.request.url.query().get('tenant') });
    const out = D.exportTenant($app, ctx);
    e.response.header().set('Content-Disposition',
      'attachment; filename="daira-' + ctx.tenant.getString('code') + '-' + new Date().toISOString().slice(0, 10) + '.json"');
    return { __status: 200, body: out };
  });
}, $apis.requireAuth('users'));

// ---------- public: the landing page's ring, computed from the DEMO tenant only ----------
// Returns aggregates of the seeded demo cooperative (is_demo = true), never of a real one.
routerAdd('GET', '/api/daira/demo-summary', (e) => {
  const D = require(`${__hooks}/lib/daira.js`);
  return D.respond(e, () => {
    let t;
    try { t = $app.findFirstRecordByFilter('tenants', 'code = "T001" && is_demo = true && status = "active"'); } catch (_) { D.fail(404, 'NOT_FOUND', 'no demo cooperative'); }
    const season = String(new Date().getFullYear());
    let firstLot = '';
    try { firstLot = $app.findRecordsByFilter('finished_lots', 'tenant = {:t}', 'created', 1, 0, { t: t.id })[0].getString('lot_code'); } catch (_) {}
    let alloc = [];
    try { alloc = D.computeAllocations($app, { tenant: t }, season, 10000).allocations.slice(0, 3); } catch (_) {}
    const sum = (col, field, extra) => {
      const m = new DynamicModel({ s: '' }); // SUM is a float: read it as text (an int model field can't hold it)
      $app.db().newQuery('SELECT CAST(COALESCE(SUM(' + field + '), 0) AS TEXT) AS s FROM ' + col + ' WHERE tenant = {:t}' + (extra || '')).bind({ t: t.id }).one(m);
      return D.round2(parseFloat(m.s) || 0);
    };
    return {
      tenant: { code: t.getString('code'), name: t.getString('name'), name_ar: t.getString('name_ar') },
      season,
      intake_kg: sum('raw_batches', 'qty'),
      produced: sum('finished_lots', 'qty_produced'),
      in_stock: sum('finished_lots', 'qty_available'),
      sales_mad: sum('sales', 'total'),
      members: $app.countRecords('members', $dbx.hashExp({ tenant: t.id, status: 'active' })),
      lot_code: firstLot,
      // example split of a 10 000 MAD surplus with the real formula (points = qty × quality × price factor)
      ristourne_example: alloc,
    };
  });
});
