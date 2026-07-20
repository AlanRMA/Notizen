import type { JSONContent } from '@tiptap/core';
import { EditorContent, useEditor } from '@tiptap/react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import {
  ENSURE_PAGE_LINK_EVENT,
  REMOVE_PAGE_LINK_EVENT,
  type EnsurePageLinkDetail,
  type RemovePageLinkDetail,
} from '../../application/pageLinks';
import { tryParseDocument, type PageContent } from '../../application/pageRepository';
import type { PageRuntime } from '../../application/pageRuntime';
import type { PageSummary } from '../../domain/page';
import { cameraToCssTransform } from '../../domain/transform';
import { measureNextPaint } from '../../infrastructure/performanceProbe';
import { useT } from '../../i18n/useT';
import { useUiStore } from '../store/uiStore';
import { BlockDragHandle, FormattingToolbar } from './FormattingToolbar';
import { PageIdentityHeader } from './PageIdentityHeader';
import { SlashCommandMenu } from './SlashCommandMenu';
import { applySlashImage, type SlashMenuState } from './extensions/slashCommands';
import { slashBridge } from './extensions/slashBridge';
import { TEXT_EXTENSIONS } from './extensions/textExtensions';

type TextLayerProps = {
  content: PageContent;
  page: PageSummary;
  runtime: PageRuntime;
  onRename: (title: string) => Promise<void>;
  onIconChange: (icon: string | null) => Promise<void>;
  onCreateSiblingPage: () => Promise<PageSummary | null>;
};

export function TextLayer({
  content,
  page,
  runtime,
  onRename,
  onIconChange,
  onCreateSiblingPage,
}: TextLayerProps) {
  const document = useMemo(
    () => tryParseDocument(content.docJson) as JSONContent | null,
    [content.docJson],
  );

  if (!document) {
    return (
      <div className="layer-data-error text-data-error" role="alert">
        <strong>O texto desta página não pôde ser aberto.</strong>
        <span>O conteúdo original foi preservado e o autosave de texto está bloqueado.</span>
      </div>
    );
  }

  return (
    <ReadyTextLayer
      document={document}
      page={page}
      runtime={runtime}
      onRename={onRename}
      onIconChange={onIconChange}
      onCreateSiblingPage={onCreateSiblingPage}
    />
  );
}

