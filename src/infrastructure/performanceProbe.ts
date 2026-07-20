export type PerformanceSample = {
  metric: string;
  durationMs: number;
  at: number;
};

const MAX_SAMPLES = 500;
const samples: PerformanceSample[] = [];

export function markPerformance(name: string): void {
  performance.mark(`notizen:${name}`);
}

export function measurePerformance(metric: string, start: string, end?: string): number | null {
  try {
    const endMark = end ? `notizen:${end}` : undefined;
    if (endMark) {
      performance.mark(endMark);
    }
    const measure = performance.measure(`notizen:${metric}`, `notizen:${start}`, endMark);
    record(metric, measure.duration);
    return measure.duration;
  } catch {
    return null;
  }
}

export function measureNextPaint(metric: string, startedAt = performance.now()): void {
  requestAnimationFrame(() => {
    record(metric, performance.now() - startedAt);
  });
}

export function getPerformanceSamples(): readonly PerformanceSample[] {
  return samples;
}

export function percentile(metric: string, value: number): number | null {
  const values = samples
    .filter((sample) => sample.metric === metric)
    .map((sample) => sample.durationMs)
    .sort((left, right) => left - right);
  if (values.length === 0) {
    return null;
  }
  const index = Math.min(values.length - 1, Math.ceil(values.length * value) - 1);
  return values[index] ?? null;
}

function record(metric: string, durationMs: number): void {
  samples.push({ metric, durationMs, at: Date.now() });
  if (samples.length > MAX_SAMPLES) {
    samples.splice(0, samples.length - MAX_SAMPLES);
  }
  const p95 = percentile(metric, 0.95);
  document.documentElement.setAttribute(
    `data-notizen-${metric}`,
    String(Math.round((p95 ?? durationMs) * 100) / 100),
  );
}
