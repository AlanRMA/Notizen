import { getCurrentWindow } from '@tauri-apps/api/window';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { ensureChildPageLink, removeChildPageLink } from '../application/pageLinks';
import { flushActiveRuntime } from '../application/runtimeRegistry';
import {
  ensureWelcomePage,
  resetWorkspaceToWelcome,
} from '../application/welcomePage';
import {
  canMovePage,
  planPageMove,
  sanitizePageTitle,
  type PageId,
  type PageSummary,
} from '../domain/page';
import type { Locale } from '../i18n';
import { isOnboardingComplete, markOnboardingComplete } from '../i18n/onboarding';
import { createPageRepository, isTauriRuntime } from '../infrastructure/pageRepository';
import { markPerformance } from '../infrastructure/performanceProbe';
import { useT } from '../i18n/useT';
import { applyAppearance } from './appearance';
import { ConfirmDialog } from './components/ConfirmDialog';
import { EmptyState } from './components/EmptyState';
import { CloseIcon } from './components/Icons';
import { LanguageOnboardingDialog } from './components/LanguageOnboardingDialog';
import { SettingsDialog } from './components/SettingsDialog';
import { Sidebar } from './components/Sidebar';
import {
  OPEN_INTERNAL_PAGE_EVENT,
  type OpenInternalPageDetail,
} from './editor/extensions/internalPageLink';
import { PageWorkspace } from './editor/PageWorkspace';
import { useUiStore } from './store/uiStore';

const LAST_PAGE_KEY = 'notizen.last-page';
const repository = createPageRepository();

