/* Data hooks: tenant-scoped lists + mutations over PocketBase.
   The API rules already restrict every list to the caller's cooperative;
   the explicit `tenant = …` filter is belt-and-braces and keeps the
   super_admin console from mixing tenants. */
import { useMutation, useQuery, useQueryClient, type QueryKey } from '@tanstack/react-query';
import { pb, daira, toApiError } from './pb';
import { useSession } from '../auth/session';

export interface ListOpts { filter?: string; sort?: string; params?: Record<string, unknown>; enabled?: boolean }

export function useList<T>(collection: string, opts: ListOpts = {}) {
  const { tenant } = useSession();
  const tid = tenant?.id ?? '';
  const parts = [tid ? 'tenant = {:__t}' : '', opts.filter ? '(' + opts.filter + ')' : ''].filter(Boolean);
  const filter = parts.length ? pb.filter(parts.join(' && '), { __t: tid, ...(opts.params ?? {}) }) : '';
  return useQuery<T[]>({
    queryKey: [collection, tid, filter, opts.sort ?? ''],
    enabled: opts.enabled !== false,
    queryFn: async () => {
      try {
        return await pb.collection(collection).getFullList<T>({ filter, sort: opts.sort ?? '-created', batch: 500 });
      } catch (e) { throw toApiError(e); }
    },
  });
}

/** a /api/daira GET route */
export function useDaira<T>(key: QueryKey, path: string, query?: Record<string, string>, enabled = true) {
  return useQuery<T>({
    queryKey: ['daira', ...key],
    enabled,
    queryFn: async () => (await daira<T>(path, { query })).data,
  });
}

/** collections whose cached lists a domain route changes */
const DOMAIN_TOUCHES = [
  'raw_batches', 'member_ledger', 'runs', 'finished_lots', 'inv_ledger', 'sales', 'dividend_campaigns',
  'votes', 'purchase_orders', 'finance_ops', 'daira',
];

export function useInvalidate() {
  const qc = useQueryClient();
  return (collections: string[] = DOMAIN_TOUCHES) =>
    Promise.all(collections.map((c) => qc.invalidateQueries({ queryKey: [c] })));
}

/** create / update / delete on a plain CRUD collection; the tenant is stamped here */
export function useCrud(collection: string, alsoInvalidate: string[] = []) {
  const { tenant } = useSession();
  const invalidate = useInvalidate();
  const done = () => invalidate([collection, ...alsoInvalidate]);
  const create = useMutation({
    mutationFn: async (data: Record<string, unknown> | FormData) => {
      try {
        if (data instanceof FormData) { if (tenant) data.set('tenant', tenant.id); return await pb.collection(collection).create(data); }
        return await pb.collection(collection).create({ ...data, ...(tenant ? { tenant: tenant.id } : {}) });
      } catch (e) { throw toApiError(e); }
    },
    onSuccess: done,
  });
  const update = useMutation({
    mutationFn: async ({ id, data }: { id: string; data: Record<string, unknown> | FormData }) => {
      try { return await pb.collection(collection).update(id, data); } catch (e) { throw toApiError(e); }
    },
    onSuccess: done,
  });
  const remove = useMutation({
    mutationFn: async (id: string) => {
      try { return await pb.collection(collection).delete(id); } catch (e) { throw toApiError(e); }
    },
    onSuccess: done,
  });
  return { create, update, remove };
}

/** POST a /api/daira route, then refresh the lists it can change */
export function useDomainAction<TIn, TOut = unknown>(path: string | ((v: TIn) => string), touches: string[] = DOMAIN_TOUCHES) {
  const invalidate = useInvalidate();
  return useMutation<TOut, Error, TIn>({
    mutationFn: async (body: TIn) => (await daira<TOut>(typeof path === 'function' ? path(body) : path, { method: 'POST', body: body ?? {} })).data,
    onSuccess: () => { void invalidate(touches); },
  });
}
