export const origin = 'https://picksignals.ai';
export const columns = ['date', 'gpu', 'provider', 'min_usd_hr'];

// Match the site and pricing API at decimal ties (0.18125 → 0.1813).
const precision = { maximumFractionDigits: 4 };
const decimal = new Intl.NumberFormat('en-US', { ...precision, useGrouping: false });
export const roundPrice = value => Number(decimal.format(value));
export const priceLabel = new Intl.NumberFormat('en-US', { ...precision, style: 'currency', currency: 'USD' });

export function requireValue(condition, message) {
  if (!condition) throw new Error(message);
}

function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

const nonempty = value => typeof value === 'string' && value.trim().length > 0;
const positive = value => Number.isFinite(value) && value > 0;

// These are safety limits, not price estimates. Match the daily collector's per-card units.
const nominalVram = new Map(Object.entries({
  'rtx-3090': 24, 'rtx-4090': 24, 'rtx-5090': 32, l40s: 48, 'a100-80gb': 80,
  h100: 80, 'h100-nvl': 94, h200: 141, b200: 192,
}));
const floors = new Map(Object.entries({
  'rtx-4090': 0.10, 'rtx-5090': 0.15, l40s: 0.25, 'a100-80gb': 0.45,
  h100: 1, h200: 1.20, b200: 2, b300: 2,
}));

function gpuKey(gpu) {
  return gpu.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-')
    .replace(/^(?:nvidia-|geforce-|tesla-)+/, '').replace(/^a100-80-gb$/, 'a100-80gb');
}

function meetsFloor(gpu, price) {
  const key = gpuKey(gpu);
  const family = key.match(/^(h100|h200|b200|b300)/)?.[1] ?? key;
  return price >= (floors.get(family) ?? 0);
}

function checkMemory(gpu, memory) {
  const expected = nominalVram.get(gpuKey(gpu));
  requireValue(!expected || memory === expected, 'Unexpected nominal VRAM for ' + gpu);
}

export function rate(value) {
  const rounded = roundPrice(value);
  requireValue(positive(rounded), 'Price must remain positive at four decimal places');
  return rounded;
}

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
    checkMemory(gpu, vram_gb);
    requireValue(meetsFloor(gpu, cheapest_usd_hr), 'GPU price below floor for ' + gpu);
    const result = { gpu, vram_gb, cheapest_usd_hr: rate(cheapest_usd_hr), cheapest_provider, cheapest_provider_url, providers_tracked };
    if (Object.hasOwn(row, 'median_usd_hr')) {
      const median = row.median_usd_hr;
      requireValue(median === null || (positive(median) && median >= cheapest_usd_hr), 'Invalid median for ' + gpu);
      result.median_usd_hr = median === null ? null : rate(median);
    }
    return result;
  });
  const provider_min_rows = input.provider_min_rows.map((row, i) => {
    const result = providerRow(row, 'provider_min_rows[' + i + ']');
    requireValue(result.date === snapshot_date, 'Provider row date differs from snapshot_date');
    if (Object.hasOwn(row, 'vram_gb')) checkMemory(result.gpu, row.vram_gb);
    requireValue(meetsFloor(result.gpu, result.min_usd_hr), 'Provider price below floor for ' + result.gpu);
    result.min_usd_hr = rate(result.min_usd_hr);
    return result;
  });
  // Older cached editions can contain unsupported winners. Retain independent GPU price data.
  const model_guides = input.model_guides.map((row, i) => {
    requireValue(typeof row?.slug === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(row.slug) &&
      nonempty(row.name) && positive(row.min_vram_gb) && nonempty(row.recommended_gpu) && positive(row.cheapest_usd_hr) &&
      row.guide_url === origin + '/run/' + row.slug, 'Invalid model guide at index ' + i);
    const { slug, name, min_vram_gb, recommended_gpu, cheapest_usd_hr, guide_url } = row;
    // A whole instance must cost at least as much as one card. GPU counts stay private upstream.
    requireValue(!/^(?:cmp|p10[46]|gtx-?10\d\d)/.test(gpuKey(recommended_gpu)) &&
      meetsFloor(recommended_gpu, cheapest_usd_hr), 'Invalid recommendation for ' + slug);
    const result = { slug, name, min_vram_gb, recommended_gpu, cheapest_usd_hr: rate(cheapest_usd_hr), guide_url };
    if (['mode', 'price_unit', 'multi_gpu', 'spot', 'fees_extra'].some(field => Object.hasOwn(row, field))) {
      requireValue(['q4', 'fp8', 'bf16', 'min', 'recommended'].includes(row.mode) &&
        row.price_unit === 'USD/instance-hour' && typeof row.multi_gpu === 'boolean',
        'Invalid recommendation context for ' + slug);
      Object.assign(result, { mode: row.mode, price_unit: row.price_unit, multi_gpu: row.multi_gpu });
      for (const field of ['spot', 'fees_extra']) {
        if (!Object.hasOwn(row, field)) continue;
        requireValue(typeof row[field] === 'boolean', 'Invalid ' + field + ' for ' + slug);
        result[field] = row[field];
      }
    }
    return result;
  }).filter(row => !/^(?:v100|p100|t4(?:-|$)|rtx-?20\d\d|gb10(?:-|$))/.test(gpuKey(row.recommended_gpu)));
  const result = { schema_version, source, license, snapshot_date, gpu_summary, provider_min_rows, model_guides };
  if (Object.hasOwn(input, 'total_offers')) {
    const count = input.total_offers;
    requireValue(count === null || (Number.isSafeInteger(count) && count > 0), 'Invalid total_offers');
    result.total_offers = count;
  }
  return result;
}

// Parse whole records, including quoted fields with embedded line breaks.
export function parseHistory(csv) {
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
  const rows = records.map((values, i) => {
    requireValue(values.length === columns.length, 'Wrong number of history CSV columns at record ' + (i + 2));
    const [date, gpu, provider, price] = values;
    return providerRow({ date, gpu, provider, min_usd_hr: Number(price) }, 'history record ' + (i + 2));
  });
  // Legacy history has no VRAM or offer distribution. Only remove provably below-floor prices.
  return rows.filter(row => meetsFloor(row.gpu, row.min_usd_hr))
    .map(row => ({ ...row, min_usd_hr: rate(row.min_usd_hr) }));
}

export function gpuSlug(gpu) {
  const slug = gpu.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return /^a100-80-?gb$/.test(slug) ? 'a100' : slug;
}
