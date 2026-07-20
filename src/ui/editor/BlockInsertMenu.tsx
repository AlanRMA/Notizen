import type { Editor } from '@tiptap/core';
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from 'react';

import type { PageSummary } from '../../domain/page';
import { useT } from '../../i18n/useT';
import {
  AudioIcon,
  ChecklistIcon,
  CodeIcon,
  DividerIcon,
  EquationIcon,
  ImageIcon,
  ListIcon,
  PageIcon,
  PlusIcon,
  QuoteIcon,
  TableIcon,
  ToggleIcon,
} from '../components/Icons';
import { useUiStore } from '../store/uiStore';
import {
  insertImageFile,
  runInsertAction,
  SLASH_COMMANDS,
  type InsertActionId,
} from './insertActions';

type BlockInsertMenuProps = {
  editor: Editor;
  onCreateSiblingPage: () => Promise<PageSummary | null>;
};

type MenuAction = {
  id: InsertActionId;
  label: string;
  description: string;
  keywords: string;
  icon: ReactNode;
  slash: string;
};

const ICONS: Record<InsertActionId, ReactNode> = {
  h1: <span className="block-insert-text-icon">H1</span>,
  h2: <span className="block-insert-text-icon">H2</span>,
  h3: <span className="block-insert-text-icon">H3</span>,
  h4: <span className="block-insert-text-icon">H4</span>,
  list: <ListIcon size={16} />,
  todo: <ChecklistIcon size={16} />,
  toggle: <ToggleIcon size={16} />,
  code: <CodeIcon size={16} />,
  quote: <QuoteIcon size={16} />,
  page: <PageIcon size={16} />,
  audio: <AudioIcon size={16} />,
  image: <ImageIcon size={16} />,
  div: <DividerIcon size={16} />,
  tex: <EquationIcon size={16} />,
  table: <TableIcon size={16} />,
};

const INSERT_ACTIONS: readonly MenuAction[] = SLASH_COMMANDS.map((cmd) => ({
  id: cmd.id,
  label: cmd.label,
  description: `${cmd.description}  ·  /${cmd.slash}`,
  keywords: cmd.keywords,
  icon: ICONS[cmd.id],
  slash: cmd.slash,
}));

