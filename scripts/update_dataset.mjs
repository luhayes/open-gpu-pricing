import { appendFile, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { renderGpuTrends } from './gpu_trends.mjs';
import { renderProviderTable } from './provider_reference.mjs';

const origin = 'https://picksignals.ai';
const root = fileURLToPath(new URL('../', import.meta.url));
const columns = ['date', 'gpu', 'provider', 'min_usd_hr'];
const historyFile = 'data/history/daily-min-history.csv';
const latestCsv = 'data/latest-daily-min.csv';
const latestJson = 'data/latest-daily-min.json';
const trendChart = 'charts/gpu-trends.svg';

function requireValue(condition, message) {
  if (!condition) throw new Error(message);
}

function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

const nonempty = value => typeof value === 'string' && value.trim().length > 0;
const positive = value => Number.isFinite(value) && value > 0;

function providerRow(row, label) {
  requireValue(validDate(row?.date) && nonempty(row.gpu) && nonempty(row.provider) &&
    positive(row.min_usd_hr), 'Invalid date, GPU, provider or price in ' + label);
  const { date, gpu, provider, min_usd_hr } = row;
  return { date, gpu, provider, min_usd_hr };
}

export function validatePayload(input) {
  requireValue(validDate(input?.snapshot_date), 'Invalid snapshot_date (expected YYYY-MM-DD)');
  const { schema_version, source, license, snapshot_date } = input;
  requireValue(schema_version === '1.0' && source === origin && license === 'CC-BY-4.0',
    'Unrecognized public summary version, source or license');
  requireValue(Array.isArray(input.gpu_summary) && input.gpu_summary.length, 'Empty or missing gpu_summary');
  requireValue(Array.isArray(input.provider_min_rows) && input.provider_min_rows.length, 'Empty or missing provider_min_rows');
  requireValue(Array.isArray(input.model_guides), 'Missing model_guides array');

  // Select the public fields explicitly so future upstream additions are not republished by accident.
  const gpu_summary = input.gpu_summary.map((row, i) => {
    requireValue(nonempty(row?.gpu) && positive(row.vram_gb) && positive(row.cheapest_usd_hr) &&
      nonempty(row.cheapest_provider) && Number.isSafeInteger(row.providers_tracked) && row.providers_tracked > 0 &&
      typeof row.cheapest_provider_url === 'string' &&
      /^https:\/\/picksignals\.ai\/providers\/[a-z0-9]+(?:-[a-z0-9]+)*$/.test(row.cheapest_provider_url),
      'Invalid GPU summary at index ' + i);
    const { gpu, vram_gb, cheapest_usd_hr, cheapest_provider, cheapest_provider_url, providers_tracked } = row;
    return { gpu, vram_gb, cheapest_usd_hr, cheapest_provider, cheapest_provider_url, providers_tracked };
  });
  const provider_min_rows = input.provider_min_rows.map((row, i) => {
    const result = providerRow(row, 'provider_min_rows[' + i + ']');
    requireValue(result.date === snapshot_date, 'Provider row date differs from snapshot_date');
    return result;
  });
  const model_guides = input.model_guides.map((row, i) => {
    requireValue(typeof row?.slug === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(row.slug) &&
      nonempty(row.name) && positive(row.min_vram_gb) && nonempty(row.recommended_gpu) && positive(row.cheapest_usd_hr) &&
      row.guide_url === origin + '/run/' + row.slug, 'Invalid model guide at index ' + i);
    const { slug, name, min_vram_gb, recommended_gpu, cheapest_usd_hr, guide_url } = row;
    return { slug, name, min_vram_gb, recommended_gpu, cheapest_usd_hr, guide_url };
  });
  return { schema_version, source, license, snapshot_date, gpu_summary, provider_min_rows, model_guides };
}

export function formatCsvRow(fields) {
  return fields.map(value => {
    const text = String(value);
    return /[",\r\n]/.test(text) ? '"' + text.replaceAll('"', '""') + '"' : text;
  }).join(',');
}

// Parse whole records, including quoted fields with embedded line breaks.
function parseHistory(csv) {
  const records = [];
  let fields = [];
  let field = '';
  let state = 'plain';
  function finishField() {
    fields.push(field);
    field = '';
    state = 'plain';
  }
  for (let i = 0; i < csv.length; i++) {
    const ch = csv[i];
    if (state === 'quoted') {
      if (ch !== '"') field += ch;
      else if (csv[i + 1] === '"') { field += '"'; i++; }
      else state = 'closed';
    } else if (ch === ',') {
      finishField();
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && csv[i + 1] === '\n') i++;
      finishField();
      records.push(fields);
      fields = [];
    } else if (ch === '"' && state === 'plain' && field === '') {
      state = 'quoted';
    } else {
      requireValue(state === 'plain' && ch !== '"', 'Malformed quote in history CSV');
      field += ch;
    }
  }
  requireValue(state !== 'quoted', 'Unclosed quote in history CSV');
  if (fields.length || field || state === 'closed') {
    finishField();
    records.push(fields);
  }
  const header = records.shift();
  requireValue(header && header.length === columns.length && header.every((name, i) => name === columns[i]),
    'Unexpected history CSV header');
  return records.map((values, i) => {
    requireValue(values.length === columns.length, 'Wrong number of history CSV columns at record ' + (i + 2));
    const [date, gpu, provider, price] = values;
    return providerRow({ date, gpu, provider, min_usd_hr: Number(price) }, 'history record ' + (i + 2));
  });
}

const compare = (a, b) => a === b ? 0 : a < b ? -1 : 1;

export function mergeHistoryRows(existing, incoming) {
  const rows = new Map();
  for (const row of [...existing, ...incoming]) {
    rows.set(JSON.stringify([row.date, row.gpu, row.provider]), row);
  }
  return [...rows.values()].sort((a, b) =>
    compare(a.date, b.date) || compare(a.gpu, b.gpu) || compare(a.provider, b.provider));
}

function asCsv(rows) {
  const lines = [formatCsvRow(columns), ...rows.map(row => formatCsvRow(columns.map(name => row[name])))];
  return lines.join('\r\n') + '\r\n';
}

function markdown(text) {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replace(/[\r\n]+/g, ' ').replace(/[\\|*_\x60[\]]/g, '\\$&');
}

const prices = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 6 });
const usd = price => price < 0.000001 ? '$' + price : prices.format(price);

