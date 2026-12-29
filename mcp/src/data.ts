import { readFile } from 'node:fs/promises';
import { origin, parseHistory, validatePayload } from '../../scripts/pricing-data.mjs';

export interface DailyRate {
  date: string;
  gpu: string;
  provider: string;
  min_usd_hr: number;
}

export interface History {
  snapshot_date: string;
  rows: DailyRate[];
}

export interface Snapshot {
  snapshot_date: string;
  gpu_summary: {
    gpu: string;
    cheapest_provider: string;
    cheapest_usd_hr: number;
    vram_gb: number | null;
  }[];
  provider_min_rows: DailyRate[];
}

const rawData = 'https://raw.githubusercontent.com/luhayes/open-gpu-pricing/main/data/';
const ttlMs = 15 * 60_000;
const dayMs = 86_400_000;
const yesterday = (time: number) => new Date(time - dayMs).toISOString().slice(0, 10);
type Origin = 'github' | 'bundled' | 'last_known_good' | 'picksignals_daily' | 'github_with_picksignals_daily';
interface Loaded<T> { value: T; origin: Origin }
interface StoreOptions {
  fetcher?: typeof fetch;
  now?: () => number;
  timeoutMs?: number;
  bundledDir?: URL;
}

export function createStore({
  fetcher = fetch, now = Date.now, timeoutMs = 5_000, bundledDir = new URL('./data/', import.meta.url),
}: StoreOptions = {}) {
  // When GitHub's scheduled job is late, share one validated, closed edition
  // between all daily tools. A live quote is never a substitute for a daily low.
  let edition: { date: string; until: number; request: Promise<Snapshot | null> } | undefined;
  function newerEdition(date: string) {
    const target = yesterday(now());
    if (date >= target) return null;
    if (!edition || edition.date !== target || edition.until <= now()) {
      const request = fetcher(origin + '/api/open-daily-summary.json', {
        redirect: 'error', signal: AbortSignal.timeout(timeoutMs),
      }).then(async response => {
        if (response.status !== 200) {
          await response.body?.cancel();
          return null;
        }
        const data = validatePayload(await response.json());
        return data.snapshot_date === target ? data : null;
      }).catch(() => null);
      edition = { date: target, until: now() + 120_000, request };
    }
    return edition.request;
  }

  function file<T extends { snapshot_date: string }>(
    name: string, parse: (text: string) => T, catchUp: (data: T, latest: Snapshot) => Loaded<T>,
  ) {
    let cached: Loaded<T> | undefined;
    let expires = 0;
    let pending: Promise<Loaded<T>> | undefined;

    async function refresh(): Promise<Loaded<T>> {
      try {
        const response = await fetcher(rawData + name, { signal: AbortSignal.timeout(timeoutMs) });
        if (!response.ok) {
          await response.body?.cancel();
          throw new Error('HTTP ' + response.status);
        }
        const value = parse(await response.text());
        const latest = await newerEdition(value.snapshot_date);
        if (latest) return catchUp(value, latest);
        if (cached && cached.value.snapshot_date > value.snapshot_date) {
          return { value: cached.value, origin: 'last_known_good' };
        }
        return { value, origin: 'github' };
      } catch {
        if (cached?.origin === 'bundled') return cached;
        try {
          const local = parse(await readFile(new URL(name, bundledDir), 'utf8'));
          if (!cached || local.snapshot_date >= cached.value.snapshot_date) return { value: local, origin: 'bundled' };
        } catch {
          // An already running server can still serve its last validated download.
        }
        if (cached) return { value: cached.value, origin: 'last_known_good' };
        throw new Error('Cannot read a valid published or bundled copy of ' + name + '.');
      }
    }

    return () => {
      if (cached && now() < expires) return Promise.resolve(cached);
      pending ??= refresh().then(result => {
        cached = result;
        const time = now();
        const ttl = result.value.snapshot_date < yesterday(time) ? 120_000 : ttlMs;
        expires = Math.min(time + ttl, (Math.floor(time / dayMs) + 1) * dayMs);
        return result;
      }).finally(() => { pending = undefined; });
      return pending;
    };
  }

  return {
    snapshot: file<Snapshot>('latest-daily-min.json', text => validatePayload(JSON.parse(text)),
      (_, latest) => ({ value: latest, origin: 'picksignals_daily' })),
    history: file<History>('history/daily-min-history.csv', text => {
      const rows: DailyRate[] = parseHistory(text);
      if (!rows.length) throw new Error('Empty price archive');
      return { snapshot_date: rows.reduce((last, row) => row.date > last ? row.date : last, ''), rows };
    }, (history, latest) => ({
      value: { snapshot_date: latest.snapshot_date, rows: [...history.rows, ...latest.provider_min_rows] },
      origin: 'github_with_picksignals_daily',
    })),
  };
}
