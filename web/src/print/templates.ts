/* The printable documents, ported from v1 app.js with their wording unchanged
   (legal forms stay in Arabic, as filed with ODCO / the court registry).
   Each returns { title, body, dir } for usePrint().open(). */
import QRCode from 'qrcode';
import { esc } from './doc';
import { fmtD, fmtM, round2 } from '../lib/domain';
import type { T } from '../i18n';
import type { AssemblyRec, DividendRec, Allocation, MemberRec, ProxyRec, RawBatchRec, TenantRec } from '../lib/types';

export interface PDoc { title: string; body: string; dir?: 'ltr' | 'rtl' }
export interface PCtx { t: T; tenant: TenantRec; members: MemberRec[] }

const foot = (t: T) => `<div class="foot">${esc(t('made_in'))} · Daira</div>`;
const sig = (a: string, b: string) => `<div class="sig"><div>${a}<br><br><br></div><div>${b}<br><br><br></div></div>`;
const shareValue = (tn: TenantRec) => tn.share_value || 100;
const fullName = (m: MemberRec) => `${esc(m.name)} ${esc(m.firstname || '')}`;
const fonctionLabel = (t: T, f: string) => (f && f !== 'member' ? esc(t('fo_' + f)) : '—');
const memberStatusKey = (s: string) => (s === 'active' ? 'st_active' : s === 'left' ? 'st_left' : 'v2_st_inactive');
/** Loi 112-12 capital: shares × nominal value (same formula as the server) */
export const capitalSubscribed = (c: PCtx) => round2(c.members.reduce((s, m) => s + (Number(m.shares) || 0), 0) * shareValue(c.tenant));
const head = (tn: TenantRec, title: string, sub?: string) => `
  <div class="doc-head"><h1>${esc(tn.name)}</h1>
    <div class="sub">${esc(tn.name_ar)} · ${esc(tn.region)}</div>
    <h1 style="font-size:17px;margin-top:8px">${esc(title)}</h1>${sub ? `<div class="sub">${sub}</div>` : ''}</div>`;

/* 1 — bon de réception (intake ticket) */
export function ticketDoc(c: PCtx, b: RawBatchRec): PDoc {
  const { t, tenant } = c;
  const m = c.members.find((x) => x.id === b.member);
  const q = b.quality ?? {};
  const body = `${head(tenant, t('pr_ticket_t') + ' — ' + b.batch_code)}
  <table>
    <tr><th style="width:45%">Adhérent / المنخرط</th><td>${esc(b.member_name)} (${esc(m?.code ?? '')})</td></tr>
    <tr><th>Matière</th><td>${esc(b.material_name)}</td></tr>
    <tr><th>Poids net</th><td><b>${b.qty} ${esc(b.unit)}</b></td></tr>
    <tr><th>Grade</th><td>${esc(b.grade)}</td></tr>
    <tr><th>Humidité / Acidité</th><td>${esc(q.moisture || '—')} / ${esc(q.acidity || '—')}</td></tr>
    <tr><th>Prix unitaire</th><td>${b.unit_price} MAD / ${esc(b.unit)}</td></tr>
    <tr><th>Montant crédité</th><td><b>${b.total_credit} MAD</b></td></tr>
    <tr><th>Date & heure</th><td>${esc(new Date(String(b.received_at).replace(' ', 'T')).toLocaleString('fr-FR'))}</td></tr>
    <tr><th>Reçu par</th><td>${esc(b.received_by)}</td></tr>
  </table>
  ${sig('Signature du peseur', 'Signature / empreinte de l’adhérent')}${foot(t)}`;
  return { title: t('pr_ticket_t'), body };
}

/* 2 — PV d'assemblée */
export function pvDoc(c: PCtx, a: AssemblyRec): PDoc {
  const { t, tenant, members } = c;
  const att = a.attendees ?? [];
  const pct = members.length ? Math.round((att.length / members.length) * 100) : 0;
  const body = `${head(tenant, t('pr_pv_t'), esc(a.title) + ' — ' + esc(a.pv_ref))}
  <table>
    <tr><th style="width:45%">Date / heure / lieu</th><td>${esc(a.held_at ? new Date(a.held_at.replace(' ', 'T')).toLocaleString('fr-FR') : '—')} — ${esc(tenant.region)}</td></tr>
    <tr><th>Quorum constaté</th><td>${att.length} présents / ${members.length} membres (${pct}%)</td></tr>
  </table>
  <h2>Ordre du jour & résolutions</h2>
  <ul>${(a.decisions ?? []).map((d) => `<li>${esc(d)}</li>`).join('')}</ul>
  <h2>${esc(t('g_attendees'))} (${att.length}) — émargement</h2>
  <table><tr><th style="width:60%">${esc(t('gm_lastname'))}</th><th>${esc(t('pr_sign'))}</th></tr>
  ${att.map((n) => `<tr><td>${esc(n)}</td><td></td></tr>`).join('')}</table>
  ${sig('Le président', 'Le secrétaire')}${foot(t)}`;
  return { title: t('pr_pv_t'), body };
}

