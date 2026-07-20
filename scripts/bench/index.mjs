#!/usr/bin/env node

import { cpus, freemem, platform, release, totalmem } from 'node:os';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';

import { generateFixtures } from '../gen-fixtures/index.mjs';

const scriptDirectory = dirname(fileURLToPath(import.meta.url));
const projectRoot = join(scriptDirectory, '..', '..');
const fixtureDirectory = join(projectRoot, 'fixtures', 'generated');
const resultDirectory = join(projectRoot, 'bench-results');

await generateFixtures(fixtureDirectory);
await mkdir(resultDirectory, { recursive: true });

const results = [];

await benchmark('parse: 10k linhas', '< 500 ms (proxy de carga)', 500, async () => {
  const payload = await readFile(join(fixtureDirectory, 'document-10000-lines.json'), 'utf8');
  JSON.parse(payload);
});

await benchmark('parse: 100k linhas', 'diagnóstico; sem gate de input', null, async () => {
  const payload = await readFile(join(fixtureDirectory, 'document-100000-lines.json'), 'utf8');
  JSON.parse(payload);
});

await benchmark('serialização: 10k linhas', 'fora do caminho de input', 500, async () => {
  const payload = await readFile(join(fixtureDirectory, 'document-10000-lines.json'), 'utf8');
  JSON.stringify(JSON.parse(payload));
});

await benchmark('metadados: 1.000 páginas', '< 100 ms (proxy de abertura)', 100, async () => {
  const payload = await readFile(join(fixtureDirectory, 'pages-1000.json'), 'utf8');
  const pages = JSON.parse(payload);
  pages.sort((left, right) => left.position - right.position);
  const nodes = new Map(pages.map((page) => [page.id, { ...page, children: [] }]));
  for (const page of pages) {
    const parent = page.parentId ? nodes.get(page.parentId) : null;
    const node = nodes.get(page.id);
    if (parent && node) {
      parent.children.push(node);
    }
  }
  pages.filter((page) => page.title.toLocaleLowerCase('pt-BR').includes('nota 9'));
});

const alignment = benchmarkAlignment();
results.push({
  name: 'alinhamento: zoom 0,1×–8×',
  durationMs: alignment.durationMs,
  budget: '< 0,5 px de erro',
  passed: alignment.maxErrorPx < 0.5,
  details: { maxErrorPx: alignment.maxErrorPx, samples: alignment.samples },
});

const memory = await measureFixtureMemory();
results.push({
  name: 'payload máximo em disco',
  displayValue: `${memory.document100kMb} MB (doc 100k)`,
  budget: 'diagnóstico',
  passed: true,
  details: memory,
});

const automatedPassed = results.every((result) => result.passed);
const report = {
  generatedAt: new Date().toISOString(),
  automatedPassed,
  environment: {
    node: process.version,
    platform: `${platform()} ${release()}`,
    cpu: cpus()[0]?.model ?? 'desconhecida',
    cpuCount: cpus().length,
    totalMemoryMb: Math.round(totalmem() / 1024 / 1024),
    freeMemoryMb: Math.round(freemem() / 1024 / 1024),
  },
  results,
  interactiveMetrics: [
    {
      metric: 'cold start Tauri → interativo',
      budget: '< 2 s',
      status: 'requer janela Tauri e banco com 1.000 páginas',
    },
    {
      metric: 'keydown → paint (100k linhas)',
      budget: '≤ 16 ms p95',
      status: 'instrumentado no Performance API; requer execução interativa',
    },
    {
      metric: 'pointermove → paint (5k shapes)',
      budget: 'mesmo frame',
      status: 'requer execução interativa com tldraw',
    },
    {
      metric: 'pan/zoom (100k linhas + 5k shapes)',
      budget: '60 fps; zero frame > 50 ms',
      status: 'requer tracing do webview/Tauri na máquina-alvo',
    },
  ],
};

await writeFile(join(resultDirectory, 'latest.json'), JSON.stringify(report, null, 2), 'utf8');
await writeFile(join(resultDirectory, 'latest.md'), markdownReport(report), 'utf8');
await writeFile(join(resultDirectory, 'latest.html'), htmlReport(report), 'utf8');

process.stdout.write(markdownReport(report));
if (!automatedPassed) {
  process.exitCode = 1;
}

