import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import test from 'node:test';
import { createStore } from '../dist/data.js';
import { getGpuPrices, compareGpuProviders, getGpuPriceHistory } from '../dist/pricing.js';

const dir = new URL('../dist/data/', import.meta.url);
const json = await readFile(new URL('latest-daily-min.json', dir), 'utf8');
const csv = await readFile(new URL('history/daily-min-history.csv', dir), 'utf8');
const ttl = 15 * 60_000;

test('daily prices and comparisons accept tier medians and provider metadata without fallback', async () => {
  const date = '2026-12-26', gpu = 'H100';
  const payload = {
    schema_version: '1.0', source: 'https://picksignals.ai', license: 'CC-BY-4.0',
    snapshot_date: date, total_offers: 3,
    gpu_summary: [{
      gpu, vram_gb: 80, cheapest_provider: 'RunPod', cheapest_usd_hr: 2,
      cheapest_provider_url: 'https://picksignals.ai/providers/runpod', providers_tracked: 2,
      median_usd_hr: 2.5, neocloud_median_usd_hr: 2, hyperscaler_median_usd_hr: null,
    }],
    provider_min_rows: [
      { date, gpu, provider: 'RunPod', min_usd_hr: 2, provider_tier: 'neocloud', pricing_source: 'live_api' },
      { date, gpu, provider: 'Vast.ai', min_usd_hr: 3, provider_tier: 'marketplace', pricing_source: 'live_api' },
    ],
    model_guides: [],
  };
  for (const median of [null, 10]) {
    payload.gpu_summary[0].hyperscaler_median_usd_hr = median;
    const store = createStore({ fetcher: async () => Response.json(payload) });
    const { origin, value } = await store.snapshot();
    assert.equal(origin, 'github');
    assert.equal(value.snapshot_date, date);
    assert.equal(getGpuPrices(value, { gpu, limit: 1 }).prices[0].min_usd_hr, 2);
    const comparison = compareGpuProviders(value, { gpu, providers: ['Vast.ai'] });
    assert.equal(comparison.providers[0].delta_usd_hr, 1);
  }
});

test('all daily tools agree on decimal ties across JSON and CSV', async () => {
  const date = '2026-12-25', gpu = 'RTX 4090';
  const payload = {
    schema_version: '1.0', source: 'https://picksignals.ai', license: 'CC-BY-4.0', snapshot_date: date,
    gpu_summary: [{ gpu, vram_gb: 24, cheapest_usd_hr: .18125, cheapest_provider: 'Clore.ai',
      cheapest_provider_url: 'https://picksignals.ai/providers/clore', providers_tracked: 2 }],
    provider_min_rows: [{ date, gpu, provider: 'Clore.ai', min_usd_hr: .18125 },
      { date, gpu, provider: 'Vast.ai', min_usd_hr: .29815 }],
    model_guides: [],
  };
  const store = createStore({ fetcher: async url => url.endsWith('.json') ? Response.json(payload) :
    new Response('date,gpu,provider,min_usd_hr\r\n2026-12-25,RTX 4090,Clore.ai,0.18125\r\n') });
  const snapshot = await store.snapshot();
  assert.equal(snapshot.origin, 'github');
  assert.equal(getGpuPrices(snapshot.value, { gpu, limit: 1 }).prices[0].min_usd_hr, .1813);
  const comparison = compareGpuProviders(snapshot.value, { gpu });
  assert.equal(comparison.cheapest_usd_hr, .1813);
  assert.equal(comparison.providers[1].delta_usd_hr, .1169);
  const history = getGpuPriceHistory((await store.history()).value, { gpu, days: 1 });
  assert.equal(history.latest_usd_hr, .1813);
  assert.equal(history.series[0].min_usd_hr, .1813);
});