/* 3 — affiche passeport QR (A4 poster) */
export interface PassportData {
  tenant: { code: string; name: string; name_ar: string; region: string };
  lot: { code: string; product: string; product_ar: string; qty: number; unit: string; produced_at: string };
  members: string[]; source_batches: string[]; checkpoints: string[];
  member_fair_value: number; member_shares: Record<string, number>; estimated_sale_value: number; fair_share_pct: number;
  certifications: { type: string; ref: string; label: string; expires_at: string }[];
}
export async function afficheDoc(t: T, pp: PassportData, url: string): Promise<PDoc> {
  let svg = '';
  try { svg = await QRCode.toString(url, { type: 'svg', errorCorrectionLevel: 'M', margin: 1 }); } catch { /* text fallback below */ }
  const body = `
  <div class="doc-head"><h1>${esc(pp.tenant.name)}</h1>
    <div class="sub">${esc(pp.tenant.name_ar)} · ${esc(pp.tenant.region)}</div>
    <h1 style="font-size:17px;margin-top:8px">${esc(t('pr_affiche_t'))}</h1></div>
  <div class="qr">${svg || `<p class="ltr-field">${esc(url)}</p>`}</div>
  <p style="text-align:center" class="muted">${esc(t('q_scan'))}</p>
  <table>
    <tr><th style="width:45%">Produit</th><td><b>${esc(pp.lot.product)}</b></td></tr>
    <tr><th>Lot</th><td>${esc(pp.lot.code)}</td></tr>
    <tr><th>Produit le</th><td>${fmtD(pp.lot.produced_at)}</td></tr>
    <tr><th>Terroir / région</th><td>${esc(pp.tenant.region)}</td></tr>
    <tr><th>Contributeurs</th><td>${pp.members.map(esc).join(', ')}</td></tr>
    <tr><th>Certifications</th><td>${pp.certifications.map((x) => esc(x.type)).join(' · ') || '—'}</td></tr>
  </table>${foot(t)}`;
  return { title: t('pr_affiche_t'), body };
}

/* 4 — fiche individuelle de ristournes */
export function ficheDoc(c: PCtx, camp: DividendRec, a: Allocation, batches: RawBatchRec[]): PDoc {
  const { t, tenant } = c;
  const m = c.members.find((x) => x.id === a.member_id);
  const mine = batches.filter((b) => b.member === a.member_id && String(b.received_at).startsWith(camp.season));
  const totalQty = round2(mine.reduce((s, b) => s + b.qty, 0));
  const legal = round2(a.amount * 0.1);
  const net = round2(a.amount - legal);
  const body = `${head(tenant, t('pr_fiche_t') + ' — ' + camp.season, camp.status !== 'confirmed' ? 'PROVISOIRE / مؤقت' : '')}
  <table>
    <tr><th style="width:55%">Adhérent</th><td>${esc(a.member_name)} (${esc(m?.code ?? '')}) — CIN ${esc(m?.cin || '—')}</td></tr>
    <tr><th>Total apports livrés</th><td><b>${totalQty} kg</b></td></tr>
    <tr><th>Quote-part activité</th><td>${a.share_pct}%</td></tr>
    <tr><th>Ristourne brute</th><td><b>${fmtM(a.amount)}</b></td></tr>
    <tr><th>Réserve légale (10%)</th><td>− ${fmtM(legal)}</td></tr>
    <tr><th>Net à payer</th><td><b>${fmtM(net)}</b></td></tr>
    <tr><th>Date de versement</th><td>${camp.confirmed_at ? fmtD(camp.confirmed_at) : '—'}</td></tr>
  </table>
  ${sig('Le trésorier', 'L’adhérent (reçu)')}${foot(t)}`;
  return { title: t('pr_fiche_t'), body };
}

