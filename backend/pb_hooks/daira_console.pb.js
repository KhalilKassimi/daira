/// <reference path="../.tmp_pb_data/types.d.ts" />
/* ============================================================
   DAIRA v2 — platform console (super_admin only) (demo seed: see pb_migrations).
   Moderated onboarding: request → WhatsApp → owner approves HERE →
   tenant + owner credentials issued. No self-service tenant creation.
   ============================================================ */

// The platform admin + demo tenant are created by migration 1790000002_daira_seed.js.


// tenants overview (+ member counts)
routerAdd('GET', '/api/daira/console/tenants', (e) => {
  const D = require(`${__hooks}/lib/daira.js`);
  return D.respond(e, () => {
    D.requireSuperAdmin(e);
    return $app.findRecordsByFilter('tenants', '', 'code', 0, 0).map((t) => ({
      id: t.id, code: t.getString('code'), name: t.getString('name'), name_ar: t.getString('name_ar'),
      status: t.getString('status'), is_demo: t.getBool('is_demo'), created: t.getString('created'),
      members: $app.countRecords('members', $dbx.hashExp({ tenant: t.id })),
    }));
  });
}, $apis.requireAuth('users'));

// approve a pending request → provision tenant + owner; password returned ONCE
routerAdd('POST', '/api/daira/console/requests/{id}/approve', (e) => {
  const D = require(`${__hooks}/lib/daira.js`);
  return D.respond(e, () => {
    D.requireSuperAdmin(e);
    const b = D.body(e);
    return D.tx((app) => {
      let r;
      try { r = app.findRecordById('access_requests', e.request.pathValue('id')); } catch (_) { D.fail(404, 'NOT_FOUND', 'unknown request'); }
      if (r.getString('status') !== 'pending') D.fail(409, 'REQUEST', 'request already ' + r.getString('status'));
      const input = JSON.parse(JSON.stringify(r));
      // the request's email becomes the manager's login (must not belong to another account)
      const email = String(r.getString('email') || '').trim().toLowerCase();
      if (email) {
        if (app.countRecords('users', $dbx.exp('lower(email) = {:e}', { e: email }))) D.fail(409, 'EMAIL', 'this email is already used by another account');
        input.managerEmail = email;
      }
      if (b.pin) {
        if (!/^[0-9A-Za-z]{6,64}$/.test(String(b.pin))) D.fail(400, 'VALIDATION', 'pin: 6+ letters/digits');
        input.password = String(b.pin);
      }
      const res = D.provisionTenant(app, input);
      r.set('status', 'approved'); r.set('tenant_code', res.tenant.getString('code'));
      app.save(r);
      return {
        __status: 201,
        body: { data: { tenant: res.tenant, credentials: { username: res.owner.getString('username'), email: res.owner.email(), password: res.password } } },
      };
    });
  });
}, $apis.requireAuth('users'));

routerAdd('POST', '/api/daira/console/requests/{id}/reject', (e) => {
  const D = require(`${__hooks}/lib/daira.js`);
  return D.respond(e, () => {
    D.requireSuperAdmin(e);
    return D.tx((app) => {
      let r;
      try { r = app.findRecordById('access_requests', e.request.pathValue('id')); } catch (_) { D.fail(404, 'NOT_FOUND', 'unknown request'); }
      if (r.getString('status') !== 'pending') D.fail(409, 'REQUEST', 'request already ' + r.getString('status'));
      r.set('status', 'rejected'); app.save(r);
      return r;
    });
  });
}, $apis.requireAuth('users'));

// enable / disable a cooperative
routerAdd('POST', '/api/daira/console/tenants/{id}/status', (e) => {
  const D = require(`${__hooks}/lib/daira.js`);
  return D.respond(e, () => {
    D.requireSuperAdmin(e);
    const b = D.body(e);
    if (['active', 'disabled'].indexOf(b.status) < 0) D.fail(400, 'VALIDATION', 'status must be active|disabled');
    return D.tx((app) => {
      const t = app.findRecordById('tenants', e.request.pathValue('id'));
      t.set('status', b.status); app.save(t);
      // a disabled cooperative loses its open sessions at once
      if (b.status === 'disabled') {
        app.findRecordsByFilter('users', 'tenant = {:t} && role != "super_admin"', '', 0, 0, { t: t.id })
          .forEach((u) => { u.refreshTokenKey(); app.save(u); });
      }
      return t;
    });
  });
}, $apis.requireAuth('users'));

