/// <reference path="../.tmp_pb_data/types.d.ts" />
/* DAIRA v2 — first superuser (PocketBase admin UI /_/), created ONCE.
   Replaces the `superuser upsert` that docker-entrypoint.sh ran on every
   machine start: that upsert re-created the env superuser and reset its
   password at each wake-up, which would undo an email change, a password
   reset or the MFA setup (see docs/SMTP-MFA.md).
   Runs once like every migration, and only creates the superuser when the
   database has none (a brand-new volume). An existing database is untouched. */
migrate((app) => {
  if (app.countRecords('_superusers') > 0) return;
  const email = $os.getenv('PB_SUPERUSER_EMAIL');
  const password = $os.getenv('PB_SUPERUSER_PASSWORD');
  if (!email || !password) return; // PocketBase then shows its own installer link
  const su = new Record(app.findCollectionByNameOrId('_superusers'));
  su.set('email', email);
  su.set('password', password);
  app.save(su);
}, () => {
  // nothing to undo: superusers are managed in the admin UI from then on
});
