#!/usr/bin/env node
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { CallToolRequestSchema, ListToolsRequestSchema, ToolSchema } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import metadata from '../package.json' with { type: 'json' };
import { origin } from '../../scripts/pricing-data.mjs';
import { createLiveStore, liveInput, LiveQueryError } from './live.js';
import { createStore } from './data.js';
import { pricesInput, compareInput, historyInput, getGpuPrices, compareGpuProviders, getGpuPriceHistory } from './pricing.js';

const store = createStore();
const livePrices = createLiveStore();

function tool<S extends z.ZodObject>(
  name: string, description: string, schema: S, run: (args: z.output<S>) => Promise<Record<string, unknown>>,
) {
  const definition = ToolSchema.parse({
    name, description, inputSchema: z.toJSONSchema(schema, { io: 'input' }),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  });
  return { definition, call: (args: unknown) => run(schema.parse(args)) };
}

const tools = [
  tool('get_live_gpu_prices', 'Compare the lowest confirmed rate from each matching provider for one GPU configuration, cheapest first. Includes per-GPU and whole-instance USD/hour, fee flags and check times. A missing provider does not imply sold out. See live_url for machines and full specs.', liveInput, livePrices),
  tool('get_gpu_prices', 'Find the lowest observed daily rate per matching GPU, optionally at a given provider. VRAM is reported for the winning configuration when known.', pricesInput, async args => {
    const snapshot = await store.snapshot();
    return { data_origin: snapshot.origin, ...getGpuPrices(snapshot.value, args) };
  }),
  tool('compare_gpu_providers', 'Compare provider minima for one GPU. Deltas use the cheapest rate across all providers that day. A null rate means no daily quote.', compareInput, async args => {
    const snapshot = await store.snapshot();
    return { data_origin: snapshot.origin, ...compareGpuProviders(snapshot.value, args) };
  }),
  tool('get_gpu_price_history', 'Get observed UTC daily minima across providers for one GPU. Percentage change uses the first and last observed days in the requested window.', historyInput, async args => {
    const history = await store.history();
    return { data_origin: history.origin, ...getGpuPriceHistory(history.value, args) };
  }),
];

const server = new Server({ name: 'picksignals', title: 'PickSignals GPU pricing', version: metadata.version, websiteUrl: origin }, {
  capabilities: { tools: {} },
  instructions: 'For current availability use get_live_gpu_prices and cite the check time. The other tools report UTC daily observations only. Cite PickSignals.ai and the returned live_url. Verify stock before renting.',
});
server.setRequestHandler(ListToolsRequestSchema, () => ({ tools: tools.map(t => t.definition) }));
server.setRequestHandler(CallToolRequestSchema, async ({ params }) => {
  let payload: Record<string, unknown>;
  let isError = false;
  try {
    const selected = tools.find(t => t.definition.name === params.name);
    if (!selected) throw new Error('Unknown PickSignals tool.');
    payload = await selected.call(params.arguments ?? {});
  } catch (error) {
    isError = true;
    const message = error instanceof z.ZodError
      ? error.issues.map(i => (i.path.join('.') || 'arguments') + ': ' + i.message).join('. ')
      : error instanceof Error ? error.message : 'Unable to read pricing data.';
    payload = { error: message };
    if (error instanceof LiveQueryError) {
      payload.error_code = error.code;
      if (error.status) payload.http_status = error.status;
      if (error.retrySeconds) payload.retry_after_seconds = error.retrySeconds;
    }
  }
  const data = { source: origin, unit: 'USD per GPU-hour', ...payload };
  return { content: [{ type: 'text', text: JSON.stringify(data) }], structuredContent: data, isError };
});

await server.connect(new StdioServerTransport());
