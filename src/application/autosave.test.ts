import {
  AutosaveCoordinator,
  type AutosaveClock,
  type SaveLayer,
  type TimerHandle,
} from './autosave';

class FakeClock implements AutosaveClock {
  #nextId = 1;
  #now = 0;
  readonly tasks = new Map<number, { callback: () => void; dueAt: number }>();

  setTimeout(callback: () => void, delayMs: number): TimerHandle {
    const id = this.#nextId++;
    this.tasks.set(id, { callback, dueAt: this.#now + delayMs });
    return id;
  }

  clearTimeout(handle: TimerHandle): void {
    this.tasks.delete(handle);
  }

  requestIdle(callback: () => void): number {
    const id = this.#nextId++;
    this.tasks.set(id, { callback, dueAt: this.#now });
    return id;
  }

  cancelIdle(handle: number): void {
    this.tasks.delete(handle);
  }

  runAll(): void {
    while (this.tasks.size > 0) {
      const nextDueAt = Math.min(...[...this.tasks.values()].map((task) => task.dueAt));
      this.advance(nextDueAt - this.#now);
    }
  }

  advance(durationMs: number): void {
    const target = this.#now + durationMs;

    while ([...this.tasks.values()].some((task) => task.dueAt <= target)) {
      const pendingTasks = [...this.tasks.entries()]
        .filter(([, task]) => task.dueAt <= target)
        .sort(([leftId, left], [rightId, right]) => left.dueAt - right.dueAt || leftId - rightId);

      const [id, task] = pendingTasks[0]!;
      this.tasks.delete(id);
      this.#now = task.dueAt;
      task.callback();
    }

    this.#now = target;
  }
}

describe('AutosaveCoordinator', () => {
  it('não produz snapshot no caminho do input', async () => {
    const clock = new FakeClock();
    const snapshots: string[] = [];
    const coordinator = new AutosaveCoordinator(
      (_layer, snapshot) => {
        snapshots.push(snapshot);
        return Promise.resolve();
      },
      { clock },
    );
    const producer = vi.fn(() => '{"type":"doc"}');

    coordinator.markDirty('text', producer);
    coordinator.markDirty('text', producer);

    expect(producer).not.toHaveBeenCalled();
    clock.runAll();
    await coordinator.flush();
    expect(producer).toHaveBeenCalledTimes(1);
    expect(snapshots).toEqual(['{"type":"doc"}']);
  });

  it('mantém dirty flags independentes por camada', async () => {
    const clock = new FakeClock();
    const persisted: SaveLayer[] = [];
    const coordinator = new AutosaveCoordinator(
      (layer) => {
        persisted.push(layer);
        return Promise.resolve();
      },
      { clock },
    );

    coordinator.markDirty('drawing', () => '{"document":{}}');
    expect(coordinator.isDirty('drawing')).toBe(true);
    expect(coordinator.isDirty('text')).toBe(false);

    await coordinator.flush('drawing');
    expect(persisted).toEqual(['drawing']);
    expect(coordinator.isDirty()).toBe(false);
  });

  it('flush obrigatório persiste a versão mais recente', async () => {
    const clock = new FakeClock();
    const persisted: string[] = [];
    const coordinator = new AutosaveCoordinator(
      (_layer, snapshot) => {
        persisted.push(snapshot);
        return Promise.resolve();
      },
      { clock },
    );

    coordinator.markDirty('text', () => 'primeiro');
    coordinator.markDirty('text', () => 'último');
    await coordinator.flush();

    expect(persisted).toEqual(['último']);
  });

  it('faz flush em até 2 s mesmo com edição contínua', async () => {
    const clock = new FakeClock();
    const persist = vi.fn(() => Promise.resolve());
    const coordinator = new AutosaveCoordinator(persist, { clock });

    coordinator.markDirty('text', () => '{"type":"doc","content":[]}');
    for (let index = 0; index < 4; index += 1) {
      clock.advance(350);
      coordinator.markDirty('text', () => `{"type":"doc","version":${String(index)}}`);
    }

    expect(persist).not.toHaveBeenCalled();
    clock.advance(600);
    await coordinator.flush('text');

    expect(persist).toHaveBeenCalledOnce();
  });

  it('mantém o dirty flag, reporta a falha e permite retry', async () => {
    const clock = new FakeClock();
    const failure = new Error('disco indisponível');
    const persist = vi.fn().mockRejectedValueOnce(failure).mockResolvedValue(undefined);
    const onError = vi.fn();
    const statuses: string[] = [];
    const coordinator = new AutosaveCoordinator(persist, {
      clock,
      onError,
      onStatusChange: (status) => statuses.push(status),
    });

    coordinator.markDirty('text', () => '{"type":"doc","content":[]}');
    await expect(coordinator.flush('text')).rejects.toThrow('disco indisponível');

    expect(coordinator.isDirty('text')).toBe(true);
    expect(onError).toHaveBeenCalledWith(failure, 'text');
    expect(statuses).toEqual(['saving', 'error']);

    await coordinator.flush('text');

    expect(persist).toHaveBeenCalledTimes(2);
    expect(coordinator.isDirty()).toBe(false);
    expect(statuses.at(-1)).toBe('saved');
  });
});
