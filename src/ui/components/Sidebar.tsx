import {
  type DragEvent,
  type KeyboardEvent,
  memo,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { buildPageTree, type PageId, type PageTreeNode } from '../../domain/page';
import { useT } from '../../i18n/useT';
import { useUiStore } from '../store/uiStore';
import {
  ChevronIcon,
  CommandIcon,
  MoreIcon,
  PageIcon,
  PanelIcon,
  PlusIcon,
  SearchIcon,
  TrashIcon,
} from './Icons';

type SidebarProps = {
  onActivate: (pageId: PageId) => Promise<void>;
  onCreate: (parentId: PageId | null) => Promise<void>;
  onRename: (pageId: PageId, title: string) => Promise<void>;
  onDeleteRequest: (pageId: PageId) => void;
  onMove: (pageId: PageId, parentId: PageId | null, index: number) => Promise<void>;
};

export const Sidebar = memo(function Sidebar({
  onActivate,
  onCreate,
  onRename,
  onDeleteRequest,
  onMove,
}: SidebarProps) {
  const pages = useUiStore((state) => state.pages);
  const query = useUiStore((state) => state.searchQuery);
  const setQuery = useUiStore((state) => state.setSearchQuery);
  const collapsed = useUiStore((state) => state.sidebarCollapsed);
  const toggleSidebar = useUiStore((state) => state.toggleSidebar);
  const setSidebarCollapsed = useUiStore((state) => state.setSidebarCollapsed);
  const { t } = useT();
  const searchRef = useRef<HTMLInputElement>(null);
  const [draggedId, setDraggedId] = useState<PageId | null>(null);
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const tree = useMemo(() => buildPageTree(pages), [pages]);
  const matches = useMemo(
    () =>
      normalizedQuery
        ? pages
            .filter((page) => page.title.toLocaleLowerCase().includes(normalizedQuery))
            .sort((left, right) => right.updatedAt - left.updatedAt)
        : [],
    [normalizedQuery, pages],
  );
  const activatePage = async (pageId: PageId): Promise<void> => {
    await onActivate(pageId);
    if (window.matchMedia('(max-width: 899px)').matches) {
      setSidebarCollapsed(true);
    }
  };

  useEffect(() => {
    const focusSearch = (event: globalThis.KeyboardEvent): void => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLocaleLowerCase() === 'k') {
        event.preventDefault();
        if (useUiStore.getState().sidebarCollapsed) {
          useUiStore.getState().toggleSidebar();
          requestAnimationFrame(() => searchRef.current?.focus());
        } else {
          searchRef.current?.focus();
        }
      }
    };
    window.addEventListener('keydown', focusSearch);
    return () => window.removeEventListener('keydown', focusSearch);
  }, []);

  if (collapsed) {
    return (
      <aside className="sidebar sidebar-collapsed">
        <button className="brand-mark" onClick={toggleSidebar} aria-label={t('sidebarOpen')}>
          <img src="/notizen_logo.jpeg" alt="" />
        </button>
        <div className="collapsed-actions">
          <button
            className="icon-button"
            onClick={() => void onCreate(null)}
            aria-label={t('newPage')}
          >
            <PlusIcon />
          </button>
          <button
            className="icon-button"
            onClick={() => {
              toggleSidebar();
              requestAnimationFrame(() => searchRef.current?.focus());
            }}
            aria-label={t('search')}
          >
            <SearchIcon />
          </button>
        </div>
      </aside>
    );
  }

  return (
    <aside className="sidebar">
      <header className="sidebar-header" data-tauri-drag-region>
        <div className="brand" data-tauri-drag-region>
          <img src="/notizen_logo.jpeg" alt="" />
          <div>
            <strong>{t('appName')}</strong>
            <span>{t('appTagline')}</span>
          </div>
        </div>
        <button className="icon-button" onClick={toggleSidebar} aria-label={t('sidebarCollapse')}>
          <PanelIcon />
        </button>
      </header>

      <div className="sidebar-save-status">
        <SaveAssurance />
      </div>

      <div className="sidebar-search">
        <SearchIcon size={16} />
        <input
          ref={searchRef}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t('searchPages')}
          aria-label={t('searchPages')}
        />
        <kbd>
          <CommandIcon size={11} /> K
        </kbd>
      </div>

      <div className="sidebar-section-heading">
        <span>{normalizedQuery ? t('search') : t('appName')}</span>
        <button
          className="icon-button small"
          onClick={() => void onCreate(null)}
          aria-label={t('newPage')}
        >
          <PlusIcon size={15} />
        </button>
      </div>

      <nav
        className="page-tree"
        aria-label={t('appName')}
        onDragOver={(event) => {
          if (draggedId && event.target === event.currentTarget) {
            event.preventDefault();
          }
        }}
        onDrop={(event) => {
          if (!draggedId || event.target !== event.currentTarget) {
            return;
          }
          event.preventDefault();
          const rootCount = pages.filter(
            (page) => page.id !== draggedId && page.parentId === null,
          ).length;
          void onMove(draggedId, null, rootCount);
          setDraggedId(null);
        }}
      >
        {normalizedQuery
          ? matches.map((page) => (
              <SearchResult
                key={page.id}
                page={page}
                query={normalizedQuery}
                onActivate={activatePage}
              />
            ))
          : tree.map((node) => (
              <PageTreeItem
                key={node.id}
                node={node}
                depth={0}
                draggedId={draggedId}
                onDrag={setDraggedId}
                onActivate={activatePage}
                onCreate={onCreate}
                onRename={onRename}
                onDeleteRequest={onDeleteRequest}
                onMove={onMove}
              />
            ))}
        {normalizedQuery && matches.length === 0 ? (
          <div className="sidebar-no-results">
            <SearchIcon size={24} />
            <p>{t('noBlocksFound')}</p>
          </div>
        ) : null}
      </nav>
    </aside>
  );
});

