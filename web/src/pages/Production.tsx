/* Production (v1 vProd): pick a recipe, tick raw batches + qty, run → lots. */
import { useState } from 'react';
import { Link } from 'react-router';
import { useSession } from '../auth/session';
import { useI18n } from '../i18n';
import { useDomainAction, useList } from '../lib/data';
import { useName } from '../lib/hooks';
import { fmtD, fmtN } from '../lib/domain';
import type { LotRec, RawBatchRec, RecipeRec, RunRec } from '../lib/types';
import { Async, Button, Chip, Empty, Input, PageHeader, Section, Select, errorText, useToast } from '../ui/kit';

export default function Production() {
  const { t } = useI18n();
  const { can } = useSession();
  const name = useName();
  const toast = useToast();
  const recipes = useList<RecipeRec>('recipes', { sort: 'name' });
  const batches = useList<RawBatchRec>('raw_batches', { filter: 'status != "consumed"', sort: 'received_at' });
  const runs = useList<RunRec>('runs');
  const run = useDomainAction<{ recipeId: string; allocations: { rawBatchId: string; qty: number }[] }, { run: RunRec; lots: LotRec[] }>('runs');
  const [rid, setRid] = useState('');
  const [sel, setSel] = useState<Record<string, string>>({});
  const [res, setRes] = useState<{ run: RunRec; lots: LotRec[] } | null>(null);
  const recipe = recipes.data?.find((r) => r.id === (rid || recipes.data?.[0]?.id));
  const wanted = new Set((recipe?.inputs ?? []).map((i) => i.material_id));
  const avail = (batches.data ?? []).filter((b) => !wanted.size || wanted.has(b.material));
  const allocations = Object.entries(sel).map(([rawBatchId, q]) => ({ rawBatchId, qty: Number(q) })).filter((a) => a.qty > 0);
  const total = allocations.reduce((s, a) => s + a.qty, 0);
  const over = allocations.some((a) => a.qty > (batches.data?.find((b) => b.id === a.rawBatchId)?.qty_remaining ?? 0) + 1e-9);

  const go = async () => {
    if (!recipe) return;
    try {
      const r = await run.mutateAsync({ recipeId: recipe.id, allocations });
      setRes(r); setSel({}); toast(t('v2_run_done', { code: r.run.run_code }));
    } catch (e) { toast(errorText(e, t), 'err'); }
  };

  return (
    <>
      <PageHeader title={t('p_t')} />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <div className="space-y-6">
          <Section title={t('p_new_run')}>
            {recipes.isPending ? null : !recipes.data?.length ? (
              <Empty title={t('p_no_recipe')} icon="production">{can('recipe.manage') && <Link className="font-semibold text-green" to="/catalog/recipes">{t('cat_rec')}</Link>}</Empty>
            ) : (
              <div className="space-y-4">
                <Select label={t('p_recipe')} value={recipe?.id ?? ''} onChange={(e) => { setRid(e.target.value); setSel({}); }}>
                  {recipes.data.map((r) => <option key={r.id} value={r.id}>{name(r)} · {t('p_loss')} {r.loss_pct}%</option>)}
                </Select>
                <fieldset>
                  <legend className="lbl">{t('p_inputs')}</legend>
                  <Async q={batches} rows={2} empty={() => avail.length === 0 && <Empty title={t('v2_no_batches')} icon="intake" />}>
                    {() => avail.map((b) => {
                      const on = b.id in sel;
                      return (
                        <div key={b.id} className="list-row flex-wrap">
                          <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
                            <input type="checkbox" className="h-5 w-5 accent-[var(--color-green)]" checked={on}
                              onChange={(e) => setSel((s) => { const n = { ...s }; if (e.target.checked) n[b.id] = String(b.qty_remaining); else delete n[b.id]; return n; })} />
                            <span className="min-w-0">
                              <b className="ltr">{b.batch_code}</b> · {b.member_name}
                              <span className="block text-sm text-muted">{b.material_name} · {t('i_grade')} {b.grade} · <span className="num">{fmtN(b.qty_remaining)} / {fmtN(b.qty)} {b.unit}</span></span>
                            </span>
                          </label>
                          {on && (
                            <div className="w-32">
                              <Input label={t('p_qty_use')} type="number" inputMode="decimal" min="0" max={b.qty_remaining} step="any" value={sel[b.id]}
                                error={Number(sel[b.id]) > b.qty_remaining ? t('v2_err_stock') : undefined}
                                onChange={(e) => setSel((s) => ({ ...s, [b.id]: e.target.value }))} />
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </Async>
                </fieldset>
                {recipe && total > 0 && (
                  <div className="rounded-2xl bg-sage px-4 py-3 text-[15px]" aria-live="polite">
                    {t('v2_run_preview', { qty: fmtN(total), loss: recipe.loss_pct })}
                  </div>
                )}
                <Button block icon="production" disabled={!allocations.length || over} loading={run.isPending} onClick={go}>{t('p_run')}</Button>
              </div>
            )}
          </Section>
          {res && (
            <Section title={<span className="flex items-center gap-2"><Chip>{res.run.run_code}</Chip>{t('p_outputs')}</span>}>
              {res.lots.map((l) => (
                <div key={l.id} className="list-row">
                  <div><b>{l.product_name}</b><div className="ltr text-sm text-muted">{l.lot_code}</div></div>
                  <span className="num font-semibold">{fmtN(l.qty_produced)} {l.unit}</span>
                </div>
              ))}
              {(recipe?.checkpoints?.length ?? 0) > 0 && <p className="mt-3 text-sm text-muted">{t('p_checkpoints')} : {recipe?.checkpoints?.join(' → ')}</p>}
              <Link to="/passport" className="btn btn-ghost mt-4">{t('q_gen')}</Link>
            </Section>
          )}
        </div>
        <Section title={t('p_runs')}>
          <Async q={runs} empty={(d) => d.length === 0 && <Empty title={t('v2_none')} icon="production" />}>
            {(d) => d.map((r) => (
              <div key={r.id} className="list-row">
                <div className="min-w-0">
                  <b>{r.recipe_name}</b>
                  <div className="text-sm text-muted"><span className="ltr">{r.run_code}</span> · <span className="ltr">{fmtD(r.created)}</span> · {r.created_by}</div>
                  <div className="text-sm text-muted">{(r.outputs ?? []).map((o) => <span key={o.lot_id} className="ltr me-2 inline-block">{o.lot_code} ({fmtN(o.qty)})</span>)}</div>
                </div>
                <span className="num flex-none">{fmtN(r.total_input_qty)} kg</span>
              </div>
            ))}
          </Async>
        </Section>
      </div>
    </>
  );
}
