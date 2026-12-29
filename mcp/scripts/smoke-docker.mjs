import assert from 'node:assert/strict';
import test from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import pkg from '../package.json' with { type: 'json' };

const image = process.argv[2] ?? 'picksignals-mcp:local';
const gpu = 'RTX 4090';

for (const offline of [false, true]) {
  test(offline ? 'Docker without network' : 'Docker with live sources', { timeout: 45_000 }, async t => {
    const client = new Client({ name: 'picksignals-docker-test', version: pkg.version });
    t.after(() => client.close());
    await client.connect(new StdioClientTransport({
      command: 'docker',
      args: ['run', '--rm', '-i', '--read-only', '--cap-drop=ALL', '--security-opt=no-new-privileges',
        ...(offline ? ['--network=none'] : []), image],
      env: Object.fromEntries(Object.entries(process.env).filter(([key]) => key.startsWith('DOCKER_'))),
    }));
    assert.equal(client.getServerVersion().name, 'picksignals');
    assert.equal(client.getServerVersion().version, pkg.version);
    const { tools } = await client.listTools();
    assert.deepEqual(tools.map(tool => tool.name).sort(),
      ['compare_gpu_providers', 'get_gpu_price_history', 'get_gpu_prices', 'get_live_gpu_prices']);
    assert.ok(tools.every(tool => tool.annotations?.readOnlyHint));

    async function call(name, args = {}) {
      const result = await client.callTool({ name, arguments: { gpu, ...args } });
      const data = result.structuredContent;
      assert.equal(result.isError, offline && name === 'get_live_gpu_prices', name + ': ' + data?.error);
      assert.equal(data.source, 'https://picksignals.ai');
      if (name !== 'get_live_gpu_prices') {
        const bridge = name === 'get_gpu_price_history' ? 'github_with_picksignals_daily' : 'picksignals_daily';
        if (offline) assert.equal(data.data_origin, 'bundled');
        else assert.ok(['github', bridge].includes(data.data_origin));
        assert.match(data.snapshot_date, /^\d{4}-\d{2}-\d{2}$/);
      }
      return data;
    }

    const prices = await call('get_gpu_prices');
    const comparison = await call('compare_gpu_providers');
    const history = await call('get_gpu_price_history', { days: 14 });
    const live = await call('get_live_gpu_prices');
    const daily = prices.prices.find(row => row.gpu === gpu);
    assert.ok(daily.min_usd_hr > 0);
    assert.equal(comparison.cheapest_usd_hr, daily.min_usd_hr);
    assert.equal(comparison.providers[0].delta_usd_hr, 0);
    assert.ok(history.series.length > 0 && history.series.length <= 14);
    assert.equal(history.period_min_usd_hr, Math.min(...history.series.map(row => row.min_usd_hr)));
    t.diagnostic(JSON.stringify({ daily, asOf: prices.snapshot_date, providers: comparison.providers.filter(p => p.min_usd_hr).length,
      days: history.series.length, low: history.period_min_usd_hr, live }));
    if (offline) {
      assert.match(live.error, /unavailable/);
      assert.equal(live.quotes, undefined);
    } else {
      assert.equal(live.data_origin, 'picksignals_live');
      assert.equal(live.availability, live.quotes.length ? 'in_stock_at_last_check' : 'no_confirmed_offers');
      assert.ok(live.quotes.every(quote => quote.usd_per_gpu_hr > 0 && quote.checked_at));
    }
  });
}
