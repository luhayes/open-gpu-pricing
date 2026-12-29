import assert from 'node:assert/strict';
import test from 'node:test';
import { createLiveStore, liveInput } from '../dist/live.js';

const start = Date.parse('2026-12-25T12:00:00Z');
const iso = ms => new Date(start + ms).toISOString();
const args = liveInput.parse({ gpu: 'H100' });
const quote = { variant: 'h100-sxm5', provider: 'Vast.ai', fees_extra: false,
  usd_per_gpu_hr: 2, instance_usd_hr: 2, checked_at: iso(0) };
const result = { gpu: 'h100', gpu_count: 1, vram_gb: 80, rental_type: 'on_demand',
  pricing_source: 'live_api', as_of: iso(0), expires_at: iso(45 * 60000),
  availability: 'in_stock_at_last_check', quotes: [quote] };
const quotes = ['Vast.ai', 'Lium', 'Clore.ai', 'RunPod', 'Spheron', 'Novita', 'Thunder Compute', 'Verda', 'Shadeform']
  .map((provider, i) => ({ ...quote, provider, usd_per_gpu_hr: 2 + i / 4, instance_usd_hr: 2 + i / 4 }));

test('live tool requests all matching providers and retains their minima beyond the first three', async () => {
  const read = createLiveStore({ now: () => start, fetcher: async (url, init) => {
    assert.equal(init.headers['X-PickSignals-Providers'], 'all');
    assert.equal(init.headers['X-PickSignals-Client'], 'picksignals-mcp');
    return Response.json({ ...result, quotes });
  } });
  const data = await read(args);
  assert.deepEqual(data.quotes, quotes);
  assert.equal(data.quotes[3].provider, 'RunPod');
  assert.equal(data.live_url, 'https://picksignals.ai/gpu/h100?utm_source=mcp');
});

test('live tool reports the same four-decimal half-up rates as the GPU page', async () => {
  const entry = { ...quote, variant: 'rtx-4090', usd_per_gpu_hr: .18125, instance_usd_hr: .725 };
  const read = createLiveStore({ now: () => start, fetcher: async () => Response.json({
    ...result, gpu: 'rtx-4090', gpu_count: 4, vram_gb: 24, quotes: [entry],
  }) });
  const data = await read(liveInput.parse({ gpu: 'RTX 4090', gpu_count: 4 }));
  assert.equal(data.quotes[0].usd_per_gpu_hr, .1813);
  assert.equal(data.quotes[0].instance_usd_hr, .725);
});

test('live schema permits one supported GPU and an exact count and rental type', () => {
  for (const gpu of ['rtx-3090', 'RTX 4090', 'RTX5090', 'a100-80gb', 'H100 80 GB', 'h200', 'b200', 'L40S']) {
    assert.equal(liveInput.parse({ gpu }).gpu_count, 1);
  }
  for (const params of [{}, { gpu: 'h' }, { gpu: 'A100 40GB' }, { gpu: 'H100 NVL' }, { gpu: ['h100'] },
    { gpu: 'h100', gpu_count: 3 }, { gpu: 'h100', rental_type: 'all' }, { gpu: 'h100', limit: 50 }]) {
    assert.equal(liveInput.safeParse(params).success, false);
  }
});

test('fixed origin and attribution, concurrent requests coalesce, separate caches expire after 60 seconds', async () => {
  let time = start;
  const calls = [];
  const read = createLiveStore({ now: () => time, fetcher: async (url, init) => {
    assert.equal(init.headers['X-PickSignals-Client'], 'picksignals-mcp');
    assert.equal(init.redirect, 'error');
    calls.push(url);
    return Response.json(url.endsWith('spot') ? { ...result, gpu_count: 4, rental_type: 'spot',
      availability: 'no_confirmed_offers', quotes: [] } : result);
  } });
  const [a, b] = await Promise.all([read(args), read({ ...args, gpu: 'h100 80gb' })]);
  assert.deepEqual(a, b);
  assert.equal(calls[0], 'https://picksignals.ai/api/live-gpu-prices?gpu=h100&gpu_count=1&rental_type=on_demand');
  assert.equal(a.live_url, 'https://picksignals.ai/gpu/h100?utm_source=mcp');
  assert.equal(a.data_origin, 'picksignals_live');
  time += 59999;
  await read(args);
  assert.equal(calls.length, 1);
  const spot = await read({ ...args, gpu_count: 4, rental_type: 'spot' });
  assert.deepEqual(spot.quotes, []);
  time++;
  await read(args);
  assert.equal(calls.length, 3);
});