/* 5 — rapport annuel ODCO */
export const LEGAL_DOCS = ['doc_statuts', 'doc_members', 'doc_ids', 'doc_denom', 'doc_admin', 'doc_bank', 'doc_inkind'];
/** Loi 112-12: the denomination certificate is valid 60 days from issuance */
export function denomValidity(tn: TenantRec) {
  if (!tn.denom_cert_date) return null;
  const issued = new Date(tn.denom_cert_date.slice(0, 10) + 'T00:00:00');
  if (isNaN(issued.getTime())) return null;
  const left = 60 - Math.floor((Date.now() - issued.getTime()) / 864e5);
  return { left, expired: left < 0, until: new Date(issued.getTime() + 60 * 864e5).toISOString().slice(0, 10) };
}
export interface OdcoStats { y: number; vol: number; sales: number; reserve: number | null; assemblies: number; certs: number }
export function odcoDoc(c: PCtx, s: OdcoStats): PDoc {
  const { t, tenant: tn, members: ms } = c;
  const sv = shareValue(tn);
  const shares = ms.reduce((a, m) => a + (Number(m.shares) || 0), 0);
  const dv = denomValidity(tn);
  const docs = tn.legal_docs ?? {};
  const body = `${head(tn, t('odco_t') + ' — ' + t('odco_export') + ' ' + s.y)}
  <table>
    <tr><th style="width:55%">${esc(t('odco_category'))}</th><td>${tn.category ? 'صنف ' + esc(tn.category) : '—'}</td></tr>
    <tr><th>${esc(t('ob_purpose'))}</th><td>${esc(tn.purpose || '—')}</td></tr>
    <tr><th>${esc(t('odco_capital_sub'))}</th><td>${fmtM(capitalSubscribed(c))} (${shares} × ${sv} MAD)</td></tr>
    <tr><th>${esc(t('odco_capital_lib'))}</th><td>${fmtM(tn.capital_liberated || 0)}</td></tr>
    <tr><th>${esc(t('odco_denom'))}</th><td>${dv ? (dv.expired ? esc(t('odco_denom_expired')) : dv.until + ' (' + dv.left + ' ' + esc(t('odco_denom_days')) + ')') : '—'}</td></tr>
    <tr><th>${esc(t('odco_members'))}</th><td>${ms.length} (H ${ms.filter((m) => m.gender === 'm').length} · F ${ms.filter((m) => m.gender !== 'm').length})</td></tr>
    <tr><th>${esc(t('odco_volume'))} ${s.y}</th><td>${Math.round(s.vol)} kg</td></tr>
    <tr><th>Ventes ${s.y}</th><td>${fmtM(s.sales)}</td></tr>
    <tr><th>${esc(t('odco_reserve'))}</th><td>${s.reserve === null ? '—' : fmtM(s.reserve)}</td></tr>
    <tr><th>Assemblées tenues</th><td>${s.assemblies}</td></tr>
    <tr><th>Certifications valides</th><td>${s.certs}</td></tr>
  </table>
  <h2>${esc(t('odco_docs'))}</h2>
  <table>${LEGAL_DOCS.map((k) => `<tr><th style="width:55%">${esc(t(k))}</th><td>${docs[k] ? '✓' : '—'}</td></tr>`).join('')}</table>
  <h2>Registre des membres</h2>
  <table><tr><th>#</th><th>${esc(t('gm_lastname'))}</th><th>${esc(t('gm_cin'))}</th><th>${esc(t('gm_fonction'))}</th><th>${esc(t('pr_parts'))}</th><th>${esc(t('gm_status'))}</th></tr>
  ${ms.map((m) => `<tr><td>${esc(m.code)}</td><td>${fullName(m)}</td><td>${esc(m.cin || '—')}</td><td>${fonctionLabel(t, m.fonction)}</td><td>${m.shares || 0}</td><td>${esc(t(memberStatusKey(m.status)))}</td></tr>`).join('')}</table>
  ${sig('Le président', 'Cachet de la coopérative')}${foot(t)}`;
  return { title: t('odco_export'), body };
}

/* 6 — demande de certificat négatif (dénomination) */
export interface DenomInput { names: { ar: string; lat: string }[]; sector: string; province: string; applicant: string; cin: string; phone: string; capital: number }
export function denomDoc(c: PCtx, d: DenomInput): PDoc {
  const { t, tenant: tn } = c;
  const ms = c.members.filter((m) => m.status === 'active').slice(0, 8);
  const body = `
  <div class="doc-head"><h1>طلب المصادقة على تسمية التعاونية</h1>
    <div class="sub">مكتب تنمية التعاون (ODCO) — القانون رقم 112-12</div></div>
  <h2>1 — التسميات المقترحة</h2>
  <table>${d.names.map((n, i) => `<tr><th>مقترح ${i + 1}</th><td>${esc(n.ar || '—')}</td><td class="ltr-field">${esc(n.lat || '—')}</td></tr>`).join('')}</table>
  <h2>2 — معلومات حول التعاونية</h2>
  <table>
    <tr><th>القطاع</th><td>${esc(d.sector || tn.sector || '—')}</td></tr>
    <tr><th>الإقليم</th><td>${esc(d.province || tn.province || '—')}</td></tr>
    <tr><th>الغرض الرئيسي</th><td>${esc(tn.purpose || '—')}</td></tr>
    <tr><th>رأس المال المحرر</th><td>${fmtM(d.capital || tn.capital_liberated || 0)}</td></tr>
  </table>
  <h2>3 — الأعضاء الموقعون (5 على الأقل)</h2>
  <table><tr><th>الاسم الكامل</th><th>العنوان</th><th>وثيقة التعريف</th><th>التوقيع</th></tr>
  ${ms.map((m) => `<tr><td>${fullName(m)}</td><td>${esc(m.village || '—')}</td><td>${esc(m.cin || '—')}</td><td></td></tr>`).join('')}</table>
  <h2>4 — المودع</h2>
  <table>
    <tr><th>الاسم الكامل</th><td>${esc(d.applicant || '—')}</td></tr>
    <tr><th>وثيقة التعريف</th><td>${esc(d.cin || tn.cin || '—')}</td></tr>
    <tr><th>الهاتف</th><td>${esc(d.phone || tn.phone || '—')}</td></tr>
  </table>
  <p class="muted">تبقى المصادقة على التسمية سارية المفعول لمدة ستين (60) يوما ابتداء من تاريخ إصدارها، قابلة للتجديد مرة واحدة لنفس المدة.</p>
  <div class="dashed"><b>${esc(t('act_receipt'))} — وصل الإيداع</b><br>
    <span class="muted">رقم الإيداع: ……………… · التاريخ: ${fmtD(new Date().toISOString())} · ختم مكتب تنمية التعاون</span></div>
  ${foot(t)}`;
  return { title: t('act_denom'), body, dir: 'rtl' };
}