export function renderGpuTable(rows) {
  const lines = ['| GPU | VRAM | Lowest $/hr | Cheapest Provider | Live Offers |', '| --- | ---: | ---: | --- | --- |'];
  for (const row of rows) {
    const slug = row.gpu === 'A100 80GB' ? 'a100' : row.gpu.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const provider = `[${markdown(row.cheapest_provider)}](${row.cheapest_provider_url})`;
    lines.push(`| ${markdown(row.gpu)} | ${row.vram_gb} GB | ${usd(row.cheapest_usd_hr)} | ${provider} | [Live offers](${origin}/gpu/${slug}#rental-offers) |`);
  }
  return lines.join('\n');
}

export function renderModelTable(rows) {
  const lines = ['| Model | Min VRAM | Cheapest GPU | Est. $/hr | Guide |', '| --- | ---: | --- | ---: | --- |'];
  for (const row of rows) {
    lines.push(`| ${markdown(row.name)} | ${row.min_vram_gb} GB | ${markdown(row.recommended_gpu)} | ${usd(row.cheapest_usd_hr)} | [Guide](${row.guide_url}) |`);
  }
  return lines.join('\n');
}

export function updateReadmeMarkers(readme, summary) {
  const newline = readme.includes('\r\n') ? '\r\n' : '\n';
  const lines = readme.split(newline);
  function markerLine(marker, timestamp = false) {
    const matches = lines.flatMap((line, i) => (timestamp ? line.startsWith(marker) : line === marker) ? [i] : []);
    requireValue(matches.length === 1, 'Expected exactly one README marker ' + marker);
    return matches[0];
  }
  const stamp = '<!-- LAST_UPDATED -->';
  const stampIndex = markerLine(stamp, true);
  const tables = [
    { name: 'GPU_TABLE', table: renderGpuTable(summary.gpu_summary) },
    { name: 'MODEL_TABLE', table: renderModelTable(summary.model_guides) },
  ];
  if (lines.includes('<!-- START:PROVIDER_TABLE -->') || lines.includes('<!-- END:PROVIDER_TABLE -->')) {
    tables.push({ name: 'PROVIDER_TABLE', table: renderProviderTable(summary.provider_min_rows) });
  }
  const sections = tables.map(({ name, table }) => ({
    start: markerLine(`<!-- START:${name} -->`),
    end: markerLine(`<!-- END:${name} -->`),
    table,
  })).sort((a, b) => b.start - a.start);
  lines[stampIndex] = stamp + ' Latest UTC snapshot: ' + summary.snapshot_date;
  let boundary = lines.length;
  for (const { start, end, table } of sections) {
    requireValue(start < end && end < boundary && (stampIndex < start || stampIndex > end),
      'Overlapping or reversed README markers');
    lines.splice(start + 1, end - start - 1, ...table.split('\n'));
    boundary = start;
  }
  return lines.join(newline);
}