// delete a cooperative and ALL its data (records, users, counters, its access
// request). Irreversible: refused for the demo, refused unless the cooperative
// was disabled first, and the caller must type the tenant code again.
// Ledgers are append-only; this is the only sanctioned purge besides demo-reset.
routerAdd('POST', '/api/daira/console/tenants/{id}/delete', (e) => {
  const D = require(`${__hooks}/lib/daira.js`);
  return D.respond(e, () => {
    D.requireSuperAdmin(e);
    const b = D.body(e);
    return D.tx((app) => {
      let t;
      try { t = app.findRecordById('tenants', e.request.pathValue('id')); } catch (_) { D.fail(404, 'NOT_FOUND', 'unknown tenant'); }
      const code = t.getString('code');
      if (t.getBool('is_demo')) D.fail(409, 'DEMO', 'the demo tenant cannot be deleted (use demo-reset)');
      if (t.getString('status') !== 'disabled') D.fail(409, 'TENANT', 'disable the cooperative before deleting it');
      if (String(b.confirm || '') !== code) D.fail(400, 'VALIDATION', 'confirm: type the tenant code (' + code + ')');
      const cols = D.TENANT_COLLECTIONS.concat(['users']);
      const count = () => {
        const c = {};
        cols.forEach((n) => { c[n] = app.countRecords(n, $dbx.hashExp({ tenant: t.id })); });
        c.counters = app.countRecords('counters', $dbx.hashExp({ scope: t.id }));
        return c;
      };
      const before = count();
      D.purgeTenantData(app, t.id);
      let requests = 0;
      app.findRecordsByFilter('access_requests', 'tenant_code = {:c}', '', 0, 0, { c: code }).forEach((r) => { app.delete(r); requests++; });
      const after = count();
      const left = Object.keys(after).reduce((s, k) => s + after[k], 0);
      if (left) D.fail(500, 'PURGE', 'records left after purge: ' + JSON.stringify(after)); // rolls the transaction back
      app.delete(t);
      Object.keys(before).forEach((k) => { if (!before[k]) delete before[k]; });
      return { deleted: code, records: before, access_requests: requests, left: 0 };
    });
  });
}, $apis.requireAuth('users'));

// owner-assisted password reset: new temporary password returned ONCE (sent on WhatsApp)
routerAdd('POST', '/api/daira/console/users/{id}/reset-password', (e) => {
  const D = require(`${__hooks}/lib/daira.js`);
  return D.respond(e, () => {
    D.requireSuperAdmin(e);
    const b = D.body(e);
    return D.tx((app) => {
      const u = app.findRecordById('users', e.request.pathValue('id'));
      const pw = b.pin ? String(b.pin) : D.genPassword();
      if (pw.length < 6) D.fail(400, 'VALIDATION', 'pin: 6+ characters');
      u.setPassword(pw);
      // a manager who logs in by email redoes the first login: temporary code + emailed code + own password
      if (u.getString('role') === 'manager' && u.email()) u.set('must_set_password', true);
      app.save(u);
      return { username: u.getString('username'), email: u.email(), password: pw };
    });
  });
}, $apis.requireAuth('users'));

// data toolbox: reset the DEMO tenant only (purge + reseed)
routerAdd('POST', '/api/daira/console/demo-reset', (e) => {
  const D = require(`${__hooks}/lib/daira.js`);
  return D.respond(e, () => {
    D.requireSuperAdmin(e);
    return D.tx((app) => {
      const S = require(`${__hooks}/lib/seed.js`);
      let t = null;
      try { t = app.findFirstRecordByData('tenants', 'code', 'T001'); } catch (_) {}
      if (t) {
        if (!t.getBool('is_demo')) D.fail(409, 'DEMO', 'T001 is not flagged as the demo tenant — refusing to purge it');
        D.purgeTenantData(app, t.id);
        app.delete(t);
      }
      const nt = S.seedDemo(app);
      return { tenant: nt.getString('code'), reset_at: new Date().toISOString() };
    });
  });
}, $apis.requireAuth('users'));