test('expiry applies inside local TTL, no reuse after errors, 429 backs off across GPU queries', async () => {
  let now = start, hits = 0;
  const read = createLiveStore({ now: () => now, fetcher: async () => ++hits === 1
    ? Response.json({ ...result, expires_at: iso(1000) }) : new Response(null, { status: 429 }) });
  await read(args);
  now += 1000;
  await assert.rejects(read(args), /limit/);
  await assert.rejects(read({ ...args, gpu: 'l40s' }), /limit/);
  assert.equal(hits, 2);
  now += 60000;
  await assert.rejects(read(args), /limit/);
  assert.equal(hits, 3);
});

test('diagnostics separate HTTP, timeout, network, invalid JSON and stale data without leaking bodies', async () => {
  const secret = 'private upstream details';
  for (const [fetcher, expected] of [
    [async () => new Response(secret, { status: 403 }), { code: 'http_error', status: 403 }],
    [async () => new Response(secret, { status: 503, headers: { 'Retry-After': '25' } }),
      { code: 'http_error', status: 503, retrySeconds: 25 }],
    [async () => { throw new DOMException(secret, 'TimeoutError'); }, { code: 'timeout' }],
    [async () => { throw new TypeError(secret); }, { code: 'network_error' }],
    [async () => new Response(secret), { code: 'invalid_response' }],
    [async () => Response.json({ ...result, raw: secret }), { code: 'invalid_response' }],
    [async () => Response.json({ ...result, expires_at: iso(0) }), { code: 'expired_response' }],
  ]) {
    const read = createLiveStore({ now: () => start, fetcher });
    await assert.rejects(read(args), error => {
      assert.equal(error.code, expected.code);
      assert.equal(error.status, expected.status);
      assert.equal(error.retrySeconds, expected.retrySeconds);
      assert.ok(!error.message.includes(secret));
      return true;
    });
  }
});

test('a concurrent 429 respects Retry-After and does not relabel other pending errors', async () => {
  let time = start, hits = 0;
  const slow = Promise.withResolvers();
  const read = createLiveStore({ now: () => time, fetcher: async () => {
    hits++;
    if (hits === 1) return slow.promise;
    if (hits === 2) return new Response(null, { status: 429, headers: { 'Retry-After': '20' } });
    return Response.json(result);
  } });
  const first = read(args);
  await assert.rejects(read({ ...args, gpu: 'h200' }), { code: 'rate_limited', status: 429, retrySeconds: 20 });
  slow.resolve(new Response(null, { status: 503 }));
  await assert.rejects(first, { code: 'http_error', status: 503, retrySeconds: 60 });
  time += 14500;
  await assert.rejects(read(args), { code: 'rate_limited', retrySeconds: 6 });
  assert.equal(hits, 2);
  time += 5500;
  assert.equal((await read(args)).quotes.length, 1);
  assert.equal(hits, 3);
});

test('stale, malformed, excessive, mismatched and private data are never forwarded', async () => {
  for (const change of [{ gpu: 'b200' }, { vram_gb: 94 }, { rental_type: 'spot' }, { gpu_count: 8 },
    { expires_at: iso(0) }, { as_of: iso(61000) }, { pricing_source: 'published_rate' },
    { quotes: [] }, { quotes: [quote, quote] }, { quotes: [...quotes, quote] },
    { quotes: [...quotes.slice(0, 3), quote] },
    { quotes: [...quotes.slice(0, 3), { ...quotes[3], provider: 'Unknown cloud' }] },
    { quotes: [...quotes.slice(0, 3), { ...quotes[3], machine_id: 'hidden' }] },
    { quotes: [{ ...quote, checked_at: iso(-2700000) }] }, { quotes: [{ ...quote, instance_usd_hr: 8 }] },
    { quotes: [{ ...quote, seller_id: 'hidden' }] }, { raw: [] }]) {
    const read = createLiveStore({ now: () => start, fetcher: async () => Response.json({ ...result, ...change }) });
    await assert.rejects(read(args), /temporarily unavailable/);
  }
});
