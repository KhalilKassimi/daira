/// <reference path="../.tmp_pb_data/types.d.ts" />
/* DAIRA v2 — sales channels: v1 offered "local" (local market) in the POS;
   the first schema forgot it, so those sales would be refused. Additive only. */
migrate((app) => {
  const c = app.findCollectionByNameOrId('sales');
  const f = c.fields.getByName('channel');
  if (f.values.indexOf('local') < 0) f.values = f.values.concat(['local']);
  app.save(c);
}, (app) => {
  const c = app.findCollectionByNameOrId('sales');
  const f = c.fields.getByName('channel');
  f.values = f.values.filter((v) => v !== 'local');
  app.save(c);
});
