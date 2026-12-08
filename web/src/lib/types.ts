/* Record shapes as stored in PocketBase (see backend/pb_migrations). */
import type { Grade, Role } from './domain';

export interface Base { id: string; collectionId: string; collectionName: string; created: string; updated: string }
export interface TenantRec extends Base {
  code: string; name: string; name_ar: string; region: string; sector: string; phone: string;
  odco: string; ice: string; email: string; cin: string; category: '' | '1' | '2' | '3'; purpose: string; province: string;
  share_value: number; capital_liberated: number; denom_cert_date: string; legal_docs: Record<string, boolean> | null;
  status: 'active' | 'disabled'; plan: string; is_demo: boolean;
  branding: { primary?: string; logo_emoji?: string } | null; settings: { locale?: string } | null;
}
export interface UserRec extends Base {
  username: string; name: string; email: string; role: Role; tenant: string; phone: string; is_owner: boolean;
  /** manager who logs in by email and has not chosen a password yet */
  must_set_password?: boolean; verified?: boolean;
}
export interface MemberRec extends Base {
  tenant: string; code: string; name: string; firstname: string; name_ar: string; cin: string; phone: string;
  gender: '' | 'f' | 'm'; fonction: string; village: string; plot_ref: string; shares: number; shares_paid: number;
  joined_at: string; status: 'active' | 'inactive' | 'left';
}
export interface MaterialRec extends Base { tenant: string; name: string; name_ar: string; unit: string; base_price: number; grades: unknown }
export interface ProductRec extends Base { tenant: string; name: string; name_ar: string; sku: string; unit: string; sale_price: number; components: unknown }
export interface RecipeRec extends Base {
  tenant: string; name: string; name_ar: string; loss_pct: number; labor_cost: number;
  inputs: { material_id: string; qty_per_unit?: number }[]; outputs: { product_id: string; per_input_unit: number }[];
  checkpoints: string[] | null;
}
export interface RawBatchRec extends Base {
  tenant: string; batch_code: string; member: string; member_name: string; material: string; material_name: string;
  qty: number; unit: string; grade: Grade; quality: { moisture?: number | null; acidity?: number | null } | null;
  unit_price: number; total_credit: number; qty_remaining: number; status: 'available' | 'partial' | 'consumed';
  received_at: string; received_by: string; note: string;
}
export interface RunRec extends Base {
  tenant: string; run_code: string; recipe: string; recipe_name: string; total_input_qty: number; loss_pct: number;
  inputs: { raw_batch_id: string; batch_code: string; qty: number; member_id?: string; member_name?: string }[];
  outputs: { lot_id: string; lot_code: string; product_id: string; qty: number }[]; checkpoints: unknown; note: string; created_by: string;
}
export interface LotRec extends Base {
  tenant: string; lot_code: string; product: string; product_name: string; run: string; qty_produced: number;
  qty_available: number; unit: string; produced_at: string; source_batches: string[] | null;
  source_members: string[] | null; status: 'in_stock' | 'sold_out';
}
export interface CertRec extends Base {
  tenant: string; type: 'ONSSA' | 'AOP' | 'IGP' | 'BIO' | 'FAIR'; ref_number: string; label: string;
  issued_at: string; expires_at: string; status: 'valid' | 'expired' | 'revoked'; file: string;
}
export interface InvLedgerRec extends Base { tenant: string; lot: string; change: number; reason: 'production' | 'sale' | 'adjustment'; ref: string; ref_id: string; actor: string }
export interface SaleItem { lot_id: string; lot_code?: string; product_name?: string; qty: number; unit_price: number; line_total?: number }
export interface SaleRec extends Base {
  tenant: string; sale_code: string; idempotency_key: string; channel: string; payment: 'CASH' | 'COD' | 'TRANSFER';
  items: SaleItem[]; total: number; status: 'paid' | 'pending_delivery'; synced: boolean; note: string; created_by: string;
}
export interface AssemblyRec extends Base {
  tenant: string; type: 'AG' | 'AGE' | 'CA'; title: string; title_ar: string; held_at: string;
  attendees: string[] | null; decisions: string[] | null; pv_ref: string; status: 'draft' | 'signed';
}
export interface VoteRec extends Base {
  tenant: string; assembly: string; question: string; question_ar: string;
  results: { yes: number; no: number; abstain: number } | null; status: 'open' | 'closed'; closed_at: string;
}
export interface ProxyRec extends Base { tenant: string; assembly: string; member: string; member_name: string; proxy_to: string; date: string }
export interface Allocation { member_id: string; member_name: string; points: number; share_pct: number; amount: number; qty?: number }
export interface DividendRec extends Base {
  tenant: string; season: string; surplus: number; total_points: number; allocations: Allocation[] | null;
  status: 'calculated' | 'confirmed' | 'cancelled'; note: string; created_by: string; confirmed_at: string;
  net_surplus: number; legal_reserve: number; levy_dev: number; special_reserve: number; training_fund: number;
  reinvestment: number; ristourne_total: number; breakdown: Record<string, number> | null;
}
export interface MemberLedgerRec extends Base { tenant: string; member: string; kind: 'CREDIT' | 'PAYOUT' | 'DIVIDEND'; amount: number; ref: string; ref_id: string; label: string }
export interface PORec extends Base {
  tenant: string; po_code: string; vendor_name: string; vendor_type: '' | 'supplier' | 'member'; member: string; material: string;
  qty: number; unit: string; unit_price: number; total: number; status: 'draft' | 'ordered' | 'received' | 'cancelled';
  date: string; note: string; expense_id: string;
}
export interface PackagingRec extends Base { tenant: string; name: string; unit: string; stock: number; min_stock: number; unit_cost: number }
export interface FinanceOpRec extends Base { tenant: string; kind: 'cash' | 'bank' | 'od'; type: 'in' | 'out'; category: string; label: string; amount: number; date: string; ref: string }
export interface EquipmentRec extends Base { tenant: string; name: string; acquired_at: string; value: number; dep_rate: number; status: string }
export interface LoanRec extends Base { tenant: string; lender: string; amount: number; rate: number; start_date: string; duration_months: number; monthly_payment: number; remaining: number; status: string }
export interface GrantRec extends Base { tenant: string; program: string; source: string; amount_requested: number; amount_received: number; status: '' | 'applied' | 'received' | 'rejected'; date: string; note: string }
export interface BudgetRec extends Base { tenant: string; year: number; label: string; kind: 'rev' | 'exp'; planned: number }
export interface AccessRequestRec extends Base {
  name: string; name_ar: string; region: string; province: string; sector: string; phone: string; email: string; cin: string;
  category: string; purpose: string; share_value: number; capital_liberated: number; denom_cert_date: string;
  adminName: string; adminPhone: string; primaryColor: string; logoEmoji: string; locale: string;
  status: 'pending' | 'approved' | 'rejected'; tenant_code: string;
  /** computed for the console: the email already has an account or another pending request */
  email_used?: boolean;
}