/* 7 — statuts (29 articles, modèle ODCO) */
const STATUTS_ARTICLES: [string, string][] = [
  ['التأسيس والتسمية', 'تأسست التعاونية المسماة أعلاه طبقا لأحكام القانون رقم 112-12 المتعلق بالتعاونيات، الصادر بتنفيذه الظهير الشريف رقم 1.14.189 بتاريخ 21 نونبر 2014.'],
  ['المقر', 'يوجد المقر الرسمي للتعاونية بالعنوان المبين أعلاه، ويمكن نقله بقرار من الجمع العام.'],
  ['المدة', 'حددت مدة التعاونية في 99 سنة ابتداء من تاريخ تسجيلها بالسجل المحلي للتعاونيات، قابلة للتجديد بقرار من الجمع العام الاستثنائي.'],
  ['الغرض', 'تهدف التعاونية إلى ممارسة النشاط المبين في الغرض الرئيسي لفائدة أعضائها، وفق مبادئ التعاون والتضامن.'],
  ['رأس المال', 'يتكون رأس المال المكتتب من حصص اسمية، قيمة كل حصة كما هي مبينة في لائحة المكتتبين، ويحرر نقدا أو عينا.'],
  ['الحصص', 'الحصص اسمية وغير قابلة للتجزئة، ولا يجوز التنازل عنها إلا وفق أحكام المواد 11 و12 و13 من القانون 112-12.'],
  ['تحرير الحصص', 'يحرر رأس المال المكتتب نقدا لدى مؤسسة بنكية مقابل شهادة، أو عينا بعد تقييم الحصص العينية من طرف خبير.'],
  ['الانخراط', 'الانخراط حر ومفتوح لكل شخص طبيعي أو اعتباري تتوفر فيه الشروط القانونية ويقبل أحكام هذا النظام الأساسي.'],
  ['حقوق وواجبات الأعضاء', 'لكل عضو صوت واحد مهما كان عدد حصصه، ويلتزم بالمشاركة في نشاط التعاونية واحترام قرارات أجهزتها.'],
  ['الاستقالة والفصل', 'يفقد العضو صفته بالاستقالة أو الوفاة أو الفصل بقرار من الجمع العام، وفق الشروط المنصوص عليها قانونا.'],
  ['الجمع العام', 'الجمع العام هو أعلى هيئة تقريرية في التعاونية، ويتكون من جميع الأعضاء.'],
  ['استدعاء الجمع العام', 'يستدعى الجمع العام برسالة مضمونة أو بأي وسيلة تثبت التوصل، خمسة عشر يوما على الأقل قبل تاريخ انعقاده.'],
  ['النصاب', 'لا يصح انعقاد الجمع العام العادي إلا بحضور نصف الأعضاء على الأقل، وإلا استدعي لجمع ثان يصح بمن حضر.'],
  ['مداولات الجمع العام', 'تتخذ قرارات الجمع العام بأغلبية أصوات الأعضاء الحاضرين أو الممثلين، ما لم ينص القانون على أغلبية خاصة.'],
  ['مجلس الإدارة', 'يسير التعاونية مجلس إدارة يتكون من أعضاء منتخبين من طرف الجمع العام لمدة ثلاث سنوات قابلة للتجديد.'],
  ['الرئيس', 'يمثل الرئيس التعاونية أمام الغير، ويسهر على تنفيذ قرارات الجمع العام ومجلس الإدارة.'],
  ['المسير', 'يعين مجلس الإدارة مسيرا يتولى التسيير اليومي للتعاونية تحت مراقبته.'],
  ['مراقب الحسابات', 'يعين الجمع العام مراقبا للحسابات يتولى مراقبة حسابات التعاونية وتقديم تقرير سنوي.'],
  ['السنة المالية', 'تبدأ السنة المالية في فاتح يناير وتنتهي في 31 دجنبر من كل سنة.'],
  ['الحسابات السنوية', 'يعد مجلس الإدارة الحسابات السنوية والجرد، ويعرضها على الجمع العام للمصادقة داخل ستة أشهر من اختتام السنة المالية.'],
  ['سندات الحصص', 'تسلم لكل عضو سندات حصص تثبت عدد الحصص المكتتبة والمحررة، طبقا للمادة 21 من القانون 112-12.'],
  ['الاحتياطي القانوني', 'يقتطع 10% من الفائض الصافي السنوي لفائدة الاحتياطي القانوني إلى أن يساوي رأس مال التعاونية.'],
  ['توزيع الفائض', 'يوزع الفائض الصافي وفق أحكام المادة 69 من القانون 112-12: الاحتياطي القانوني، رسم التنمية التعاونية (2%)، الاحتياطيات الخاصة، التكوين، إعادة الاستثمار، ثم المنح حسب العمليات المنجزة.'],
  ['صندوق التكوين', 'يخصص جزء من الفائض لتكوين الأعضاء وتحسين قدراتهم، بما فيها التكوين في الجودة والشهادات.'],
  ['مراقبة مكتب تنمية التعاون', 'تخضع التعاونية لمراقبة مكتب تنمية التعاون، وتلتزم بموافاته بالتقارير والوثائق القانونية.'],
  ['الاندماج', 'يجوز للتعاونية الاندماج مع تعاونية أخرى أو أكثر بقرار من الجمع العام الاستثنائي.'],
  ['الحل', 'تحل التعاونية بقرار من الجمع العام الاستثنائي أو بحكم قضائي، وفق أحكام القانون.'],
  ['التصفية', 'عند الحل، يعين الجمع العام مصفيا أو أكثر يتولون تصفية أموال التعاونية وتوزيع صافي الأصول.'],
  ['أحكام عامة', 'كل ما لم ينص عليه هذا النظام الأساسي يخضع لأحكام القانون رقم 112-12 والنصوص التنظيمية المتخذة لتطبيقه.'],
];
export type StatutsType = 'general' | 'housing' | 'harmon';
export function statutsDoc(c: PCtx, type: StatutsType): PDoc {
  const { t, tenant: tn } = c;
  const titles: Record<StatutsType, string> = { general: 'النظام الأساسي النموذجي', housing: 'النظام الأساسي — تعاونية سكن', harmon: 'ملاءمة النظام الأساسي وفق القانون 112-12' };
  const body = `
  <div class="doc-head"><h1>${titles[type]}</h1>
    <div class="sub">${esc(tn.name)} — ${esc(tn.name_ar)} · ${esc(tn.region)}${tn.province ? ' · ' + esc(tn.province) : ''}</div>
    <div class="sub">القانون رقم 112-12 · الظهير الشريف 1.14.189 (21 نونبر 2014)${type === 'harmon' ? ' · الجمع العام الاستثنائي للملاءمة' : ''}</div></div>
  <table>
    <tr><th>التسمية</th><td>${esc(tn.name_ar || tn.name || '—')}</td></tr>
    <tr><th>المقر</th><td>${esc(tn.region || '—')}</td></tr>
    <tr><th>القطاع / الصنف</th><td>${esc(tn.sector || '—')} · ${tn.category ? 'صنف ' + esc(tn.category) : '—'}</td></tr>
    <tr><th>رأس المال المكتتب</th><td>${fmtM(capitalSubscribed(c))} (${fmtM(shareValue(tn))} / حصة)</td></tr>
  </table>
  ${STATUTS_ARTICLES.map(([ti, b], i) => `<h2>المادة ${i + 1} — ${ti}</h2><p>${b}</p>`).join('')}
  ${sig('توقيع الرئيس', 'توقيع الكاتب العام')}${foot(t)}`;
  return { title: t('act_statuts'), body, dir: 'rtl' };
}

