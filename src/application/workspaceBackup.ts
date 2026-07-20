import type { PageContent, PageRepository } from './pageRepository';
import type { PageSummary } from '../domain/page';
import { isTauriRuntime } from '../infrastructure/pageRepository';

export const BACKUP_VERSION = 1 as const;

export type WorkspaceBackup = {
  version: typeof BACKUP_VERSION;
  exportedAt: string;
  pages: PageSummary[];
  contents: PageContent[];
};

export type BackupExportResult =
  | { status: 'saved'; path: string }
  | { status: 'cancelled' };

export async function buildWorkspaceBackup(
  repository: PageRepository,
): Promise<WorkspaceBackup> {
  const pages = await repository.listPages();
  const contents = await Promise.all(pages.map((page) => repository.loadPageContent(page.id)));
  return {
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    pages,
    contents,
  };
}

export function defaultBackupFileName(backup: WorkspaceBackup): string {
  const stamp = backup.exportedAt.slice(0, 10);
  return `notizen-backup-${stamp}.json`;
}

export function backupToJson(backup: WorkspaceBackup): string {
  return JSON.stringify(backup, null, 2);
}

/**
 * Exporta o backup pedindo pasta/arquivo ao utilizador.
 * - Desktop (Tauri): diálogo nativo de guardar ficheiro
 * - Browser: File System Access API se existir; senão download clássico
 */
export async function exportBackupWithPicker(backup: WorkspaceBackup): Promise<BackupExportResult> {
  const fileName = defaultBackupFileName(backup);
  const json = backupToJson(backup);

  if (isTauriRuntime()) {
    return exportBackupWithTauriDialog(json, fileName);
  }
  return exportBackupInBrowser(json, fileName);
}

async function exportBackupWithTauriDialog(
  json: string,
  fileName: string,
): Promise<BackupExportResult> {
  const { save } = await import('@tauri-apps/plugin-dialog');
  const { writeTextFile } = await import('@tauri-apps/plugin-fs');

  const path = await save({
    title: 'Export Notizen backup',
    defaultPath: fileName,
    filters: [{ name: 'JSON', extensions: ['json'] }],
  });

  if (!path) {
    return { status: 'cancelled' };
  }

  await writeTextFile(path, json);
  return { status: 'saved', path };
}

async function exportBackupInBrowser(
  json: string,
  fileName: string,
): Promise<BackupExportResult> {
  // File System Access API — deixa escolher pasta/local no Chrome/Edge.
  const picker = (
    window as Window & {
      showSaveFilePicker?: (options?: {
        suggestedName?: string;
        types?: { description: string; accept: Record<string, string[]> }[];
      }) => Promise<{
        createWritable: () => Promise<{
          write: (data: string) => Promise<void>;
          close: () => Promise<void>;
        }>;
      }>;
    }
  ).showSaveFilePicker;

  if (typeof picker === 'function') {
    try {
      const handle = await picker({
        suggestedName: fileName,
        types: [
          {
            description: 'JSON',
            accept: { 'application/json': ['.json'] },
          },
        ],
      });
      const writable = await handle.createWritable();
      await writable.write(json);
      await writable.close();
      return { status: 'saved', path: fileName };
    } catch (error: unknown) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        return { status: 'cancelled' };
      }
      // Outros erros → fallback download
    }
  }

  downloadBackupText(json, fileName);
  return { status: 'saved', path: fileName };
}

export function downloadBackupJson(backup: WorkspaceBackup, fileName?: string): void {
  downloadBackupText(backupToJson(backup), fileName ?? defaultBackupFileName(backup));
}

function downloadBackupText(json: string, fileName: string): void {
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.rel = 'noopener';
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export function parseWorkspaceBackup(raw: string): WorkspaceBackup {
  const parsed: unknown = JSON.parse(raw);
  if (!isWorkspaceBackup(parsed)) {
    throw new Error('Invalid Notizen backup file.');
  }
  return parsed;
}

function isWorkspaceBackup(value: unknown): value is WorkspaceBackup {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const record = value as Record<string, unknown>;
  return (
    record.version === BACKUP_VERSION &&
    Array.isArray(record.pages) &&
    Array.isArray(record.contents)
  );
}

/**
 * Importa um backup no repositório browser (substitui o estado local).
 * Em Tauri, o caller deve usar o comando nativo se disponível; este helper
 * tenta recriar páginas e conteúdos via API pública.
 */
export async function importWorkspaceBackup(
  repository: PageRepository,
  backup: WorkspaceBackup,
  mode: 'browser' | 'tauri',
): Promise<void> {
  if (mode === 'browser' && 'importBrowserSnapshot' in repository) {
    const browserRepo = repository as PageRepository & {
      importBrowserSnapshot: (backup: WorkspaceBackup) => Promise<void>;
    };
    await browserRepo.importBrowserSnapshot(backup);
    return;
  }

  // Fallback genérico: não apaga páginas existentes (evita perda acidental no Tauri
  // sem wipe). Cria páginas novas com os mesmos títulos e conteúdos.
  const idMap = new Map<string, string>();
  const ordered = [...backup.pages].sort((a, b) => a.position - b.position);

  for (const page of ordered) {
    // Só aninha se o pai já foi recriado neste import.
    let parentId: string | null = null;
    if (page.parentId !== null) {
      parentId = idMap.get(page.parentId) ?? null;
    }
    const created = await repository.createPage({
      parentId,
      title: page.title,
    });
    idMap.set(page.id, created.id);
    if (page.icon) {
      await repository.updatePageIcon(created.id, page.icon);
    }
  }

  for (const content of backup.contents) {
    const newId = idMap.get(content.pageId);
    if (!newId) {
      continue;
    }
    await repository.saveContent({
      ...content,
      pageId: newId,
    });
  }
}
