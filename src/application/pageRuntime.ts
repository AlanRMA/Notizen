import {
  AutosaveCoordinator,
  type AutosaveStatus,
  type SaveLayer,
  type SnapshotProducer,
} from './autosave';
import type { PageRepository } from './pageRepository';
import { DEFAULT_CAMERA, type Camera, type Point } from '../domain/transform';

export type CameraListener = (camera: Camera) => void;
export type RuntimeLayer = SaveLayer;

export type PageRuntimeOptions = {
  onSaveError?: (error: unknown, layer: SaveLayer) => void;
  onSaveStatusChange?: (status: AutosaveStatus) => void;
};

export type CameraController = {
  setCamera(camera: Camera): void;
  panBy(screenDeltaX: number, screenDeltaY: number): void;
  zoomAt(nextZoom: number, viewportPoint: Point): void;
  zoomBy(factor: number): void;
  reset(): void;
};

/** Região da folha em coordenadas de página (espaço compartilhado texto/desenho). */
export type PaperPageBounds = Readonly<{
  x: number;
  y: number;
  width: number;
  height: number;
}>;

/** Overlay de desenho recortado à folha (SVG) para export PDF. */
export type DrawingPaperOverlay = Readonly<{
  svg: string;
  width: number;
  height: number;
}>;

export type DrawingExporter = {
  exportPaperOverlay(bounds: PaperPageBounds): Promise<DrawingPaperOverlay | null>;
};

export class CameraChannel {
  #camera: Camera = DEFAULT_CAMERA;
  readonly #listeners = new Set<CameraListener>();
  #controller: CameraController | null = null;

  get current(): Camera {
    return this.#camera;
  }

  publish(camera: Camera): void {
    if (camera.x === this.#camera.x && camera.y === this.#camera.y && camera.z === this.#camera.z) {
      return;
    }

    this.#camera = Object.freeze({ ...camera });
    for (const listener of this.#listeners) {
      listener(this.#camera);
    }
  }

  subscribe(listener: CameraListener): () => void {
    this.#listeners.add(listener);
    listener(this.#camera);
    return () => {
      this.#listeners.delete(listener);
    };
  }

  attachController(controller: CameraController): () => void {
    this.#controller = controller;
    return () => {
      if (this.#controller === controller) {
        this.#controller = null;
      }
    };
  }

  setCamera(camera: Camera): void {
    if (this.#controller) {
      this.#controller.setCamera(camera);
    } else {
      this.publish(camera);
    }
  }

  panBy(screenDeltaX: number, screenDeltaY: number): void {
    if (this.#controller) {
      this.#controller.panBy(screenDeltaX, screenDeltaY);
      return;
    }
    this.publish({
      x: this.#camera.x - screenDeltaX / this.#camera.z,
      y: this.#camera.y - screenDeltaY / this.#camera.z,
      z: this.#camera.z,
    });
  }

  zoomAt(nextZoom: number, screenPoint: Point): void {
    const z = Math.max(0.1, Math.min(8, nextZoom));
    if (this.#controller) {
      this.#controller.zoomAt(z, screenPoint);
      return;
    }
    const { x, y } = this.#camera;
    this.publish({
      x: x + screenPoint.x * (1 / z - 1 / this.#camera.z),
      y: y + screenPoint.y * (1 / z - 1 / this.#camera.z),
      z,
    });
  }

  zoomBy(factor: number): void {
    if (this.#controller) {
      this.#controller.zoomBy(factor);
      return;
    }
    this.zoomAt(this.#camera.z * factor, { x: 0, y: 0 });
  }

  reset(): void {
    if (this.#controller) {
      this.#controller.reset();
    } else {
      this.publish(DEFAULT_CAMERA);
    }
  }
}

export class PageRuntime {
  readonly camera = new CameraChannel();
  readonly #autosave: AutosaveCoordinator;
  readonly #pageId: string;
  readonly #readyLayers = new Set<RuntimeLayer>();
  readonly #readyListeners = new Set<() => void>();
  #drawingExporter: DrawingExporter | null = null;

  constructor(pageId: string, repository: PageRepository, options: PageRuntimeOptions = {}) {
    this.#pageId = pageId;
    this.#autosave = new AutosaveCoordinator(
      async (layer, snapshot) => {
        if (layer === 'text') {
          await repository.saveText(pageId, snapshot);
        } else {
          await repository.saveDrawing(pageId, snapshot);
        }
      },
      {
        ...(options.onSaveError ? { onError: options.onSaveError } : {}),
        ...(options.onSaveStatusChange ? { onStatusChange: options.onSaveStatusChange } : {}),
      },
    );
  }

  /** Registra o editor de desenho para export PDF (folha + overlay). */
  attachDrawingExporter(exporter: DrawingExporter): () => void {
    this.#drawingExporter = exporter;
    return () => {
      if (this.#drawingExporter === exporter) {
        this.#drawingExporter = null;
      }
    };
  }

  async exportDrawingPaperOverlay(
    bounds: PaperPageBounds,
  ): Promise<DrawingPaperOverlay | null> {
    if (!this.#drawingExporter) {
      return null;
    }
    try {
      return await this.#drawingExporter.exportPaperOverlay(bounds);
    } catch {
      return null;
    }
  }

  markDirty(layer: SaveLayer, producer: SnapshotProducer): void {
    this.#autosave.markDirty(layer, producer);
  }

  markReady(layer: RuntimeLayer): void {
    const wasReady = this.#readyLayers.size === 2;
    this.#readyLayers.add(layer);
    if (!wasReady && this.#readyLayers.size === 2) {
      for (const listener of this.#readyListeners) {
        listener();
      }
      this.#readyListeners.clear();
    }
  }

  whenReady(listener: () => void): () => void {
    if (this.#readyLayers.size === 2) {
      listener();
      return () => undefined;
    }
    this.#readyListeners.add(listener);
    return () => {
      this.#readyListeners.delete(listener);
    };
  }

  get isDirty(): boolean {
    return this.#autosave.isDirty();
  }

  async flush(): Promise<void> {
    await this.#autosave.flush();
  }

  async dispose(): Promise<void> {
    await this.#autosave.dispose();
  }

  belongsTo(pageId: string): boolean {
    return pageId === this.#pageId;
  }
}