// data toolbox: restore an export as a NEW tenant (fresh code, ids remapped).
// Users are not restored (passwords are not exported): a new owner is issued.
routerAdd('POST', '/api/daira/console/import', (e) => {
  const D = require(`${__hooks}/lib/daira.js`);
  return D.respond(e, () => {
    D.requireSuperAdmin(e);
    const dump = D.body(e);
    if (!dump || dump.format !== 'daira-tenant-export' || !dump.tenant) D.fail(400, 'VALIDATION', 'not a Daira tenant export');
    return D.tx((app) => {
      const src = dump.tenant;
      const owner = (dump.users || []).find((u) => u.is_owner) || {};
      // only the profile fields of a real export: never a password, username or login email
      const PROFILE = ['name', 'name_ar', 'region', 'sector', 'phone', 'odco', 'ice', 'email', 'cin', 'category',
        'purpose', 'province', 'share_value', 'capital_liberated', 'legal_docs'];
      const profile = {};
      PROFILE.forEach((k) => { profile[k] = src[k]; });
      const res = D.provisionTenant(app, Object.assign(profile, {
        adminName: owner.name || src.name, adminPhone: owner.phone || '',
        primaryColor: (src.branding || {}).primary, logoEmoji: (src.branding || {}).logo_emoji, locale: (src.settings || {}).locale,
        denom_cert_date: src.denom_cert_date || '', is_demo: false,
      }));
      const newT = res.tenant;
      const oldCode = src.code; const newCode = newT.getString('code');
      const idMap = {};
      const recode = (v) => (typeof v === 'string' && oldCode && v.indexOf(oldCode + '-') === 0 ? newCode + v.slice(oldCode.length) : v);
      const mapId = (v) => (v && idMap[v]) || v;
      // these codes are unique across ALL cooperatives: only the exported tenant's own ones are accepted
      const UNIQUE_CODE = { batch_code: 1, run_code: 1, lot_code: 1, sale_code: 1 };
      const ownCode = (v) => {
        if (typeof oldCode !== 'string' || !oldCode || typeof v !== 'string' || v.indexOf(oldCode + '-') !== 0) {
          D.fail(400, 'VALIDATION', 'code outside the exported tenant namespace');
        }
        return newCode + v.slice(oldCode.length);
      };
      const mapRel = (v) => {
        if (!v) return v;
        if (!idMap[v]) D.fail(400, 'VALIDATION', 'reference to a record outside the export');
        return idMap[v];
      };
      const REL = { member: 1, material: 1, product: 1, recipe: 1, run: 1, lot: 1, assembly: 1 };
      const SKIP = { id: 1, tenant: 1, created: 1, updated: 1, collectionId: 1, collectionName: 1, expand: 1, file: 1 };
      const fixJSON = (name, v) => {
        if (!Array.isArray(v)) return v;
        return v.map((o) => {
          if (!o || typeof o !== 'object') return o;
          const c = Object.assign({}, o);
          ['material_id', 'product_id', 'raw_batch_id', 'lot_id', 'member_id'].forEach((k) => { if (c[k]) c[k] = mapId(c[k]); });
          ['batch_code', 'lot_code'].forEach((k) => { if (c[k]) c[k] = recode(c[k]); });
          return name === 'source_batches' ? recode(o) : c;
        });
      };
      // ledger/guard: imports are a sanctioned write, nothing is updated afterwards except JSON refs
      D.TENANT_COLLECTIONS.forEach((col) => {
        const fields = app.findCollectionByNameOrId(col).fields;
        (dump[col] || []).forEach((row) => {
          const data = { tenant: newT.id };
          Object.keys(row).forEach((k) => {
            // exact field names only: setter modifiers ("batch_code:autogenerate", "tenant+") must not get through
            if (SKIP[k] || !fields.getByName(k)) return;
            let v = row[k];
            if (REL[k]) v = mapRel(v);
            else if (k === 'ref_id') v = mapId(v);
            else if (UNIQUE_CODE[k]) v = ownCode(v);
            else if (/_code$|^ref$|^pv_ref$/.test(k)) v = recode(v);
            else if (v && typeof v === 'object') v = fixJSON(k, v);
            data[k] = v;
          });
          const rec = D.newRecord(app, col, data);
          idMap[row.id] = rec.id;
        });
      });
      // second pass: JSON references to rows created later (runs.outputs → lots)
      app.findRecordsByFilter('runs', 'tenant = {:t}', '', 0, 0, { t: newT.id }).forEach((r) => {
        r.set('outputs', fixJSON('outputs', D.getJSON(r, 'outputs', []))); app.save(r);
      });
      (dump.counters || []).forEach((c) => D.newRecord(app, 'counters', { scope: newT.id, entity: c.entity, value: c.value }));
      return {
        __status: 201,
        body: { data: { tenant: newT, credentials: { username: res.owner.getString('username'), password: res.password } } },
      };
    });
  });
}, $apis.requireAuth('users'), $apis.bodyLimit(20 * 1024 * 1024));
