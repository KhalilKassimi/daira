/// <reference path="../.tmp_pb_data/types.d.ts" />
/* DAIRA v2 — security audit 4, A4-02.
   Disabling a cooperative only blocked new logins: sessions already open kept
   reading and writing through the collection API. Every rule bound to the
   caller's tenant now also requires that tenant to be active. The platform
   admin keeps access through its own branch of each rule.
   Runs after 1790000010, which rewrites tenants.updateRule. */
migrate((app) => {
  const ON = '@request.auth.tenant.status = "active"';
  const add = (r) => r
    .split('@request.auth.tenant != ""').join('@request.auth.tenant != "" && ' + ON);
  app.findAllCollections().forEach((c) => {
    let changed = false;
    ['listRule', 'viewRule', 'createRule', 'updateRule', 'deleteRule'].concat(c.type === 'auth' ? ['manageRule'] : []).forEach((k) => {
      let r = c[k];
      if (!r || String(r).indexOf('@request.auth.tenant') < 0) return;
      r = add(String(r));
      if (c.name === 'tenants') r = r.split('id = @request.auth.tenant').join('id = @request.auth.tenant && ' + ON);
      if (c.name === 'users' && k === 'updateRule') r = r.split('id = @request.auth.id').join('id = @request.auth.id && ' + ON);
      if (r !== String(c[k])) { c[k] = r; changed = true; }
    });
    if (changed) app.save(c);
  });
}, (app) => {
  const ON = ' && @request.auth.tenant.status = "active"';
  app.findAllCollections().forEach((c) => {
    let changed = false;
    ['listRule', 'viewRule', 'createRule', 'updateRule', 'deleteRule'].concat(c.type === 'auth' ? ['manageRule'] : []).forEach((k) => {
      if (!c[k] || String(c[k]).indexOf(ON) < 0) return;
      c[k] = String(c[k]).split(ON).join('');
      changed = true;
    });
    if (changed) app.save(c);
  });
});
