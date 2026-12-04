/* A small list + add/edit modal for plain CRUD collections
   (materials, products, packaging, equipment, loans, grants, budgets, certifications…). */
import { useState, type FormEvent, type ReactNode } from 'react';
import { useI18n } from '../i18n';
import { useCrud, useList, type ListOpts } from '../lib/data';
import { Async, Button, Empty, Input, Modal, Section, Select, Textarea, errorText, useConfirm, useToast } from './kit';
import type { IconName } from './icons';

export interface Field {
  key: string; label: string; type?: 'text' | 'number' | 'date' | 'select' | 'textarea' | 'file';
  options?: { value: string; label: string }[]; required?: boolean; hint?: string; dir?: 'ltr' | 'rtl';
  /** value → form string, form string → record value */
  toForm?: (v: unknown) => string; fromForm?: (s: string) => unknown;
}
export interface Col<T> { label: string; cell: (r: T) => ReactNode; num?: boolean }

export function CrudTable<T extends { id: string }>({ collection, title, fields, cols, icon = 'docs', list, canDelete, blank, sub, also, extraActions, createExtra, noDelete, validate, wide }: {
  collection: string; title: ReactNode; fields: Field[]; cols: Col<T>[]; icon?: IconName; list?: ListOpts;
  /** return a translation key to refuse deletion (e.g. "cat_used") */
  canDelete?: (r: T) => string | null; blank?: Record<string, string>; sub?: ReactNode; also?: string[];
  extraActions?: (r: T) => ReactNode;
  /** sent on create only (e.g. code: 'auto' — the server assigns it) */
  createExtra?: Record<string, unknown>; noDelete?: boolean; wide?: boolean;
  /** extra form check; returns an error message */
  validate?: (v: Record<string, string>) => string | null;
}) {
  const { t } = useI18n();
  const toast = useToast();
  const { ask, node } = useConfirm();
  const q = useList<T>(collection, list);
  const crud = useCrud(collection, also);
  const [edit, setEdit] = useState<{ id: string | null; v: Record<string, string>; files: Record<string, File | null> } | null>(null);
  const [err, setErr] = useState('');

  const empty = () => Object.fromEntries(fields.map((f) => [f.key, blank?.[f.key] ?? (f.type === 'select' ? f.options?.[0]?.value ?? '' : '')]));
  const openNew = () => { setErr(''); setEdit({ id: null, v: empty(), files: {} }); };
  const openEdit = (r: T) => {
    setErr('');
    const rec = r as unknown as Record<string, unknown>;
    setEdit({ id: r.id, files: {}, v: Object.fromEntries(fields.filter((f) => f.type !== 'file').map((f) => {
      const v = rec[f.key];
      return [f.key, f.toForm ? f.toForm(v) : f.type === 'date' ? String(v ?? '').slice(0, 10) : v == null ? '' : String(v)];
    })) });
  };
  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!edit) return;
    const miss = fields.find((f) => f.required && f.type !== 'file' && !String(edit.v[f.key] ?? '').trim());
    if (miss) { setErr(t('v_required') + ' : ' + miss.label); return; }
    const bad = validate?.(edit.v);
    if (bad) { setErr(bad); return; }
    const data: Record<string, unknown> = {};
    for (const f of fields) {
      if (f.type === 'file') continue;
      const s = edit.v[f.key] ?? '';
      data[f.key] = f.fromForm ? f.fromForm(s) : f.type === 'number' ? (s === '' ? 0 : Number(s)) : f.type === 'date' ? (s ? s + ' 12:00:00.000Z' : '') : s;
    }
    if (!edit.id && createExtra) Object.assign(data, createExtra);
    const files = Object.entries(edit.files).filter(([, v]) => v);
    let body: Record<string, unknown> | FormData = data;
    if (files.length) {
      const fd = new FormData();
      for (const [k, v] of Object.entries(data)) fd.append(k, typeof v === 'object' && v !== null ? JSON.stringify(v) : String(v));
      for (const [k, v] of files) fd.append(k, v as File);
      body = fd;
    }
    try {
      if (edit.id) await crud.update.mutateAsync({ id: edit.id, data: body }); else await crud.create.mutateAsync(body);
      setEdit(null); toast(t('v2_saved'));
    } catch (er) { setErr(errorText(er, t)); }
  };
  const del = async (r: T) => {
    const why = canDelete?.(r);
    if (why) { toast(t(why), 'err'); return; }
    if (!(await ask(t('v2_del_q', { x: String(cols[0]?.cell(r) ?? '') })))) return;
    try { await crud.remove.mutateAsync(r.id); toast(t('v2_deleted')); } catch (er) { toast(errorText(er, t), 'err'); }
  };
  const set = (k: string, v: string) => setEdit((x) => (x ? { ...x, v: { ...x.v, [k]: v } } : x));

  return (
    <Section title={title} actions={<Button size="sm" icon="plus" onClick={openNew}>{t('v2_add')}</Button>}>
      {node}
      {sub}
      <Async q={q} empty={(d) => d.length === 0 && <Empty title={t('cat_empty')} icon={icon} />}>
        {(d) => (
          <div className="overflow-x-auto">
            <table className="tbl stack">
              <thead><tr>{cols.map((c) => <th key={c.label}>{c.label}</th>)}<th><span className="sr-only">{t('v2_actions')}</span></th></tr></thead>
              <tbody>
                {d.map((r) => (
                  <tr key={r.id}>
                    {cols.map((c, i) => <td key={c.label} data-l={i === 0 ? '' : c.label} className={c.num ? 'num' : i === 0 ? 'font-semibold' : ''}>{c.cell(r)}</td>)}
                    <td data-l="">
                      <div className="flex justify-end gap-1">
                        {extraActions?.(r)}
                        <Button size="sm" kind="quiet" icon="edit" aria-label={t('v2_edit')} onClick={() => openEdit(r)} />
                        {!noDelete && <Button size="sm" kind="quiet" icon="trash" aria-label={t('v2_delete')} onClick={() => del(r)} />}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Async>
      <Modal open={!!edit} onClose={() => setEdit(null)} title={title} wide={wide}
        footer={<><Button kind="quiet" onClick={() => setEdit(null)}>{t('v2_cancel')}</Button><Button type="submit" form={'crud-' + collection} loading={crud.create.isPending || crud.update.isPending}>{t('v2_save')}</Button></>}>
        {edit && (
          <form id={'crud-' + collection} onSubmit={save} noValidate className="grid gap-4 sm:grid-cols-2">
            {fields.map((f) => {
              const common = { label: f.label + (f.required ? ' *' : ''), hint: f.hint, className: f.type === 'textarea' ? 'sm:col-span-2' : '' };
              if (f.type === 'select') return <Select key={f.key} {...common} value={edit.v[f.key]} onChange={(e) => set(f.key, e.target.value)}>{f.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select>;
              if (f.type === 'textarea') return <Textarea key={f.key} {...common} rows={4} dir={f.dir} value={edit.v[f.key]} onChange={(e) => set(f.key, e.target.value)} />;
              if (f.type === 'file') return <Input key={f.key} {...common} type="file" accept="application/pdf,image/*" onChange={(e) => { const file = e.target.files?.[0] ?? null; setEdit((x) => (x ? { ...x, files: { ...x.files, [f.key]: file } } : x)); }} />;
              return <Input key={f.key} {...common} dir={f.dir} type={f.type ?? 'text'} inputMode={f.type === 'number' ? 'decimal' : undefined} step={f.type === 'number' ? 'any' : undefined}
                value={edit.v[f.key]} onChange={(e) => set(f.key, e.target.value)} />;
            })}
            {err && <p role="alert" className="ferr sm:col-span-2">{err}</p>}
          </form>
        )}
      </Modal>
    </Section>
  );
}