function ReadyTextLayer({
  document,
  page,
  runtime,
  onRename,
  onIconChange,
  onCreateSiblingPage,
}: {
  document: JSONContent;
  page: PageSummary;
  runtime: PageRuntime;
  onRename: (title: string) => Promise<void>;
  onIconChange: (icon: string | null) => Promise<void>;
  onCreateSiblingPage: () => Promise<PageSummary | null>;
}) {
  const { t } = useT();
  const mode = useUiStore((state) => state.interactionMode);
  const layerRef = useRef<HTMLDivElement>(null);
  const worldRef = useRef<HTMLDivElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const finePointer = window.matchMedia('(pointer: fine)').matches;
  const [slashMenu, setSlashMenu] = useState<SlashMenuState | null>(null);
  const [pagePickerOpen, setPagePickerOpen] = useState(false);
  const pages = useUiStore((state) => state.pages);

  useEffect(() => {
    slashBridge.onMenuChange = setSlashMenu;
    slashBridge.onPickPage = () => {
      setPagePickerOpen(true);
    };
    slashBridge.onPickImage = () => {
      imageInputRef.current?.click();
    };
    slashBridge.getPages = () => useUiStore.getState().pages;
    return () => {
      slashBridge.onMenuChange = () => undefined;
      slashBridge.onPickPage = () => undefined;
      slashBridge.onPickImage = () => undefined;
      slashBridge.getPages = () => [];
    };
  }, []);

  const editor = useEditor({
    extensions: TEXT_EXTENSIONS,
    content: document,
    autofocus: mode === 'write' && finePointer ? 'end' : false,
    shouldRerenderOnTransaction: false,
    editorProps: {
      attributes: {
        class: 'notizen-prosemirror',
        spellcheck: 'true',
        autocapitalize: 'sentences',
        'aria-label': 'Conteúdo da página',
      },
    },
    onUpdate: ({ editor: currentEditor }) => {
      runtime.markDirty('text', () => JSON.stringify(currentEditor.getJSON()));
    },
    onBlur: () => {
      void runtime.flush().catch(() => undefined);
    },
  });

  useLayoutEffect(() => {
    const element = worldRef.current;
    if (!element) {
      return;
    }

    const unsubscribe = runtime.camera.subscribe((camera) => {
      element.style.transform = cameraToCssTransform(camera);
    });

    return unsubscribe;
  }, [runtime]);

  useEffect(() => {
    if (!editor) {
      return;
    }
    editor.setEditable(mode === 'write', false);
    if (mode === 'write' && finePointer) {
      requestAnimationFrame(() => editor.commands.focus());
    }
  }, [editor, finePointer, mode]);

  useEffect(() => {
    if (layerRef.current) {
      layerRef.current.inert = mode !== 'write';
    }
  }, [mode]);

  useEffect(() => {
    if (!editor) {
      return;
    }
    runtime.markReady('text');
  }, [editor, runtime]);

  // Hierarquia ↔ documento: insere ou remove /page ao vivo nesta página.
  useEffect(() => {
    if (!editor) {
      return;
    }
    const onEnsure = (event: Event): void => {
      const custom = event as CustomEvent<EnsurePageLinkDetail>;
      if (!('detail' in custom) || custom.detail.parentId !== page.id) {
        return;
      }
      const { child } = custom.detail;
      const json = editor.getJSON();
      const already = JSON.stringify(json).includes(`"pageId":"${child.pageId}"`);
      if (already) {
        return;
      }
      editor
        .chain()
        .focus('end')
        .insertContent({
          type: 'internalPageLink',
          attrs: {
            pageId: child.pageId,
            title: child.title,
            icon: child.icon,
          },
        })
        .run();
    };
    const onRemove = (event: Event): void => {
      const custom = event as CustomEvent<RemovePageLinkDetail>;
      if (custom.detail.parentId !== page.id) {
        return;
      }
      const childId = custom.detail.childPageId;
      const { state } = editor;
      const deletions: { from: number; to: number }[] = [];
      state.doc.descendants((node, pos) => {
        if (node.type.name === 'internalPageLink' && node.attrs.pageId === childId) {
          deletions.push({ from: pos, to: pos + node.nodeSize });
        }
        return true;
      });
      if (deletions.length === 0) {
        return;
      }
      let tr = state.tr;
      for (let i = deletions.length - 1; i >= 0; i -= 1) {
        const range = deletions[i];
        if (range) {
          tr = tr.delete(range.from, range.to);
        }
      }
      editor.view.dispatch(tr);
    };
    window.addEventListener(ENSURE_PAGE_LINK_EVENT, onEnsure);
    window.addEventListener(REMOVE_PAGE_LINK_EVENT, onRemove);
    return () => {
      window.removeEventListener(ENSURE_PAGE_LINK_EVENT, onEnsure);
      window.removeEventListener(REMOVE_PAGE_LINK_EVENT, onRemove);
    };
  }, [editor, page.id]);

  useEffect(() => {
    if (!editor || !new URLSearchParams(window.location.search).has('benchmark')) {
      return;
    }
    const measureKey = (): void => measureNextPaint('keydown-to-paint');
    editor.view.dom.addEventListener('keydown', measureKey, { capture: true });
    return () => editor.view.dom.removeEventListener('keydown', measureKey, { capture: true });
  }, [editor]);

  useEffect(() => {
    if (!editor) {
      return;
    }

    const paper = editor.view.dom.closest<HTMLElement>('.text-paper');
    if (!paper) {
      return;
    }

    const MIN_PAPER_HEIGHT = 1_500;
    const BOTTOM_BREATHING_ROOM = 480;

    const growPaper = (): void => {
      const identity = paper.querySelector<HTMLElement>('.page-identity-header');
      const contentHeight = editor.view.dom.scrollHeight;
      const identityHeight = identity?.offsetHeight ?? 0;
      const verticalChrome = 78 + identityHeight + 42 + BOTTOM_BREATHING_ROOM;
      const nextHeight = Math.max(MIN_PAPER_HEIGHT, contentHeight + verticalChrome);
      if (paper.style.minHeight !== `${String(nextHeight)}px`) {
        paper.style.minHeight = `${String(nextHeight)}px`;
      }
    };

    growPaper();
    const observer = new ResizeObserver(growPaper);
    observer.observe(editor.view.dom);
    editor.on('update', growPaper);
    return () => {
      observer.disconnect();
      editor.off('update', growPaper);
    };
  }, [editor]);

  return (
    <div
      ref={layerRef}
      className={`text-layer ${mode === 'write' ? 'interactive' : ''}`}
      aria-hidden={mode !== 'write'}
    >
      <div ref={worldRef} className="text-world">
        <article className="text-paper">
          {editor ? (
            <FormattingToolbar editor={editor} onCreateSiblingPage={onCreateSiblingPage} />
          ) : null}
          <PageIdentityHeader page={page} onRename={onRename} onIconChange={onIconChange} />
          <EditorContent editor={editor} />
          {editor && mode === 'write' ? <BlockDragHandle editor={editor} /> : null}
          <div className="paper-end-mark" aria-hidden="true">
            <span />
          </div>
        </article>
      </div>

      {editor && slashMenu ? <SlashCommandMenu editor={editor} menu={slashMenu} /> : null}

      {editor && pagePickerOpen ? (
        <div className="slash-page-picker-overlay" role="dialog" aria-label="Escolher página">
          <div className="slash-page-picker">
            <header>
              <strong>Link para página</strong>
              <button type="button" onClick={() => setPagePickerOpen(false)}>
                Fechar
              </button>
            </header>
            <button
              type="button"
              className="slash-page-picker-create"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                void onCreateSiblingPage().then((created) => {
                  if (!created) {
                    return;
                  }
                  editor
                    .chain()
                    .focus()
                    .insertPageLink({
                      pageId: created.id,
                      title: created.title || t('untitled'),
                      icon: created.icon,
                    })
                    .run();
                  setPagePickerOpen(false);
                });
              }}
            >
              + Adicionar página
            </button>
            <ul>
              {pages.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => {
                      editor
                        .chain()
                        .focus()
                        .insertPageLink({
                          pageId: p.id,
                          title: p.title || t('untitled'),
                          icon: p.icon,
                        })
                        .run();
                      setPagePickerOpen(false);
                    }}
                  >
                    <span aria-hidden="true">{p.icon ?? '📄'}</span>
                    <span>{p.title || t('untitled')}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      ) : null}

      <input
        ref={imageInputRef}
        className="notizen-visually-hidden"
        type="file"
        accept="image/*"
        tabIndex={-1}
        onChange={(event) => {
          const file = event.currentTarget.files?.item(0);
          event.currentTarget.value = '';
          if (!file || !editor) {
            return;
          }
          void applySlashImage(editor, file);
        }}
      />
    </div>
  );
}