export function BlockInsertMenu({ editor, onCreateSiblingPage }: BlockInsertMenuProps) {
  const { t } = useT();
  const menuId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [pagePickerOpen, setPagePickerOpen] = useState(false);
  const [creatingPage, setCreatingPage] = useState(false);
  const pages = useUiStore((state) => state.pages);

  const close = useCallback((): void => {
    setOpen(false);
    setQuery('');
    setPagePickerOpen(false);
  }, []);

  const keepSelection = (event: MouseEvent): void => {
    event.preventDefault();
  };

  const runAction = useCallback(
    (actionId: InsertActionId): void => {
      const result = runInsertAction(editor, actionId);
      if (result.kind === 'pick-page') {
        setPagePickerOpen(true);
        return;
      }
      if (result.kind === 'pick-image') {
        imageInputRef.current?.click();
        return;
      }
      close();
    },
    [close, editor],
  );

  const filtered = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase();
    if (!normalized) {
      return INSERT_ACTIONS;
    }
    return INSERT_ACTIONS.filter(
      (action) =>
        action.label.toLocaleLowerCase().includes(normalized) ||
        action.description.toLocaleLowerCase().includes(normalized) ||
        action.slash.includes(normalized) ||
        action.keywords.includes(normalized),
    );
  }, [query]);

  useEffect(() => {
    if (!open) {
      return;
    }
    const onPointerDown = (event: PointerEvent): void => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        close();
      }
    };
    const onKeyDown = (event: globalThis.KeyboardEvent): void => {
      if (event.key === 'Escape') {
        close();
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [close, open]);

  const insertPageLink = (page: PageSummary): void => {
    editor
      .chain()
      .focus()
      .insertPageLink({
        pageId: page.id,
        title: page.title || 'Página sem título',
        icon: page.icon,
      })
      .run();
    close();
  };

  const createAndLinkSibling = (): void => {
    if (creatingPage) {
      return;
    }
    setCreatingPage(true);
    void onCreateSiblingPage()
      .then((created) => {
        if (created) {
          insertPageLink(created);
        }
      })
      .finally(() => {
        setCreatingPage(false);
      });
  };

  return (
    <div className="block-insert-menu" ref={rootRef}>
      <button
        type="button"
        className={open ? 'active insert-trigger' : 'insert-trigger'}
        onMouseDown={keepSelection}
        onClick={() => {
          setOpen((current) => !current);
          setPagePickerOpen(false);
          setQuery('');
        }}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        aria-label={t('insertBlock')}
        title={t('insertBlockHint')}
      >
        <PlusIcon size={15} />
      </button>

      <input
        ref={imageInputRef}
        className="notizen-visually-hidden"
        type="file"
        accept="image/*"
        tabIndex={-1}
        onChange={(event) => {
          const file = event.currentTarget.files?.item(0);
          event.currentTarget.value = '';
          if (!file) {
            return;
          }
          void insertImageFile(editor, file).then(close);
        }}
      />

      {open ? (
        <div className="block-insert-popover" id={menuId} role="menu" aria-label="Blocos">
          {pagePickerOpen ? (
            <PagePickerPanel
              pages={pages}
              creating={creatingPage}
              onBack={() => setPagePickerOpen(false)}
              onSelect={insertPageLink}
              onCreate={createAndLinkSibling}
            />
          ) : (
            <>
              <input
                className="block-insert-search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => {
                  if (event.key === 'Enter' && filtered[0]) {
                    event.preventDefault();
                    runAction(filtered[0].id);
                  }
                }}
                placeholder={t('filterBlocks')}
                aria-label={t('filterBlocks')}
                autoFocus
              />
              <ul className="block-insert-list">
                {filtered.length === 0 ? (
                  <li className="block-insert-empty">{t('noBlocksFound')}</li>
                ) : (
                  filtered.map((action) => (
                    <li key={action.id}>
                      <button
                        type="button"
                        role="menuitem"
                        onMouseDown={keepSelection}
                        onClick={() => runAction(action.id)}
                      >
                        <span className="block-insert-icon" aria-hidden="true">
                          {action.icon}
                        </span>
                        <span className="block-insert-copy">
                          <strong>{action.label}</strong>
                          <span>{action.description}</span>
                        </span>
                      </button>
                    </li>
                  ))
                )}
              </ul>
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}

function PagePickerPanel({
  pages,
  creating,
  onBack,
  onSelect,
  onCreate,
}: {
  pages: readonly PageSummary[];
  creating: boolean;
  onBack: () => void;
  onSelect: (page: PageSummary) => void;
  onCreate: () => void;
}) {
  const { t } = useT();
  const [query, setQuery] = useState('');
  const filtered = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase();
    if (!normalized) {
      return pages;
    }
    return pages.filter((page) => page.title.toLocaleLowerCase().includes(normalized));
  }, [pages, query]);

  return (
    <div className="block-page-picker">
      <div className="block-page-picker-header">
        <button type="button" onMouseDown={(event) => event.preventDefault()} onClick={onBack}>
          ← {t('back')}
        </button>
        <strong>{t('linkToPage')}</strong>
      </div>
      <button
        type="button"
        className="block-page-picker-create"
        disabled={creating}
        onMouseDown={(event) => event.preventDefault()}
        onClick={onCreate}
      >
        {creating ? t('creating') : t('addPage')}
      </button>
      <input
        className="block-insert-search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder={t('searchPages')}
        aria-label={t('searchPages')}
        autoFocus
      />
      <ul className="block-insert-list">
        {filtered.length === 0 ? (
          <li className="block-insert-empty">{t('noBlocksFound')}</li>
        ) : (
          filtered.map((page) => (
            <li key={page.id}>
              <button
                type="button"
                role="menuitem"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => onSelect(page)}
              >
                <span className="block-insert-icon" aria-hidden="true">
                  {page.icon ?? '📄'}
                </span>
                <span className="block-insert-copy">
                  <strong>{page.title || t('untitled')}</strong>
                  <span>{t('referenceInDocument')}</span>
                </span>
              </button>
            </li>
          ))
        )}
      </ul>
    </div>
  );
}
