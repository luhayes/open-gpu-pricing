import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

test('a real stdio client discovers and calls all three tools using only the bundled dataset', { timeout: 10_000 }, async t => {
  const entry = fileURLToPath(new URL('../dist/index.js', import.meta.url));
  const snapshot = JSON.parse(await readFile(new URL('../dist/data/latest-daily-min.json', import.meta.url), 'utf8'));
  const offline = 'globalThis.fetch = async () => { throw new Error("offline test"); };';
  const transport = new StdioClientTransport({
    command: process.execPath, args: ['--import', 'data:text/javascript,' + encodeURIComponent(offline), entry],
    cwd: tmpdir(), stderr: 'pipe',
  });
  const client = new Client({ name: 'picksignals-test', version: '1.0.0' });
  t.after(() => client.close());
  await client.connect(transport);
  assert.equal(client.getServerVersion().name, 'picksignals');
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map(t => t.name).sort(), ['compare_gpu_providers', 'get_gpu_price_history', 'get_gpu_prices']);
  for (const tool of tools) {
    assert.equal(tool.annotations.readOnlyHint, true);
    assert.equal(tool.inputSchema.additionalProperties, false);
  }

  async function call(name, args, isError = false) {
    const result = await client.callTool({ name, arguments: args });
    assert.equal(result.isError, isError);
    assert.deepEqual(JSON.parse(result.content[0].text), result.structuredContent);
    const output = result.structuredContent;
    assert.equal(output.source, 'https://picksignals.ai');
    if (!isError) {
      assert.equal(output.data_origin, 'bundled');
      assert.equal(output.unit, 'USD per GPU-hour');
      assert.match(output.snapshot_date, /^\d{4}-\d{2}-\d{2}$/);
    }
    return output;
  }

  const prices = await call('get_gpu_prices', { limit: 1 });
  const cheapest = prices.prices[0];
  assert.equal(prices.snapshot_date, snapshot.snapshot_date);
  assert.equal(cheapest.min_usd_hr, Math.min(...snapshot.gpu_summary.map(g => g.cheapest_usd_hr)));
  const comparison = await call('compare_gpu_providers', { gpu: cheapest.gpu, providers: [cheapest.provider] });
  assert.equal(comparison.providers[0].delta_usd_hr, 0);
  assert.equal(comparison.live_url, cheapest.live_url);
  const history = await call('get_gpu_price_history', { gpu: cheapest.live_url.split('/').at(-1), days: 1 });
  assert.equal(history.latest_usd_hr, cheapest.min_usd_hr);
  assert.equal(history.live_url, cheapest.live_url);
  assert.equal(history.change_pct, null);
  assert.match((await call('get_gpu_prices', { limit: 1, extra: true }, true)).error, /extra/);
  assert.match((await call('get_gpu_price_history', { gpu: 'H100', days: 91 }, true)).error, /days/);
});
