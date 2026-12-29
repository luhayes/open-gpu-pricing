import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';
import { formatCsvRow, mergeHistoryRows, renderGpuTable, renderModelTable, updateDataset, updateReadmeMarkers, validatePayload } from './update_dataset.mjs';
import { renderGpuTrends } from './gpu_trends.mjs';
import { renderProviderTable } from './provider_reference.mjs';

const run = promisify(execFile);
const header = 'date,gpu,provider,min_usd_hr\r\n';
const historyPath = 'data/history/daily-min-history.csv';
const latestCsv = 'data/latest-daily-min.csv';
const latestJson = 'data/latest-daily-min.json';
const chart = 'charts/gpu-trends.svg';
const readme = [
  '# Test directory', '<!-- LAST_UPDATED --> pending', '',
  '<!-- START:GPU_TABLE -->', 'old GPU table', '<!-- END:GPU_TABLE -->',
  'Keep this paragraph verbatim.', '<!-- START:MODEL_TABLE -->', 'old model table',
  '<!-- END:MODEL_TABLE -->', 'Keep the footer.', '',
].join('\n');

function sample(date = '2026-01-10', price = 1.25) {
  return {
    schema_version: '1.0', source: 'https://picksignals.ai', license: 'CC-BY-4.0', snapshot_date: date,
    gpu_summary: [{
      gpu: 'A100 80GB', vram_gb: 80, cheapest_usd_hr: price, cheapest_provider: 'Cloud, "A"',
      cheapest_provider_url: 'https://picksignals.ai/providers/cloud-a', providers_tracked: 1,
    }],
    provider_min_rows: [{ date, gpu: 'A100 80GB', provider: 'Cloud, "A"', min_usd_hr: price }],
    model_guides: [{
      slug: 'test-model', name: 'Test [dev] | A', min_vram_gb: 24, recommended_gpu: 'A100',
      cheapest_usd_hr: 2.5, guide_url: 'https://picksignals.ai/run/test-model',
    }],
  };
}

const dataUrl = payload => 'data:application/json,' + encodeURIComponent(JSON.stringify(payload));
const files = ['README.md', latestJson, latestCsv, historyPath];