test('lazy, independent file caches coalesce concurrent reads and refresh at 15 minutes', async () => {
  let time = 0;
  const calls = [];
  const store = createStore({
    now: () => time,
    fetcher: async url => { calls.push(url); return new Response(url.endsWith('.json') ? json : csv); },
  });
  assert.deepEqual(calls, []);
  const [a, b] = await Promise.all([store.snapshot(), store.snapshot()]);
  assert.equal(a, b);
  assert.equal(a.origin, 'github');
  assert.deepEqual(calls, ['https://raw.githubusercontent.com/luhayes/open-gpu-pricing/main/data/latest-daily-min.json']);
  time = ttl - 1;
  assert.equal(await store.snapshot(), a);
  assert.equal((await store.history()).origin, 'github');
  time = ttl;
  await Promise.all([store.snapshot(), store.history()]);
  assert.equal(calls.length, 3);
  assert.match(calls[1], /\/history\/daily-min-history\.csv$/);
});

test('invalid, empty or unavailable remote files use validated bundled data', async () => {
  for (const fetcher of [
    async () => { throw new Error('offline'); },
    async () => new Response('', { status: 503 }),
    async url => new Response(url.endsWith('.json') ? '{}' : 'date,gpu,provider,min_usd_hr\r\n'),
    async () => new Response('<html>Unavailable</html>'),
  ]) {
    const store = createStore({ fetcher });
    const [snapshot, history] = await Promise.all([store.snapshot(), store.history()]);
    assert.equal(snapshot.origin, 'bundled');
    assert.equal(snapshot.value.snapshot_date, JSON.parse(json).snapshot_date);
    assert.equal(history.origin, 'bundled');
    assert.ok(history.value.rows.some(row => row.date === snapshot.value.snapshot_date));
    assert.equal(history.value.snapshot_date, snapshot.value.snapshot_date);
  }
});

test('a stalled upstream request times out and returns the package snapshot', async () => {
  let signal;
  const store = createStore({ timeoutMs: 10, fetcher: async (_url, init) => {
    signal = init.signal;
    await delay(2000, undefined, { signal });
    throw new Error('Fetch was not aborted');
  } });
  assert.equal((await store.snapshot()).origin, 'bundled');
  assert.equal(signal.aborted, true);
  assert.equal(signal.reason.name, 'TimeoutError');
});

test('serves the last valid remote edition through an outage and recovers on the next refresh', async () => {
  let time = 0;
  let online = true;
  let calls = 0;
  const newer = JSON.parse(json);
  newer.snapshot_date = new Date(Date.parse(newer.snapshot_date) + 86_400_000).toISOString().slice(0, 10);
  for (const row of newer.provider_min_rows) row.date = newer.snapshot_date;
  const store = createStore({ now: () => time, fetcher: async () => {
    calls++;
    if (!online) throw new Error('offline');
    return Response.json(newer);
  } });
  const good = await store.snapshot();
  online = false;
  time += ttl;
  const fallback = await store.snapshot();
  assert.equal(fallback.value, good.value);
  assert.equal(fallback.origin, 'last_known_good');
  assert.equal((await store.snapshot()).origin, 'last_known_good');
  assert.equal(calls, 2);
  online = true;
  time += ttl;
  assert.equal((await store.snapshot()).origin, 'github');
  assert.equal(calls, 3);
});

test('an expired download falls back to the bundled edition when it is as recent', async () => {
  let time = 0;
  const store = createStore({ now: () => time, fetcher: async () => time ? new Response('', { status: 503 }) : new Response(csv) });
  const remote = await store.history();
  time += ttl;
  const local = await store.history();
  assert.equal(local.origin, 'bundled');
  assert.deepEqual(local.value, remote.value);
});

test('fails clearly when both copies are unreadable and can retry immediately', async () => {
  let online = false;
  const store = createStore({
    bundledDir: new URL('missing/', dir),
    fetcher: async () => new Response(online ? csv : 'unusable'),
  });
  await assert.rejects(store.history(), /Cannot read a valid published or bundled copy/);
  online = true;
  assert.equal((await store.history()).origin, 'github');
});
