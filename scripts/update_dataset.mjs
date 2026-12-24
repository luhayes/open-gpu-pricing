import { appendFile, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { renderGpuTrends } from './gpu_trends.mjs';
import { renderProviderTable } from './provider_reference.mjs';
import { columns, gpuSlug, origin, parseHistory, requireValue, validatePayload } from './pricing-data.mjs';

export { validatePayload };
const root = fileURLToPath(new URL('../', import.meta.url));
const historyFile = 'data/history/daily-min-history.csv';
const latestCsv = 'data/latest-daily-min.csv';
const latestJson = 'data/latest-daily-min.json';
const trendChart = 'charts/gpu-trends.svg';

export function formatCsvRow(fields) {
  return fields.map(value => {
    const text = String(value);
    return /[",\r\n]/.test(text) ? '"' + text.replaceAll('"', '""') + '"' : text;
  }).join(',');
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

const prices = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 4 });
const usd = price => prices.format(price);

export function renderGpuTable(rows) {
  const hasMedian = rows.some(row => row.median_usd_hr != null);
  const lines = [
    `| GPU | VRAM | Lowest $/hr |${hasMedian ? ' Median $/hr |' : ''} Cheapest Provider | Live Offers |`,
    `| --- | ---: | ---: |${hasMedian ? ' ---: |' : ''} --- | --- |`,
  ];
  for (const row of rows) {
    const slug = gpuSlug(row.gpu);
    const provider = `[${markdown(row.cheapest_provider)}](${row.cheapest_provider_url})`;
    const median = hasMedian ? ` ${row.median_usd_hr == null ? '—' : usd(row.median_usd_hr)} |` : '';
    lines.push(`| ${markdown(row.gpu)} | ${row.vram_gb} GB | ${usd(row.cheapest_usd_hr)} |${median} ${provider} | [Live offers](${origin}/gpu/${slug}#rental-offers) |`);
  }
  return lines.join('\n');
}

export function renderModelTable(rows) {
  const lines = ['| Model | Min VRAM | GPU configuration | Est. $/instance·hr | Guide |', '| --- | ---: | --- | ---: | --- |'];
  for (const row of rows) {
    const mode = row.mode ? ' · ' + row.mode.toUpperCase() : '';
    const conditions = [markdown(row.recommended_gpu), row.multi_gpu === undefined ? '' : row.multi_gpu ? 'multi-GPU' : 'single GPU',
      row.spot && 'Spot', row.fees_extra && 'fees extra'].filter(Boolean).join(' · ');
    lines.push(`| ${markdown(row.name)}${mode} | ${row.min_vram_gb} GB | ${conditions} | ${usd(row.cheapest_usd_hr)} | [Guide](${row.guide_url}) |`);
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
  const count = summary.total_offers == null ? '' :
    ' · ' + summary.total_offers.toLocaleString('en-US') + ' eligible offers in the latest sample';
  lines[stampIndex] = stamp + ' Latest UTC snapshot: ' + summary.snapshot_date + count;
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
