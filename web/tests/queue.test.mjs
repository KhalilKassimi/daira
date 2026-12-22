/* Offline sales queue on a shared phone. The real queue.ts is loaded through Vite
   and talks to a fake server that, like the real one, books a sale under the
   account of the token it receives. No network. Run: npm test */
import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const store = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
  getItem: (k) => store.get(k) ?? null, setItem: (k, v) => { store.set(k, String(v)); }, removeItem: (k) => { store.delete(k); },
} });

let vite, queue, pb, booked, hook;
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const token = (id) => ['e30', Buffer.from(JSON.stringify({ id, exp: 4102444800 })).toString('base64url'), 'x'].join('.');
const signIn = (id) => pb.authStore.save(token(id), { id, collectionId: 'users', collectionName: 'users' });
const sale = (key, user) => ({
  key, tenant: 'T', user, seller: user, created: '2026-01-01T10:00:00Z', total: 100, lines: [],
  body: { idempotencyKey: key, items: [{ lotId: 'L', qty: 1 }], channel: 'POS', payment: 'CASH' },
});
const keys = () => queue.queueSnapshot().map((s) => s.key);

before(async () => {
  vite = await createServer({ root: new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'), server: { middlewareMode: true, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } });
  queue = await vite.ssrLoadModule('/src/pos/queue.ts');
  ({ pb } = await vite.ssrLoadModule('/src/lib/pb.ts'));
});
after(() => vite.close());

beforeEach(() => {
  for (const k of keys()) queue.dropQueued(k);
  booked = []; hook = undefined;
  globalThis.fetch = async (url, init) => {
    if (String(url).endsWith('/sync-ack')) return json(200, { data: {} });
    const auth = new Headers(init.headers).get('authorization');
    const by = auth ? JSON.parse(Buffer.from(auth.split('.')[1], 'base64url')).id : null;
    const { idempotencyKey } = JSON.parse(init.body);
    const answer = hook?.(idempotencyKey, by);
    if (answer) return answer;
    booked.push([idempotencyKey, by]);
    return json(201, { data: { id: idempotencyKey }, meta: {} });
  };
});

test('sales of A are not sent by B, and leave under A when A is back', async () => {
  signIn('A'); queue.enqueueSale(sale('a1', 'A')); queue.enqueueSale(sale('a2', 'A'));
  pb.authStore.clear(); signIn('B');
  assert.deepEqual(await queue.flushQueue(), { sent: 0, failed: 0 });
  assert.deepEqual(booked, []);
  assert.deepEqual(keys(), ['a1', 'a2']);
  pb.authStore.clear(); signIn('A');
  assert.deepEqual(await queue.flushQueue(), { sent: 2, failed: 0 });
  assert.deepEqual(booked, [['a1', 'A'], ['a2', 'A']]);
  assert.deepEqual(keys(), []);
});

test('B sends only their own sales from a mixed queue', async () => {
  queue.enqueueSale(sale('a1', 'A')); queue.enqueueSale(sale('b1', 'B'));
  signIn('B'); await queue.flushQueue();
  assert.deepEqual(booked, [['b1', 'B']]);
  assert.deepEqual(keys(), ['a1']);
});

test('the account changes while the queue is being sent', async () => {
  signIn('A'); queue.enqueueSale(sale('a1', 'A')); queue.enqueueSale(sale('a2', 'A'));
  hook = (key) => { if (key === 'a1') signIn('B'); };
  await queue.flushQueue();
  assert.deepEqual(booked, [['a1', 'A']]);
  assert.deepEqual(keys(), ['a2']);
});

test('signed out: nothing is sent', async () => {
  queue.enqueueSale(sale('a1', 'A')); pb.authStore.clear();
  await queue.flushQueue();
  assert.deepEqual(booked, []);
  assert.deepEqual(keys(), ['a1']);
});

test('a sale queued by an older version (no seller) is kept, never sent', async () => {
  queue.enqueueSale(sale('old', undefined)); signIn('B');
  await queue.flushQueue();
  assert.deepEqual(booked, []);
  assert.deepEqual(keys(), ['old']);
});

test('network failure keeps the sale; a real refusal marks it', async () => {
  signIn('A'); queue.enqueueSale(sale('a1', 'A'));
  hook = () => { throw new TypeError('offline'); };
  await queue.flushQueue();
  assert.equal(queue.queueSnapshot()[0].error, undefined);
  hook = () => json(409, { error: { code: 'STOCK_INSUFFICIENT', message: 'x' } });
  assert.deepEqual(await queue.flushQueue(), { sent: 0, failed: 1 });
  assert.equal(queue.queueSnapshot()[0].error.code, 'STOCK_INSUFFICIENT');
});

test('stock shown on the till counts every pending sale of the cooperative', () => {
  queue.enqueueSale(sale('a1', 'A')); queue.enqueueSale(sale('b1', 'B'));
  assert.deepEqual(queue.pendingQtyByLot('T'), { L: 2 });
});