export function App() {
  const { t } = useT();
  const pages = useUiStore((state) => state.pages);
  const activePageId = useUiStore((state) => state.activePageId);
  const theme = useUiStore((state) => state.theme);
  const loading = useUiStore((state) => state.loading);
  const error = useUiStore((state) => state.error);
  const setPages = useUiStore((state) => state.setPages);
  const upsertPage = useUiStore((state) => state.upsertPage);
  const removePages = useUiStore((state) => state.removePages);
  const setActivePage = useUiStore((state) => state.setActivePage);
  const expandPage = useUiStore((state) => state.expandPage);
  const setLoading = useUiStore((state) => state.setLoading);
  const setError = useUiStore((state) => state.setError);
  const setLocale = useUiStore((state) => state.setLocale);
  const locale = useUiStore((state) => state.locale);
  const [deleteTargetId, setDeleteTargetId] = useState<PageId | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [needsOnboarding, setNeedsOnboarding] = useState(() => !isOnboardingComplete());
  const [onboardingBusy, setOnboardingBusy] = useState(false);
  const onboardingBusyRef = useRef(false);
  const activePage = pages.find((page) => page.id === activePageId) ?? null;
  const deleteTarget = pages.find((page) => page.id === deleteTargetId) ?? null;
  const ancestors = useMemo(
    () => (activePage ? findAncestors(pages, activePage) : []),
    [activePage, pages],
  );

  useEffect(() => {
    return applyAppearance(theme);
  }, [theme]);

  useEffect(() => {
    if (needsOnboarding) {
      setLoading(false);
      return;
    }

    let current = true;

    void ensureWelcomePage(repository, useUiStore.getState().locale)
      .then((nextPages) => {
        if (!current) {
          return;
        }
        setPages(nextPages);
        const remembered = localStorage.getItem(LAST_PAGE_KEY);
        const initial =
          nextPages.find((page) => page.id === remembered)?.id ?? nextPages.at(0)?.id ?? null;
        expandAncestors(nextPages, initial, expandPage);
        setActivePage(initial);
      })
      .catch((loadError: unknown) => {
        if (current) {
          setError(toMessage(loadError, t('errLoadPages')));
        }
      })
      .finally(() => {
        if (current) {
          setLoading(false);
        }
      });

    return () => {
      current = false;
    };
  }, [expandPage, needsOnboarding, setActivePage, setError, setLoading, setPages, t]);

  const completeOnboarding = useCallback(
    async (chosen: Locale): Promise<void> => {
      if (onboardingBusyRef.current) {
        return;
      }
      onboardingBusyRef.current = true;
      setOnboardingBusy(true);
      setError(null);

      // Fecha o popup e grava locale/onboarding cedo — o seed não pode prender a UI.
      setLocale(chosen);
      markOnboardingComplete();
      setNeedsOnboarding(false);

      try {
        const welcome = await resetWorkspaceToWelcome(repository, chosen);
        setPages([welcome]);
        setActivePage(welcome.id);
      } catch (onboardingError: unknown) {
        try {
          const fallback = await ensureWelcomePage(repository, chosen);
          setPages(fallback);
          setActivePage(fallback.at(0)?.id ?? null);
        } catch {
          setError(toMessage(onboardingError, t('errCreatePage')));
        }
      } finally {
        onboardingBusyRef.current = false;
        setOnboardingBusy(false);
      }
    },
    [setActivePage, setError, setLocale, setPages, t],
  );

  useEffect(() => {
    if (activePageId) {
      localStorage.setItem(LAST_PAGE_KEY, activePageId);
    }
  }, [activePageId]);

  useEffect(() => {
    const flushBeforeUnload = (): void => {
      void flushActiveRuntime();
    };
    const flushOnBlur = (): void => {
      void flushActiveRuntime().catch((blurError: unknown) => {
        setError(toMessage(blurError, 'Não foi possível salvar ao sair da janela.'));
      });
    };
    window.addEventListener('beforeunload', flushBeforeUnload);
    window.addEventListener('blur', flushOnBlur);
    return () => {
      window.removeEventListener('beforeunload', flushBeforeUnload);
      window.removeEventListener('blur', flushOnBlur);
    };
  }, [setError]);

  useEffect(() => {
    if (!isTauriRuntime()) {
      return;
    }

    let unlisten: (() => void) | undefined;
    let cancelled = false;
    let destroying = false;
    void getCurrentWindow()
      .onCloseRequested(async (event) => {
        if (destroying) {
          return;
        }
        event.preventDefault();
        try {
          await flushActiveRuntime();
          try {
            await repository.flush();
          } catch {
            // O commit já está durável no WAL; falha de checkpoint não deve
            // aprisionar o usuário na janela durante o fechamento.
          }
          destroying = true;
          await getCurrentWindow().destroy();
        } catch (closeError) {
          destroying = false;
          setError(toMessage(closeError, 'Não foi possível salvar antes de fechar.'));
        }
      })
      .then((stopListening) => {
        if (cancelled) {
          stopListening();
        } else {
          unlisten = stopListening;
        }
      })
      .catch((listenError: unknown) => {
        if (!cancelled) {
          setError(toMessage(listenError, 'Não foi possível proteger o fechamento da janela.'));
        }
      });

    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, [setError]);

  const activatePage = useCallback(
    async (pageId: PageId): Promise<void> => {
      if (pageId === useUiStore.getState().activePageId) {
        return;
      }
      markPerformance('page-switch');
      const pendingFlush = flushActiveRuntime();
      expandAncestors(useUiStore.getState().pages, pageId, expandPage);
      setActivePage(pageId);
      await pendingFlush.catch((switchError: unknown) => {
        setError(toMessage(switchError, 'Não foi possível salvar antes de trocar de página.'));
      });
    },
    [expandPage, setActivePage, setError],
  );

  useEffect(() => {
    const onOpenInternalPage = (event: Event): void => {
      const customEvent = event as CustomEvent<OpenInternalPageDetail>;
      const pageId = customEvent.detail.pageId.trim();
      if (!pageId) {
        return;
      }
      const known = useUiStore.getState().pages.some((page) => page.id === pageId);
      if (!known) {
        setError('A página vinculada não existe mais.');
        return;
      }
      event.preventDefault();
      void activatePage(pageId);
    };
    window.addEventListener(OPEN_INTERNAL_PAGE_EVENT, onOpenInternalPage);
    return () => window.removeEventListener(OPEN_INTERNAL_PAGE_EVENT, onOpenInternalPage);
  }, [activatePage, setError]);

  const createPage = useCallback(
    async (parentId: PageId | null): Promise<void> => {
      const pendingFlush = flushActiveRuntime();
      void pendingFlush.catch((saveError: unknown) => {
        setError(toMessage(saveError, t('errPreviousUnsaved')));
      });
      try {
        // Título default no idioma atual — não reescreve páginas existentes.
        const created = await repository.createPage({ parentId, title: t('untitled') });
        setPages(await repository.listPages());
        if (parentId) {
          expandPage(parentId);
        }
        setActivePage(created.id);
      } catch (createError) {
        setError(toMessage(createError, t('errCreatePage')));
      }
    },
    [expandPage, setActivePage, setError, setPages, t],
  );

  /** Cria página irmã da atual (mesmo parentId) e devolve o resumo — usado pelo picker de /page. */
  const createSiblingPage = useCallback(async (): Promise<PageSummary | null> => {
    const active = useUiStore.getState().pages.find((p) => p.id === useUiStore.getState().activePageId);
    const parentId = active?.parentId ?? null;
    try {
      await flushActiveRuntime().catch(() => undefined);
      const created = await repository.createPage({ parentId, title: t('untitled') });
      setPages(await repository.listPages());
      if (parentId) {
        expandPage(parentId);
      }
      return created;
    } catch (createError) {
      setError(toMessage(createError, t('errCreatePage')));
      return null;
    }
  }, [expandPage, setError, setPages, t]);

  const renamePage = useCallback(
    async (pageId: PageId, title: string): Promise<void> => {
      try {
        const renamed = await repository.renamePage(pageId, sanitizePageTitle(title));
        upsertPage(renamed);
      } catch (renameError) {
        setError(toMessage(renameError, 'Não foi possível renomear a página.'));
      }
    },
    [setError, upsertPage],
  );

  const updatePageIcon = useCallback(
    async (pageId: PageId, icon: string | null): Promise<void> => {
      try {
        const updated = await repository.updatePageIcon(pageId, icon);
        upsertPage(updated);
      } catch (iconError) {
        setError(toMessage(iconError, 'Não foi possível atualizar o ícone da página.'));
      }
    },
    [setError, upsertPage],
  );

  const movePage = useCallback(
    async (pageId: PageId, parentId: PageId | null, index: number): Promise<void> => {
      try {
        if (!canMovePage(pages, pageId, parentId)) {
          throw new Error('Uma página não pode ficar dentro de uma descendente.');
        }
        const child = pages.find((page) => page.id === pageId);
        if (!child) {
          throw new Error('Página não encontrada.');
        }
        // Salva a página aberta antes de alterar a árvore / docs.
        await flushActiveRuntime().catch(() => undefined);
        const move = planPageMove(pages, pageId, parentId, index);
        const previousParent = child.parentId;
        await repository.movePage(move);
        const activeId = useUiStore.getState().activePageId;
        // Saiu de um pai: remove a referência /page no documento do pai antigo.
        if (previousParent && previousParent !== parentId) {
          await removeChildPageLink(repository, previousParent, pageId, activeId);
        }
        // Entrou em um pai: grava referência /page no final do doc da externa.
        if (parentId && parentId !== previousParent) {
          await ensureChildPageLink(
            repository,
            parentId,
            { ...child, parentId },
            activeId,
          );
        }
        await flushActiveRuntime().catch(() => undefined);
        setPages(await repository.listPages());
        if (parentId) {
          expandPage(parentId);
        }
      } catch (moveError) {
        setError(toMessage(moveError, 'Não foi possível mover a página.'));
      }
    },
    [expandPage, pages, setError, setPages],
  );

  const deletePage = useCallback(async (): Promise<void> => {
    if (!deleteTargetId) {
      return;
    }

    const deletedIds = collectDescendantIds(pages, deleteTargetId);
    const remaining = pages.filter((page) => !deletedIds.has(page.id));
    try {
      if (activePageId && deletedIds.has(activePageId)) {
        await flushActiveRuntime();
      }
      await repository.deletePage(deleteTargetId);
      removePages(deletedIds);
      if (activePageId && deletedIds.has(activePageId)) {
        setActivePage(remaining.at(0)?.id ?? null);
      }
      setDeleteTargetId(null);
    } catch (deleteError) {
      setError(toMessage(deleteError, 'Não foi possível excluir a página.'));
    }
  }, [activePageId, deleteTargetId, pages, removePages, setActivePage, setError]);

  return (
    <div className="app-shell">
      <Sidebar
        onActivate={activatePage}
        onCreate={createPage}
        onRename={renamePage}
        onDeleteRequest={setDeleteTargetId}
        onMove={movePage}
      />
      <main className="app-main">
        {loading || needsOnboarding ? (
          <AppLoading />
        ) : activePage ? (
          <PageWorkspace
            key={activePage.id}
            page={activePage}
            ancestors={ancestors}
            repository={repository}
            onRename={renamePage}
            onIconChange={updatePageIcon}
            onCreateSiblingPage={createSiblingPage}
            onOpenSettings={() => setSettingsOpen(true)}
          />
        ) : (
          <EmptyState onCreate={async () => createPage(null)} />
        )}
      </main>

      <LanguageOnboardingDialog
        open={needsOnboarding}
        initialLocale={locale}
        busy={onboardingBusy}
        onConfirm={(chosen) => {
          void completeOnboarding(chosen);
        }}
      />

      {error ? (
        <div className="error-toast" role="alert">
          <span>{error}</span>
          <button className="icon-button" onClick={() => setError(null)} aria-label={t('close')}>
            <CloseIcon size={16} />
          </button>
        </div>
      ) : null}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={t('confirmDeleteTitle')}
        description={t('confirmDeleteBody', {
          title: deleteTarget?.title ?? t('untitled'),
        })}
        onCancel={() => setDeleteTargetId(null)}
        onConfirm={() => void deletePage()}
      />

      <SettingsDialog
        open={settingsOpen}
        repository={repository}
        onClose={() => setSettingsOpen(false)}
        onImported={() => {
          setSettingsOpen(false);
        }}
      />
    </div>
  );
}

function AppLoading() {
  const { t } = useT();
  return (
    <div className="app-loading">
      <img src="/notizen_logo.jpeg" alt="" />
      <div className="app-loading-word">
        <strong>{t('appName')}</strong>
        <span>{t('loading')}</span>
      </div>
      <div className="app-loading-progress">
        <span />
      </div>
    </div>
  );
}

function findAncestors(pages: readonly PageSummary[], page: PageSummary): PageSummary[] {
  const byId = new Map(pages.map((item) => [item.id, item] as const));
  const result: PageSummary[] = [];
  const visited = new Set<PageId>();
  let parentId = page.parentId;

  while (parentId && !visited.has(parentId)) {
    visited.add(parentId);
    const parent = byId.get(parentId);
    if (!parent) {
      break;
    }
    result.unshift(parent);
    parentId = parent.parentId;
  }
  return result;
}

function expandAncestors(
  pages: readonly PageSummary[],
  pageId: PageId | null,
  expandPage: (pageId: PageId) => void,
): void {
  if (!pageId) {
    return;
  }
  const page = pages.find((item) => item.id === pageId);
  if (!page) {
    return;
  }
  for (const ancestor of findAncestors(pages, page)) {
    expandPage(ancestor.id);
  }
}

function collectDescendantIds(pages: readonly PageSummary[], rootId: PageId): Set<PageId> {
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

function toMessage(error: unknown, fallback: string): string {
  if (typeof error === 'string' && error.trim()) {
    return error;
  }
  if (error instanceof Error && error.message) {
    return error.message;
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
  return fallback;
}


