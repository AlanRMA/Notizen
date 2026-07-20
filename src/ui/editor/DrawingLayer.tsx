import { useEffect, useMemo, useRef } from 'react';
import {
  Box,
  Tldraw,
  createTLStore,
  getSnapshot,
  loadSnapshot,
  type Editor,
  type TLComponents,
  type TLEditorSnapshot,
  type TldrawOptions,
  type TLUiOverrides,
} from 'tldraw';
// CSS também em main.tsx (bundle principal). Mantém import local como fallback.
import 'tldraw/tldraw.css';

import type { PageContent } from '../../application/pageRepository';
import type { PageRuntime } from '../../application/pageRuntime';
import { measureNextPaint } from '../../infrastructure/performanceProbe';
import { resolveTheme } from '../appearance';
import { useUiStore } from '../store/uiStore';

type DrawingLayerProps = {
  content: PageContent;
  runtime: PageRuntime;
};

const MVP_TLDRAW_OPTIONS = {
  maxPages: 1,
} satisfies Partial<TldrawOptions>;

const MVP_TLDRAW_COMPONENTS = {
  ContextMenu: null,
  DebugMenu: null,
  DebugPanel: null,
  HelpMenu: null,
  ImageToolbar: null,
  KeyboardShortcutsDialog: null,
  MainMenu: null,
  Minimap: null,
  NavigationPanel: null,
  PageMenu: null,
  SharePanel: null,
  VideoToolbar: null,
} satisfies TLComponents;

const UNSUPPORTED_ACTION_IDS = new Set<string>([
  'change-page-next',
  'change-page-prev',
  'convert-to-bookmark',
  'convert-to-embed',
  'copy-as-png',
  'copy-as-svg',
  'download-original',
  'export-all-as-png',
  'export-all-as-svg',
  'export-as-png',
  'export-as-svg',
  'flatten-to-image',
  'image-replace',
  'insert-embed',
  'insert-media',
  'move-to-new-page',
  'open-embed-link',
  'open-file',
  'print',
  'save-copy',
  'video-replace',
]);

const MVP_TLDRAW_OVERRIDES = {
  actions: (_editor, actions) =>
    Object.fromEntries(
      Object.entries(actions).filter(([actionId]) => !UNSUPPORTED_ACTION_IDS.has(actionId)),
    ),
  tools: (_editor, tools) => {
    const scopedTools = { ...tools };
    delete scopedTools.asset;
    delete scopedTools.embed;
    return scopedTools;
  },
} satisfies TLUiOverrides;

