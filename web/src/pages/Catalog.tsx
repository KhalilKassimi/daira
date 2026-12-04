/* Catalog (v1 vCatalog): raw materials, finished products, recipes (BOM), packaging. */
import { useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router';
import { useI18n } from '../i18n';
import { useCrud, useList } from '../lib/data';
import { useName } from '../lib/hooks';
import { fmtM, fmtN } from '../lib/domain';
import type { LotRec, MaterialRec, PackagingRec, ProductRec, RawBatchRec, RecipeRec, RunRec } from '../lib/types';
import { CrudTable } from '../ui/CrudTable';
import { Async, Button, Chip, Empty, Input, Modal, PageHeader, Section, Select, Tabs, Textarea, errorText, useConfirm, useToast } from '../ui/kit';

type Tab = 'materials' | 'products' | 'recipes' | 'packaging';

export default function Catalog() {
  const { t } = useI18n();
  const { tab = 'materials' } = useParams();
  const nav = useNavigate();
  return (
    <>
      <PageHeader title={t('cat_t')} />
      <Tabs<Tab> label={t('cat_t')} value={tab as Tab} onChange={(v) => nav('/catalog/' + v, { replace: true })}
        options={[{ value: 'materials', label: t('cat_mat') }, { value: 'products', label: t('cat_prod') }, { value: 'recipes', label: t('cat_rec') }, { value: 'packaging', label: t('pkg_t') }]} />
      {tab === 'products' ? <Products /> : tab === 'recipes' ? <Recipes /> : tab === 'packaging' ? <Packaging /> : <Materials />}
    </>
  );
}

function Materials() {
  const { t } = useI18n();
  const recipes = useList<RecipeRec>('recipes');
  const batches = useList<RawBatchRec>('raw_batches');
  return (
    <CrudTable<MaterialRec> collection="materials" title={t('cat_mat')} icon="catalog" list={{ sort: 'name' }} blank={{ unit: 'kg' }}
      fields={[
        { key: 'name', label: t('cat_name'), required: true },
        { key: 'name_ar', label: t('cat_name_ar'), dir: 'rtl' },
        { key: 'unit', label: t('cat_unit'), required: true },
        { key: 'base_price', label: t('cat_price'), type: 'number', required: true },
      ]}
      cols={[
        { label: t('cat_name'), cell: (m) => <>{m.name}{m.name_ar && <span className="ms-2 font-normal text-muted" dir="rtl">{m.name_ar}</span>}</> },
        { label: t('cat_unit'), cell: (m) => m.unit },
        { label: t('cat_price'), cell: (m) => fmtM(m.base_price), num: true },
      ]}
      canDelete={(m) => (recipes.data?.some((r) => r.inputs?.some((i) => i.material_id === m.id)) || batches.data?.some((b) => b.material === m.id) ? 'cat_used' : null)} />
  );
}

function Products() {
  const { t } = useI18n();
  const recipes = useList<RecipeRec>('recipes');
  const lots = useList<LotRec>('finished_lots');
  return (
    <CrudTable<ProductRec> collection="products" title={t('cat_prod')} icon="catalog" list={{ sort: 'name' }} blank={{ unit: 'u' }}
      fields={[
        { key: 'name', label: t('cat_name'), required: true },
        { key: 'name_ar', label: t('cat_name_ar'), dir: 'rtl' },
        { key: 'sku', label: t('cat_sku'), dir: 'ltr' },
        { key: 'unit', label: t('cat_unit'), required: true },
        { key: 'sale_price', label: t('cat_sale_price'), type: 'number', required: true },
      ]}
      cols={[
        { label: t('cat_name'), cell: (p) => <>{p.name}{p.name_ar && <span className="ms-2 font-normal text-muted" dir="rtl">{p.name_ar}</span>}</> },
        { label: t('cat_sku'), cell: (p) => <span className="ltr">{p.sku}</span> },
        { label: t('cat_unit'), cell: (p) => p.unit },
        { label: t('cat_sale_price'), cell: (p) => fmtM(p.sale_price), num: true },
      ]}
      canDelete={(p) => (recipes.data?.some((r) => r.outputs?.some((o) => o.product_id === p.id)) || lots.data?.some((l) => l.product === p.id) ? 'cat_used' : null)} />
  );
}

function Packaging() {
  const { t } = useI18n();
  return (
    <CrudTable<PackagingRec> collection="packaging" title={t('pkg_t')} icon="catalog" list={{ sort: 'name' }} blank={{ unit: 'u' }}
      fields={[
        { key: 'name', label: t('cat_name'), required: true },
        { key: 'unit', label: t('cat_unit') },
        { key: 'stock', label: t('pkg_stock'), type: 'number' },
        { key: 'min_stock', label: t('pkg_min'), type: 'number' },
        { key: 'unit_cost', label: t('v2_unit_cost'), type: 'number' },
      ]}
      cols={[
        { label: t('cat_name'), cell: (p) => p.name },
        { label: t('pkg_stock'), cell: (p) => <span className="inline-flex items-center gap-2">{fmtN(p.stock)} {p.unit}{p.stock <= p.min_stock && <Chip tone="warn">{t('pkg_low')}</Chip>}</span> },
        { label: t('pkg_min'), cell: (p) => fmtN(p.min_stock), num: true },
        { label: t('v2_unit_cost'), cell: (p) => fmtM(p.unit_cost), num: true },
      ]} />
  );
}

/* ---------- recipes: dynamic input / output rows + checkpoints ---------- */
interface RForm { name: string; name_ar: string; loss_pct: string; labor_cost: string; inputs: { material_id: string; qty_per_unit: string }[]; outputs: { product_id: string; per_input_unit: string }[]; checkpoints: string }
function Recipes() {
  const { t } = useI18n();
  const name = useName();
  const toast = useToast();
  const { ask, node } = useConfirm();
  const recipes = useList<RecipeRec>('recipes', { sort: 'name' });
  const materials = useList<MaterialRec>('materials', { sort: 'name' });
  const products = useList<ProductRec>('products', { sort: 'name' });
  const runs = useList<RunRec>('runs');
  const crud = useCrud('recipes');
  const [edit, setEdit] = useState<{ id: string | null; f: RForm } | null>(null);
  const [err, setErr] = useState('');
  const mat = (id: string) => materials.data?.find((m) => m.id === id);
  const prod = (id: string) => products.data?.find((p) => p.id === id);

  const blank = (): RForm => ({ name: '', name_ar: '', loss_pct: '0', labor_cost: '0',
    inputs: [{ material_id: materials.data?.[0]?.id ?? '', qty_per_unit: '1' }], outputs: [{ product_id: products.data?.[0]?.id ?? '', per_input_unit: '1' }], checkpoints: '' });
  const open = (r?: RecipeRec) => {
    setErr('');
    setEdit(r ? { id: r.id, f: {
      name: r.name, name_ar: r.name_ar, loss_pct: String(r.loss_pct ?? 0), labor_cost: String(r.labor_cost ?? 0),
      inputs: (r.inputs ?? []).map((i) => ({ material_id: i.material_id, qty_per_unit: String(i.qty_per_unit ?? 1) })),
      outputs: (r.outputs ?? []).map((o) => ({ product_id: o.product_id, per_input_unit: String(o.per_input_unit) })),
      checkpoints: (r.checkpoints ?? []).join('\n'),
    } } : { id: null, f: blank() });
  };
  const upd = (p: Partial<RForm>) => setEdit((x) => (x ? { ...x, f: { ...x.f, ...p } } : x));
  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!edit) return;
    const f = edit.f;
    const inputs = f.inputs.filter((i) => i.material_id).map((i) => ({ material_id: i.material_id, qty_per_unit: Number(i.qty_per_unit) || 1 }));
    const outputs = f.outputs.filter((o) => o.product_id && Number(o.per_input_unit) > 0).map((o) => ({ product_id: o.product_id, per_input_unit: Number(o.per_input_unit) }));
    if (!f.name.trim() || !inputs.length || !outputs.length) { setErr(t('v2_err_check')); return; }
    const data = { name: f.name.trim(), name_ar: f.name_ar.trim(), loss_pct: Number(f.loss_pct) || 0, labor_cost: Number(f.labor_cost) || 0,
      inputs, outputs, checkpoints: f.checkpoints.split('\n').map((s) => s.trim()).filter(Boolean) };
    try {
      if (edit.id) await crud.update.mutateAsync({ id: edit.id, data }); else await crud.create.mutateAsync(data);
      setEdit(null); toast(t('v2_saved'));
    } catch (er) { setErr(errorText(er, t)); }
  };
  const del = async (r: RecipeRec) => {
    if (runs.data?.some((x) => x.recipe === r.id)) { toast(t('cat_used'), 'err'); return; }
    if (!(await ask(t('v2_del_q', { x: r.name })))) return;
    try { await crud.remove.mutateAsync(r.id); toast(t('v2_deleted')); } catch (er) { toast(errorText(er, t), 'err'); }
  };
  const noBase = !materials.data?.length || !products.data?.length;

  return (
    <Section title={t('cat_rec')} actions={<Button size="sm" icon="plus" disabled={noBase} onClick={() => open()}>{t('v2_add')}</Button>}>
      {node}
      {noBase && materials.data && products.data && <p className="mb-3 text-sm text-muted">{t('v2_recipe_need')}</p>}
      <Async q={recipes} empty={(d) => d.length === 0 && <Empty title={t('cat_empty')} icon="production" />}>
        {(d) => d.map((r) => (
          <div key={r.id} className="list-row">
            <div className="min-w-0">
              <b>{name(r)}</b> <span className="text-sm text-muted">· {t('p_loss')} {r.loss_pct}%</span>
              <div className="text-sm text-muted">
                {(r.inputs ?? []).map((i) => name(mat(i.material_id))).join(' + ')} → {(r.outputs ?? []).map((o) => `${name(prod(o.product_id))} (×${o.per_input_unit})`).join(', ')}
              </div>
              {(r.checkpoints?.length ?? 0) > 0 && <div className="text-sm text-muted">{t('p_checkpoints')} : {r.checkpoints?.join(' → ')}</div>}
            </div>
            <div className="flex flex-none gap-1">
              <Button size="sm" kind="quiet" icon="edit" aria-label={t('v2_edit') + ' ' + r.name} onClick={() => open(r)} />
              <Button size="sm" kind="quiet" icon="trash" aria-label={t('v2_delete') + ' ' + r.name} onClick={() => del(r)} />
            </div>
          </div>
        ))}
      </Async>
      <Modal open={!!edit} onClose={() => setEdit(null)} title={t('cat_rec')} wide
        footer={<><Button kind="quiet" onClick={() => setEdit(null)}>{t('v2_cancel')}</Button><Button type="submit" form="recipe-form" loading={crud.create.isPending || crud.update.isPending}>{t('v2_save')}</Button></>}>
        {edit && (
          <form id="recipe-form" onSubmit={save} noValidate className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <Input label={t('cat_name') + ' *'} value={edit.f.name} onChange={(e) => upd({ name: e.target.value })} />
              <Input label={t('cat_name_ar')} dir="rtl" value={edit.f.name_ar} onChange={(e) => upd({ name_ar: e.target.value })} />
              <Input label={t('cat_loss')} type="number" inputMode="decimal" step="any" value={edit.f.loss_pct} onChange={(e) => upd({ loss_pct: e.target.value })} />
              <Input label={t('v2_labor_cost')} type="number" inputMode="decimal" step="any" value={edit.f.labor_cost} onChange={(e) => upd({ labor_cost: e.target.value })} />
            </div>
            <fieldset className="space-y-2">
              <legend className="lbl">{t('cat_inputs')}</legend>
              {edit.f.inputs.map((row, i) => (
                <div key={i} className="grid grid-cols-[1fr_110px_auto] items-end gap-2">
                  <Select label={t('i_material')} value={row.material_id} onChange={(e) => upd({ inputs: edit.f.inputs.map((x, j) => (j === i ? { ...x, material_id: e.target.value } : x)) })}>
                    {(materials.data ?? []).map((m) => <option key={m.id} value={m.id}>{name(m)}</option>)}
                  </Select>
                  <Input label={t('cat_qty')} type="number" step="any" value={row.qty_per_unit} onChange={(e) => upd({ inputs: edit.f.inputs.map((x, j) => (j === i ? { ...x, qty_per_unit: e.target.value } : x)) })} />
                  <Button type="button" kind="quiet" icon="trash" aria-label={t('v2_delete')} disabled={edit.f.inputs.length < 2} onClick={() => upd({ inputs: edit.f.inputs.filter((_, j) => j !== i) })} />
                </div>
              ))}
              <Button type="button" size="sm" kind="ghost" onClick={() => upd({ inputs: [...edit.f.inputs, { material_id: materials.data?.[0]?.id ?? '', qty_per_unit: '1' }] })}>{t('cat_add_row')}</Button>
            </fieldset>
            <fieldset className="space-y-2">
              <legend className="lbl">{t('cat_outputs')}</legend>
              {edit.f.outputs.map((row, i) => (
                <div key={i} className="grid grid-cols-[1fr_110px_auto] items-end gap-2">
                  <Select label={t('v2_product')} value={row.product_id} onChange={(e) => upd({ outputs: edit.f.outputs.map((x, j) => (j === i ? { ...x, product_id: e.target.value } : x)) })}>
                    {(products.data ?? []).map((p) => <option key={p.id} value={p.id}>{name(p)}</option>)}
                  </Select>
                  <Input label={t('cat_qty')} type="number" step="any" value={row.per_input_unit} onChange={(e) => upd({ outputs: edit.f.outputs.map((x, j) => (j === i ? { ...x, per_input_unit: e.target.value } : x)) })} />
                  <Button type="button" kind="quiet" icon="trash" aria-label={t('v2_delete')} disabled={edit.f.outputs.length < 2} onClick={() => upd({ outputs: edit.f.outputs.filter((_, j) => j !== i) })} />
                </div>
              ))}
              <Button type="button" size="sm" kind="ghost" onClick={() => upd({ outputs: [...edit.f.outputs, { product_id: products.data?.[0]?.id ?? '', per_input_unit: '1' }] })}>{t('cat_add_row')}</Button>
            </fieldset>
            <Textarea label={t('cat_checkpoints')} rows={4} value={edit.f.checkpoints} onChange={(e) => upd({ checkpoints: e.target.value })} />
            {err && <p role="alert" className="ferr">{err}</p>}
          </form>
        )}
      </Modal>
    </Section>
  );
}