async function workspace(t) {
  const dir = await mkdtemp(join(tmpdir(), 'open-gpu-pricing-test-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await mkdir(join(dir, 'data/history'), { recursive: true });
  await Promise.all([readme, 'null\n', header, header].map((body, i) => writeFile(join(dir, files[i]), body)));
  return dir;
}

const contents = dir => Promise.all([...files, chart].map(path => readFile(join(dir, path), 'utf8').catch(error => {
  if (path === chart && error.code === 'ENOENT') return null;
  throw error;
})));

test('CSV escapes commas, double quotes and embedded CR/LF', () => {
  assert.equal(formatCsvRow(['simple', 'Cloud, Inc.', 'a"b', 'a\r\nb', 0.125, '']), 'simple,"Cloud, Inc.","a""b","a\r\nb",0.125,');
});

test('decimal half prices match across JSON, CSV history, Markdown and SVG without replacing earlier lows', async t => {
  const directory = await workspace(t);
  const input = sample('2026-12-25', .18125);
  Object.assign(input.gpu_summary[0], { gpu: 'RTX 4090', vram_gb: 24, median_usd_hr: .18125 });
  input.provider_min_rows[0].gpu = 'RTX 4090';
  Object.assign(input.model_guides[0], { recommended_gpu: 'RTX 4090', cheapest_usd_hr: .18125 });
  await writeFile(join(directory, historyPath), header + '2026-12-24,RTX 4090,Clore.ai,0.175\r\n');
  await updateDataset({ directory, url: dataUrl(input) });
  const [markdown, json, csv, history, svg] = await contents(directory);
  const result = JSON.parse(json);
  assert.equal(result.gpu_summary[0].cheapest_usd_hr, .1813);
  assert.equal(result.gpu_summary[0].median_usd_hr, .1813);
  assert.equal(result.provider_min_rows[0].min_usd_hr, .1813);
  assert.equal(result.model_guides[0].cheapest_usd_hr, .1813);
  for (const file of [markdown, csv, history, svg]) assert.match(file, /0\.1813/);
  assert.match(history, /2026-12-24,RTX 4090,Clore\.ai,0\.175\r\n/);
  assert.equal((await updateDataset({ directory, url: dataUrl(input) })).filesChanged, 0);
});

test('history upserts composite keys and sorts by date, GPU and provider', () => {
  const row = (date, gpu, provider, min_usd_hr = 1) => ({ date, gpu, provider, min_usd_hr });
  const a = row('2026-01-10', 'A100', 'Z'), b = row('2026-01-10', 'H100', 'A');
  const c = row('2026-01-10', 'A100', 'A'), next = row('2026-01-11', 'A100', 'A');
  const correction = { ...a, min_usd_hr: 0.75 };
  const merged = mergeHistoryRows([b, a], [next, c, correction, correction]);
  assert.deepEqual(merged, [c, correction, b, next]);
  assert.deepEqual(mergeHistoryRows(merged, [next, c, correction]), merged);
  assert.equal(a.min_usd_hr, 1);
  assert.equal(mergeHistoryRows([], [row(a.date, 'A|B', 'C'), row(a.date, 'A', 'B|C')]).length, 2);
});

test('both Markdown tables use the snapshot rates and canonical provider, GPU and guide links', () => {
  const payload = sample();
  const gpu = renderGpuTable(payload.gpu_summary);
  assert.ok(gpu.includes('80 GB | $1.25'));
  assert.ok(gpu.includes('[Cloud, "A"](https://picksignals.ai/providers/cloud-a)'));
  assert.ok(gpu.includes('(https://picksignals.ai/gpu/a100#rental-offers)'));
  const model = renderModelTable(payload.model_guides);
  assert.ok(model.includes('Test \\[dev\\] \\| A | 24 GB | A100 | $2.50'));
  assert.ok(model.includes('[Guide](https://picksignals.ai/run/test-model)'));
});

test('guide context stays separate from per-GPU rates and older incompatible winners are omitted', () => {
  const payload = sample();
  const guide = payload.model_guides[0];
  Object.assign(guide, { mode: 'q4', price_unit: 'USD/instance-hour', multi_gpu: true,
    spot: true, fees_extra: true, num_gpus: 4, host_id: 'secret' });
  const validated = validatePayload(payload);
  assert.match(renderModelTable(validated.model_guides), /Q4 .*A100 · multi-GPU · Spot · fees extra/);
  assert.doesNotMatch(JSON.stringify(validated), /secret|num_gpus/);
  for (const [field, invalid] of [['mode', 'unknown'], ['price_unit', 'USD/GPU-hour'], ['multi_gpu', 1], ['spot', 'yes']]) {
    const row = { ...guide, [field]: invalid };
    assert.throws(() => validatePayload({ ...payload, model_guides: [row] }), /Invalid/);
  }
  const legacy = sample();
  for (const gpu of ['V100PCIE32GB', 'RTX 2060 SUPER', 'T4', 'GB10']) {
    legacy.model_guides[0].recommended_gpu = gpu;
    assert.deepEqual(validatePayload(legacy).model_guides, []);
    assert.deepEqual(validatePayload(legacy).provider_min_rows, validated.provider_min_rows);
  }
});

test('README replacement preserves surrounding Markdown and CRLF and is byte-idempotent', () => {
  const payload = sample();
  const expected = readme.replace('old GPU table', renderGpuTable(payload.gpu_summary))
    .replace('old model table', renderModelTable(payload.model_guides))
    .replace('<!-- LAST_UPDATED --> pending', '<!-- LAST_UPDATED --> Latest UTC snapshot: 2026-01-10');
  assert.equal(updateReadmeMarkers(readme, payload), expected);
  const crlf = expected.replaceAll('\n', '\r\n');
  assert.equal(updateReadmeMarkers(crlf, payload), crlf);
});

test('README rejects missing, duplicate, reversed and nested markers', () => {
  for (const marker of readme.match(/<!-- .*? -->/g)) {
    assert.throws(() => updateReadmeMarkers(readme.replace(marker, ''), sample()), /marker/i);
  }
  assert.throws(() => updateReadmeMarkers(readme + '<!-- START:MODEL_TABLE -->', sample()), /marker/i);
  const reverse = readme.replace('<!-- START:GPU_TABLE -->', 'END').replace('<!-- END:GPU_TABLE -->', '<!-- START:GPU_TABLE -->').replace('END', '<!-- END:GPU_TABLE -->');
  assert.throws(() => updateReadmeMarkers(reverse, sample()), /marker/i);
  const nested = readme.replace('<!-- END:GPU_TABLE -->', '').replace('Keep the footer.', '<!-- END:GPU_TABLE -->');
  assert.throws(() => updateReadmeMarkers(nested, sample()), /marker/i);
});

test('the provider reference lists nine platforms and only GPUs quoted by each in this edition', () => {
  const rows = [{ provider: 'Novita', gpu: 'H100' }, { provider: 'Novita', gpu: 'RTX 4090' },
    { provider: 'Clore.ai', gpu: 'RTX 5090' }];
  const table = renderProviderTable(rows);
  const platforms = table.split('\n').slice(2);
  assert.equal(platforms.length, 9);
  assert.ok(platforms.every(line => line.includes('https://picksignals.ai/providers/') && line.includes('/compare/')));
  assert.match(platforms.find(line => line.includes('[Novita AI]')), / \| H100 \| /);
  assert.match(platforms.find(line => line.includes('[Clore.ai]')), / \| RTX 5090 \| /);
  assert.match(platforms.find(line => line.includes('[Verda]')), / \| — \| /);
  const template = readme + '<!-- START:PROVIDER_TABLE -->\nstale table\n<!-- END:PROVIDER_TABLE -->\n';
  const edition = { ...sample(), provider_min_rows: rows };
  const updated = updateReadmeMarkers(template, edition);
  assert.ok(updated.includes(table));
  assert.ok(!updated.includes('stale table'));
  assert.equal(updateReadmeMarkers(updated, edition), updated);
  assert.throws(() => updateReadmeMarkers(template.replace('<!-- END:PROVIDER_TABLE -->', ''), edition), /marker/);
});

test('chart uses per-day minima in the last 30 UTC calendar dates and breaks lines across missing data', () => {
  const row = (date, gpu, min_usd_hr) => ({ date, gpu, min_usd_hr });
  const history = [
    row('2026-01-02', 'H100', 50), row('2026-01-03', 'H100', 2.5), row('2026-01-03', 'H100', 1.5),
    row('2026-01-04', 'H100', 2), row('2026-01-06', 'H100', 1.75), row('2026-02-01', 'RTX 4090', 0.35),
    row('2026-02-01', 'A100 80GB', 0.75), row('2026-02-01', 'A100 40GB', 0.25),
  ];
  const svg = renderGpuTrends(history);
  const h100 = svg.match(/<g data-gpu="H100">([\s\S]*?)<\/g>/)[1];
  assert.equal((h100.match(/<circle /g) ?? []).length, 3);
  assert.equal(h100.match(/<path d="([^"]+)"/)[1].replace(/[^ML]/g, ''), 'MLM');
  assert.match(h100, /2026-01-03 · H100 · \$1\.50\/GPU-hour/);
  assert.doesNotMatch(svg, /2026-01-02|\$2\.50\/GPU-hour|A100 40GB|NaN|Infinity/);
  assert.ok(svg.includes('2026-01-03 – 2026-02-01 UTC'));
  assert.equal(renderGpuTrends(history.toReversed()), svg);
});

test('chart renders empty, untracked and single-day history without inventing a trend', () => {
  assert.match(renderGpuTrends([]), /Awaiting the first daily prices/);
  const only = { date: '2026-01-01', gpu: 'H100', min_usd_hr: 1 };
  assert.match(renderGpuTrends([{ ...only, gpu: 'B200' }]), /No observations/);
  const single = renderGpuTrends([only]);
  assert.equal((single.match(/<circle /g) ?? []).length, 1);
  assert.match(single, /<path d="M[\d. ]+"/);
  assert.doesNotMatch(single, /NaN|Infinity/);
  for (const price of [Number.MIN_VALUE, Number.MAX_VALUE]) {
    assert.doesNotMatch(renderGpuTrends([{ ...only, min_usd_hr: price }]), /NaN|Infinity/);
  }
});

test('validator rejects malformed dates, empty required arrays, invalid prices and unexpected URLs', () => {
  assert.throws(() => validatePayload(null), /snapshot_date/);
  for (const [key, value] of [['snapshot_date', '2026-02-30'], ['snapshot_date', '2026-2-3'],
    ['gpu_summary', []], ['provider_min_rows', []], ['model_guides', null], ['schema_version', '2.0']]) {
    assert.throws(() => validatePayload({ ...sample(), [key]: value }));
  }
  for (const price of [0, -1, '1', NaN, Infinity]) assert.throws(() => validatePayload(sample('2026-01-10', price)));
  const bad = sample();
  bad.provider_min_rows[0].date = '2026-01-11';
  assert.throws(() => validatePayload(bad), /row date/);
  for (const url of ['https://other.test/providers/cloud-a', 'https://picksignals.ai/go/vast', 'https://picksignals.ai/providers/a?ref=1']) {
    const input = sample();
    input.gpu_summary[0].cheapest_provider_url = url;
    assert.throws(() => validatePayload(input), /GPU summary/);
  }
  const guide = sample();
  guide.model_guides[0].guide_url = 'https://picksignals.ai/run/wrong-model';
  assert.throws(() => validatePayload(guide), /model guide/);
});

test('validator publishes only the public schema and allows an empty model table', () => {
  const input = sample();
  input.gpu_summary[0].extra = 'internal';
  input.provider_min_rows[0].raw_id = 12345;
  input.model_guides[0].extra_url = 'https://other.test/';
  assert.deepEqual(validatePayload({ ...input, extra_rows: [{}] }), sample());
  assert.deepEqual(validatePayload({ ...sample(), model_guides: [] }).model_guides, []);
});

test('a valid update publishes all five files and regenerates the chart on a historical correction', async t => {
  const directory = await workspace(t);
  function update(day, price) {
    const snapshot = sample(day, price);
    snapshot.provider_min_rows[0].provider = 'Cloud,\r\n"A"';
    snapshot.gpu_summary[0].cheapest_provider = snapshot.provider_min_rows[0].provider;
    return updateDataset({ directory, url: dataUrl(snapshot) });
  }
  assert.equal((await update('2026-01-10', 1.25)).filesChanged, 5);
  const first = await contents(directory);
  assert.ok(first[0].includes('2026-01-10'));
  assert.ok(first[1].startsWith('{\n  "schema_version"'));
  assert.equal(JSON.parse(first[1]).snapshot_date, '2026-01-10');
  assert.equal(first[2], header + '2026-01-10,A100 80GB,"Cloud,\r\n""A""",1.25\r\n');
  assert.equal(first[2], first[3]);
  assert.equal((await update('2026-01-10', 1.25)).filesChanged, 0);
  assert.deepEqual(await contents(directory), first);
  await update('2026-01-11', 2);
  await update('2026-01-11', 1.5);
  const latest = await contents(directory);
  assert.equal(JSON.parse(latest[1]).gpu_summary[0].cheapest_usd_hr, 1.5);
  assert.equal(latest[3], first[3] + latest[2].slice(header.length));
  assert.equal((await update('2026-01-10', 1)).filesChanged, 2);
  const corrected = await contents(directory);
  assert.deepEqual(corrected.slice(0, 3), latest.slice(0, 3));
  assert.equal(corrected[3], latest[3].replace('1.25\r\n', '1\r\n'));
  assert.ok(corrected[4].includes('2026-01-10 · A100 80GB · $1.00/GPU-hour'));
  assert.ok(!corrected[4].includes('$1.25/GPU-hour'));
});

test('HTTP errors, invalid JSON and invalid summaries preserve every existing file', async t => {
  const directory = await workspace(t);
  await updateDataset({ directory, url: dataUrl(sample()) });
  const before = await contents(directory);
  let response;
  const fetchMock = t.mock.method(globalThis, 'fetch', () => response);
  for (const [body, status, error] of [['unavailable', 503, /HTTP 503/], ['{}', 206, /HTTP 206/],
    ['bad JSON', 200, /JSON/], ['{}', 200, /snapshot_date/]]) {
    response = new Response(body, { status });
    await assert.rejects(updateDataset({ directory, url: 'https://example.test/summary' }), error);
    assert.deepEqual(await contents(directory), before);
  }
  assert.ok(fetchMock.mock.calls.every(call => call.arguments[1].signal instanceof AbortSignal));
});

const dailyOptions = {
  url: 'https://example.test/summary', daily: true, now: new Date('2026-01-11T00:37:00Z'),
};

test('scheduled updates require yesterday in UTC, even if a stale HTTP 200 would change the files', async t => {
  const directory = await workspace(t);
  await updateDataset({ directory, url: dataUrl(sample('2026-01-09')) });
  const before = await contents(directory);
  for (const date of ['2026-01-08', '2026-01-09', '2026-01-11', '2026-01-12']) {
    await assert.rejects(updateDataset({ ...dailyOptions, directory, url: dataUrl(sample(date, 4)) }),
      /Expected closed UTC edition 2026-01-10/);
    assert.deepEqual(await contents(directory), before);
  }
});

test('a delayed run recovers only missing closed days and the next scheduled run makes no changes', async t => {
  const directory = await workspace(t);
  for (const date of ['2026-01-06', '2026-01-08']) await updateDataset({ directory, url: dataUrl(sample(date)) });
  const requested = [];
  t.mock.method(globalThis, 'fetch', async url => {
    const date = new URL(url).searchParams.get('date');
    requested.push(date);
    return Response.json(sample(date ?? '2026-01-10', date ? 2 : 3));
  });
  const result = await updateDataset({ ...dailyOptions, directory });
  assert.deepEqual(result.recovered, ['2026-01-07', '2026-01-09']);
  assert.deepEqual(result.missing, []);
  const published = await contents(directory);
  assert.equal(JSON.parse(published[1]).snapshot_date, '2026-01-10');
  assert.equal(published[2], header + '2026-01-10,A100 80GB,"Cloud, ""A""",3\r\n');
  assert.deepEqual(published[3].match(/2026-01-\d{2}/g),
    ['2026-01-06', '2026-01-07', '2026-01-08', '2026-01-09', '2026-01-10']);
  assert.match(published[4], /2026-01-09 · A100 80GB/);
  assert.equal((await updateDataset({ ...dailyOptions, directory })).filesChanged, 0);
  assert.deepEqual(await contents(directory), published);
  assert.deepEqual(requested, [null, '2026-01-07', '2026-01-09', null]);
});

test('unavailable, mislabeled and invalid archives stay gaps while a valid latest edition advances', async t => {
  const directory = await workspace(t);
  await updateDataset({ directory, url: dataUrl(sample('2026-01-01')) });
  let repaired = false;
  const requests = [];
  t.mock.method(globalThis, 'fetch', async url => {
    const date = new URL(url).searchParams.get('date');
    requests.push(date);
    if (!repaired) {
      if (date === '2026-01-04') return new Response(null, { status: 404 });
      if (date === '2026-01-05') return Response.json(sample('2026-01-10'));
      if (date === '2026-01-06') return Response.json(sample(date, .01));
    }
    return Response.json(sample(date ?? '2026-01-10'));
  });
  const first = await updateDataset({ ...dailyOptions, directory });
  assert.deepEqual(first.missing, ['2026-01-04', '2026-01-05', '2026-01-06']);
  assert.deepEqual(first.recovered, ['2026-01-07', '2026-01-08', '2026-01-09']);
  assert.equal(requests.length, 7);
  const before = await contents(directory);
  assert.doesNotMatch(before[3], /2026-01-0[2-6]/);
  assert.ok(before[0].includes('2026-01-10'));
  repaired = true;
  const retry = await updateDataset({ ...dailyOptions, directory });
  assert.deepEqual(retry.recovered, first.missing);
  assert.deepEqual(retry.missing, []);
  assert.deepEqual((await contents(directory)).slice(0, 3), before.slice(0, 3));
});

test('short transient failures retry with backoff but long provider backoffs wait for a later run', async t => {
  const directory = await workspace(t);
  const waits = [];
  const options = { ...dailyOptions, directory, wait: async ms => waits.push(ms) };
  const replies = [() => { throw new TypeError('offline'); },
    () => new Response(null, { status: 429, headers: { 'Retry-After': '7' } }),
    () => Response.json(sample()),
    () => new Response(null, { status: 503, headers: { 'Retry-After': '900' } })];
  t.mock.method(globalThis, 'fetch', async () => replies.shift()());
  assert.equal((await updateDataset(options)).date, '2026-01-10');
  const before = await contents(directory);
  await assert.rejects(updateDataset(options), /HTTP 503/);
  assert.deepEqual(waits, [2000, 7000]);
  assert.deepEqual(await contents(directory), before);
});

test('damaged README or history fails the update before any file is replaced', async t => {
  for (const [path, value] of [['README.md', readme.replace('<!-- END:MODEL_TABLE -->', '')],
    [historyPath, header + '2026-01-10,"unterminated']]) {
    const directory = await workspace(t);
    await writeFile(join(directory, path), value);
    const before = await contents(directory);
    await assert.rejects(updateDataset({ directory, url: dataUrl(sample()) }), /marker|quote/i);
    assert.deepEqual(await contents(directory), before);
  }
});

test('CLI accepts SUMMARY_URL, emits the UTC edition for Actions and exits 1 on validation failure', async t => {
  const directory = await workspace(t);
  await mkdir(join(directory, 'scripts'));
  for (const file of ['update_dataset.mjs', 'gpu_trends.mjs', 'provider_reference.mjs', 'pricing-data.mjs']) {
    await copyFile(new URL('./' + file, import.meta.url), join(directory, 'scripts', file));
  }
  const output = join(directory, 'actions-output');
  const invoke = payload => run(process.execPath, ['scripts/update_dataset.mjs'], {
    cwd: directory, env: { ...process.env, SUMMARY_URL: dataUrl(payload), GITHUB_OUTPUT: output },
  });
  await invoke(sample());
  const before = await contents(directory);
  await assert.rejects(invoke({}), error => error.code === 1 && error.stderr.includes('Invalid snapshot_date'));
  assert.deepEqual(await contents(directory), before);
  assert.equal(await readFile(output, 'utf8'), 'snapshot_date=2026-01-10\n');
});

test('impossible metadata or a below-floor rate aborts publication before changing any files', async t => {
  const directory = await workspace(t);
  await updateDataset({ directory, url: dataUrl(sample()) });
  const before = await contents(directory);
  for (const [vram_gb, price, providerPrice] of [
    [80, .026042, .026042], [80, .35, .35], [24, .026042, .026042], [24, .35, .099999],
  ]) {
    const input = sample('2026-01-11');
    Object.assign(input.gpu_summary[0], { gpu: 'RTX 4090', vram_gb, cheapest_usd_hr: price });
    Object.assign(input.provider_min_rows[0], { gpu: 'RTX 4090', min_usd_hr: providerPrice });
    await assert.rejects(updateDataset({ directory, url: dataUrl(input) }), /VRAM|below floor/);
    assert.deepEqual(await contents(directory), before);
  }
  for (const [gpu, vram_gb] of [['L40S', 45], ['H100', 94], ['RTX 5090', 24], ['A100 80GB', 40]]) {
    const input = sample();
    Object.assign(input.gpu_summary[0], { gpu, vram_gb });
    assert.throws(() => validatePayload(input), /VRAM/);
  }
});

test('history removes only sub-floor observations before rounding and keeps all four columns', async t => {
  const directory = await workspace(t);
  const day = '2026-01-09';
  const records = [['RTX 4090', .10], ['RTX 5090', .15], ['A100 80GB', .45], ['L40S', .25],
    ['H100', 1], ['H200', 1.2], ['B200', 2], ['B300 SXM6', 2]];
  const old = records.flatMap(([gpu, floor]) => [
    [day, gpu, 'Below', floor - .000001], [day, gpu, 'Valid', floor],
  ]);
  old.push([day, 'RTX 4090', 'Clore.ai', .026042], [day, 'RTX 3090', 'Lium', '0.13999999999999999']);
  await writeFile(join(directory, historyPath), header + old.map(formatCsvRow).join('\r\n') + '\r\n');
  const url = dataUrl(sample());
  await updateDataset({ directory, url });
  const [, , , history, svg] = await contents(directory);
  assert.ok(history.startsWith(header));
  assert.equal(history.trimEnd().split('\r\n').length, records.length + 3);
  assert.ok(history.includes(day + ',RTX 3090,Lium,0.14\r\n'));
  for (const [gpu, floor] of records) assert.ok(history.includes([day, gpu, 'Valid', floor].join(',') + '\r\n'));
  assert.doesNotMatch(history, /Below|Clore.ai|13999999/);
  assert.doesNotMatch(svg, /0\.026/);
  assert.equal((await updateDataset({ directory, url })).filesChanged, 0);
});

test('an extended edition renders optional medians and counts while preserving the original schema', () => {
  const input = sample();
  assert.doesNotMatch(renderGpuTable(input.gpu_summary), /Median/);
  input.gpu_summary[0].median_usd_hr = 1.432187;
  input.total_offers = 4123;
  input.model_guides[0].cheapest_usd_hr = 2.123456;
  const result = validatePayload(input);
  assert.equal(result.gpu_summary[0].median_usd_hr, 1.4322);
  assert.equal(result.model_guides[0].cheapest_usd_hr, 2.1235);
  const text = updateReadmeMarkers(readme, result);
  assert.ok(text.includes('Lowest $/hr | Median $/hr |'));
  assert.ok(text.includes('$1.25 | $1.4322 |'));
  assert.ok(text.includes('4,123 eligible offers'));
  assert.equal(updateReadmeMarkers(text, result), text);
  assert.throws(() => validatePayload({ ...input, total_offers: -1 }), /total_offers/);
  input.gpu_summary[0].median_usd_hr = .50;
  assert.throws(() => validatePayload(input), /median/);
  input.gpu_summary[0].median_usd_hr = null;
  assert.doesNotMatch(renderGpuTable(validatePayload(input).gpu_summary), /Median/);
});

test('rejects mining, GTX 10-series and below-floor B300 recommendations', () => {
  for (const gpu of ['CMP 170HX', 'P104100', 'P106-100', 'GTX 1060 6GB', 'GeForce GTX 1070', 'B300 SXM6']) {
    const input = sample();
    Object.assign(input.model_guides[0], { recommended_gpu: gpu, cheapest_usd_hr: .291667 });
    assert.throws(() => validatePayload(input), /recommendation/);
  }
});
