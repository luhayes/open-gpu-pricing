import { z } from 'zod';
import { origin, rate } from '../../scripts/pricing-data.mjs';
import { providers } from '../../scripts/provider_reference.mjs';

const memory = { 'rtx-3090': 24, 'rtx-4090': 24, 'rtx-5090': 32, l40s: 48, a100: 80, h100: 80, h200: 141, b200: 192 };
const counts = z.literal([1, 2, 4, 8]);
const rentals = z.enum(['on_demand', 'spot']);
const providerNames = new Set(providers.map(p => p.feedName ?? p.name));

function slug(value: string) {
  return value.trim().toLowerCase().replace(/^rtx[ -]?(\d{4})$/, 'rtx-$1')
    .replace(/^a100[ -]?80 ?gb$/, 'a100').replace(/^h100[ -]?80 ?gb$/, 'h100');
}

export const liveInput = z.strictObject({
  gpu: z.string().trim().max(32).refine(v => Object.hasOwn(memory, slug(v)), 'Choose a supported GPU.')
    .describe('Exact GPU name or slug. RTX 3090, RTX 4090, RTX 5090, L40S, A100 80GB, H100 80GB, H200 or B200.'),
  gpu_count: counts.default(1).describe('GPUs per instance. Choose 1, 2, 4 or 8.'),
  rental_type: rentals.default('on_demand').describe('On-demand or interruptible spot offers, never mixed.'),
});

const instant = z.iso.datetime();
const response = z.strictObject({
  gpu: z.string(), gpu_count: counts, vram_gb: z.number().positive(), rental_type: rentals,
  pricing_source: z.literal('live_api'), as_of: instant, expires_at: instant,
  availability: z.enum(['in_stock_at_last_check', 'no_confirmed_offers']),
  quotes: z.array(z.strictObject({
    provider: z.string().refine(name => providerNames.has(name)),
    variant: z.string().regex(/^[a-z0-9-]{1,40}$/),
    usd_per_gpu_hr: z.number().positive(), instance_usd_hr: z.number().positive(),
    checked_at: instant, fees_extra: z.boolean(),
  })).max(3),
});
type Query = z.infer<typeof liveInput>;
type Live = z.infer<typeof response>;
const maxAge = 45 * 60_000;

function valid(data: Live, args: Query, now: number) {
  const expiry = Date.parse(data.expires_at);
  const fresh = (date: string) => Date.parse(date) <= now + 60_000 && Date.parse(date) + maxAge >= expiry;
  return expiry > now && fresh(data.as_of) && data.gpu === args.gpu &&
    data.gpu_count === args.gpu_count && data.rental_type === args.rental_type &&
    data.vram_gb === memory[data.gpu as keyof typeof memory] &&
    (data.availability === 'in_stock_at_last_check') === (data.quotes.length > 0) &&
    new Set(data.quotes.map(q => q.provider)).size === data.quotes.length &&
    data.quotes.every(q => fresh(q.checked_at) && (q.variant === data.gpu || q.variant.startsWith(data.gpu + '-')) &&
      Math.abs(q.usd_per_gpu_hr - q.instance_usd_hr / data.gpu_count) <= 0.0001);
}

// At most eight models × four counts × two rental types. No daily or offline
// fallback here: the MCP client must never mistake a historical low for stock.
export function createLiveStore({ fetcher = fetch, now = Date.now, timeoutMs = 5000 } = {}) {
  const cache = new Map<string, { data: Live; until: number }>();
  const pending = new Map<string, Promise<Live>>();
  let retryAt = 0;
  const limited = 'Live query limit reached. Retry in 60 seconds.';
  async function load(url: string, args: Query): Promise<Live> {
    const res = await fetcher(url, { redirect: 'error', signal: AbortSignal.timeout(timeoutMs),
      headers: { accept: 'application/json', 'X-PickSignals-Client': 'picksignals-mcp' } });
    if (!res.ok) {
      if (res.status === 429) retryAt = now() + 60_000;
      await res.body?.cancel();
      throw new Error();
    }
    const data = response.parse(await res.json());
    const time = now();
    if (!valid(data, args, time)) throw new Error();
    // Validate before rounding. Keep the two independently quoted units separate.
    for (const quote of data.quotes) {
      quote.usd_per_gpu_hr = rate(quote.usd_per_gpu_hr);
      quote.instance_usd_hr = rate(quote.instance_usd_hr);
    }
    cache.set(url, { data, until: Math.min(time + 60_000, Date.parse(data.expires_at)) });
    return data;
  }
  return async (input: Query) => {
    const args = { ...input, gpu: slug(input.gpu) };
    const url = new URL('/api/live-gpu-prices', origin);
    url.search = new URLSearchParams({ gpu: args.gpu, gpu_count: String(args.gpu_count), rental_type: args.rental_type }).toString();
    const key = url.href;
    const saved = cache.get(key);
    let data: Live;
    if (saved && saved.until > now()) data = saved.data;
    else {
      if (now() < retryAt) throw new Error(limited);
      const job = pending.get(key) ?? load(key, args).finally(() => pending.delete(key));
      pending.set(key, job);
      try { data = await job; }
      catch { throw new Error(now() < retryAt ? limited : 'Live GPU prices and stock are temporarily unavailable.'); }
    }
    return {
      data_origin: 'picksignals_live', unit: 'USD per GPU-hour and USD per instance-hour',
      ...data, live_url: origin + '/gpu/' + data.gpu + '?utm_source=mcp',
    };
  };
}
