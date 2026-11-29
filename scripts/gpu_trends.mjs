const dayMs = 86_400_000;
const series = [
  { name: 'H100', color: '#2059a3', dash: 'none' },
  { name: 'A100 80GB', color: '#aa5119', dash: '8 4' },
  { name: 'RTX 4090', color: '#007563', dash: '2 4' },
];
const priceLabel = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 6 });

/** Use UTC calendar days, including gaps. Multiple providers on one day contribute one minimum per GPU. */
export function renderGpuTrends(history) {
  const lines = [
    '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="245" viewBox="0 0 800 245" role="img" aria-labelledby="title desc">',
    '<title id="title">Daily minimum GPU rental prices</title>',
    '<desc id="desc">H100, A100 80GB and RTX 4090 daily lows across reporting providers, in US dollars per GPU-hour. Only consecutive observed dates are connected.</desc>',
    '<rect x=".5" y=".5" width="799" height="244" rx="8" fill="#fff" stroke="#d8e1e9"/>',
    '<g font-family="system-ui, sans-serif" font-size="14" fill="#263d52">',
    '<text x="22" y="30" font-size="18" font-weight="600">Daily minimum · USD per GPU-hour</text>',
  ];
  let first = Infinity;
  let last = -Infinity;
  for (const row of history) {
    const day = Date.parse(row.date);
    first = Math.min(first, day);
    last = Math.max(last, day);
  }
  if (!history.length) {
    lines.push('<text x="400" y="142" text-anchor="middle">Awaiting the first daily prices</text>', '</g>', '</svg>');
    return lines.join('\n') + '\n';
  }
  const start = Math.max(first, last - 29 * dayMs);
  const length = (last - start) / dayMs + 1;
  const dates = Array.from({ length }, (_, i) => new Date(start + i * dayMs).toISOString().slice(0, 10));
  const minima = new Map(series.map(s => [s.name, Array(length).fill(null)]));
  for (const row of history) {
    const values = minima.get(row.gpu);
    const i = (Date.parse(row.date) - start) / dayMs;
    if (values && i >= 0) values[i] = Math.min(values[i] ?? Infinity, row.min_usd_hr);
  }

  const period = length === 1 ? dates[0] : `${dates[0]} – ${dates.at(-1)}`;
  lines.push(`<text x="22" y="51" font-size="13" fill="#54697a">${period} UTC</text>`);
  series.forEach(({ name, color, dash }, i) => {
    const x = 464 + 104 * i;
    const latest = minima.get(name).at(-1);
    lines.push(`<line x1="${x}" x2="${x + 18}" y1="25" y2="25" stroke="${color}" stroke-width="3" stroke-dasharray="${dash}"/>`,
      `<text x="${x + 23}" y="30" font-size="13">${name}</text>`,
      `<text x="${x + 23}" y="50" font-size="13" fill="${color}"><title>${dates.at(-1)} UTC</title>${latest === null ? '—' : priceLabel.format(latest)}</text>`);
  });
  const values = [...minima.values()].flat().filter(value => value !== null);
  if (!values.length) {
    lines.push('<text x="400" y="142" text-anchor="middle">No observations for these GPUs in this window</text>');
  } else {
    const bottom = 202, top = 68, left = 74, right = 766;
    const max = Math.max(...values);
    const magnitude = 10 ** Math.floor(Math.log10(max / 3));
    const step = [1, 2, 2.5, 5, 10].map(n => n * magnitude).find(n => Number.isFinite(n) && n > 0 && n >= max / 3) ?? max;
    const ticks = Math.ceil(max / step);
    const ceiling = Math.min(ticks * step, Number.MAX_VALUE);
    const x = i => length === 1 ? (left + right) / 2 : left + i * (right - left) / (length - 1);
    const y = price => bottom - (price / ceiling) * (bottom - top);
    for (let i = 0; i <= ticks; i++) {
      const pos = bottom - (i / ticks) * (bottom - top);
      lines.push(`<line x1="${left}" x2="${right}" y1="${pos}" y2="${pos}" stroke="#dee6ed"/>`,
        `<text x="64" y="${pos + 4}" text-anchor="end" font-size="12">${priceLabel.format((i / ticks) * ceiling)}</text>`);
    }
    const dateTicks = new Set([0, Math.round((length - 1) / 3), Math.round(2 * (length - 1) / 3), length - 1]);
    for (const i of dateTicks) lines.push(`<text x="${x(i).toFixed(1)}" y="227" text-anchor="middle" font-size="12">${dates[i].slice(5)}</text>`);
    for (const { name, color, dash } of series) {
      const points = minima.get(name);
      const path = [], dots = [];
      points.forEach((price, i) => {
        if (price === null) return;
        const px = x(i).toFixed(1), py = y(price).toFixed(1);
        path.push(`${i > 0 && points[i - 1] !== null ? 'L' : 'M'}${px} ${py}`);
        dots.push(`<circle cx="${px}" cy="${py}" r="3.5" fill="${color}"><title>${dates[i]} · ${name} · ${priceLabel.format(price)}/GPU-hour</title></circle>`);
      });
      if (path.length) lines.push(`<g data-gpu="${name}">`,
        `<path d="${path.join(' ')}" fill="none" stroke="${color}" stroke-width="2.5" stroke-dasharray="${dash}"/>`, ...dots, '</g>');
    }
  }
  return [...lines, '</g>', '</svg>', ''].join('\n');
}
