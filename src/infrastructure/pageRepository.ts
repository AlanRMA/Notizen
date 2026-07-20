import { invoke } from '@tauri-apps/api/core';

import type { CreatePageInput, PageContent, PageRepository } from '../application/pageRepository';
import {
  planPageMove,
  sanitizePageTitle,
  type PageId,
  type PageMove,
  type PageSummary,
} from '../domain/page';

type RawPage = {
  id: string;
  parentId: string | null;
  title: string;
  icon: string | null;
  position: number;
  createdAt: number;
  updatedAt: number;
};

type RawContent = {
  pageId: string;
  docJson: string;
  drawingJson: string;
  updatedAt: number;
};

const EMPTY_DOCUMENT_JSON = JSON.stringify({
  type: 'doc',
  content: [{ type: 'paragraph' }],
});
/** Backend Tauri exige objeto JSON; '' falha em validate_json_object. */
const EMPTY_DRAWING_JSON = '{}';

class TauriPageRepository implements PageRepository {
  async listPages(): Promise<PageSummary[]> {
    return (await invoke<RawPage[]>('list_pages')).map(mapPage);
  }

  async searchPages(query: string): Promise<PageSummary[]> {
    return (await invoke<RawPage[]>('search_pages', { query })).map(mapPage);
  }

  async createPage(input: CreatePageInput): Promise<PageSummary> {
    return mapPage(
      await invoke<RawPage>('create_page', {
        parentId: input.parentId,
        title: sanitizePageTitle(input.title),
      }),
    );
  }

  async renamePage(pageId: PageId, title: string): Promise<PageSummary> {
    return mapPage(
      await invoke<RawPage>('rename_page', {
        pageId,
        title: sanitizePageTitle(title),
      }),
    );
  }

  async updatePageIcon(pageId: PageId, icon: string | null): Promise<PageSummary> {
    return mapPage(await invoke<RawPage>('update_page_icon', { pageId, icon }));
  }

  async deletePage(pageId: PageId): Promise<void> {
    await invoke('delete_page', { pageId });
  }

  async movePage(move: PageMove): Promise<PageSummary> {
    return mapPage(
      await invoke<RawPage>('move_page', {
        pageId: move.pageId,
        parentId: move.parentId,
        position: move.position,
      }),
    );
  }

  async loadPageContent(pageId: PageId): Promise<PageContent> {
    return mapContent(await invoke<RawContent>('load_page_content', { pageId }));
  }

  async saveText(pageId: PageId, docJson: string): Promise<void> {
    await invoke('save_text_content', { pageId, docJson });
  }

  async saveDrawing(pageId: PageId, drawingJson: string): Promise<void> {
    await invoke('save_drawing_content', { pageId, drawingJson });
  }

  async saveContent(content: PageContent): Promise<void> {
    await invoke('save_page_content', {
      pageId: content.pageId,
      docJson: content.docJson,
      drawingJson: content.drawingJson,
    });
  }

  async flush(): Promise<void> {
    await invoke('flush_pending_saves');
  }
}

type BrowserState = {
  pages: PageSummary[];
  content: Record<PageId, PageContent>;
};

type StoredPageSummary = Omit<PageSummary, 'icon'> & {
  icon?: unknown;
};

type StoredBrowserState = {
  pages: StoredPageSummary[];
  content: Record<PageId, PageContent>;
};

/**
 * Cache web da workspace.
 * Preferência: IndexedDB (mais espaço). Fallback: localStorage.
 */
const BROWSER_STORAGE_KEY = 'notizen.web-workspace.v1';
const BROWSER_IDB_NAME = 'notizen-web';
const BROWSER_IDB_STORE = 'workspace';
const BROWSER_IDB_KEY = 'state';

class BrowserPageRepository implements PageRepository {
  #volatileState: BrowserState | null = null;
  #ready: Promise<void>;

  constructor() {
    this.#ready = this.#hydrate();
  }

  async listPages(): Promise<PageSummary[]> {
    const state = await this.#read();
    return state.pages;
  }

  async searchPages(query: string): Promise<PageSummary[]> {
    const state = await this.#read();
    const normalized = query.trim().toLocaleLowerCase();
    if (!normalized) {
      return state.pages;
    }
    return state.pages.filter((page) => page.title.toLocaleLowerCase().includes(normalized));
  }

