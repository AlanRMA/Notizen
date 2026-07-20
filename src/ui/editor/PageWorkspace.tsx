import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';

import type { PageContent, PageRepository } from '../../application/pageRepository';
import { PageRuntime } from '../../application/pageRuntime';
import { registerActiveRuntime } from '../../application/runtimeRegistry';
import type { PageSummary } from '../../domain/page';
import { measurePerformance } from '../../infrastructure/performanceProbe';
import { useUiStore } from '../store/uiStore';
import { WorkspaceToolbar } from './WorkspaceToolbar';

const DrawingLayer = lazy(async () => {
  const module = await import('./DrawingLayer');
  return { default: module.DrawingLayer };
});
const TextLayer = lazy(async () => {
  const module = await import('./TextLayer');
  return { default: module.TextLayer };
});
let coldStartMeasured = false;

type PageWorkspaceProps = {
  page: PageSummary;
  ancestors: readonly PageSummary[];
  repository: PageRepository;
  onRename: (pageId: string, title: string) => Promise<void>;
  onIconChange: (pageId: string, icon: string | null) => Promise<void>;
  onCreateSiblingPage: () => Promise<PageSummary | null>;
  onOpenSettings?: () => void;
};

export function PageWorkspace({
  page,
  ancestors,
  repository,
  onRename,
  onIconChange,
  onCreateSiblingPage,
  onOpenSettings,
}: PageWorkspaceProps) {
  const setError = useUiStore((state) => state.setError);
  const setSaveStatus = useUiStore((state) => state.setSaveStatus);
  const [content, setContent] = useState<PageContent | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const disposeTimerRef = useRef<number | null>(null);
  const runtime = useMemo(
    () =>
      new PageRuntime(page.id, repository, {
        onSaveStatusChange: (status) => {
          if (useUiStore.getState().activePageId === page.id) {
            setSaveStatus(status);
          }
        },
        onSaveError: (error, layer) => {
          const layerLabel = layer === 'text' ? 'o texto' : 'o desenho';
          const detail = saveErrorMessage(error);
          setError(`Não foi possível salvar ${layerLabel}. ${detail} O Notizen tentará novamente.`);
        },
      }),
    [page.id, repository, setError, setSaveStatus],
  );

  useEffect(() => {
    let current = true;
    let readyFrame: number | null = null;
    if (disposeTimerRef.current !== null) {
      window.clearTimeout(disposeTimerRef.current);
      disposeTimerRef.current = null;
    }

    void repository
      .loadPageContent(page.id)
      .then((loaded) => {
        if (current) {
          setContent(loaded);
        }
      })
      .catch((error: unknown) => {
        if (!current) {
          return;
        }
        const message = error instanceof Error ? error.message : 'Não foi possível abrir a página.';
        setLoadError(message);
        setError(message);
      });

    const unregisterReady = runtime.whenReady(() => {
      fitCompactViewport(viewportRef.current, runtime);
      readyFrame = requestAnimationFrame(() => {
        measurePerformance('page-switch-to-first-paint', 'page-switch');
        if (!coldStartMeasured) {
          coldStartMeasured = true;
          measurePerformance('cold-start-to-interactive', 'bootstrap');
        }
      });
    });
    const unregister = registerActiveRuntime(runtime);
    return () => {
      current = false;
      unregisterReady();
      unregister();
      if (readyFrame !== null) {
        cancelAnimationFrame(readyFrame);
      }
      // React StrictMode repete effects em dev; o macrotask é cancelado pela segunda montagem.
      disposeTimerRef.current = window.setTimeout(() => {
        void runtime.dispose().catch(() => undefined);
        disposeTimerRef.current = null;
      }, 0);
    };
  }, [page.id, repository, runtime, setError]);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) {
      return;
    }
    let touchNavigation: TouchNavigation | null = null;

    const handleWheel = (event: WheelEvent): void => {
      if (useUiStore.getState().interactionMode !== 'write') {
        return;
      }
      event.preventDefault();

      if (event.metaKey || event.ctrlKey) {
        const rect = viewport.getBoundingClientRect();
        const point = {
          x: event.clientX - rect.left,
          y: event.clientY - rect.top,
        };
        const factor = Math.exp(-event.deltaY * 0.002);
        runtime.camera.zoomAt(runtime.camera.current.z * factor, point);
        return;
      }

      runtime.camera.panBy(event.deltaX, event.deltaY);
    };

    const startTouchNavigation = (event: TouchEvent): void => {
      if (useUiStore.getState().interactionMode !== 'write') {
        touchNavigation = null;
        return;
      }
      if (event.touches.length >= 2) {
        event.preventDefault();
        touchNavigation = navigationFromTouches(event.touches, 2);
        return;
      }
      if (event.touches.length === 1 && !isTextInteractionTarget(event.target)) {
        event.preventDefault();
        touchNavigation = navigationFromTouches(event.touches, 1);
      }
    };

    const moveTouchNavigation = (event: TouchEvent): void => {
      if (useUiStore.getState().interactionMode !== 'write') {
        touchNavigation = null;
        return;
      }

      const fingerCount = event.touches.length >= 2 ? 2 : event.touches.length;
      if (fingerCount === 0 || (!touchNavigation && fingerCount === 1)) {
        return;
      }
      event.preventDefault();

      const nextNavigation = navigationFromTouches(event.touches, fingerCount);
      if (touchNavigation?.fingerCount !== fingerCount) {
        touchNavigation = nextNavigation;
        return;
      }

      runtime.camera.panBy(
        touchNavigation.center.x - nextNavigation.center.x,
        touchNavigation.center.y - nextNavigation.center.y,
      );
      if (fingerCount === 2 && touchNavigation.distance > 0 && nextNavigation.distance > 0) {
        const rect = viewport.getBoundingClientRect();
        runtime.camera.zoomAt(
          runtime.camera.current.z * (nextNavigation.distance / touchNavigation.distance),
          {
            x: nextNavigation.center.x - rect.left,
            y: nextNavigation.center.y - rect.top,
          },
        );
      }
      touchNavigation = nextNavigation;
    };

    const endTouchNavigation = (event: TouchEvent): void => {
      if (event.touches.length >= 2) {
        touchNavigation = navigationFromTouches(event.touches, 2);
      } else {
        touchNavigation = null;
      }
    };

    viewport.addEventListener('wheel', handleWheel, { passive: false });
    viewport.addEventListener('touchstart', startTouchNavigation, { passive: false });
    viewport.addEventListener('touchmove', moveTouchNavigation, { passive: false });
    viewport.addEventListener('touchend', endTouchNavigation);
    viewport.addEventListener('touchcancel', endTouchNavigation);
    return () => {
      viewport.removeEventListener('wheel', handleWheel);
      viewport.removeEventListener('touchstart', startTouchNavigation);
      viewport.removeEventListener('touchmove', moveTouchNavigation);
      viewport.removeEventListener('touchend', endTouchNavigation);
      viewport.removeEventListener('touchcancel', endTouchNavigation);
    };
  }, [runtime]);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport || !('ResizeObserver' in window)) {
      return;
    }

    let previousWidth = viewport.clientWidth;
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) {
        return;
      }
      const nextWidth = Math.round(entry.contentRect.width);
      if (nextWidth === previousWidth) {
        return;
      }
      const crossedCompactBreakpoint =
        (previousWidth <= 599 && nextWidth > 599) || (previousWidth > 599 && nextWidth <= 599);
      const compactWidthChanged = nextWidth <= 599 && Math.abs(nextWidth - previousWidth) >= 24;
      previousWidth = nextWidth;
      if (crossedCompactBreakpoint || compactWidthChanged) {
        fitCompactViewport(viewport, runtime, true);
      }
    });
    observer.observe(viewport);
    return () => observer.disconnect();
  }, [runtime]);

  return (
    <section className="workspace">
      <WorkspaceToolbar
        page={page}
        ancestors={ancestors}
        runtime={runtime}
        onRename={async (title) => onRename(page.id, title)}
        onResetView={() => fitCompactViewport(viewportRef.current, runtime, true)}
        onOpenSettings={onOpenSettings}
      />
      <div ref={viewportRef} className="workspace-viewport">
        <div className="workspace-grid" aria-hidden="true" />
        {content ? (
          <Suspense fallback={<WorkspaceLoading />}>
            <DrawingLayer content={content} runtime={runtime} />
            <TextLayer
              content={content}
              page={page}
              runtime={runtime}
              onRename={async (title) => onRename(page.id, title)}
              onIconChange={async (icon) => onIconChange(page.id, icon)}
              onCreateSiblingPage={onCreateSiblingPage}
            />
          </Suspense>
        ) : loadError ? (
          <div className="workspace-message error">
            <strong>Esta página não abriu.</strong>
            <span>{loadError}</span>
            <button className="button button-quiet" onClick={() => window.location.reload()}>
              Tentar novamente
            </button>
          </div>
        ) : (
          <WorkspaceLoading />
        )}
      </div>
    </section>
  );
}

function saveErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message) {
    return error.message;
  }
  if (typeof error === 'string' && error.trim()) {
    return error;
  }
  if (
    typeof error === 'object' &&
    error !== null &&
    'message' in error &&
    typeof error.message === 'string' &&
    error.message
  ) {
    return error.message;
  }
  return 'O armazenamento local não respondeu.';
}

function fitCompactViewport(
  viewport: HTMLDivElement | null,
  runtime: PageRuntime,
  force = false,
): void {
  if (!viewport) {
    return;
  }
  if (viewport.clientWidth > 599) {
    if (force) {
      runtime.camera.reset();
    }
    return;
  }
  const current = runtime.camera.current;
  if (!force && (current.x !== 0 || current.y !== 0 || current.z !== 1)) {
    return;
  }

  const zoom = Math.max(0.1, Math.min(1, (viewport.clientWidth - 24) / 760));
  runtime.camera.setCamera({
    x: 12 / zoom - 104,
    y: 28 / zoom - 82,
    z: zoom,
  });
}

type TouchNavigation = {
  fingerCount: number;
  center: { x: number; y: number };
  distance: number;
};

function navigationFromTouches(touches: TouchList, fingerCount: number): TouchNavigation {
  const first = touches.item(0);
  const second = fingerCount === 2 ? touches.item(1) : null;
  if (!first) {
    return { fingerCount: 0, center: { x: 0, y: 0 }, distance: 0 };
  }
  if (!second) {
    return {
      fingerCount: 1,
      center: { x: first.clientX, y: first.clientY },
      distance: 0,
    };
  }

  const deltaX = second.clientX - first.clientX;
  const deltaY = second.clientY - first.clientY;
  return {
    fingerCount: 2,
    center: {
      x: (first.clientX + second.clientX) / 2,
      y: (first.clientY + second.clientY) / 2,
    },
    distance: Math.hypot(deltaX, deltaY),
  };
}

function isTextInteractionTarget(target: EventTarget | null): boolean {
  return (
    target instanceof Element &&
    target.closest('.notizen-prosemirror, input, button, select, a, [contenteditable="true"]') !==
      null
  );
}

function WorkspaceLoading() {
  return (
    <div className="workspace-loading" aria-label="Carregando página">
      <div className="loading-line title" />
      <div className="loading-line" />
      <div className="loading-line short" />
      <div className="loading-line" />
    </div>
  );
}