export function DrawingLayer({ content, runtime }: DrawingLayerProps) {
  const mode = useUiStore((state) => state.interactionMode);
  const theme = useUiStore((state) => state.theme);
  const layerRef = useRef<HTMLDivElement | null>(null);
  const cleanupRef = useRef<(() => void) | null>(null);
  const editorRef = useRef<Editor | null>(null);
  const { store, loadFailed } = useMemo(() => {
    const nextStore = createTLStore();
    const serialized = content.drawingJson.trim();
    if (serialized) {
      try {
        const snapshot: unknown = JSON.parse(serialized);
        const isLegacyEmptySnapshot =
          typeof snapshot === 'object' && snapshot !== null && Object.keys(snapshot).length === 0;
        if (!isLegacyEmptySnapshot) {
          loadSnapshot(nextStore, snapshot as TLEditorSnapshot);
        }
      } catch {
        return { store: nextStore, loadFailed: true };
      }
    }
    return { store: nextStore, loadFailed: false };
  }, [content.drawingJson]);

  useEffect(
    () => () => {
      cleanupRef.current?.();
      cleanupRef.current = null;
      editorRef.current = null;
    },
    [],
  );

  useEffect(() => {
    const layer = layerRef.current;
    if (!layer || !new URLSearchParams(window.location.search).has('benchmark')) {
      return;
    }

    const measurePointerPaint = (): void => {
      measureNextPaint('pointermove-to-paint');
    };
    layer.addEventListener('pointermove', measurePointerPaint, { passive: true });

    return () => {
      layer.removeEventListener('pointermove', measurePointerPaint);
    };
  }, []);

  useEffect(() => {
    if (layerRef.current) {
      layerRef.current.inert = mode !== 'draw';
    }
  }, [mode]);

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const updateColorScheme = (): void => {
      editorRef.current?.user.updateUserPreferences({
        colorScheme: resolveTheme(theme, media.matches),
      });
    };
    updateColorScheme();
    if (theme !== 'system') {
      return;
    }
    media.addEventListener('change', updateColorScheme);
    return () => media.removeEventListener('change', updateColorScheme);
  }, [theme]);

  return (
    <div
      ref={layerRef}
      className={`drawing-layer ${mode === 'draw' ? 'interactive' : ''}`}
      aria-hidden={mode !== 'draw'}
    >
      {loadFailed ? (
        <div className="layer-data-error drawing-data-error" role="alert">
          <strong>O desenho desta página não pôde ser aberto.</strong>
          <span>O snapshot original foi preservado e o autosave de desenho está bloqueado.</span>
        </div>
      ) : (
        <Tldraw
          store={store}
          options={MVP_TLDRAW_OPTIONS}
          components={MVP_TLDRAW_COMPONENTS}
          overrides={MVP_TLDRAW_OVERRIDES}
          hideUi={mode !== 'draw'}
          autoFocus={mode === 'draw'}
          onMount={(editor) => {
            editorRef.current = editor;
            editor.user.updateUserPreferences({
              colorScheme: resolveTheme(
                theme,
                window.matchMedia('(prefers-color-scheme: dark)').matches,
              ),
            });
            editor
              .registerExternalAssetHandler('file', null)
              .registerExternalAssetHandler('url', null)
              .registerExternalContentHandler('embed', null)
              .registerExternalContentHandler('file-replace', null)
              .registerExternalContentHandler('files', null)
              .registerExternalContentHandler('url', null);

            const publishCamera = (): void => {
              const camera = editor.getCamera();
              runtime.camera.publish({ x: camera.x, y: camera.y, z: camera.z });
            };

            publishCamera();
            const detachController = runtime.camera.attachController({
              setCamera: (camera) => {
                editor.setCamera(camera, { immediate: true });
                publishCamera();
              },
              panBy: (screenDeltaX, screenDeltaY) => {
                const camera = editor.getCamera();
                editor.setCamera(
                  {
                    x: camera.x - screenDeltaX / camera.z,
                    y: camera.y - screenDeltaY / camera.z,
                    z: camera.z,
                  },
                  { immediate: true },
                );
                publishCamera();
              },
              zoomAt: (nextZoom, viewportPoint) => {
                const camera = editor.getCamera();
                editor.setCamera(
                  {
                    x: camera.x + viewportPoint.x * (1 / nextZoom - 1 / camera.z),
                    y: camera.y + viewportPoint.y * (1 / nextZoom - 1 / camera.z),
                    z: nextZoom,
                  },
                  { immediate: true },
                );
                publishCamera();
              },
              zoomBy: (factor) => {
                const camera = editor.getCamera();
                const bounds = editor.getViewportScreenBounds();
                const nextZoom = Math.max(0.1, Math.min(8, camera.z * factor));
                const center = { x: bounds.width / 2, y: bounds.height / 2 };
                editor.setCamera(
                  {
                    x: camera.x + center.x * (1 / nextZoom - 1 / camera.z),
                    y: camera.y + center.y * (1 / nextZoom - 1 / camera.z),
                    z: nextZoom,
                  },
                  { immediate: true },
                );
                publishCamera();
              },
              reset: () => {
                editor.setCamera({ x: 0, y: 0, z: 1 }, { immediate: true });
                publishCamera();
              },
            });
            const stopCamera = editor.store.listen(
              ({ changes }) => {
                const cameraChanged =
                  Object.values(changes.added).some((record) => record.typeName === 'camera') ||
                  Object.values(changes.updated).some(([, record]) => record.typeName === 'camera');
                if (cameraChanged) {
                  publishCamera();
                }
              },
              { scope: 'session' },
            );
            const stopDrawing = store.listen(
              () => {
                runtime.markDirty('drawing', () =>
                  JSON.stringify({ document: getSnapshot(store).document }),
                );
              },
              { scope: 'document', source: 'user' },
            );

            const detachDrawingExport = runtime.attachDrawingExporter({
              exportPaperOverlay: async (bounds) => {
                const live = editorRef.current;
                if (!live) {
                  return null;
                }
                const shapeIds = [...live.getCurrentPageShapeIds()];
                if (shapeIds.length === 0) {
                  return null;
                }
                const result = await live.getSvgString(shapeIds, {
                  bounds: new Box(bounds.x, bounds.y, bounds.width, bounds.height),
                  background: false,
                  padding: 0,
                  scale: 1,
                  darkMode: false,
                });
                if (!result?.svg) {
                  return null;
                }
                return {
                  svg: result.svg,
                  width: result.width,
                  height: result.height,
                };
              },
            });

            cleanupRef.current = () => {
              stopDrawing();
              stopCamera();
              detachController();
              detachDrawingExport();
            };
            runtime.markReady('drawing');
          }}
        />
      )}
    </div>
  );
}
