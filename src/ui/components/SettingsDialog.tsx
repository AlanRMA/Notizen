import { useEffect, useId, useRef, useState } from 'react';

import type { PageRepository } from '../../application/pageRepository';
import {
  buildWorkspaceBackup,
  exportBackupWithPicker,
  importWorkspaceBackup,
  parseWorkspaceBackup,
} from '../../application/workspaceBackup';
import { LOCALE_LABELS, SUPPORTED_LOCALES, type Locale } from '../../i18n';
import { useT } from '../../i18n/useT';
import { isTauriRuntime } from '../../infrastructure/pageRepository';
import { useUiStore, type Theme } from '../store/uiStore';
import { CloseIcon, MonitorIcon, MoonIcon, SunIcon } from './Icons';

type SettingsDialogProps = {
  open: boolean;
  repository: PageRepository;
  onClose: () => void;
  onImported?: () => void;
};

export function SettingsDialog({ open, repository, onClose, onImported }: SettingsDialogProps) {
  const { t } = useT();
  const theme = useUiStore((state) => state.theme);
  const setTheme = useUiStore((state) => state.setTheme);
  const locale = useUiStore((state) => state.locale);
  const setLocale = useUiStore((state) => state.setLocale);
  const setError = useUiStore((state) => state.setError);
  const setPages = useUiStore((state) => state.setPages);
  const setActivePage = useUiStore((state) => state.setActivePage);
  const titleId = useId();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<'export' | 'import' | null>(null);
  const desktop = isTauriRuntime();

  useEffect(() => {
    if (!open) {
      return;
    }
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, open]);

  if (!open) {
    return null;
  }

  const exportBackup = async (): Promise<void> => {
    setBusy('export');
    try {
      const backup = await buildWorkspaceBackup(repository);
      const result = await exportBackupWithPicker(backup);
      if (result.status === 'cancelled') {
        return;
      }
    } catch (error: unknown) {
      setError(error instanceof Error ? error.message : t('errStorage'));
    } finally {
      setBusy(null);
    }
  };

  const importBackup = async (file: File): Promise<void> => {
    setBusy('import');
    try {
      const text = await file.text();
      const backup = parseWorkspaceBackup(text);
      await importWorkspaceBackup(repository, backup, desktop ? 'tauri' : 'browser');
      const pages = await repository.listPages();
      setPages(pages);
      setActivePage(pages[0]?.id ?? null);
      onImported?.();
    } catch (error: unknown) {
      setError(error instanceof Error ? error.message : t('errStorage'));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="dialog-backdrop" role="presentation" onMouseDown={onClose}>
      <section
        className="dialog settings-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <button className="icon-button dialog-close" onClick={onClose} aria-label={t('close')}>
          <CloseIcon />
        </button>
        <h2 id={titleId}>{t('settings')}</h2>
        <p className="settings-lead">
          {desktop ? t('appTagline') : t('webSettingsLead')}
        </p>

        <div className="settings-section">
          <label className="settings-field">
            <span>{t('themeToggle')}</span>
            <select
              value={theme}
              onChange={(event) => setTheme(event.target.value as Theme)}
            >
              <option value="light">{t('themeLight')}</option>
              <option value="dark">{t('themeDark')}</option>
              <option value="system">{t('themeSystem')}</option>
            </select>
          </label>
          <div className="settings-theme-icons" aria-hidden="true">
            {theme === 'light' ? <SunIcon size={16} /> : null}
            {theme === 'dark' ? <MoonIcon size={16} /> : null}
            {theme === 'system' ? <MonitorIcon size={16} /> : null}
          </div>
        </div>

        <div className="settings-section">
          <label className="settings-field">
            <span>{t('language')}</span>
            <select
              value={locale}
              onChange={(event) => setLocale(event.target.value as Locale)}
            >
              {SUPPORTED_LOCALES.map((code) => (
                <option key={code} value={code}>
                  {LOCALE_LABELS[code]}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="settings-section settings-backup">
          <strong>{t('exportBackup')}</strong>
          <p>
            {desktop
              ? t('backupDesktopHint')
              : t('backupBrowserHint')}
          </p>
          <div className="settings-actions">
            <button
              type="button"
              className="button button-quiet"
              disabled={busy !== null}
              onClick={() => {
                void exportBackup();
              }}
            >
              {busy === 'export' ? t('loading') : t('exportBackup')}
            </button>
            <button
              type="button"
              className="button button-primary"
              disabled={busy !== null}
              onClick={() => fileInputRef.current?.click()}
            >
              {busy === 'import' ? t('loading') : t('importBackup')}
            </button>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            className="notizen-visually-hidden"
            onChange={(event) => {
              const file = event.currentTarget.files?.item(0);
              event.currentTarget.value = '';
              if (file) {
                void importBackup(file);
              }
            }}
          />
        </div>

        <div className="dialog-actions">
          <button type="button" className="button button-quiet" onClick={onClose}>
            {t('close')}
          </button>
        </div>
      </section>
    </div>
  );
}
