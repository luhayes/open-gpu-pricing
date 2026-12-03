import { readFile } from 'node:fs/promises';
import { parseHistory, validatePayload } from '../../scripts/pricing-data.mjs';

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
type Origin = 'github' | 'bundled' | 'last_known_good';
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
  function file<T extends { snapshot_date: string }>(name: string, parse: (text: string) => T) {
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
        return { value: parse(await response.text()), origin: 'github' };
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
        expires = now() + ttlMs;
        return result;
      }).finally(() => { pending = undefined; });
      return pending;
    };
  }

  return {
    snapshot: file<Snapshot>('latest-daily-min.json', text => validatePayload(JSON.parse(text))),
    history: file<History>('history/daily-min-history.csv', text => {
      const rows: DailyRate[] = parseHistory(text);
      if (!rows.length) throw new Error('Empty price archive');
      return { snapshot_date: rows.reduce((last, row) => row.date > last ? row.date : last, ''), rows };
    }),
  };
}
