/// <reference path="../../.tmp_pb_data/types.d.ts" />
/* ============================================================
   DAIRA v2 — demo seed: "Coopérative Tafoukt" (T001), ported 1:1
   from v1 seed.js. Goes through the real domain functions (intake,
   run, sale) so ledgers, counters and codes are genuine.
   All figures are DEMO data and the tenant is flagged is_demo.
   ============================================================ */
'use strict';

function seedDemo(app) {
  const D = require(`${__hooks}/lib/daira.js`);
  const year = new Date().getFullYear();
  const P = (d) => D.pbDate(d);

  const { tenant, owner } = D.provisionTenant(app, {
    code: 'T001',
    name: 'Coopérative Tafoukt', name_ar: 'تعاونية تفوكت',
    region: 'Souss-Massa · Tamanar', sector: 'Huile d’argan / زيت أركان',
    phone: '0528000000', adminName: 'Fatima Zahra', adminPhone: '0611000000',
    primaryColor: '#14532D', logoEmoji: '🌿', locale: 'fr',
    category: '2', purpose: 'Production et commercialisation d’huile d’argan et de miel',
    province: 'Essaouira', share_value: 100, capital_liberated: 12000, denom_cert_date: '2023-02-10',
    username: 'T001', password: '123456', // v1 demo login: T001 / 123456
    is_demo: true,
  });
  // (nextTenantCode() derives from the highest existing code, so T002 is next)
  const T = tenant.id;
  const ctx = { tenant, user: owner };
  const put = (col, data) => D.newRecord(app, col, Object.assign({ tenant: T }, data));

  // --- members ---
  const memberNames = [
    ['Aïcha Amzil', 'عائشة أمزيل', 'Tamanar'], ['Khadija Boussaid', 'خديجة بوسعيد', 'Tamanar'],
    ['Zahra El Fassi', 'زهرة الفاسي', 'Imi Ouaddar'], ['Mina Ouahbi', 'مينة وهبي', 'Tamanar'],
    ['Salma Idrissi', 'سلمى الإدريسي', 'Aït Milk'], ['Nadia Chraibi', 'نادية الشرايبي', 'Tamanar'],
    ['Rkia Aït Brahim', 'رقية آيت ابراهيم', 'Imi Ouaddar'], ['Hafida Mansouri', 'حفيظة المنصوري', 'Aït Milk'],
    ['Touria Belkacem', 'تورية بلقاسم', 'Tamanar'], ['Saïda Amrani', 'سعيدة العمراني', 'Imi Ouaddar'],
    ['Loubna Tazi', 'لبنى التازي', 'Aït Milk'], ['Meriem Bennani', 'مريم البناني', 'Tamanar'],
  ];
  const FONCTIONS = ['president', 'treasurer', 'secretary'];
  const members = memberNames.map(([name, name_ar, village], i) => put('members', {
    code: 'MBR-' + D.pad(i + 1, 3), name, name_ar, village,
    plot_ref: 'Parcelle ' + village + '-' + (i + 1), status: 'active', gender: 'f',
    cin: 'CD' + (100000 + i * 137), phone: '06' + String(10000000 + i * 7919).slice(0, 8),
    fonction: FONCTIONS[i] || 'member', shares: 10, shares_paid: 10, joined_at: P('2023-03-15T00:00:00Z'),
  }));

  // --- materials ---
  const matArgan = put('materials', { name: 'Fruit d’argan brut', name_ar: 'ثمار أركان خام', unit: 'kg', base_price: 22, grades: ['A', 'B', 'C'] });
  put('materials', { name: 'Miel brut', name_ar: 'عسل خام', unit: 'kg', base_price: 180, grades: ['A', 'B'] });

  // --- products + packaging BOM ---
  const comps = (bottle) => [{ item: bottle, qty: 1 }, { item: 'Bouchon + capsule', qty: 1 }, { item: 'Étiquette FR/AR', qty: 1 }, { item: 'Scellé sanitaire', qty: 1 }];
  const prodOil50 = put('products', { name: 'Huile d’argan cosmétique 50ml', name_ar: 'زيت أركان تجميلي 50 مل', sku: 'ARG-50', unit: 'flacon', sale_price: 95, components: comps('Flacon verre 50ml') });
  put('products', { name: 'Huile d’argan alimentaire 100ml', name_ar: 'زيت أركان غذائي 100 مل', sku: 'ARG-100', unit: 'flacon', sale_price: 140, components: comps('Flacon verre 100ml') });

  // --- recipe: 100 kg fruit -> ~22 bottles 50ml, 8% loss ---
  const recipe = put('recipes', {
    name: 'Fruit → Huile cosmétique 50ml', name_ar: 'ثمار ← زيت تجميلي',
    inputs: [{ material_id: matArgan.id, qty_per_unit: 1 }],
    outputs: [{ product_id: prodOil50.id, per_input_unit: 0.22 }],
    loss_pct: 8, labor_cost: 350,
    checkpoints: ['Tri & lavage', 'Concassage', 'Torréfaction douce', 'Pression à froid', 'Filtration', 'Mise en flacon'],
  });

  // --- intake (this season) through the real intake function ---
  const intakeData = [[0, 120, 'A'], [1, 95, 'B'], [2, 140, 'A'], [3, 80, 'B'], [4, 110, 'A'], [5, 70, 'C'],
    [6, 130, 'B'], [7, 90, 'A'], [8, 105, 'B'], [9, 85, 'B'], [10, 115, 'A'], [11, 75, 'C']];
  const batches = intakeData.map(([mi, qty, grade], i) => D.ingestContribution(app, ctx, {
    memberId: members[mi].id, materialId: matArgan.id, qty, grade,
    moisture: (8 + (i % 4)).toFixed(1) + '%', acidity: (0.4 + (i % 3) * 0.1).toFixed(1) + '%',
    receivedAt: year + '-09-' + D.pad(3 + (i % 20), 2) + 'T09:00:00Z', receivedBy: 'Fatima Zahra',
  }));

  // --- production run (6 batches × 60 kg) ---
  const { lots } = D.runTransformation(app, ctx, {
    recipeId: recipe.id, allocations: batches.slice(0, 6).map((b) => ({ rawBatchId: b.id, qty: 60 })),
    note: 'Campagne ' + year + ' — lot pilote',
  });

  // --- a cash sale at the souk ---
  D.createSale(app, ctx, { items: [{ lotId: lots[0].id, qty: 10 }], channel: 'FAIR', payment: 'CASH', idempotencyKey: 'seed-sale-1', note: 'Souk hebdomadaire Tamanar' });

  // --- certifications ---
  [['ONSSA', 'ONSSA-2024-8841', 'Autorisation sanitaire ONSSA', '2027-06-30'],
    ['BIO', 'ECOCERT-MA-2291', 'Certification Agriculture Biologique', '2026-12-31'],
    ['FAIR', 'WFTO-2025-117', 'Commerce équitable (membre WFTO)', '2027-03-31'],
  ].forEach(([type, ref, label, exp]) => put('certifications', {
    type, ref_number: ref, label, issued_at: P((year - 1) + '-01-15T00:00:00Z'), expires_at: P(exp + 'T00:00:00Z'), status: 'valid',
  }));

  // --- governance: assembly + vote + proxy ---
  const asm = put('assemblies', {
    type: 'AG', title: 'Assemblée Générale Ordinaire ' + year, title_ar: 'الجمع العام العادي',
    held_at: P(year + '-10-05T10:00:00Z'), attendees: memberNames.slice(0, 9).map((m) => m[0]),
    decisions: ['Approbation du rapport d’activité', 'Affectation de l’excédent ' + (year - 1), 'Renouvellement du bureau (2 sièges)'],
    pv_ref: 'PV-AG-' + year + '-01', status: 'signed',
  });
  put('votes', {
    assembly: asm.id, question: 'Affecter 60% de l’excédent aux ristournes membres ?', question_ar: 'تخصيص 60٪ من الفائض لمنح الأعضاء؟',
    results: { yes: 8, no: 1, abstain: 0 }, status: 'closed', closed_at: P(year + '-10-05T12:00:00Z'),
  });
  put('proxies', { assembly: asm.id, member: members[3].id, member_name: memberNames[3][0], proxy_to: memberNames[0][0], date: P(year + '-10-01T00:00:00Z') });

  // --- packaging stock ---
  [['Flacon verre 50ml', 'pièce', 320, 50, 1.8], ['Flacon verre 100ml', 'pièce', 180, 50, 2.4],
    ['Bouchon + capsule', 'pièce', 500, 100, 0.6], ['Étiquette FR/AR', 'pièce', 900, 200, 0.35],
    ['Carton d’expédition', 'pièce', 120, 30, 4.5], ['Pot miel 500g', 'pièce', 90, 30, 3.2],
  ].forEach(([name, unit, stock, min_stock, unit_cost]) => put('packaging', { name, unit, stock, min_stock, unit_cost }));

  // --- purchase orders ---
  put('purchase_orders', { po_code: 'BC-' + year + '-001', vendor_name: 'Fournisseur Emballages Atlas', vendor_type: 'supplier', qty: 500, unit: 'pièce', unit_price: 1.8, total: 900, status: 'received', date: P(year + '-02-10T00:00:00Z'), note: 'Flacons verre 50ml' });
  put('purchase_orders', { po_code: 'BC-' + year + '-002', vendor_name: 'Aïcha Amzil', vendor_type: 'member', member: members[0].id, material: matArgan.id, qty: 120, unit: 'kg', unit_price: 22, total: 2640, status: 'received', date: P(year + '-03-05T00:00:00Z'), note: 'Fruit d’argan brut' });

  // --- finance journal ---
  [['cash', 'in', 'Vente marché Tamanar', 2450, year + '-06-14'], ['cash', 'out', 'Transport souk', 180, year + '-06-14'],
    ['cash', 'in', 'Vente foire Agadir', 6800, year + '-05-20'], ['bank', 'in', 'Virement client Marjane', 12500, year + '-05-25'],
    ['bank', 'out', 'Achat emballages (BC-' + year + '-001)', 900, year + '-02-10'], ['bank', 'out', 'Électricité atelier', 640, year + '-06-01'],
    ['od', 'in', 'Subvention INDH reçue', 30000, year + '-03-15'], ['od', 'out', 'Dotation amortissement presse', 2400, year + '-12-31'],
    ['cash', 'out', 'تعويضات التسيير — bureau', 1200, year + '-06-30'], ['bank', 'out', 'Remboursement crédit (échéance)', 1850, year + '-06-15'],
  ].forEach(([kind, type, label, amount, date], i) => put('finance_ops', {
    kind, type, category: type === 'in' ? 'recette' : 'dépense', label, amount, date: P(date + 'T00:00:00Z'), ref: 'JNL-' + year + '-' + D.pad(i + 1, 3),
  }));

  // --- equipment ---
  [['Presse à huile manuelle', (year - 2) + '-01-20', 24000, 10], ['Concasseur argan', (year - 2) + '-01-20', 15000, 10],
    ['Réfrigérateur stockage', (year - 1) + '-06-10', 8000, 20], ['Balance électronique', year + '-01-05', 1200, 20],
  ].forEach(([name, acq, value, dep_rate]) => put('equipment', { name, acquired_at: P(acq + 'T00:00:00Z'), value, dep_rate, status: 'actif' }));

  // --- loans & grants ---
  put('loans', { lender: 'Crédit Agricole du Maroc — Tamwil El Fellah', amount: 60000, rate: 5.5, start_date: P((year - 1) + '-03-01T00:00:00Z'), duration_months: 36, monthly_payment: 1850, remaining: 42000, status: 'en cours' });
  put('grants', { program: 'INDH — Appui aux coopératives féminines', source: 'INDH', amount_requested: 50000, amount_received: 30000, status: 'received', date: P(year + '-03-15T00:00:00Z'), note: 'Équipement atelier' });
  put('grants', { program: 'Génération Green — Plantation argan', source: 'Ministère de l’Agriculture', amount_requested: 80000, amount_received: 0, status: 'applied', date: P(year + '-05-02T00:00:00Z'), note: 'En attente de décision' });

  // --- budget ---
  [['Ventes huile d’argan', 'rev', 180000], ['Ventes miel', 'rev', 45000], ['Subventions', 'rev', 30000],
    ['Achats matières premières', 'exp', 60000], ['Emballages', 'exp', 12000], ['Transport', 'exp', 9000],
    ['Énergie & maintenance', 'exp', 8000], ['تعويضات التسيير', 'exp', 14400], ['Formation membres', 'exp', 6000],
  ].forEach(([label, kind, planned]) => put('budgets', { year, label, kind, planned }));

  // The demo logins are printed on the login page, so they are READ-ONLY
  // (security audit H-01). The seed above ran as manager; demote the owner now.
  // On a brand-new database this runs before migration 1790000004 adds the
  // "viewer" option; that migration then converts the demo users itself.
  const roleValues = app.findCollectionByNameOrId('users').fields.getByName('role').values; // Go slice
  let hasViewer = false;
  for (let i = 0; i < roleValues.length; i++) if (roleValues[i] === 'viewer') hasViewer = true;
  // --- second demo login (supervisor in v1; read-only like T001) ---
  D.createUser(app, { username: 'T001-sup', name: 'Yasmine El Amrani', phone: '0622000000', role: hasViewer ? 'viewer' : 'supervisor', tenant: T, password: '123456' });
  if (hasViewer) { owner.set('role', 'viewer'); app.save(owner); }

  return tenant;
}

// Platform super-admin (console). Password from DAIRA_ADMIN_PASSWORD;
// falls back to the v1 demo password ONLY so the preview is testable.
function ensurePlatformAdmin(app) {
  try {
    app.findFirstRecordByFilter('users', 'role = "super_admin"');
    return false;
  } catch (_) {}
  const D = require(`${__hooks}/lib/daira.js`);
  const pw = $os.getenv('DAIRA_ADMIN_PASSWORD');
  if (!pw || pw.length < 12) throw new Error('DAIRA_ADMIN_PASSWORD must be set (12+ chars) before the platform admin is created');
  D.createUser(app, { username: 'admin', name: 'Daira Platform', role: 'super_admin', password: pw });
  return true;
}

module.exports = { seedDemo, ensurePlatformAdmin };
