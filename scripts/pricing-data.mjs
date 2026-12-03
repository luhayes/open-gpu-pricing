export const origin = 'https://picksignals.ai';
export const columns = ['date', 'gpu', 'provider', 'min_usd_hr'];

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
  return records.map((values, i) => {
    requireValue(values.length === columns.length, 'Wrong number of history CSV columns at record ' + (i + 2));
    const [date, gpu, provider, price] = values;
    return providerRow({ date, gpu, provider, min_usd_hr: Number(price) }, 'history record ' + (i + 2));
  });
}

export function gpuSlug(gpu) {
  const slug = gpu.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return /^a100-80-?gb$/.test(slug) ? 'a100' : slug;
}