async function benchmark(name, budget, thresholdMs, operation) {
  const samples = [];
  for (let index = 0; index < 6; index += 1) {
    const start = performance.now();
    await operation();
    const duration = performance.now() - start;
    if (index > 0) {
      samples.push(duration);
    }
  }
  samples.sort((left, right) => left - right);
  const median = samples[Math.floor(samples.length / 2)] ?? 0;
  const p95 = samples[Math.min(samples.length - 1, Math.ceil(samples.length * 0.95) - 1)] ?? 0;
  results.push({
    name,
    durationMs: round(p95),
    budget,
    passed: thresholdMs === null || p95 < thresholdMs,
    details: { medianMs: round(median), p95Ms: round(p95), sampleCount: samples.length },
  });
}

function benchmarkAlignment() {
  const start = performance.now();
  let maxErrorPx = 0;
  let samples = 0;
  const zooms = [0.1, 0.25, 0.5, 1, 1.5, 2, 4, 8];

  for (const z of zooms) {
    for (let index = 0; index < 10_000; index += 1) {
      const page = { x: index * 0.317 - 800, y: index * -0.119 + 340 };
      const camera = { x: -132.125, y: 84.875, z };
      const e = roundPaint(camera.x * z);
      const f = roundPaint(camera.y * z);
      const screen = {
        x: roundPaint(page.x * z + e),
        y: roundPaint(page.y * z + f),
      };
      const restored = {
        x: (screen.x - e) / z,
        y: (screen.y - f) / z,
      };
      const screenAgain = {
        x: roundPaint(restored.x * z + e),
        y: roundPaint(restored.y * z + f),
      };
      maxErrorPx = Math.max(
        maxErrorPx,
        Math.abs(screenAgain.x - screen.x),
        Math.abs(screenAgain.y - screen.y),
      );
      samples += 1;
    }
  }

  return {
    durationMs: round(performance.now() - start),
    maxErrorPx,
    samples,
  };
}

async function measureFixtureMemory() {
  const text = await stat(join(fixtureDirectory, 'document-100000-lines.json'));
  const drawing = await stat(join(fixtureDirectory, 'drawing-5000-shapes.json'));
  const pages = await stat(join(fixtureDirectory, 'pages-1000.json'));
  return {
    document100kMb: round(text.size / 1024 / 1024),
    drawing5kMb: round(drawing.size / 1024 / 1024),
    pages1000Mb: round(pages.size / 1024 / 1024),
  };
}

function roundPaint(value) {
  return Math.round(value * 1_024) / 1_024;
}

function round(value) {
  return Math.round(value * 100) / 100;
}

function markdownReport(report) {
  const lines = [
    '# Relatório de benchmark — Notizen',
    '',
    `Gerado em ${report.generatedAt}.`,
    '',
    '| Medição automatizada | p95 / resultado | Orçamento | Gate |',
    '|---|---:|---|---|',
  ];

  for (const result of report.results) {
    const value =
      result.displayValue ??
      (result.details && 'maxErrorPx' in result.details
        ? `${result.details.maxErrorPx} px`
        : `${result.durationMs} ms`);
    lines.push(`| ${result.name} | ${value} | ${result.budget} | ${result.passed ? '✅' : '❌'} |`);
  }

  lines.push(
    '',
    '## Métricas interativas pendentes',
    '',
    'Estas métricas não são simuladas por Node; devem ser coletadas no webview real para não maquiar os números.',
    '',
  );
  for (const metric of report.interactiveMetrics) {
    lines.push(`- **${metric.metric}** (${metric.budget}): ${metric.status}.`);
  }
  lines.push(
    '',
    `Ambiente: Node ${report.environment.node}, ${report.environment.platform}, ${report.environment.cpuCount} CPUs.`,
    '',
  );
  return `${lines.join('\n')}\n`;
}

function htmlReport(report) {
  const rows = report.results
    .map((result) => {
      const value =
        result.displayValue ??
        (result.details && 'maxErrorPx' in result.details
          ? `${result.details.maxErrorPx} px`
          : `${result.durationMs} ms`);
      return `<tr><td>${escapeHtml(result.name)}</td><td>${escapeHtml(value)}</td><td>${escapeHtml(result.budget)}</td><td>${result.passed ? 'Passou' : 'Falhou'}</td></tr>`;
    })
    .join('');
  return `<!doctype html><meta charset="utf-8"><title>Benchmark Notizen</title><style>body{font:14px system-ui;max-width:900px;margin:48px auto;padding:0 24px;color:#252521}table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:10px;border-bottom:1px solid #ddd}h1{font-family:Georgia,serif}</style><h1>Benchmark Notizen</h1><p>${escapeHtml(report.generatedAt)}</p><table><thead><tr><th>Métrica</th><th>p95</th><th>Orçamento</th><th>Gate</th></tr></thead><tbody>${rows}</tbody></table>`;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}
