const site = 'https://picksignals.ai';
const highlighted = ['H100', 'H200', 'B200', 'RTX 5090'];
export const providers = [
  {
    name: 'Vast.ai', slug: 'vast-ai', billing: 'Host-set on-demand rates', spot: '[Interruptible bids](https://vast.ai/article/Rental-Types), on-demand sampled',
    workload: 'Batch inference on independent hosts', comparison: 'runpod-vs-vast-ai',
  },
  {
    name: 'RunPod', slug: 'runpod', billing: 'Community or Secure Cloud Pods', spot: 'Check the selected Pod tier. [On-demand rates](https://docs.runpod.io/pods/pricing) sampled.',
    workload: 'Containerized inference and notebooks', comparison: 'runpod-vs-vast-ai',
  },
  {
    name: 'Novita AI', feedName: 'Novita', slug: 'novita', billing: 'GPU instances, storage billed separately', spot: '[Spot instances](https://blogs.novita.ai/novita-ai-spot-instances/), on-demand sampled',
    workload: 'Deploy an inference service on a GPU instance', comparison: 'runpod-vs-novita',
  },
  {
    name: 'Spheron', slug: 'spheron', billing: 'Dedicated, Spot and Cluster instances', spot: '[Spot by configuration](https://www.spheron.network/features/on-demand-instances/)',
    workload: 'Compare regions across underlying clouds', comparison: 'runpod-vs-spheron',
  },
  {
    name: 'Verda', slug: 'verda', billing: 'On-demand and Spot VMs, storage extra', spot: '[Spot VMs](https://docs.verda.com/instances/create-an-instance/)',
    workload: 'Training with checkpoints on Spot VMs', comparison: 'runpod-vs-verda',
  },
  {
    name: 'Lium', slug: 'lium', billing: 'Secure or Spot GPU pods', spot: '[Spot on participating nodes](https://lium.io/pricing)',
    workload: 'Resumable jobs on independent nodes', comparison: 'vast-ai-vs-lium',
  },
  {
    name: 'Thunder Compute', slug: 'thunder', billing: 'GPU instances with base CPU and disk', spot: '[Non-preemptible instances](https://www.thundercompute.com/pricing)',
    workload: 'Long-running training sessions', comparison: 'runpod-vs-thunder',
  },
  {
    name: 'Clore.ai', slug: 'clore', billing: 'USD-Blockchain host-day rate divided by 24, fees extra', spot: '[Spot orders](https://docs.clore.ai/help/faq), on-demand sampled',
    workload: 'Price-sensitive jobs on consumer GPUs', comparison: 'vast-ai-vs-clore',
  },
  {
    name: 'Shadeform', slug: 'shadeform', billing: 'Whole-instance rates through one reseller', spot: '[Varies by cloud and region](https://docs.shadeform.ai/api-reference/instances/instances-types), on-demand sampled',
    workload: 'Compare multi-cloud training capacity', comparison: 'runpod-vs-shadeform',
  },
];

export function renderProviderTable(rows) {
  const lines = [
    '| Provider | Billing | Spot support and coverage | Example workload | Selected GPUs quoted | Compare with |',
    '| --- | --- | --- | --- | --- | --- |',
  ];
  for (const provider of providers) {
    const quoted = new Set(rows.filter(r => r.provider === (provider.feedName ?? provider.name)).map(r => r.gpu));
    const models = highlighted.filter(gpu => quoted.has(gpu)).join(', ') || '—';
    const peerSlug = provider.comparison.split('-vs-').find(slug => slug !== provider.slug);
    const peer = providers.find(p => p.slug === peerSlug);
    const profile = `[${provider.name}](${site}/providers/${provider.slug})`;
    const compare = `[${peer.name}](${site}/compare/${provider.comparison})`;
    lines.push(`| ${profile} | ${provider.billing} | ${provider.spot} | ${provider.workload} | ${models} | ${compare} |`);
  }
  return lines.join('\n');
}
