import assert from 'node:assert/strict';
import test from 'node:test';
import { providers as tracked } from '../../scripts/provider_reference.mjs';
import {
  pricesInput, compareInput, historyInput, getGpuPrices, compareGpuProviders, getGpuPriceHistory,
} from '../dist/pricing.js';

const date = '2026-03-03';
const row = (date, gpu, provider, min_usd_hr) => ({ date, gpu, provider, min_usd_hr });
const entry = (gpu, cheapest_provider, cheapest_usd_hr, vram_gb) => ({ gpu, cheapest_provider, cheapest_usd_hr, vram_gb });
const snapshot = {
  snapshot_date: date,
  gpu_summary: [entry('H100', 'RunPod', 2, 80), entry('RTX 4090', 'Vast.ai', 0.4, 24), entry('A100 80GB', 'Novita', 1.25, 80)],
  provider_min_rows: [
    row(date, 'RTX 4090', 'Vast.ai', 0.4), row(date, 'H100', 'RunPod', 2), row(date, 'H100', 'Vast.ai', 3),
    row(date, 'A100 80GB', 'Novita', 1.25), row(date, 'H100', 'Vast.ai', 2.5),
  ],
};
const prices = args => getGpuPrices(snapshot, pricesInput.parse(args)).prices;

test('input schemas reject unknown keys, invalid types and bounds and apply defaults', () => {
  assert.deepEqual(pricesInput.parse({}), { limit: 15 });
  assert.equal(historyInput.parse({ gpu: ' h100 ' }).days, 14);
  assert.equal(historyInput.parse({ gpu: 'h100', days: 90 }).days, 90);
  for (const input of [{ gpu: '  ' }, { provider: '--' }, { limit: 0 }, { limit: 1.5 },
    { min_vram_gb: -1 }, { max_price_per_hour: '2' }, { max_price_per_hour: Infinity }, { url: 'other' }]) {
    assert.equal(pricesInput.safeParse(input).success, false);
  }
  for (const input of [{}, { gpu: 'H100', providers: [] }, { gpu: 'H100', providers: [' '] }, { gpu: 'H100', x: 1 }]) {
    assert.equal(compareInput.safeParse(input).success, false);
  }
  for (const days of [0, 91, 2.5, '14']) assert.equal(historyInput.safeParse({ gpu: 'H100', days }).success, false);
});

test('lists one minimum per GPU in ascending order and combines inclusive price, VRAM, substring and limit filters', () => {
  assert.deepEqual(prices({}).map(r => r.gpu), ['RTX 4090', 'A100 80GB', 'H100']);
  assert.deepEqual(prices({ gpu: 'RtX-40', min_vram_gb: 24, max_price_per_hour: 0.4, limit: 1 }), [{
    gpu: 'RTX 4090', provider: 'Vast.ai', min_usd_hr: 0.4, vram_gb: 24, live_url: 'https://picksignals.ai/gpu/rtx-4090',
  }]);
  assert.deepEqual(prices({ min_vram_gb: 48, limit: 1 }).map(r => r.gpu), ['A100 80GB']);
  assert.equal(prices({ gpu: 'A100', provider: 'novita-ai' })[0].live_url, 'https://picksignals.ai/gpu/a100');
  assert.deepEqual(prices({ gpu: 'missing' }), []);
});

test('provider filters use that seller’s own minimum and preserve unknown quote-specific VRAM', () => {
  const [item] = prices({ gpu: 'h100', provider: 'VAST-AI' });
  assert.equal(item.min_usd_hr, 2.5);
  assert.equal(item.vram_gb, null);
  assert.deepEqual(prices({ gpu: 'h100', provider: 'Vast.ai', min_vram_gb: 80 }), []);
  assert.deepEqual(prices({ gpu: 'h100', provider: 'Vast.ai', max_price_per_hour: 2 }), []);
});

test('comparison retains missing providers and measures the premium against the global minimum even when filtered', () => {
  const all = compareGpuProviders(snapshot, { gpu: 'h100' });
  assert.deepEqual(new Set(all.providers.map(r => r.provider)), new Set(tracked.map(p => p.name)));
  assert.deepEqual(all.providers.slice(0, 2).map(r => r.provider), ['RunPod', 'Vast.ai']);
  const result = compareGpuProviders(snapshot, { gpu: 'H100', providers: ['vast-ai', 'VERDA', 'Vast.ai'] });
  assert.equal(result.cheapest_usd_hr, 2);
  assert.deepEqual(result.providers, [
    { provider: 'Vast.ai', min_usd_hr: 2.5, delta_usd_hr: 0.5, delta_pct: 25 },
    { provider: 'Verda', min_usd_hr: null, delta_usd_hr: null, delta_pct: null },
  ]);
  assert.equal(compareGpuProviders(snapshot, { gpu: 'a100' }).gpu, 'A100 80GB');
  assert.throws(() => compareGpuProviders(snapshot, { gpu: 'H10' }), /No matching GPU/);
});

test('history uses UTC calendar days, cross-provider minima and first-to-last change without filling gaps', () => {
  const rows = [
    row('2026-02-27', 'A100 80GB', 'Lium', 0.25), row('2026-03-02', 'A100 80GB', 'Vast.ai', 1.2),
    row(date, 'H100', 'RunPod', 3), row('2026-02-28', 'A100 80GB', 'RunPod', 2.5),
    row('2026-02-28', 'A100 80GB', 'Lium', 2),
  ];
  const history = { snapshot_date: date, rows };
  const result = getGpuPriceHistory(history, { gpu: 'a100-80gb', days: 4 });
  assert.deepEqual(result, {
    snapshot_date: date, gpu: 'A100 80GB', live_url: 'https://picksignals.ai/gpu/a100',
    start_date: '2026-02-28', end_date: date,
    series: [{date: '2026-02-28', min_usd_hr: 2}, {date: '2026-03-02', min_usd_hr: 1.2}],
    period_min_usd_hr: 1.2, period_max_usd_hr: 2, latest_usd_hr: 1.2, latest_date: '2026-03-02', change_pct: -40,
  });
  const one = getGpuPriceHistory(history, { gpu: 'a100', days: 2 });
  assert.equal(one.change_pct, null);
  assert.equal(one.period_max_usd_hr, 1.2);
  const empty = getGpuPriceHistory(history, { gpu: 'A100', days: 1 });
  assert.deepEqual(empty.series, []);
  for (const field of ['period_min_usd_hr', 'period_max_usd_hr', 'latest_usd_hr', 'latest_date', 'change_pct']) assert.equal(empty[field], null);
  assert.throws(() => getGpuPriceHistory(history, { gpu: 'unknown', days: 14 }), /No matching GPU/);
});