/* 8 — liste des souscripteurs */
export function subsDoc(c: PCtx): PDoc {
  const { t, tenant: tn, members: ms } = c;
  const sv = shareValue(tn);
  const total = ms.reduce((s, m) => s + (Number(m.shares_paid) || 0) * sv, 0);
  const body = `
  <div class="doc-head"><h1>لائحة الأعضاء المكتتبين</h1>
    <div class="sub">${esc(tn.name_ar || tn.name)} · المادة 11 — القانون 112-12</div></div>
  <table><tr><th>#</th><th>الاسم الكامل</th><th>بطاقة التعريف</th><th>حصص مكتتبة</th><th>حصص محررة</th><th>المبلغ (درهم)</th></tr>
  ${ms.map((m) => `<tr><td>${esc(m.code)}</td><td>${fullName(m)}</td><td>${esc(m.cin || '—')}</td><td>${m.shares || 0}</td><td>${m.shares_paid || 0}</td><td>${fmtM((m.shares_paid || 0) * sv)}</td></tr>`).join('')}</table>
  <div class="row2"><b>مجموع رأس المال المحرر: ${fmtM(total)}</b><span>عدد الأعضاء: ${ms.length}</span></div>
  <p>${esc(t('act_certify'))}.</p>
  ${sig('الرئيس', 'المسير')}${foot(t)}`;
  return { title: t('act_subs'), body, dir: 'rtl' };
}

/* 9 — titre de parts (art. 21) */
export function shareCertDoc(c: PCtx, m: MemberRec): PDoc {
  const { t, tenant: tn } = c;
  const sv = shareValue(tn);
  const body = `
  <div class="doc-head"><h1>سند الحصص — المادة 21</h1>
    <div class="sub">${esc(tn.name_ar || tn.name)} · ${esc(tn.region)}</div></div>
  <table>
    <tr><th>صاحب السند</th><td>${fullName(m)}</td></tr>
    <tr><th>بطاقة التعريف</th><td>${esc(m.cin || '—')}</td></tr>
    <tr><th>رقم العضو</th><td>${esc(m.code)}</td></tr>
    <tr><th>عدد الحصص المكتتبة</th><td>${m.shares || 0}</td></tr>
    <tr><th>عدد الحصص المحررة</th><td>${m.shares_paid || 0}</td></tr>
    <tr><th>القيمة الاسمية للحصة</th><td>${fmtM(sv)}</td></tr>
    <tr><th>القيمة الإجمالية</th><td><b>${fmtM((m.shares_paid || 0) * sv)}</b></td></tr>
    <tr><th>تاريخ الانخراط</th><td>${fmtD(m.joined_at)}</td></tr>
  </table>
  <p class="muted">هذا السند غير قابل للتداول إلا وفق أحكام المواد 11 و12 و13 من القانون 112-12.</p>
  ${sig('الرئيس', 'ختم التعاونية')}${foot(t)}`;
  return { title: t('act_share_cert'), body, dir: 'rtl' };
}