async function publish(directory, summary) {
  // A second local process must not read and replace history while this one is updating it.
  const stage = join(directory, '.dataset-update.tmp');
  await mkdir(stage);
  try {
    const paths = [historyFile, latestCsv, latestJson, 'README.md', trendChart];
    const original = new Map(await Promise.all(paths.map(async path => {
      try {
        return [path, await readFile(join(directory, path), 'utf8')];
      } catch (error) {
        if (path === trendChart && error.code === 'ENOENT') return [path, null];
        throw error;
      }
    })));
    const daily = mergeHistoryRows([], summary.provider_min_rows);
    const history = mergeHistoryRows(parseHistory(original.get(historyFile)), daily);
    const next = new Map([[historyFile, asCsv(history)], [trendChart, renderGpuTrends(history)]]);
    // A replay of an older edition may correct history without rolling back the latest files.
    if (history.at(-1).date === summary.snapshot_date) {
      next.set(latestCsv, asCsv(daily));
      next.set(latestJson, JSON.stringify(summary, null, 2) + '\n');
      next.set('README.md', updateReadmeMarkers(original.get('README.md'), summary));
    }
    const changed = [...next.keys()].filter(path => original.get(path) !== next.get(path));
    for (const path of changed) {
      await writeFile(join(stage, basename(path)), next.get(path));
      if (original.get(path) !== null) await writeFile(join(stage, basename(path) + '.prior'), original.get(path));
    }
    if (changed.includes(trendChart)) await mkdir(join(directory, 'charts'), { recursive: true });
    const installed = [];
    try {
      for (const path of changed) {
        await rename(join(stage, basename(path)), join(directory, path));
        installed.push(path);
      }
    } catch (error) {
      for (const path of installed.reverse()) {
        if (original.get(path) === null) await rm(join(directory, path));
        else await rename(join(stage, basename(path) + '.prior'), join(directory, path));
      }
      throw error;
    }
    return changed.length;
  } finally {
    await rm(stage, { recursive: true, force: true });
  }
}

export async function updateDataset({ directory = root, url = process.env.SUMMARY_URL || origin + '/api/open-daily-summary.json' } = {}) {
  const response = await fetch(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(15_000) });
  requireValue(response.status === 200, 'Daily summary endpoint returned HTTP ' + response.status);
  const summary = validatePayload(await response.json());
  const filesChanged = await publish(directory, summary);
  return { date: summary.snapshot_date, filesChanged };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    const { date, filesChanged } = await updateDataset();
    if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, 'snapshot_date=' + date + '\n');
    console.log(`UTC snapshot ${date} · ${filesChanged} files changed`);
  } catch (error) {
    console.error('Dataset update failed: ' + error.message);
    process.exitCode = 1;
  }
}