type TreeItemProps = {
  node: PageTreeNode;
  depth: number;
  draggedId: PageId | null;
  onDrag: (pageId: PageId | null) => void;
  onActivate: (pageId: PageId) => Promise<void>;
  onCreate: (parentId: PageId | null) => Promise<void>;
  onRename: (pageId: PageId, title: string) => Promise<void>;
  onDeleteRequest: (pageId: PageId) => void;
  onMove: (pageId: PageId, parentId: PageId | null, index: number) => Promise<void>;
};

function PageTreeItem({
  node,
  depth,
  draggedId,
  onDrag,
  onActivate,
  onCreate,
  onRename,
  onDeleteRequest,
  onMove,
}: TreeItemProps) {
  const { t } = useT();
  const isActive = useUiStore((state) => state.activePageId === node.id);
  const pages = useUiStore((state) => state.pages);
  const expanded = useUiStore((state) => state.expandedPageIds.has(node.id));
  const toggleExpanded = useUiStore((state) => state.toggleExpanded);
  const expandPage = useUiStore((state) => state.expandPage);
  const [renaming, setRenaming] = useState(false);
  const [draftTitle, setDraftTitle] = useState(node.title);
  const [menuOpen, setMenuOpen] = useState(false);
  const [dropPosition, setDropPosition] = useState<'before' | 'inside' | 'after' | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const hasChildren = node.children.length > 0;

  useEffect(() => {
    if (renaming) {
      inputRef.current?.select();
    }
  }, [renaming]);

  const commitRename = (): void => {
    const nextTitle = draftTitle.trim();
    setRenaming(false);
    if (nextTitle && nextTitle !== node.title) {
      void onRename(node.id, nextTitle);
    } else {
      setDraftTitle(node.title);
    }
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>): void => {
    event.preventDefault();
    event.stopPropagation();
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = (event.clientY - rect.top) / rect.height;
    const intendedPosition = ratio < 0.25 ? 'before' : ratio > 0.75 ? 'after' : 'inside';
    setDropPosition(null);
    if (!draggedId || draggedId === node.id) {
      onDrag(null);
      return;
    }

    const siblings = pages
      .filter((page) => page.id !== draggedId && page.parentId === node.parentId)
      .sort((left, right) => left.position - right.position);
    const targetIndex = siblings.findIndex((page) => page.id === node.id);

    if (intendedPosition === 'inside') {
      const childCount = pages.filter(
        (page) => page.id !== draggedId && page.parentId === node.id,
      ).length;
      expandPage(node.id);
      void onMove(draggedId, node.id, childCount);
    } else {
      const index = Math.max(0, targetIndex + (intendedPosition === 'after' ? 1 : 0));
      void onMove(draggedId, node.parentId, index);
    }
    onDrag(null);
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>): void => {
    if (!draggedId || draggedId === node.id) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = (event.clientY - rect.top) / rect.height;
    setDropPosition(ratio < 0.25 ? 'before' : ratio > 0.75 ? 'after' : 'inside');
  };

  return (
    <div className="tree-branch">
      <div
        className={[
          'page-row',
          isActive ? 'active' : '',
          draggedId === node.id ? 'dragging' : '',
          dropPosition ? `drop-${dropPosition}` : '',
        ]
          .filter(Boolean)
          .join(' ')}
        style={{ '--tree-depth': depth } as React.CSSProperties}
        draggable={!renaming}
        onDragStart={(event) => {
          event.dataTransfer.effectAllowed = 'move';
          event.dataTransfer.setData('text/plain', node.id);
          onDrag(node.id);
        }}
        onDragEnd={() => {
          onDrag(null);
          setDropPosition(null);
        }}
        onDragOver={handleDragOver}
        onDragLeave={() => setDropPosition(null)}
        onDrop={handleDrop}
      >
        <button
          className={`tree-chevron ${expanded ? 'expanded' : ''} ${hasChildren ? '' : 'empty'}`}
          onClick={(event) => {
            event.stopPropagation();
            if (hasChildren) {
              toggleExpanded(node.id);
            }
          }}
          aria-label={expanded ? t('collapseSubpages') : t('expandSubpages')}
          tabIndex={hasChildren ? 0 : -1}
        >
          <ChevronIcon size={14} />
        </button>
        <button
          className="page-main"
          onClick={() => void onActivate(node.id)}
          onDoubleClick={() => setRenaming(true)}
        >
          {node.icon ? (
            <span className="page-row-icon" aria-hidden="true">
              {node.icon}
            </span>
          ) : (
            <PageIcon size={15} />
          )}
          {renaming ? (
            <input
              ref={inputRef}
              className="page-rename-input"
              value={draftTitle}
              onChange={(event) => setDraftTitle(event.target.value)}
              onBlur={commitRename}
              onClick={(event) => event.stopPropagation()}
              onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => {
                if (event.key === 'Enter') {
                  commitRename();
                }
                if (event.key === 'Escape') {
                  setDraftTitle(node.title);
                  setRenaming(false);
                }
              }}
              aria-label="Renomear página"
            />
          ) : (
            <span>{node.title}</span>
          )}
        </button>
        <button
          className="page-add-child"
          onClick={(event) => {
            event.stopPropagation();
            expandPage(node.id);
            void onCreate(node.id);
          }}
          aria-label={`Criar subpágina em ${node.title}`}
        >
          <PlusIcon size={14} />
        </button>
        <button
          ref={menuButtonRef}
          className="page-more"
          onClick={(event) => {
            event.stopPropagation();
            setMenuOpen((open) => !open);
          }}
          aria-label={`Mais ações para ${node.title}`}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
        >
          <MoreIcon size={15} />
        </button>
        {menuOpen ? (
          <PageMenu
            onRename={() => {
              setMenuOpen(false);
              setRenaming(true);
            }}
            onAdd={() => {
              setMenuOpen(false);
              expandPage(node.id);
              void onCreate(node.id);
            }}
            onDelete={() => {
              setMenuOpen(false);
              onDeleteRequest(node.id);
            }}
            onDismiss={() => setMenuOpen(false)}
            triggerRef={menuButtonRef}
          />
        ) : null}
      </div>
      {expanded && hasChildren ? (
        <div className="tree-children">
          {node.children.map((child) => (
            <PageTreeItem
              key={child.id}
              node={child}
              depth={depth + 1}
              draggedId={draggedId}
              onDrag={onDrag}
              onActivate={onActivate}
              onCreate={onCreate}
              onRename={onRename}
              onDeleteRequest={onDeleteRequest}
              onMove={onMove}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}

type PageMenuProps = {
  onRename: () => void;
  onAdd: () => void;
  onDelete: () => void;
  onDismiss: () => void;
  triggerRef: React.RefObject<HTMLButtonElement | null>;
};

function PageMenu({ onRename, onAdd, onDelete, onDismiss, triggerRef }: PageMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);

  useLayoutEffect(() => {
    const placeMenu = (): void => {
      const menu = menuRef.current;
      const trigger = triggerRef.current;
      if (!menu || !trigger) {
        return;
      }

      const triggerRect = trigger.getBoundingClientRect();
      const menuWidth = menu.offsetWidth;
      const menuHeight = menu.offsetHeight;
      const gutter = 8;
      const top =
        triggerRect.bottom + 4 + menuHeight <= window.innerHeight - gutter
          ? triggerRect.bottom + 4
          : Math.max(gutter, triggerRect.top - menuHeight - 4);
      const left = Math.max(
        gutter,
        Math.min(triggerRect.right - menuWidth, window.innerWidth - menuWidth - gutter),
      );
      setPosition({ top, left });
    };

    placeMenu();
    const pageTree = triggerRef.current?.closest('.page-tree');
    window.addEventListener('resize', placeMenu);
    pageTree?.addEventListener('scroll', placeMenu, { passive: true });
    return () => {
      window.removeEventListener('resize', placeMenu);
      pageTree?.removeEventListener('scroll', placeMenu);
    };
  }, [triggerRef]);

  useEffect(() => {
    const dismiss = (event: globalThis.MouseEvent): void => {
      if (event.target instanceof Node && !menuRef.current?.contains(event.target)) {
        onDismiss();
      }
    };
    const handleKeyboard = (event: globalThis.KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onDismiss();
        requestAnimationFrame(() => triggerRef.current?.focus());
      }
    };
    window.addEventListener('mousedown', dismiss);
    window.addEventListener('keydown', handleKeyboard);
    menuRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus();
    return () => {
      window.removeEventListener('mousedown', dismiss);
      window.removeEventListener('keydown', handleKeyboard);
    };
  }, [onDismiss, triggerRef]);

  return (
    <div
      ref={menuRef}
      className="page-menu"
      role="menu"
      style={{
        top: position?.top,
        left: position?.left,
        visibility: position ? 'visible' : 'hidden',
      }}
    >
      <button onClick={onRename} role="menuitem">
        <PageIcon size={15} /> Renomear
      </button>
      <button onClick={onAdd} role="menuitem">
        <PlusIcon size={15} /> Adicionar subpágina
      </button>
      <span className="menu-separator" />
      <button className="danger" onClick={onDelete} role="menuitem">
        <TrashIcon size={15} /> Excluir
      </button>
    </div>
  );
}

type SearchResultProps = {
  page: PageTreeNode | Omit<PageTreeNode, 'children'>;
  query: string;
  onActivate: (pageId: PageId) => Promise<void>;
};

function SearchResult({ page, query, onActivate }: SearchResultProps) {
  const isActive = useUiStore((state) => state.activePageId === page.id);
  const index = page.title.toLocaleLowerCase('pt-BR').indexOf(query);
  const before = index >= 0 ? page.title.slice(0, index) : page.title;
  const match = index >= 0 ? page.title.slice(index, index + query.length) : '';
  const after = index >= 0 ? page.title.slice(index + query.length) : '';

  return (
    <button
      className={`search-result ${isActive ? 'active' : ''}`}
      onClick={() => void onActivate(page.id)}
    >
      {page.icon ? (
        <span className="page-row-icon" aria-hidden="true">
          {page.icon}
        </span>
      ) : (
        <PageIcon size={15} />
      )}
      <span>
        {before}
        {match ? <mark>{match}</mark> : null}
        {after}
      </span>
    </button>
  );
}

function SaveAssurance() {
  const { t } = useT();
  const status = useUiStore((state) => state.saveStatus);
  return (
    <div className={`save-assurance ${status}`} aria-live="polite">
      <span className="save-dot" />
      {status === 'saved' ? t('saved') : status === 'saving' ? t('saving') : t('saveFailed')}
    </div>
  );
}
