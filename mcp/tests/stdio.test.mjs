import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import pkg from '../package.json' with { type: 'json' };
import registry from '../server.json' with { type: 'json' };
import glama from '../../glama.json' with { type: 'json' };

test('Glama identifies the GitHub maintainer and the build ships both license notices', async () => {
  assert.equal(glama.$schema, 'https://glama.ai/mcp/schemas/server.json');
  assert.deepEqual(glama.maintainers, [new URL(registry.repository.url).pathname.split('/')[1]]);
  assert.equal(pkg.license, '(MIT AND CC-BY-4.0)');
  for (const [path, notice] of [['LICENSE', 'MIT License'], ['data/LICENSE', 'CC BY 4.0']]) {
    const source = await readFile(new URL('../../' + path, import.meta.url), 'utf8');
    assert.ok(source.includes(notice));
    assert.equal(await readFile(new URL('../dist/' + path, import.meta.url), 'utf8'), source);
  }
});

test('the registry identifies the exact public npm release and requires only stdio', () => {
  assert.equal(pkg.mcpName, 'io.github.luhayes/picksignals-mcp');
  assert.equal(registry.name, pkg.mcpName);
  assert.equal(registry.version, pkg.version);
  assert.match(registry.version, /^\d+\.\d+\.\d+$/);
  assert.ok(registry.description.length > 0 && registry.description.length <= 100);
  assert.equal(registry.repository.subfolder, pkg.repository.directory);
  assert.equal(registry.packages.length, 1);
  const [entry] = registry.packages;
  assert.equal(entry.registryType, 'npm');
  assert.equal(entry.identifier, pkg.name);
  assert.equal(entry.version, pkg.version);
  assert.equal(entry.transport.type, 'stdio');
  assert.deepEqual(entry.environmentVariables ?? [], []);
});

test('a real stdio client discovers four tools and keeps daily data separate when offline', { timeout: 10_000 }, async t => {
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
  assert.equal(client.getServerVersion().version, registry.version);
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map(t => t.name).sort(), ['compare_gpu_providers', 'get_gpu_price_history', 'get_gpu_prices', 'get_live_gpu_prices']);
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

  const live = await call('get_live_gpu_prices', { gpu: 'H100' }, true);
  assert.equal(live.error_code, 'network_error');
  assert.match(live.error, /unavailable/);
  assert.doesNotMatch(live.error, /offline test/);
  assert.equal(live.quotes, undefined);
  assert.equal(live.http_status, undefined);
  assert.match((await call('get_live_gpu_prices', { gpu: 'H100', gpu_count: 3 }, true)).error, /gpu_count/);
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

test('real stdio live call returns all providers for only the checked multi-GPU spot configuration', async t => {
  const entry = fileURLToPath(new URL('../dist/index.js', import.meta.url));
  const online = `globalThis.fetch = async (url, options) => {
    if (url.includes('gpu=h100&')) return new Response('private details', {status: 503, headers: {'Retry-After': '35'}});
    if (url !== "https://picksignals.ai/api/live-gpu-prices?gpu=rtx-4090&gpu_count=4&rental_type=spot" ||
        options.headers["X-PickSignals-Providers"] !== "all" ||
        options.headers["X-PickSignals-Client"] !== "picksignals-mcp") throw new Error();
    const stamp = new Date().toISOString();
    return Response.json({ gpu: "rtx-4090", gpu_count: 4, vram_gb: 24, pricing_source: "live_api",
      rental_type: "spot", availability: "in_stock_at_last_check", as_of: stamp,
      expires_at: new Date(Date.now() + 60000).toISOString(),
      quotes: ["Spheron", "Lium", "Vast.ai", "RunPod"].map((provider, i) => ({
        provider, variant: "rtx-4090", checked_at: stamp, fees_extra: false,
        usd_per_gpu_hr: 0.5 + i / 4, instance_usd_hr: 2 + i })) });
  };`;
  const client = new Client({ name: 'stdio-test', version: '1.0.0' });
  t.after(() => client.close());
  await client.connect(new StdioClientTransport({
    command: process.execPath, args: ['--import', 'data:text/javascript,' + encodeURIComponent(online), entry],
    cwd: tmpdir(), stderr: 'pipe',
  }));
  const result = await client.callTool({ name: 'get_live_gpu_prices',
    arguments: { gpu: 'RTX 4090', gpu_count: 4, rental_type: 'spot' } });
  assert.equal(result.isError, false);
  assert.deepEqual(JSON.parse(result.content[0].text), result.structuredContent);
  assert.deepEqual(result.structuredContent.quotes.map(q => q.provider), ['Spheron', 'Lium', 'Vast.ai', 'RunPod']);
  assert.equal(result.structuredContent.quotes[0].instance_usd_hr, 2);
  assert.equal(result.structuredContent.live_url, 'https://picksignals.ai/gpu/rtx-4090?utm_source=mcp');
  assert.equal(result.structuredContent.source, 'https://picksignals.ai');

  const failed = await client.callTool({ name: 'get_live_gpu_prices', arguments: { gpu: 'H100' } });
  assert.equal(failed.isError, true);
  assert.deepEqual(failed.structuredContent, JSON.parse(failed.content[0].text));
  assert.equal(failed.structuredContent.error_code, 'http_error');
  assert.equal(failed.structuredContent.http_status, 503);
  assert.equal(failed.structuredContent.retry_after_seconds, 35);
  assert.equal(failed.structuredContent.quotes, undefined);
  assert.doesNotMatch(failed.content[0].text, /private details/);
});