  async createPage(input: CreatePageInput): Promise<PageSummary> {
    const state = await this.#read();
    const now = Date.now();
    const siblings = state.pages.filter((page) => page.parentId === input.parentId);
    const position = Math.max(0, ...siblings.map((page) => page.position)) + 1_000;
    const created: PageSummary = {
      id: crypto.randomUUID(),
      parentId: input.parentId,
      title: sanitizePageTitle(input.title),
      icon: null,
      position,
      createdAt: now,
      updatedAt: now,
    };
    state.pages.push(created);
    state.content[created.id] = {
      pageId: created.id,
      docJson: EMPTY_DOCUMENT_JSON,
      drawingJson: EMPTY_DRAWING_JSON,
      updatedAt: now,
    };
    await this.#write(state);
    return created;
  }

  async renamePage(pageId: PageId, title: string): Promise<PageSummary> {
    const state = await this.#read();
    const page = requirePage(state, pageId);
    const renamed = { ...page, title: sanitizePageTitle(title), updatedAt: Date.now() };
    state.pages = state.pages.map((item) => (item.id === pageId ? renamed : item));
    await this.#write(state);
    return renamed;
  }

  async updatePageIcon(pageId: PageId, icon: string | null): Promise<PageSummary> {
    const state = await this.#read();
    const page = requirePage(state, pageId);
    const updated = { ...page, icon, updatedAt: Date.now() };
    state.pages = state.pages.map((item) => (item.id === pageId ? updated : item));
    await this.#write(state);
    return updated;
  }

  async deletePage(pageId: PageId): Promise<void> {
    const state = await this.#read();
    const deletedIds = collectDescendants(state.pages, pageId);
    state.pages = state.pages.filter((page) => !deletedIds.has(page.id));
    state.content = Object.fromEntries(
      Object.entries(state.content).filter(([id]) => !deletedIds.has(id)),
    );
    await this.#write(state);
  }

  async movePage(move: PageMove): Promise<PageSummary> {
    const state = await this.#read();
    const planned = planPageMove(
      state.pages,
      move.pageId,
      move.parentId,
      state.pages.filter((page) => page.id !== move.pageId && page.parentId === move.parentId)
        .length,
    );
    const page = requirePage(state, move.pageId);
    const moved = {
      ...page,
      parentId: move.parentId,
      position: Number.isFinite(move.position) ? move.position : planned.position,
      updatedAt: Date.now(),
    };
    state.pages = state.pages.map((item) => (item.id === move.pageId ? moved : item));
    await this.#write(state);
    return moved;
  }

  async loadPageContent(pageId: PageId): Promise<PageContent> {
    const state = await this.#read();
    requirePage(state, pageId);
    return state.content[pageId] ?? createEmptyContent(pageId);
  }

  async saveText(pageId: PageId, docJson: string): Promise<void> {
    const state = await this.#read();
    requirePage(state, pageId);
    const current = state.content[pageId] ?? createEmptyContent(pageId);
    state.content[pageId] = { ...current, docJson, updatedAt: Date.now() };
    await this.#write(state);
  }

  async saveDrawing(pageId: PageId, drawingJson: string): Promise<void> {
    const state = await this.#read();
    requirePage(state, pageId);
    const current = state.content[pageId] ?? createEmptyContent(pageId);
    state.content[pageId] = { ...current, drawingJson, updatedAt: Date.now() };
    await this.#write(state);
  }

  async saveContent(content: PageContent): Promise<void> {
    const state = await this.#read();
    requirePage(state, content.pageId);
    state.content[content.pageId] = { ...content, updatedAt: Date.now() };
    await this.#write(state);
  }

  async flush(): Promise<void> {
    await this.#ready;
  }

