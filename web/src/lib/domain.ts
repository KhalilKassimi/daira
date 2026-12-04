/* Cooperative rules shared with the server (ported from v1 domain.js).
   The server (pb_hooks/lib/daira.js) is the authority; these copies are
   used for instant previews (intake credit, Art. 69 split) and form
   validation, so the UI shows the same numbers the server will book. */

export type Role = 'super_admin' | 'manager' | 'supervisor' | 'member' | 'viewer';
export type Grade = 'A' | 'B' | 'C';

export const GRADE_TABLE: Record<Grade, { priceFactor: number; qualityFactor: number; label: string }> = {
  A: { priceFactor: 1.15, qualityFactor: 1.2, label: 'Excellent' },
  B: { priceFactor: 1.0, qualityFactor: 1.0, label: 'Bon' },
  C: { priceFactor: 0.85, qualityFactor: 0.8, label: 'Moyen' },
};

/** action -> roles allowed (identical to v1 domain.js and the server) */
export const PERMISSIONS: Record<string, Role[]> = {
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
export function roleCan(role: Role | undefined, action: string): boolean {
  if (!role) return false;
  if (role === 'super_admin') return true;
  return (PERMISSIONS[action] ?? []).includes(role);
}

export const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;

/** intake preview: unit price and member credit, exactly as the server books it */
export function intakeCredit(basePrice: number, grade: Grade, qty: number) {
  const unitPrice = round2(basePrice * GRADE_TABLE[grade].priceFactor);
  return { unitPrice, total: round2(unitPrice * qty) };
}

/** Art. 69 preview (v1 allocateSurplus69): 10% legal reserve capped at capital − reserve built,
    2% development levy, discretionary %, remainder → ristournes */
export function surplus69Preview(net: number, capital: number, reserveBuilt: number,
  pct: { specialPct?: number; trainingPct?: number; reinvestPct?: number }) {
  const room = Math.max(0, round2(capital - reserveBuilt));
  const legal = Math.min(round2(net * 0.1), room);
  const levy = round2(net * 0.02);
  const special = round2((net * (Number(pct.specialPct) || 0)) / 100);
  const training = round2((net * (Number(pct.trainingPct) || 0)) / 100);
  const reinvest = round2((net * (Number(pct.reinvestPct) || 0)) / 100);
  const remainder = round2(net - legal - levy - special - training - reinvest);
  return { room, legal, levy, special, training, reinvest, remainder };
}

/* ---------- validations (same regexes as v1 and the server) ---------- */
export const normPhone = (v: string) => String(v || '').replace(/[\s-]/g, '');
export const isPhoneMA = (v: string) => /^(05|06|07)[0-9]{8}$/.test(normPhone(v));
export const isCIN = (v: string) => /^[A-Z]{1,2}[0-9]{5,6}$/.test(String(v || '').trim().toUpperCase());
export const isICE = (v: string) => /^[0-9]{15}$/.test(String(v || '').trim());
export const isEmail = (v: string) => /^\S+@\S+\.\S+$/.test(String(v || '').trim());

/* ---------- formatting (v1: fr-FR grouping, ISO dates) ---------- */
export const fmtN = (n: number, max = 2) => Number(n || 0).toLocaleString('fr-FR', { maximumFractionDigits: max });
/** amount in dirhams; wrapped in an LTR isolate (U+2066…U+2069) so Arabic text shows « 950 MAD », not « MAD 950 » */
export const fmtM = (n: number) => '⁦' + fmtN(n) + ' MAD⁩';
export const fmtD = (iso?: string | null) => {
  if (!iso) return '';
  try { return new Date(String(iso).replace(' ', 'T')).toISOString().slice(0, 10); } catch { return ''; }
};
export const today = () => new Date().toISOString().slice(0, 10);
export const thisYear = () => new Date().getFullYear();
/** PocketBase date fields want "YYYY-MM-DD HH:MM:SS.sssZ" — a plain date is accepted too */
export const pbDate = (d: string) => (d ? d.slice(0, 10) + ' 12:00:00.000Z' : '');
export const daysUntil = (iso?: string | null) =>
  iso ? Math.ceil((new Date(String(iso).replace(' ', 'T')).getTime() - Date.now()) / 86400000) : NaN;

/** WhatsApp deep link; Moroccan 0X numbers become +212 */
export function waLink(phone: string, text: string) {
  const digits = String(phone || '').replace(/\D/g, '');
  const wa = digits.startsWith('0') ? '212' + digits.slice(1) : digits;
  return 'https://wa.me/' + wa + '?text=' + encodeURIComponent(text);
}
/** the platform owner's WhatsApp (v1 constant) — onboarding requests go here */
export const OWNER_WA = '212696672715';

export const SECTORS: [string, string][] = [
  ['Oléicole', 'الزيتون'], ['Argan', 'أركان'], ['PAM', 'النباتات العطرية'],
  ['Laitier', 'الحليب'], ['Apicole', 'العسل'], ['Artisanat', 'الصناعة التقليدية'],
];
export const BRAND_COLORS = ['#14532D', '#0e6b4a', '#8a5a2b', '#1f6f9e', '#7b2d8b', '#b03a2e', '#2e4057'];
export const BRAND_EMOJIS = ['🌿', '🫒', '🍯', '🧶', '🌵', '🐝', '🥜', '🫘'];

export const uid = () =>
  (typeof crypto !== 'undefined' && 'randomUUID' in crypto)
    ? crypto.randomUUID()
    : Date.now().toString(36) + Math.random().toString(36).slice(2);
