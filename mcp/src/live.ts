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
  })).max(providerNames.size),
});
type Query = z.infer<typeof liveInput>;
type Live = z.infer<typeof response>;
const maxAge = 45 * 60_000;

// Only expose our own diagnostics. Upstream bodies and network exceptions can
// include HTML, proxy details or private data.
export class LiveQueryError extends Error {
  constructor(
    readonly code: 'rate_limited' | 'http_error' | 'timeout' | 'network_error' | 'invalid_response' | 'expired_response',
    detail: string,
    readonly status?: number,
    readonly retrySeconds?: number,
  ) {
    super('Live GPU prices and stock are temporarily unavailable. ' + detail +
      (retrySeconds ? ' Retry in ' + retrySeconds + ' seconds.' : ''));
  }
}

function invalidResponse() {
  return new LiveQueryError('invalid_response', 'The response failed validation. No quotes were returned.');
}

function valid(data: Live, args: Query, now: number) {
  const expiry = Date.parse(data.expires_at);
  const fresh = (date: string) => Date.parse(date) <= now + 60_000 && Date.parse(date) + maxAge >= expiry;
  return fresh(data.as_of) && data.gpu === args.gpu &&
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
  const limited = () => new LiveQueryError('rate_limited', 'Live query limit reached (HTTP 429).',
    429, Math.max(1, Math.ceil((retryAt - now()) / 1000)));

  async function load(url: string, args: Query): Promise<Live> {
    const signal = AbortSignal.timeout(timeoutMs);
    let body: unknown;
    try {
      const res = await fetcher(url, { redirect: 'error', signal,
        headers: {
          accept: 'application/json',
          'X-PickSignals-Client': 'picksignals-mcp',
          'X-PickSignals-Providers': 'all',
        } });
      if (!res.ok) {
        void res.body?.cancel().catch(() => {});
        const delay = Number(res.headers.get('retry-after'));
        const seconds = Number.isSafeInteger(delay) && delay > 0 && delay <= 3600 ? delay : 60;
        if (res.status === 429) {
          retryAt = Math.max(retryAt, now() + seconds * 1000);
          throw limited();
        }
        throw new LiveQueryError('http_error', 'The live API returned HTTP ' + res.status + '.',
          res.status, res.status === 503 ? seconds : undefined);
      }
      body = await res.json();
    } catch (error) {
      if (error instanceof LiveQueryError) throw error;
      if (signal.aborted || (error instanceof Error && error.name === 'TimeoutError')) {
        throw new LiveQueryError('timeout', 'The request timed out. Try again later.');
      }
      if (error instanceof SyntaxError) throw invalidResponse();
      throw new LiveQueryError('network_error', 'Check HTTPS access to picksignals.ai from the MCP server.');
    }
    const parsed = response.safeParse(body);
    if (!parsed.success) throw invalidResponse();
    const data = parsed.data;
    const time = now();
    if (Date.parse(data.expires_at) <= time) {
      throw new LiveQueryError('expired_response', 'The snapshot has expired. Check the system clock and try again later.');
    }
    if (!valid(data, args, time)) throw invalidResponse();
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
      if (now() < retryAt) throw limited();
      const job = pending.get(key) ?? load(key, args).finally(() => pending.delete(key));
      pending.set(key, job);
      data = await job;
    }
    return {
      data_origin: 'picksignals_live', unit: 'USD per GPU-hour and USD per instance-hour',
      ...data, live_url: origin + '/gpu/' + data.gpu + '?utm_source=mcp',
    };
  };
}