  /** Substitui o workspace local por um backup JSON (web). */
  async importBrowserSnapshot(backup: {
    pages: PageSummary[];
    contents: PageContent[];
  }): Promise<void> {
    await this.#ready;
    const content: Record<PageId, PageContent> = {};
    for (const item of backup.contents) {
      content[item.pageId] = {
        ...item,
        drawingJson: item.drawingJson.trim() ? item.drawingJson : EMPTY_DRAWING_JSON,
      };
    }
    await this.#write({
      pages: backup.pages.map((page) => ({
        ...page,
        icon: page.icon ?? null,
      })),
      content,
    });
  }

  async #hydrate(): Promise<void> {
    const fromIdb = await readWorkspaceFromIdb();
    if (fromIdb) {
      this.#volatileState = fromIdb;
      return;
    }

    // Migra snapshots legados do localStorage (preview v3 e web v1).
    for (const key of [BROWSER_STORAGE_KEY, 'notizen.browser-preview.v3']) {
      try {
        const raw = localStorage.getItem(key);
        if (!raw) {
          continue;
        }
        const parsed: unknown = JSON.parse(raw);
        if (isStoredBrowserState(parsed)) {
          const normalized = normalizeBrowserState(parsed);
          this.#volatileState = normalized;
          await writeWorkspaceToIdb(normalized);
          return;
        }
      } catch {
        /* tenta próxima chave */
      }
    }

    this.#volatileState = createEmptyBrowserState();
  }

  async #read(): Promise<BrowserState> {
    await this.#ready;
    if (!this.#volatileState) {
      this.#volatileState = createEmptyBrowserState();
    }
    return structuredClone(this.#volatileState);
  }

  async #write(state: BrowserState): Promise<void> {
    this.#volatileState = structuredClone(state);
    await writeWorkspaceToIdb(state);
    // Espelho em localStorage quando couber (backup extra / abas antigas).
    try {
      localStorage.setItem(BROWSER_STORAGE_KEY, JSON.stringify(state));
    } catch {
      /* quota — IndexedDB é a fonte de verdade */
    }
  }
}

function openBrowserIdb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const request = indexedDB.open(BROWSER_IDB_NAME, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(BROWSER_IDB_STORE)) {
          db.createObjectStore(BROWSER_IDB_STORE);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function readWorkspaceFromIdb(): Promise<BrowserState | null> {
  const db = await openBrowserIdb();
  if (!db) {
    return null;
  }
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(BROWSER_IDB_STORE, 'readonly');
      const store = tx.objectStore(BROWSER_IDB_STORE);
      const request = store.get(BROWSER_IDB_KEY);
      request.onsuccess = () => {
        const value: unknown = request.result;
        if (isStoredBrowserState(value)) {
          resolve(normalizeBrowserState(value));
        } else {
          resolve(null);
        }
        db.close();
      };
      request.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

async function writeWorkspaceToIdb(state: BrowserState): Promise<void> {
  const db = await openBrowserIdb();
  if (!db) {
    return;
  }
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(BROWSER_IDB_STORE, 'readwrite');
      tx.objectStore(BROWSER_IDB_STORE).put(state, BROWSER_IDB_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export function createPageRepository(): PageRepository {
  return isTauriRuntime() ? new TauriPageRepository() : new BrowserPageRepository();
}

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

function mapPage(raw: RawPage): PageSummary {
  return {
    id: raw.id,
    parentId: raw.parentId,
    title: raw.title,
    icon: raw.icon,
    position: raw.position,
    createdAt: raw.createdAt,
    updatedAt: raw.updatedAt,
  };
}

function mapContent(raw: RawContent): PageContent {
  return {
    pageId: raw.pageId,
    docJson: raw.docJson,
    drawingJson: raw.drawingJson,
    updatedAt: raw.updatedAt,
  };
}

function createEmptyContent(pageId: PageId): PageContent {
  return {
    pageId,
    docJson: EMPTY_DOCUMENT_JSON,
    drawingJson: EMPTY_DRAWING_JSON,
    updatedAt: Date.now(),
  };
}

function requirePage(state: BrowserState, pageId: PageId): PageSummary {
  const page = state.pages.find((item) => item.id === pageId);
  if (!page) {
    throw new Error('Página não encontrada.');
  }
  return page;
}

function collectDescendants(pages: readonly PageSummary[], rootId: PageId): Set<PageId> {
  const result = new Set<PageId>([rootId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const page of pages) {
      if (page.parentId && result.has(page.parentId) && !result.has(page.id)) {
        result.add(page.id);
        changed = true;
      }
    }
  }
  return result;
}

function isStoredBrowserState(value: unknown): value is StoredBrowserState {
  return (
    typeof value === 'object' &&
    value !== null &&
    'pages' in value &&
    Array.isArray(value.pages) &&
    'content' in value &&
    typeof value.content === 'object'
  );
}

function normalizeBrowserState(state: StoredBrowserState): BrowserState {
  return {
    pages: state.pages.map((page) => ({
      ...page,
      icon: typeof page.icon === 'string' ? page.icon : null,
    })),
    content: state.content,
  };
}

function createEmptyBrowserState(): BrowserState {
  return {
    pages: [],
    content: {},
  };
}
