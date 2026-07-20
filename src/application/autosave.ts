export type SaveLayer = 'text' | 'drawing';
export type AutosaveStatus = 'saved' | 'saving' | 'error';
export type SnapshotProducer = () => string;
export type PersistSnapshot = (layer: SaveLayer, snapshot: string) => Promise<void>;

export type TimerHandle = number;

export type AutosaveClock = {
  setTimeout(callback: () => void, delayMs: number): TimerHandle;
  clearTimeout(handle: TimerHandle): void;
  requestIdle(callback: () => void): number;
  cancelIdle(handle: number): void;
};

type LayerState = {
  version: number;
  savedVersion: number;
  producer: SnapshotProducer | null;
  debounceTimer: TimerHandle | null;
  maxTimer: TimerHandle | null;
  idleHandle: number | null;
  inFlight: Promise<void> | null;
  hasError: boolean;
};

export type AutosaveOptions = {
  debounceMs?: number;
  maxWaitMs?: number;
  retryMs?: number;
  clock?: AutosaveClock;
  onError?: (error: unknown, layer: SaveLayer) => void;
  onStatusChange?: (status: AutosaveStatus) => void;
};

const IDLE_DEADLINE_MARGIN_MS = 250;

const createLayerState = (): LayerState => ({
  version: 0,
  savedVersion: 0,
  producer: null,
  debounceTimer: null,
  maxTimer: null,
  idleHandle: null,
  inFlight: null,
  hasError: false,
});

