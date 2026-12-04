/* Dated JSON backup of a cooperative (GET /api/daira/export answers the raw dump, no envelope). */
import { pb, toApiError } from './pb';

export async function downloadExport(tenantId?: string, code?: string) {
  let dump: unknown;
  try {
    dump = await pb.send('/api/daira/export', { method: 'GET', query: tenantId ? { tenant: tenantId } : undefined });
  } catch (e) { throw toApiError(e); }
  const name = `daira-${code ?? 'export'}-${new Date().toISOString().slice(0, 10)}.json`;
  const url = URL.createObjectURL(new Blob([JSON.stringify(dump, null, 2)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** copy text; true when it worked */
export async function copyText(s: string) {
  try { await navigator.clipboard.writeText(s); return true; } catch { return false; }
}
