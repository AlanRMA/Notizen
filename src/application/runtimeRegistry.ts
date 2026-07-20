import type { PageRuntime } from './pageRuntime';

let activeRuntime: PageRuntime | null = null;

export function registerActiveRuntime(runtime: PageRuntime): () => void {
  activeRuntime = runtime;
  return () => {
    if (activeRuntime === runtime) {
      activeRuntime = null;
    }
  };
}

export async function flushActiveRuntime(): Promise<void> {
  await activeRuntime?.flush();
}

export function hasDirtyRuntime(): boolean {
  return activeRuntime?.isDirty ?? false;
}
