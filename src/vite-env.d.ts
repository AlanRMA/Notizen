/// <reference types="vite/client" />

import type { PerformanceSample } from './infrastructure/performanceProbe';

declare global {
  interface Window {
    __NOTIZEN_PERFORMANCE__?: {
      samples: () => readonly PerformanceSample[];
      percentile: (metric: string, value: number) => number | null;
    };
  }
}
