/// <reference path="../.tmp_pb_data/types.d.ts" />
/* ============================================================
   DAIRA v2 — schema (collections + API rules)
   Source of truth: DATA-MODEL.md / API-SPEC.md / domain.js (v1).
   Every tenant-owned collection carries `tenant` and its API rules
   restrict list/view/create/update/delete to the caller's tenant.
   A rule set to null = only superusers / server hooks can do it.
   Ledgers (member_ledger, inv_ledger) and domain-computed records
   (raw_batches, runs, finished_lots, sales, dividend_campaigns,
   counters) have null write rules: they are written ONLY by the
   transactional routes in pb_hooks/daira_routes.pb.js.
   ============================================================ */

migrate((app) => {
  // ---------- rule building blocks ----------
  const AUTH = '@request.auth.id != ""';
  const SA = '@request.auth.role = "super_admin"';
  const SAME = '(tenant = @request.auth.tenant && @request.auth.tenant != "")';
  const READ = `${AUTH} && (${SAME} || ${SA})`;
  const roleIn = (roles) => '(' + roles.map((r) => `@request.auth.role = "${r}"`).join(' || ') + ')';
  const NO_TENANT_CHANGE = '(@request.body.tenant:isset = false || @request.body.tenant = tenant)';
  // create: body.tenant must be the caller's tenant (super_admin may target any tenant)
  const createFor = (roles) =>
    `${AUTH} && (${SA} || (${roleIn(roles)} && @request.body.tenant = @request.auth.tenant && @request.auth.tenant != ""))`;
  const updateFor = (roles) =>
    `${AUTH} && (${SA} || (${roleIn(roles)} && ${SAME} && ${NO_TENANT_CHANGE}))`;
  const deleteFor = (roles) => `${AUTH} && (${SA} || (${roleIn(roles)} && ${SAME}))`;
  const MANAGER = ['manager'];

  // ---------- field helpers ----------
  const text = (name, o) => Object.assign({ name, type: 'text', max: 500 }, o || {});
  const num = (name, o) => Object.assign({ name, type: 'number' }, o || {});
  const json = (name, o) => Object.assign({ name, type: 'json', maxSize: 200000 }, o || {});
  const date = (name, o) => Object.assign({ name, type: 'date' }, o || {});
  const bool = (name) => ({ name, type: 'bool' });
  const sel = (name, values, o) => Object.assign({ name, type: 'select', maxSelect: 1, values }, o || {});
  const rel = (name, collectionId, o) =>
    Object.assign({ name, type: 'relation', collectionId, maxSelect: 1, cascadeDelete: false }, o || {});
  const stamps = () => [
    { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
    { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
  ];

  // ---------- tenants ----------
  const tenants = new Collection({
    type: 'base',
    name: 'tenants',
    // members of a tenant see their own tenant; super_admin sees all
    listRule: `${AUTH} && (id = @request.auth.tenant || ${SA})`,
    viewRule: `${AUTH} && (id = @request.auth.tenant || ${SA})`,
    createRule: null, // provisioned only by the console approve route
    updateRule:
      `${AUTH} && (${SA} || (@request.auth.role = "manager" && id = @request.auth.tenant` +
      ` && @request.body.code:isset = false && @request.body.status:isset = false && @request.body.plan:isset = false))`,
    deleteRule: null,
    fields: [
      text('code', { required: true, max: 10, pattern: '^T[0-9]{3,}$' }),
      text('name', { required: true, max: 200 }),
      text('name_ar', { max: 200 }),
      text('region', { max: 200 }),
      text('sector', { max: 200 }),
      text('phone', { max: 20 }),
      text('odco', { max: 50 }),
      text('ice', { max: 20 }),
      text('email', { max: 200 }),
      text('cin', { max: 10 }),
      sel('category', ['1', '2', '3']),
      text('purpose', { max: 1000 }),
      text('province', { max: 200 }),
      num('share_value', { min: 0 }),
      num('capital_liberated', { min: 0 }),
      date('denom_cert_date'),
      json('legal_docs'),
      sel('status', ['active', 'disabled'], { required: true }),
      text('plan', { max: 30 }),
      json('branding'),
      json('settings'),
      bool('is_demo'),
      ...stamps(),
    ],
    indexes: ['CREATE UNIQUE INDEX idx_tenants_code ON tenants (code)'],
  });
  app.save(tenants);
  const T = tenants.id;
  const tenantField = () => rel('tenant', T, { required: true });

  // ---------- users (built-in auth collection, extended) ----------
  const users = app.findCollectionByNameOrId('users');
  users.fields.add(new Field(rel('tenant', T)));
  users.fields.add(new Field(sel('role', ['super_admin', 'manager', 'supervisor', 'member'], { required: true })));
  users.fields.add(new Field(text('username', { required: true, min: 2, max: 40, pattern: '^[A-Za-z0-9._-]+$' })));
  users.fields.add(new Field(text('phone', { max: 20 })));
  users.fields.add(new Field(bool('is_owner')));
  // email is optional: field users log in with username + password
  const emailField = users.fields.getByName('email');
  emailField.required = false;
  // v1 issued 6-digit PINs to field users; keep that floor (auth is rate-limited)
  users.fields.getByName('password').min = 6;
  users.addIndex('idx_users_username', true, 'username', '');
  users.passwordAuth.enabled = true;
  users.passwordAuth.identityFields = ['username'];
  // a disabled cooperative cannot log in (super_admin is platform scope)
  users.authRule = 'role = "super_admin" || tenant.status = "active"';
  const PRIV_UNCHANGED =
    '@request.body.role:isset = false && @request.body.tenant:isset = false && @request.body.is_owner:isset = false';
  users.listRule = `${AUTH} && (id = @request.auth.id || ${SA} || ${SAME})`;
  users.viewRule = users.listRule;
  // a manager may issue supervisor/member accounts inside their own cooperative
  users.createRule =
    `${AUTH} && (${SA} || (@request.auth.role = "manager" && @request.body.tenant = @request.auth.tenant` +
    ` && @request.auth.tenant != "" && (@request.body.role = "supervisor" || @request.body.role = "member")` +
    ` && @request.body.is_owner:isset = false))`;
  users.updateRule =
    `${AUTH} && (${SA} || (id = @request.auth.id && ${PRIV_UNCHANGED})` +
    ` || (@request.auth.role = "manager" && ${SAME} && role != "manager" && role != "super_admin"` +
    ` && @request.body.tenant:isset = false && @request.body.is_owner:isset = false` +
    ` && (@request.body.role:isset = false || @request.body.role = "supervisor" || @request.body.role = "member")))`;
  users.deleteRule =
    `${AUTH} && (${SA} || (@request.auth.role = "manager" && ${SAME} && role != "manager" && role != "super_admin"))`;
  // lets a manager reset a supervisor/member password without the old one
  users.manageRule = `${SA} || (@request.auth.role = "manager" && ${SAME} && role != "manager" && role != "super_admin")`;
  app.save(users);

  // ---------- generic tenant collection factory ----------
  const made = {};
  function col(name, fields, rules, indexes) {
    const c = new Collection({
      type: 'base',
      name,
      listRule: READ,
      viewRule: READ,
      createRule: rules.create === undefined ? null : rules.create,
      updateRule: rules.update === undefined ? null : rules.update,
      deleteRule: rules.delete === undefined ? null : rules.delete,
      fields: [tenantField(), ...fields, ...stamps()],
      indexes: [`CREATE INDEX idx_${name}_tenant ON ${name} (tenant)`].concat(indexes || []),
    });
    app.save(c);
    made[name] = c.id;
    return c;
  }
  const managed = (roles) => ({ create: createFor(roles), update: updateFor(roles), delete: deleteFor(roles) });
  const internal = {}; // all write rules null -> only server routes write

  // counters: per-tenant human-code sequences (T001-MP-2026-0001 ...)
  const counters = new Collection({
    type: 'base',
    name: 'counters',
    listRule: null, viewRule: null, createRule: null, updateRule: null, deleteRule: null,
    fields: [text('scope', { required: true, max: 40 }), text('entity', { required: true, max: 40 }), num('value', { min: 0 })],
    indexes: ['CREATE UNIQUE INDEX idx_counters_scope_entity ON counters (scope, entity)'],
  });
  app.save(counters);

  // ---- Phase 1: members & intake ----
  col('members', [
    text('code', { required: true, max: 20 }),
    text('name', { required: true, max: 200 }),
    text('firstname', { max: 200 }),
    text('name_ar', { max: 200 }),
    text('cin', { max: 10 }),
    text('phone', { max: 20 }),
    sel('gender', ['f', 'm']),
    text('fonction', { max: 30 }),
    text('village', { max: 200 }),
    text('plot_ref', { max: 200 }),
    num('shares', { min: 0 }),
    num('shares_paid', { min: 0 }),
    date('joined_at'),
    sel('status', ['active', 'inactive', 'left'], { required: true }),
  ], { create: createFor(MANAGER), update: updateFor(MANAGER) /* no delete: ledgers reference members */ },
  ['CREATE UNIQUE INDEX idx_members_tenant_code ON members (tenant, code)']);

  col('materials', [
    text('name', { required: true, max: 200 }),
    text('name_ar', { max: 200 }),
    text('unit', { required: true, max: 20 }),
    num('base_price', { min: 0 }),
    json('grades'),
  ], managed(MANAGER));

  col('raw_batches', [
    text('batch_code', { required: true, max: 40 }),
    rel('member', made.members, { required: true }),
    text('member_name', { max: 200 }),
    rel('material', made.materials, { required: true }),
    text('material_name', { max: 200 }),
    num('qty', { min: 0 }),
    text('unit', { max: 20 }),
    sel('grade', ['A', 'B', 'C'], { required: true }),
    json('quality'),
    num('unit_price', { min: 0 }),
    num('total_credit', { min: 0 }),
    num('qty_remaining', { min: 0 }),
    sel('status', ['available', 'partial', 'consumed'], { required: true }),
    date('received_at', { required: true }),
    text('received_by', { max: 200 }),
    text('note', { max: 1000 }),
  ], internal, [
    'CREATE UNIQUE INDEX idx_raw_batches_code ON raw_batches (batch_code)',
    'CREATE INDEX idx_raw_batches_received ON raw_batches (tenant, received_at)',
  ]);

  col('member_ledger', [
    rel('member', made.members, { required: true }),
    sel('kind', ['CREDIT', 'PAYOUT', 'DIVIDEND'], { required: true }),
    num('amount'),
    text('ref', { max: 60 }),
    text('ref_id', { max: 30 }),
    text('label', { max: 300 }),
  ], internal, ['CREATE INDEX idx_member_ledger_member ON member_ledger (member)']);

  // ---- Phase 2: transformation ----
  col('products', [
    text('name', { required: true, max: 200 }),
    text('name_ar', { max: 200 }),
    text('sku', { max: 40 }),
    text('unit', { required: true, max: 20 }),
    num('sale_price', { min: 0 }),
    json('components'),
  ], managed(MANAGER));

  col('recipes', [
    text('name', { required: true, max: 200 }),
    text('name_ar', { max: 200 }),
    json('inputs', { required: true }),   // [{material_id, qty_per_unit}]
    json('outputs', { required: true }),  // [{product_id, per_input_unit}]
    num('loss_pct', { min: 0, max: 100 }),
    num('labor_cost', { min: 0 }),
    json('checkpoints'),
  ], managed(MANAGER));

  col('runs', [
    text('run_code', { required: true, max: 40 }),
    rel('recipe', made.recipes, { required: true }),
    text('recipe_name', { max: 200 }),
    json('inputs'),
    num('total_input_qty', { min: 0 }),
    num('loss_pct', { min: 0, max: 100 }),
    json('outputs'),
    json('checkpoints'),
    text('note', { max: 1000 }),
    text('created_by', { max: 200 }),
    sel('status', ['completed'], { required: true }),
  ], internal, ['CREATE UNIQUE INDEX idx_runs_code ON runs (run_code)']);

  col('finished_lots', [
    text('lot_code', { required: true, max: 40 }),
    rel('product', made.products, { required: true }),
    text('product_name', { max: 200 }),
    rel('run', made.runs),
    num('qty_produced', { min: 0 }),
    num('qty_available', { min: 0 }), // cached counter; inv_ledger is the source of truth
    text('unit', { max: 20 }),
    date('produced_at'),
    json('source_batches'),
    json('source_members'),
    sel('status', ['in_stock', 'sold_out'], { required: true }),
  ], internal, ['CREATE UNIQUE INDEX idx_finished_lots_code ON finished_lots (lot_code)']);

  // ---- Phase 3: compliance ----
  col('certifications', [
    sel('type', ['ONSSA', 'AOP', 'IGP', 'BIO', 'FAIR'], { required: true }),
    text('ref_number', { max: 100 }),
    text('label', { max: 300 }),
    date('issued_at'),
    date('expires_at'),
    sel('status', ['valid', 'expired', 'revoked'], { required: true }),
    {
      name: 'file', type: 'file', maxSelect: 1, maxSize: 10 * 1024 * 1024, protected: true,
      mimeTypes: ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'],
    },
  ], managed(MANAGER));

  // ---- Phase 4: inventory & sales ----
  col('inv_ledger', [
    rel('lot', made.finished_lots, { required: true }),
    num('change'),
    sel('reason', ['production', 'sale', 'adjustment'], { required: true }),
    text('ref', { max: 60 }),
    text('ref_id', { max: 30 }),
    text('actor', { max: 200 }),
  ], internal, ['CREATE INDEX idx_inv_ledger_lot ON inv_ledger (lot)']);

  col('sales', [
    text('sale_code', { required: true, max: 40 }),
    text('idempotency_key', { required: true, max: 100 }),
    sel('channel', ['POS', 'ONLINE', 'FAIR', 'fair', 'shop', 'social', 'ecom', 'b2b'], { required: true }),
    sel('payment', ['CASH', 'COD', 'TRANSFER'], { required: true }),
    json('items'),
    num('total', { min: 0 }),
    sel('status', ['paid', 'pending_delivery'], { required: true }),
    bool('synced'),
    text('note', { max: 1000 }),
    text('created_by', { max: 200 }),
  ], internal, [
    'CREATE UNIQUE INDEX idx_sales_code ON sales (sale_code)',
    'CREATE UNIQUE INDEX idx_sales_idem ON sales (tenant, idempotency_key)',
  ]);

  // ---- Phase 5: governance & dividends ----
  col('assemblies', [
    sel('type', ['AG', 'AGE', 'CA'], { required: true }),
    text('title', { required: true, max: 300 }),
    text('title_ar', { max: 300 }),
    date('held_at'),
    json('attendees'),
    json('decisions'),
    text('pv_ref', { max: 40 }),
    sel('status', ['draft', 'signed'], { required: true }),
  ], { create: createFor(MANAGER), update: updateFor(MANAGER) });

  col('votes', [
    rel('assembly', made.assemblies),
    text('question', { required: true, max: 500 }),
    text('question_ar', { max: 500 }),
    json('results'), // {yes, no, abstain} — incremented only by the cast route
    sel('status', ['open', 'closed'], { required: true }),
    date('closed_at'),
  ], {
    create: createFor(MANAGER),
    // results can't be edited by hand: cast goes through /api/daira/votes/{id}/cast
    update: updateFor(MANAGER).replace(NO_TENANT_CHANGE, `${NO_TENANT_CHANGE} && @request.body.results:isset = false`),
  });

  col('proxies', [
    rel('assembly', made.assemblies),
    rel('member', made.members, { required: true }),
    text('member_name', { max: 200 }),
    text('proxy_to', { max: 200 }),
    date('date'),
  ], managed(MANAGER));

  col('dividend_campaigns', [
    text('season', { required: true, max: 10 }),
    num('surplus', { min: 0 }),
    num('total_points', { min: 0 }),
    json('allocations'),
    sel('status', ['calculated', 'confirmed', 'cancelled'], { required: true }),
    text('note', { max: 1000 }),
    text('created_by', { max: 200 }),
    date('confirmed_at'),
    // Art. 69 breakdown (surplus wizard)
    num('net_surplus'),
    num('legal_reserve', { min: 0 }),
    num('levy_dev', { min: 0 }),
    num('special_reserve', { min: 0 }),
    num('training_fund', { min: 0 }),
    num('reinvestment', { min: 0 }),
    num('ristourne_total', { min: 0 }),
    json('breakdown'),
  ], internal, [
    // one live campaign per season (a cancelled one may be redone)
    "CREATE UNIQUE INDEX idx_dividends_season ON dividend_campaigns (tenant, season) WHERE status != 'cancelled'",
  ]);

  // ---- v3 operations & finance ----
  col('purchase_orders', [
    text('po_code', { required: true, max: 40 }),
    text('vendor_name', { required: true, max: 200 }),
    sel('vendor_type', ['supplier', 'member']),
    rel('member', made.members),
    rel('material', made.materials),
    num('qty', { min: 0 }),
    text('unit', { max: 20 }),
    num('unit_price', { min: 0 }),
    num('total', { min: 0 }),
    sel('status', ['draft', 'ordered', 'received', 'cancelled'], { required: true }),
    date('date'),
    text('note', { max: 1000 }),
    text('expense_id', { max: 30 }),
  ], {
    create: createFor(MANAGER),
    // "received" is set only by the receive route (it also books the expense atomically)
    update: updateFor(MANAGER) + ' && (@request.body.status:isset = false || @request.body.status != "received") && @request.body.expense_id:isset = false',
    delete: deleteFor(MANAGER) + ' && status != "received"',
  });

  col('packaging', [
    text('name', { required: true, max: 200 }),
    text('unit', { max: 20 }),
    num('stock', { min: 0 }),
    num('min_stock', { min: 0 }),
    num('unit_cost', { min: 0 }),
  ], managed(MANAGER));

  col('finance_ops', [
    sel('kind', ['cash', 'bank', 'od'], { required: true }),
    sel('type', ['in', 'out'], { required: true }),
    text('category', { max: 40 }),
    text('label', { required: true, max: 300 }),
    num('amount', { min: 0 }),
    date('date', { required: true }),
    text('ref', { max: 60 }),
  ], managed(MANAGER), ['CREATE INDEX idx_finance_ops_date ON finance_ops (tenant, date)']);

  col('equipment', [
    text('name', { required: true, max: 200 }),
    date('acquired_at'),
    num('value', { min: 0 }),
    num('dep_rate', { min: 0, max: 100 }),
    text('status', { max: 30 }),
  ], managed(MANAGER));

  col('loans', [
    text('lender', { required: true, max: 200 }),
    num('amount', { min: 0 }),
    num('rate', { min: 0 }),
    date('start_date'),
    num('duration_months', { min: 0 }),
    num('monthly_payment', { min: 0 }),
    num('remaining', { min: 0 }),
    text('status', { max: 30 }),
  ], managed(MANAGER));

  col('grants', [
    text('program', { required: true, max: 300 }),
    text('source', { max: 200 }),
    num('amount_requested', { min: 0 }),
    num('amount_received', { min: 0 }),
    sel('status', ['applied', 'received', 'rejected']),
    date('date'),
    text('note', { max: 1000 }),
  ], managed(MANAGER));

  col('budgets', [
    num('year', { required: true, min: 2000, max: 2100 }),
    text('label', { required: true, max: 200 }),
    sel('kind', ['rev', 'exp'], { required: true }),
    num('planned', { min: 0 }),
  ], managed(MANAGER));

  // ---------- platform: moderated onboarding requests ----------
  // Anyone may SUBMIT a request (rate-limited); only super_admin can read or act on it.
  // Approval (tenant provisioning + credentials) happens in the console route — there is
  // NO self-service tenant creation.
  const requests = new Collection({
    type: 'base',
    name: 'access_requests',
    listRule: SA,
    viewRule: SA,
    createRule: '@request.body.status:isset = false && @request.body.tenant_code:isset = false',
    updateRule: null,
    deleteRule: SA,
    fields: [
      text('name', { required: true, max: 200 }),
      text('name_ar', { max: 200 }),
      text('region', { max: 200 }),
      text('province', { max: 200 }),
      text('sector', { max: 200 }),
      text('phone', { required: true, max: 20 }),
      text('email', { max: 200 }),
      text('cin', { max: 10 }),
      text('odco', { max: 50 }),
      text('ice', { max: 20 }),
      sel('category', ['1', '2', '3']),
      text('purpose', { max: 1000 }),
      num('share_value', { min: 0 }),
      num('capital_liberated', { min: 0 }),
      date('denom_cert_date'),
      text('adminName', { required: true, max: 200 }),
      text('adminPhone', { max: 20 }),
      text('primaryColor', { max: 9 }),
      text('logoEmoji', { max: 8 }),
      sel('locale', ['fr', 'ar', 'darija']),
      sel('status', ['pending', 'approved', 'rejected']),
      text('tenant_code', { max: 10 }),
      ...stamps(),
    ],
  });
  app.save(requests);
}, (app) => {
  const names = [
    'access_requests', 'budgets', 'grants', 'loans', 'equipment', 'finance_ops', 'packaging', 'purchase_orders',
    'dividend_campaigns', 'proxies', 'votes', 'assemblies', 'sales', 'inv_ledger', 'certifications',
    'finished_lots', 'runs', 'recipes', 'products', 'member_ledger', 'raw_batches', 'materials', 'members', 'counters',
  ];
  for (const n of names) {
    try { app.delete(app.findCollectionByNameOrId(n)); } catch (_) {}
  }
  const users = app.findCollectionByNameOrId('users');
  for (const f of ['tenant', 'role', 'username', 'phone', 'is_owner']) users.fields.removeByName(f);
  users.removeIndex('idx_users_username');
  users.passwordAuth.identityFields = ['email'];
  users.fields.getByName('email').required = true;
  users.authRule = '';
  app.save(users);
  try { app.delete(app.findCollectionByNameOrId('tenants')); } catch (_) {}
});
