import { useState } from 'react';

import type { PageRuntime } from '../../application/pageRuntime';
import type { PageSummary } from '../../domain/page';
import { useT } from '../../i18n/useT';
import {
  ChevronIcon,
  DrawIcon,
  FilePdfIcon,
  LocateIcon,
  PanelIcon,
  PenIcon,
  SettingsIcon,
  ZoomInIcon,
  ZoomOutIcon,
} from '../components/Icons';
import { clampScale, exportPageToPdf } from '../export/exportPdf';
import { useUiStore } from '../store/uiStore';

type WorkspaceToolbarProps = {
  page: PageSummary;
  ancestors: readonly PageSummary[];
  runtime: PageRuntime | null;
  onRename: (title: string) => Promise<void>;
  onResetView?: () => void;
  onOpenSettings?: (() => void) | undefined;
};

export function WorkspaceToolbar({
  page,
  ancestors,
  runtime,
  onRename,
  onResetView,
  onOpenSettings,
}: WorkspaceToolbarProps) {
  const { t } = useT();
  const mode = useUiStore((state) => state.interactionMode);
  const setMode = useUiStore((state) => state.setInteractionMode);
  const sidebarCollapsed = useUiStore((state) => state.sidebarCollapsed);
  const toggleSidebar = useUiStore((state) => state.toggleSidebar);
  const setError = useUiStore((state) => state.setError);
  const [exporting, setExporting] = useState(false);
  const [pdfMenuOpen, setPdfMenuOpen] = useState(false);
  const [pdfScale, setPdfScale] = useState(100);

  const zoom = (factor: number): void => {
    runtime?.camera.zoomBy(factor);
  };

  const exportPdf = async (): Promise<void> => {
    if (exporting) {
      return;
    }
    setExporting(true);
    setPdfMenuOpen(false);
    try {
      await runtime?.flush();
      await exportPageToPdf({
        title: page.title || t('untitled'),
        scale: clampScale(pdfScale / 100),
        ...(runtime
          ? {
              exportDrawingOverlay: (bounds: {
                x: number;
                y: number;
                width: number;
                height: number;
              }) => runtime.exportDrawingPaperOverlay(bounds),
            }
          : {}),
      });
    } catch (error: unknown) {
      const message =
        error instanceof Error && error.message ? error.message : t('errExportPdf');
      setError(message);
    } finally {
      setExporting(false);
    }
  };

  return (
    <header className="workspace-toolbar" data-tauri-drag-region>
      <div className="toolbar-left" data-tauri-drag-region>
        {sidebarCollapsed ? (
          <button className="icon-button" onClick={toggleSidebar} aria-label={t('sidebarOpen')}>
            <PanelIcon />
          </button>
        ) : null}
        <div className="breadcrumbs" data-tauri-drag-region>
          {ancestors.slice(-2).map((ancestor) => (
            <span key={ancestor.id}>
              {ancestor.title}
              <ChevronIcon size={12} />
            </span>
          ))}
          <input
            key={`${page.id}:${page.title}`}
            defaultValue={page.title}
            onBlur={(event) => {
              if (event.target.value.trim() !== page.title) {
                void onRename(event.target.value);
              }
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.currentTarget.blur();
              }
            }}
            aria-label={t('pageTitle')}
          />
        </div>
      </div>

      <div className="mode-switch" role="group" aria-label={t('writeMode')}>
        <button
          className={mode === 'write' ? 'active' : ''}
          onClick={() => setMode('write')}
          aria-pressed={mode === 'write'}
        >
          <PenIcon size={16} />
          {t('modeWrite')}
        </button>
        <button
          className={mode === 'draw' ? 'active' : ''}
          onClick={() => setMode('draw')}
          aria-pressed={mode === 'draw'}
        >
          <DrawIcon size={17} />
          {t('modeDraw')}
        </button>
      </div>

      <div className="toolbar-right">
        <div className="zoom-controls">
          <button className="icon-button" onClick={() => zoom(1 / 1.2)} aria-label={t('zoomOut')}>
            <ZoomOutIcon size={16} />
          </button>
          <button
            className="icon-button"
            onClick={() => (onResetView ? onResetView() : runtime?.camera.reset())}
            aria-label={t('centerView')}
          >
            <LocateIcon size={16} />
          </button>
          <button className="icon-button" onClick={() => zoom(1.2)} aria-label={t('zoomIn')}>
            <ZoomInIcon size={16} />
          </button>
        </div>
        <div className="pdf-export-control">
          <button
            type="button"
            className="icon-button"
            onClick={() => setPdfMenuOpen((open) => !open)}
            disabled={exporting}
            aria-label={exporting ? t('exportingPdf') : t('exportPdf')}
            title={t('exportPdf')}
            aria-expanded={pdfMenuOpen}
          >
            <FilePdfIcon size={16} />
          </button>
          {pdfMenuOpen ? (
            <div className="pdf-export-popover" role="dialog" aria-label={t('pdfExportOptions')}>
              <label>
                <span>
                  {t('pdfScale')}: {pdfScale}%
                </span>
                <input
                  type="range"
                  min={50}
                  max={100}
                  step={5}
                  value={pdfScale}
                  onChange={(event) => setPdfScale(Number(event.target.value))}
                />
              </label>
              <button
                type="button"
                className="button button-primary"
                disabled={exporting}
                onClick={() => {
                  void exportPdf();
                }}
              >
                {exporting ? t('exportingPdf') : t('exportPdfAction')}
              </button>
            </div>
          ) : null}
        </div>
        {onOpenSettings ? (
          <button
            type="button"
            className="icon-button settings-trigger"
            onClick={onOpenSettings}
            aria-label={t('openSettings')}
            title={t('settings')}
          >
            <SettingsIcon size={16} />
          </button>
        ) : null}
      </div>
    </header>
  );
}