export class AutosaveCoordinator {
  readonly #states: Record<SaveLayer, LayerState> = {
    text: createLayerState(),
    drawing: createLayerState(),
  };

  readonly #clock: AutosaveClock;
  readonly #debounceMs: number;
  readonly #maxWaitMs: number;
  readonly #retryMs: number;
  readonly #persist: PersistSnapshot;
  readonly #onError: NonNullable<AutosaveOptions['onError']> | null;
  readonly #onStatusChange: NonNullable<AutosaveOptions['onStatusChange']> | null;
  #status: AutosaveStatus = 'saved';
  #disposeRequested = false;
  #disposed = false;

  constructor(persist: PersistSnapshot, options: AutosaveOptions = {}) {
    this.#persist = persist;
    this.#clock = options.clock ?? browserAutosaveClock;
    this.#debounceMs = options.debounceMs ?? 400;
    this.#maxWaitMs = options.maxWaitMs ?? 2_000;
    this.#retryMs = options.retryMs ?? 1_500;
    this.#onError = options.onError ?? null;
    this.#onStatusChange = options.onStatusChange ?? null;
  }

  markDirty(layer: SaveLayer, producer: SnapshotProducer): void {
    if (this.#disposed) {
      return;
    }

    const state = this.#states[layer];
    state.version += 1;
    state.producer = producer;
    this.#emitStatus();

    if (state.debounceTimer) {
      this.#clock.clearTimeout(state.debounceTimer);
    }
    state.debounceTimer = this.#clock.setTimeout(() => {
      state.debounceTimer = null;
      this.#scheduleIdleFlush(layer);
    }, this.#debounceMs);

    state.maxTimer ??= this.#clock.setTimeout(
      () => {
        state.maxTimer = null;
        // Antecipamos o requestIdle pelo mesmo timeout do clock do browser:
        // assim o snapshot continua fora do input e ainda respeita o teto de 2 s.
        this.#scheduleIdleFlush(layer);
      },
      Math.max(0, this.#maxWaitMs - IDLE_DEADLINE_MARGIN_MS),
    );
  }

  async flush(layer?: SaveLayer): Promise<void> {
    const layers: readonly SaveLayer[] = layer ? [layer] : ['text', 'drawing'];
    await Promise.all(layers.map(async (item) => this.#persistLatest(item, true)));
  }

  isDirty(layer?: SaveLayer): boolean {
    if (layer) {
      return this.#states[layer].version !== this.#states[layer].savedVersion;
    }
    return (['text', 'drawing'] as const).some(
      (item) => this.#states[item].version !== this.#states[item].savedVersion,
    );
  }

  async dispose(): Promise<void> {
    if (this.#disposed) {
      return;
    }
    this.#disposeRequested = true;
    await this.flush();
    if (this.#canDispose()) {
      this.#finishDispose();
    }
  }

  #scheduleIdleFlush(layer: SaveLayer): void {
    const state = this.#states[layer];
    if (state.idleHandle !== null || state.inFlight) {
      return;
    }

    state.idleHandle = this.#clock.requestIdle(() => {
      state.idleHandle = null;
      // Erros de flush em background são reportados e reagendados sem gerar
      // uma rejection global; flushes explícitos ainda rejeitam para bloquear navegação.
      void this.#persistLatest(layer, false).catch(() => undefined);
    });
  }

  async #persistLatest(layer: SaveLayer, force: boolean): Promise<void> {
    const state = this.#states[layer];
    this.#clearScheduled(layer);

    if (state.inFlight) {
      await state.inFlight;
    }
    if (state.version === state.savedVersion || !state.producer) {
      return;
    }

    const version = state.version;
    const producer = state.producer;
    const operation = Promise.resolve().then(() => this.#persist(layer, producer()));
    state.inFlight = operation;
    this.#emitStatus();

    try {
      await operation;
      state.savedVersion = Math.max(state.savedVersion, version);
      state.hasError = false;
    } catch (error) {
      state.inFlight = null;
      state.hasError = true;
      this.#onError?.(error, layer);
      this.#emitStatus();
      if (!this.#disposed) {
        this.#scheduleRetry(layer);
      }
      throw error;
    }
    state.inFlight = null;

    if (state.version !== state.savedVersion) {
      if (force) {
        await this.#persistLatest(layer, true);
      } else {
        this.#scheduleIdleFlush(layer);
      }
    }
    this.#emitStatus();
    if (this.#disposeRequested && this.#canDispose()) {
      this.#finishDispose();
    }
  }

  #scheduleRetry(layer: SaveLayer): void {
    const state = this.#states[layer];
    if (state.debounceTimer !== null) {
      return;
    }
    state.debounceTimer = this.#clock.setTimeout(() => {
      state.debounceTimer = null;
      this.#scheduleIdleFlush(layer);
    }, this.#retryMs);
  }

  #emitStatus(): void {
    const states = Object.values(this.#states);
    const nextStatus: AutosaveStatus = states.some((state) => state.hasError)
      ? 'error'
      : states.some((state) => state.version !== state.savedVersion || state.inFlight !== null)
        ? 'saving'
        : 'saved';

    if (nextStatus !== this.#status) {
      this.#status = nextStatus;
      this.#onStatusChange?.(nextStatus);
    }
  }

  #canDispose(): boolean {
    return Object.values(this.#states).every(
      (state) => state.version === state.savedVersion && state.inFlight === null,
    );
  }

  #finishDispose(): void {
    this.#disposed = true;
    this.#clearScheduled('text');
    this.#clearScheduled('drawing');
  }

  #clearScheduled(layer: SaveLayer): void {
    const state = this.#states[layer];
    if (state.debounceTimer) {
      this.#clock.clearTimeout(state.debounceTimer);
      state.debounceTimer = null;
    }
    if (state.maxTimer) {
      this.#clock.clearTimeout(state.maxTimer);
      state.maxTimer = null;
    }
    if (state.idleHandle !== null) {
      this.#clock.cancelIdle(state.idleHandle);
      state.idleHandle = null;
    }
  }
}

const browserAutosaveClock: AutosaveClock = {
  setTimeout: (callback, delayMs) => window.setTimeout(callback, delayMs),
  clearTimeout: (handle) => window.clearTimeout(handle),
  requestIdle: (callback) => {
    if ('requestIdleCallback' in globalThis) {
      return globalThis.requestIdleCallback(callback, { timeout: 250 });
    }
    return window.setTimeout(callback, 0);
  },
  cancelIdle: (handle) => {
    if ('cancelIdleCallback' in globalThis) {
      globalThis.cancelIdleCallback(handle);
    } else {
      window.clearTimeout(handle);
    }
  },
};
