import { z } from 'zod';
import { gpuSlug, origin, roundPrice } from '../../scripts/pricing-data.mjs';
import { providers } from '../../scripts/provider_reference.mjs';
import type { DailyRate, History, Snapshot } from './data.js';

const name = z.string().trim().min(1).regex(/[a-z0-9]/i, 'Enter a GPU or provider name.');
export const pricesInput = z.strictObject({
  gpu: name.optional().describe('GPU name, slug or substring, such as RTX 4090 or h100.'),
  provider: name.optional().describe('Provider name or directory slug.'),
  min_vram_gb: z.number().nonnegative().optional().describe('Minimum reported GB per GPU for the quoted configuration.'),
  max_price_per_hour: z.number().nonnegative().optional().describe('Inclusive maximum in USD per GPU-hour.'),
  limit: z.number().int().positive().default(15),
});
export const compareInput = z.strictObject({
  gpu: name.describe('Exact GPU name or live-page slug, such as A100 80GB or a100.'),
  providers: z.array(name).min(1).optional().describe('Provider names or slugs to include.'),
});
export const historyInput = z.strictObject({
  gpu: name.describe('Exact GPU name or live-page slug.'),
  days: z.number().int().min(1).max(90).default(14).describe('UTC calendar days ending on the latest date in the archive.'),
});

const key = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, '');
const liveUrl = (gpu: string) => origin + '/gpu/' + gpuSlug(gpu);
const providerNames = new Map<string, string>();
for (const provider of providers) {
  for (const alias of [provider.name, provider.slug, provider.feedName ?? provider.name, provider.name.replace(/\.ai$/i, '')]) {
    providerNames.set(key(alias), provider.name);
  }
}
const providerName = (value: string) => providerNames.get(key(value)) ?? value;

function resolveGpu(query: string, names: Iterable<string>) {
  const search = key(query);
  const available = new Set(names);
  for (const gpu of available) {
    if (key(gpu) === search || key(gpuSlug(gpu)) === search) return gpu;
  }
  throw new Error('No matching GPU in this dataset. Available GPUs include ' + [...available].sort().join(', ') + '.');
}

function providerRates(rows: DailyRate[], gpu: string) {
  const rates = new Map<string, number>();
  for (const row of rows) {
    if (row.gpu !== gpu) continue;
    const seller = providerName(row.provider);
    rates.set(seller, Math.min(row.min_usd_hr, rates.get(seller) ?? Infinity));
  }
  return rates;
}

export function getGpuPrices(snapshot: Snapshot, args: z.infer<typeof pricesInput>) {
  const search = key(args.gpu ?? '');
  const seller = args.provider && providerName(args.provider);
  const prices = [];
  for (const entry of snapshot.gpu_summary) {
    if (!key(entry.gpu).includes(search) && !key(gpuSlug(entry.gpu)).includes(search)) continue;
    const winner = providerName(entry.cheapest_provider);
    const isWinner = !seller || seller === winner;
    const price = isWinner ? entry.cheapest_usd_hr : providerRates(snapshot.provider_min_rows, entry.gpu).get(seller);
    if (price === undefined || (args.max_price_per_hour !== undefined && price > args.max_price_per_hour)) continue;
    // The snapshot attaches VRAM to the overall winning configuration, not every seller's quote.
    const vram = isWinner ? entry.vram_gb : null;
    if (args.min_vram_gb !== undefined && (vram === null || vram < args.min_vram_gb)) continue;
    prices.push({ gpu: entry.gpu, provider: seller ?? winner, vram_gb: vram, min_usd_hr: price, live_url: liveUrl(entry.gpu) });
  }
  prices.sort((a, b) => a.min_usd_hr - b.min_usd_hr || a.gpu.localeCompare(b.gpu));
  return { snapshot_date: snapshot.snapshot_date, prices: prices.slice(0, args.limit) };
}

const pctChange = (from: number, to: number) => Number(((to - from) / from * 100).toFixed(2));

export function compareGpuProviders(snapshot: Snapshot, args: z.infer<typeof compareInput>) {
  const gpu = resolveGpu(args.gpu, snapshot.gpu_summary.map(entry => entry.gpu));
  const rates = providerRates(snapshot.provider_min_rows, gpu);
  const cheapest = rates.size ? Math.min(...rates.values()) : null;
  const selected = args.providers && new Set(args.providers.map(providerName));
  const tracked = new Set([...providers.map(p => p.name), ...rates.keys()]);
  const rows = [...tracked].filter(p => !selected || selected.has(p)).map(provider => {
    const rate = rates.get(provider) ?? null;
    return {
      provider, min_usd_hr: rate,
      delta_usd_hr: rate !== null && cheapest !== null ? roundPrice(rate - cheapest) : null,
      delta_pct: rate !== null && cheapest !== null ? pctChange(cheapest, rate) : null,
    };
  });
  rows.sort((a, b) => (a.min_usd_hr ?? Infinity) - (b.min_usd_hr ?? Infinity) || a.provider.localeCompare(b.provider));
  return { snapshot_date: snapshot.snapshot_date, gpu, live_url: liveUrl(gpu), cheapest_usd_hr: cheapest, providers: rows };
}

export function getGpuPriceHistory(history: History, args: z.infer<typeof historyInput>) {
  const gpu = resolveGpu(args.gpu, history.rows.map(row => row.gpu));
  const end = history.snapshot_date;
  const start = new Date(Date.parse(end) - (args.days - 1) * 86_400_000).toISOString().slice(0, 10);
  const minima = new Map<string, number>();
  for (const row of history.rows) {
    if (row.gpu === gpu && row.date >= start) {
      minima.set(row.date, Math.min(row.min_usd_hr, minima.get(row.date) ?? Infinity));
    }
  }
  const series = [...minima].sort(([a], [b]) => a.localeCompare(b)).map(([date, min_usd_hr]) => ({ date, min_usd_hr }));
  const values = series.map(point => point.min_usd_hr);
  const latest = series.at(-1);
  return {
    snapshot_date: end, gpu, live_url: liveUrl(gpu), start_date: start, end_date: end, series,
    period_min_usd_hr: values.length ? Math.min(...values) : null,
    period_max_usd_hr: values.length ? Math.max(...values) : null,
    latest_usd_hr: latest?.min_usd_hr ?? null, latest_date: latest?.date ?? null,
    change_pct: latest && series.length > 1 ? pctChange(values[0], latest.min_usd_hr) : null,
  };
}