/* 10 — greffe: immatriculation / modification / radiation */
export type GreffeKind = 'imm' | 'mod' | 'rad';
export function greffeDoc(c: PCtx, kind: GreffeKind, extra: string): PDoc {
  const { t, tenant: tn } = c;
  const bureau = c.members.filter((m) => m.fonction && m.fonction !== 'member');
  const titles: Record<GreffeKind, string> = { imm: 'طلب التسجيل بالسجل المحلي للتعاونيات', mod: 'التقييد المعدل', rad: 'طلب التشطيب من السجل المحلي' };
  const body = `
  <div class="doc-head"><h1>${titles[kind]}</h1>
    <div class="sub">المملكة المغربية — وزارة العدل · المحكمة الابتدائية · كتابة الضبط — المرسوم 2.15.617 / القرار 1369.16</div></div>
  <p>إلى السيد(ة) رئيس(ة) كتابة الضبط بالمحكمة الابتدائية،</p>
  <table>
    <tr><th>التسمية</th><td>${esc(tn.name_ar || tn.name || '—')}</td></tr>
    <tr><th>المقر</th><td>${esc(tn.region || '—')}${tn.province ? ' · ' + esc(tn.province) : ''}</td></tr>
    <tr><th>القطاع / الصنف</th><td>${esc(tn.sector || '—')} · ${tn.category ? 'صنف ' + esc(tn.category) : '—'}</td></tr>
    <tr><th>شهادة التسمية (ODCO)</th><td>${tn.denom_cert_date ? fmtD(tn.denom_cert_date) : '—'}</td></tr>
    <tr><th>رأس المال</th><td>${fmtM(capitalSubscribed(c))}</td></tr>
    ${kind === 'mod' ? `<tr><th>التعديل</th><td>${esc(extra || '—')}</td></tr>` : ''}
    ${kind === 'rad' ? `<tr><th>سبب التشطيب</th><td>${esc(extra || '—')}</td></tr>` : ''}
  </table>
  <h2>أعضاء أجهزة الإدارة والتسيير</h2>
  <table><tr><th>الاسم الكامل</th><th>الجنسية</th><th>وثيقة التعريف</th><th>الصفة</th><th>العنوان</th></tr>
  ${bureau.map((m) => `<tr><td>${fullName(m)}</td><td>مغربية</td><td>${esc(m.cin || '—')}</td><td>${fonctionLabel(t, m.fonction)}</td><td>${esc(m.village || '—')}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">—</td></tr>'}</table>
  <h2>الوثائق المرفقة (3 نسخ)</h2>
  <p>النظام الأساسي موقع · لائحة الأعضاء · نسخ بطائق التعريف · الشهادة البنكية · وصل السلطة الإدارية · شهادة التسمية · محضر تقييم الحصص العينية.</p>
  ${sig('توقيع المودع', 'ختم كتابة الضبط')}${foot(t)}`;
  return { title: t('act_greffe'), body, dir: 'rtl' };
}

/* 11 — formulaire officiel du registre local (décret 2.15.617) */
export function regLocalDoc(c: PCtx): PDoc {
  const { t, tenant: tn } = c;
  const bureau = c.members.filter((m) => m.fonction && m.fonction !== 'member');
  const pres = bureau.find((m) => m.fonction === 'president') ?? bureau[0];
  const dots = '……………………………………';
  const catBox = (n: number) => (String(tn.category) === String(n) ? '☑' : '☐') + ' الصنف ' + n;
  const body = `
  <div class="doc-head"><div class="sub" style="font-size:13px;color:#111">المملكة المغربية<br>وزارة العدل والحريات</div>
    <h1>نموذج طلب التسجيل في السجل المحلي للتعاونيات</h1>
    <div class="sub">(المادة 1 من المرسوم رقم 2.15.617 الصادر في 24 جمادى الآخرة 1437 (24 مارس 2016) بتحديد قواعد تنظيم وتسيير سجل التعاونيات)</div></div>
  <p>طلب التسجيل بمحكمة الاستئناف ب${dots} / المحكمة الابتدائية ب${dots}</p>
  <p>إلى السيد(ة) رئيس(ة) كتابة الضبط بالمحكمة الابتدائية،</p>
  <p>أنا الموقّع(ة) أسفله، بصفتي: رئيس(ة) مجلس الإدارة / مسيّر(ة) / وكيل(ة)<sup>(1)</sup></p>
  <table>
    <tr><th style="width:32%">الاسم الشخصي والعائلي</th><td>${pres ? fullName(pres) : dots}</td></tr>
    <tr><th>نوع وثيقة التعريف</th><td>بطاقة التعريف الوطنية</td></tr>
    <tr><th>رقم وثيقة التعريف</th><td>${esc(pres?.cin || dots)}</td></tr>
    <tr><th>العنوان</th><td>${esc(pres?.village || dots)}</td></tr>
  </table>
  <p>أتقدّم بطلب تسجيل التعاونية / الاتحاد المسمّاة: <b>${esc(tn.name_ar || tn.name || '—')}</b>،
  المصادق على تسميتها من طرف مكتب تنمية التعاون بتاريخ: ${tn.denom_cert_date ? fmtD(tn.denom_cert_date) : dots}، على الساعة ${dots}</p>
  <table>
    <tr><th style="width:32%">المقر</th><td>${esc(tn.region || '—')}${tn.province ? ' · ' + esc(tn.province) : ''}</td></tr>
    <tr><th>القطاع</th><td>${esc(tn.sector || '—')}</td></tr>
    <tr><th>الصنف<sup>(2)</sup></th><td>${catBox(1)} &nbsp; ${catBox(2)} &nbsp; ${catBox(3)}</td></tr>
  </table>
  <h2>بيانات عن أعضاء أجهزة الإدارة والتسيير</h2>
  <table><tr><th>الاسم الشخصي والعائلي</th><th>الجنسية</th><th>نوع وثيقة التعريف</th><th>رقم وثيقة التعريف</th><th>الصفة</th><th>العنوان</th></tr>
  ${bureau.map((m) => `<tr><td>${fullName(m)}</td><td>مغربية</td><td>بطاقة التعريف الوطنية</td><td>${esc(m.cin || '—')}</td><td>${fonctionLabel(t, m.fonction)}</td><td>${esc(m.village || '—')}</td></tr>`).join('') || '<tr><td colspan="6" class="muted">—</td></tr>'}</table>
  <div class="sig"><div>توقيع صاحب الطلب<br><br><br></div></div>
  <div class="frame"><b>إطار خاص بكتابة الضبط</b>
    <p>التسمية: ${dots}${dots}</p>
    <p>الوثائق المدلى بها للتسجيل: ${dots}</p>
    <p>${dots}${dots}</p>
    <p>وُضع هذا الطلب بسجل ……… تحت رقم ……… على الساعة ……… الترتيبي ………</p>
    <p><b>شهادة كتابة الضبط:</b> يشهد رئيس كتابة الضبط أنه بعد التحقق من صحة البيانات الواردة في هذا التصريح ومطابقتها للوثائق المدلى بها والمنصوص عليها قانوناً، قام بالتسجيل المطلوب بسجل التعاونيات تحت رقم ${dots}</p>
    ${sig('توقيع رئيس كتابة الضبط', 'طابع المحكمة')}
  </div>
  <div class="frame"><b>إطار خاص بتعليل رفض التسجيل عند الاقتضاء</b>
    <p>أسباب رفض طلب التسجيل: ${dots}</p>
    <p>${dots}${dots}</p>
    ${sig('توقيع رئيس كتابة الضبط', 'طابع المحكمة')}
  </div>
  <h2>وثائق تسجيل التعاونية</h2>
  <p>• النظام الأساسي للتعاونية موقّع بشكل قانوني من قبل المؤسسين أو وكلائهم المفوَّض لهم لهذه الغاية، ومصادق عليه من طرف الجهات المختصة؛<br>
  • قائمة بالأعضاء المتعاونين؛<br>
  • نسخة من بطاقة التعريف الوطنية بالنسبة للأعضاء المغاربة، ومن بطاقة التسجيل وجواز السفر بالنسبة للأجانب المقيمين بالمغرب، ونسخة من القيود المضمّنة في السجل التجاري بالنسبة للشركات التجارية، ونسخة من القيود المضمّنة في سجل التعاونيات بالنسبة للتعاونيات؛<br>
  • نسخة من بطاقة التعريف الوطنية بالنسبة لأعضاء أجهزة الإدارة والتسيير المغاربة، ومن بطاقة التسجيل وجواز السفر بالنسبة للأجانب المقيمين بالمغرب؛<br>
  • شهادة ممنوحة من طرف البنك المودع لديه تثبت إيداع الأموال المستخلصة من تحرير رأس المال؛<br>
  • وصل السلطة الإدارية المحلية؛<br>
  • شهادة التسمية.</p>
  <p><b>الوثائق الملائمة:</b> النظام الأساسي — قرار الترخيص للتعاونية أو الاتحاد — محضر الجمع العام الاستثنائي (طبقاً للفقرة الثانية من المادة الأولى من المرسوم رقم 2.15.617).</p>
  <p style="font-size:11px;color:#555">(1) في حالة التسجيل بواسطة وكيل، يجب إرفاق الطلب بوكالة وفق ما تنص عليه المادة 11 من القانون رقم 112.12 المتعلق بالتعاونيات.<br>
  (2) الصنف 1: تعاونيات يزوّدها أعضاؤها بمنتجات قصد بيعها للغير بعد تحويلها أو بخدمات قصد تقديمها إليهم؛ الصنف 2: تعاونيات إنتاج المواد أو تقديم الخدمات؛ الصنف 3: تعاونيات تقدّم عملاً مأجوراً لفائدة أعضائها.</p>
  ${foot(t)}`;
  return { title: t('act_greffe_official'), body, dir: 'rtl' };
}

/* 12 — convocation à l'AG */
export function convocationDoc(c: PCtx, a: AssemblyRec): PDoc {
  const { t, tenant: tn } = c;
  const body = `
  <div class="doc-head"><h1>استدعاء الجمع العام</h1><div class="sub">${esc(tn.name_ar || tn.name)}</div></div>
  <p>إلى السيد(ة) العضو(ة)،</p>
  <p>يشرفني أن أدعوكم لحضور ${esc(a.title)} المزمع انعقاده يوم <b>${fmtD(a.held_at)}</b> بمقر التعاونية (${esc(tn.region)}).</p>
  <h2>جدول الأعمال</h2>
  <ol>${(a.decisions ?? []).map((d) => `<li>${esc(d)}</li>`).join('') || '<li>المصادقة على التقرير السنوي</li>'}</ol>
  <p class="muted">في حالة تعذر الحضور، يمكن توكيل عضو آخر بموجب وكالة مكتوبة (المادة 39).</p>
  ${sig('الرئيس', 'ختم التعاونية')}${foot(t)}`;
  return { title: t('act_ag_conv'), body, dir: 'rtl' };
}

/* 13 — feuille de présence (art. 45) */
export function attendanceDoc(c: PCtx, a: AssemblyRec, proxies: number): PDoc {
  const { t, tenant: tn, members: ms } = c;
  const att = new Set(a.attendees ?? []);
  const present = (m: MemberRec) => att.has(m.name) || att.has(`${m.name} ${m.firstname}`.trim());
  const body = `
  <div class="doc-head"><h1>ورقة الحضور — المادة 45</h1>
    <div class="sub">${esc(tn.name_ar || tn.name)} · ${esc(a.title)} — ${fmtD(a.held_at)}</div></div>
  <table><tr><th>#</th><th>الاسم الكامل</th><th>بطاقة التعريف</th><th>الحضور</th><th>التوقيع</th></tr>
  ${ms.map((m) => `<tr><td>${esc(m.code)}</td><td>${fullName(m)}</td><td>${esc(m.cin || '—')}</td><td>${present(m) ? 'حاضر' : 'غائب'}</td><td></td></tr>`).join('')}</table>
  <div class="row2"><span>الحاضرون: ${att.size} / ${ms.length}</span><span>الوكالات: ${proxies}</span></div>
  ${sig('الرئيس', 'الكاتب العام')}${foot(t)}`;
  return { title: t('act_ag_att'), body, dir: 'rtl' };
}

/* 14 — procurations (art. 39) */
export function proxyDoc(c: PCtx, px: ProxyRec[]): PDoc {
  const { t, tenant: tn } = c;
  const body = `
  <div class="doc-head"><h1>وكالة — المادة 39</h1><div class="sub">${esc(tn.name_ar || tn.name)}</div></div>
  <p>أنا الموقع(ة) أسفله، عضو(ة) بالتعاونية، أوكل بموجب هذه الوكالة السيد(ة) المذكور(ة) أدناه لتمثيلي والتصويت باسمي في الجمع العام.</p>
  <table><tr><th>الموكل(ة)</th><th>الوكيل(ة)</th><th>التاريخ</th></tr>
  ${px.map((p) => `<tr><td>${esc(p.member_name)}</td><td>${esc(p.proxy_to)}</td><td>${fmtD(p.date)}</td></tr>`).join('') || '<tr><td colspan="3" class="muted">—</td></tr>'}</table>
  ${sig('توقيع الموكل(ة)', 'توقيع الوكيل(ة)')}${foot(t)}`;
  return { title: t('act_ag_proxy'), body, dir: 'rtl' };
}

/* 15 — registre des membres (art. 17 & 97) */
export function registerDoc(c: PCtx): PDoc {
  const { t, tenant: tn, members: ms } = c;
  const body = `
  <div class="doc-head"><h1>سجل الأعضاء — المادتان 17 و97</h1><div class="sub">${esc(tn.name_ar || tn.name)} · القانون 112-12</div></div>
  <table><tr><th>#</th><th>الاسم الكامل</th><th>بطاقة التعريف</th><th>الهاتف</th><th>الصفة</th><th>حصص</th><th>تاريخ الانخراط</th><th>الحالة</th></tr>
  ${ms.map((m) => `<tr><td>${esc(m.code)}</td><td>${fullName(m)}</td><td>${esc(m.cin || '—')}</td><td class="ltr-field">${esc(m.phone || '—')}</td><td>${fonctionLabel(t, m.fonction)}</td><td>${m.shares || 0}</td><td>${fmtD(m.joined_at)}</td><td>${esc(t(memberStatusKey(m.status)))}</td></tr>`).join('')}</table>
  <p class="muted">يسجل في هذا السجل كل انخراط جديد، كل تفويت للحصص، وكل خروج من التعاونية، مع تاريخه.</p>
  ${sig('الرئيس', 'ختم التعاونية')}${foot(t)}`;
  return { title: t('act_register'), body, dir: 'rtl' };
}
