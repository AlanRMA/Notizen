import type { Editor } from '@tiptap/core';
import { NodeSelection } from '@tiptap/pm/state';
import {
  useCallback,
  useEffect,
  useReducer,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';

import type { PageSummary } from '../../domain/page';
import { ChecklistIcon, CodeIcon, LinkIcon, ListIcon, QuoteIcon } from '../components/Icons';
import { BlockInsertMenu } from './BlockInsertMenu';
import { CODE_LANGUAGES } from './extensions/textExtensions';

const TOOLBAR_FALLBACK_HEIGHT = 36;
const TOOLBAR_LINE_GAP = 6;
const TOOLBAR_EDGE_PAD = 8;

export function FormattingToolbar({
  editor,
  onCreateSiblingPage,
}: {
  editor: Editor;
  onCreateSiblingPage: () => Promise<PageSummary | null>;
}) {
  const [, notifySelectionChange] = useReducer((version: number) => version + 1, 0);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const [toolbarTop, setToolbarTop] = useState<number | null>(null);
  const [linkEditorOpen, setLinkEditorOpen] = useState(false);
  const [linkDraft, setLinkDraft] = useState('');

  useEffect(() => {
    let frame = 0;

    const measureToolbarTop = (): void => {
      const nextTop = caretLineToolbarTop(editor, toolbarRef.current);
      if (nextTop === null) {
        return;
      }
      setToolbarTop((current) =>
        current !== null && Math.abs(current - nextTop) < 0.5 ? current : nextTop,
      );
    };

    const update = (): void => {
      notifySelectionChange();
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measureToolbarTop);
    };

    editor.on('selectionUpdate', update);
    editor.on('update', update);
    editor.on('focus', update);
    update();

    return () => {
      cancelAnimationFrame(frame);
      editor.off('selectionUpdate', update);
      editor.off('update', update);
      editor.off('focus', update);
    };
  }, [editor]);

  const keepEditorSelection = (event: MouseEvent<HTMLButtonElement>): void => {
    event.preventDefault();
  };

  const run = (command: () => boolean) => () => {
    command();
    notifySelectionChange();
  };

  const openLinkEditor = useCallback((): void => {
    const attributes = editor.getAttributes('link') as { href?: unknown };
    setLinkDraft(typeof attributes.href === 'string' ? attributes.href : '');
    setLinkEditorOpen(true);
  }, [editor]);

  useEffect(() => {
    const openWithShortcut = (event: globalThis.KeyboardEvent): void => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLocaleLowerCase() === 'k') {
        event.preventDefault();
        event.stopPropagation();
        openLinkEditor();
      }
    };
    editor.view.dom.addEventListener('keydown', openWithShortcut);
    return () => editor.view.dom.removeEventListener('keydown', openWithShortcut);
  }, [editor, openLinkEditor]);

  const applyLink = (): void => {
    const href = normalizeLink(linkDraft);
    if (!href) {
      editor.chain().focus().extendMarkRange('link').unsetLink().run();
    } else {
      editor.chain().focus().extendMarkRange('link').setLink({ href }).run();
    }
    setLinkEditorOpen(false);
    notifySelectionChange();
  };

  const codeAttributes = editor.getAttributes('codeBlock') as { language?: unknown };
  const codeLanguage =
    typeof codeAttributes.language === 'string' ? codeAttributes.language : 'plaintext';

  const toolbarStyle: CSSProperties | undefined =
    toolbarTop === null ? undefined : { top: toolbarTop };

  return (
    <div
      ref={toolbarRef}
      className="format-toolbar"
      style={toolbarStyle}
      aria-label="Formatação de texto"
    >
      <BlockInsertMenu editor={editor} onCreateSiblingPage={onCreateSiblingPage} />

      <span />

      <button
        type="button"
        className={editor.isActive('heading', { level: 1 }) ? 'active' : ''}
        onMouseDown={keepEditorSelection}
        onClick={run(() => editor.chain().focus().toggleHeading({ level: 1 }).run())}
        aria-label="Título 1"
      >
        H1
      </button>
      <button
        type="button"
        className={editor.isActive('heading', { level: 2 }) ? 'active' : ''}
        onMouseDown={keepEditorSelection}
        onClick={run(() => editor.chain().focus().toggleHeading({ level: 2 }).run())}
        aria-label="Título 2"
      >
        H2
      </button>
      <span />
      <button
        type="button"
        className={editor.isActive('bold') ? 'active strong' : 'strong'}
        onMouseDown={keepEditorSelection}
        onClick={run(() => editor.chain().focus().toggleBold().run())}
        aria-label="Negrito"
      >
        B
      </button>
      <button
        type="button"
        className={editor.isActive('italic') ? 'active italic' : 'italic'}
        onMouseDown={keepEditorSelection}
        onClick={run(() => editor.chain().focus().toggleItalic().run())}
        aria-label="Itálico"
      >
        I
      </button>
      <button
        type="button"
        className={editor.isActive('link') ? 'active' : ''}
        onMouseDown={keepEditorSelection}
        onClick={openLinkEditor}
        aria-label="Adicionar ou editar link"
        title="Link (⌘/Ctrl+K)"
      >
        <LinkIcon size={14} />
      </button>
      <span />
      <button
        type="button"
        className={editor.isActive('bulletList') ? 'active' : ''}
        onMouseDown={keepEditorSelection}
        onClick={run(() => editor.chain().focus().toggleBulletList().run())}
        aria-label="Lista"
      >
        <ListIcon size={14} />
      </button>
      <button
        type="button"
        className={editor.isActive('taskList') ? 'active' : ''}
        onMouseDown={keepEditorSelection}
        onClick={run(() => editor.chain().focus().toggleTaskList().run())}
        aria-label="Checklist"
      >
        <ChecklistIcon size={14} />
      </button>
      <button
        type="button"
        className={editor.isActive('blockquote') ? 'active' : ''}
        onMouseDown={keepEditorSelection}
        onClick={run(() => editor.chain().focus().toggleBlockquote().run())}
        aria-label="Citação"
      >
        <QuoteIcon size={14} />
      </button>
      <button
        type="button"
        className={editor.isActive('codeBlock') ? 'active mono' : 'mono'}
        onMouseDown={keepEditorSelection}
        onClick={run(() => editor.chain().focus().toggleCodeBlock().run())}
        aria-label="Bloco de código"
      >
        <CodeIcon size={14} />
      </button>

      {editor.isActive('codeBlock') ? (
        <label className="code-language-picker">
          <span className="sr-only">Linguagem do código</span>
          <select
            value={codeLanguage}
            onChange={(event) => {
              editor
                .chain()
                .focus()
                .updateAttributes('codeBlock', {
                  language: event.target.value,
                })
                .run();
              notifySelectionChange();
            }}
          >
            {CODE_LANGUAGES.map((language) => (
              <option key={language.value} value={language.value}>
                {language.label}
              </option>
            ))}
          </select>
        </label>
      ) : null}

      {linkEditorOpen ? (
        <div className="link-editor" onMouseDown={(event) => event.stopPropagation()}>
          <input
            autoFocus
            value={linkDraft}
            onChange={(event) => setLinkDraft(event.target.value)}
            onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                applyLink();
              }
              if (event.key === 'Escape') {
                setLinkEditorOpen(false);
                editor.commands.focus();
              }
            }}
            placeholder="https://exemplo.com"
            aria-label="Endereço do link"
          />
          <button type="button" onClick={applyLink}>
            Aplicar
          </button>
          {editor.isActive('link') ? (
            <button
              type="button"
              onClick={() => {
                editor.chain().focus().extendMarkRange('link').unsetLink().run();
                setLinkEditorOpen(false);
                notifySelectionChange();
              }}
            >
              Remover
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export function BlockDragHandle({ editor }: { editor: Editor }) {
  const [handle, setHandle] = useState<BlockHandlePosition | null>(null);
  const [dropLine, setDropLine] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const [ghost, setGhost] = useState<BlockDragGhost | null>(null);
  const hoverPosRef = useRef<number | null>(null);
  const frameRef = useRef(0);

  useEffect(() => {
    const paper = editor.view.dom.closest('.text-paper');
    if (!(paper instanceof HTMLElement)) {
      return;
    }

    const applyHandle = (position: BlockHandlePosition | null): void => {
      if (!position) {
        return;
      }
      hoverPosRef.current = position.pos;
      setHandle((current) =>
        current?.pos === position.pos && Math.abs(current.top - position.top) < 0.5
          ? current
          : position,
      );
    };

    const updateFromPointer = (clientX: number, clientY: number): void => {
      if (dragging) {
        return;
      }
      cancelAnimationFrame(frameRef.current);
      frameRef.current = requestAnimationFrame(() => {
        const position = movableBlockAtPoint(editor, clientX, clientY);
        applyHandle(position);
      });
    };

    const onPointerMove = (event: Event): void => {
      const pointer = event as PointerEvent;
      // Sobre o handle: mantém o bloco atual (não “perde” o hover).
      if (
        pointer.target instanceof Element &&
        (pointer.target.closest('.block-drag-handle') ||
          pointer.target.closest('.block-drag-ghost'))
      ) {
        return;
      }
      updateFromPointer(pointer.clientX, pointer.clientY);
    };

    // Só re-ancora pela seleção quando o teclado move o caret (não a cada keystroke de conteúdo).
    const updateFromSelection = (): void => {
      if (dragging || hoverPosRef.current !== null) {
        // Se o mouse já escolheu um bloco, não sobrescreve.
        // Atualiza top se o bloco da seleção for o mesmo.
        const selected = selectedBlockPosition(editor);
        if (selected?.pos === hoverPosRef.current) {
          applyHandle(selected);
        }
        return;
      }
      applyHandle(selectedBlockPosition(editor));
    };

    const onPointerLeavePaper = (event: Event): void => {
      const related = (event as PointerEvent).relatedTarget;
      if (related instanceof Node && paper.contains(related)) {
        return;
      }
      // Mantém handle se o pointer for para o botão (filho do paper).
      hoverPosRef.current = null;
    };

    paper.addEventListener('pointermove', onPointerMove, { capture: true });
    editor.view.dom.addEventListener('pointermove', onPointerMove, { capture: true });
    paper.addEventListener('pointerleave', onPointerLeavePaper);
    editor.on('selectionUpdate', updateFromSelection);
    applyHandle(selectedBlockPosition(editor));

    return () => {
      cancelAnimationFrame(frameRef.current);
      paper.removeEventListener('pointermove', onPointerMove, { capture: true });
      editor.view.dom.removeEventListener('pointermove', onPointerMove, { capture: true });
      paper.removeEventListener('pointerleave', onPointerLeavePaper);
      editor.off('selectionUpdate', updateFromSelection);
    };
  }, [dragging, editor]);

  const beginDrag = (event: ReactPointerEvent<HTMLButtonElement>): void => {
    if (!handle) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();

    const sourcePosition = handle.pos;
    const sourceNode = editor.state.doc.nodeAt(sourcePosition);
    if (!sourceNode) {
      return;
    }

    const sourceDom = resolveBlockDom(editor, sourcePosition);
    const ghostHtml = buildGhostHtml(sourceDom, handle.label);
    const ghostWidth = sourceDom ? Math.min(320, sourceDom.getBoundingClientRect().width) : 220;

    sourceDom?.classList.add('is-drag-source');

    let targetPosition: number | null = null;
    setDragging(true);
    setGhost({
      x: event.clientX,
      y: event.clientY,
      label: handle.label,
      html: ghostHtml,
      width: ghostWidth,
    });

    const move = (pointerEvent: PointerEvent): void => {
      setGhost({
        x: pointerEvent.clientX,
        y: pointerEvent.clientY,
        label: handle.label,
        html: ghostHtml,
        width: ghostWidth,
      });
      const target = dropTargetAt(editor, pointerEvent.clientX, pointerEvent.clientY, sourcePosition);
      if (!target) {
        targetPosition = null;
        setDropLine(null);
        return;
      }
      targetPosition = target.position;
      setDropLine(target.lineTop);
    };

    const cleanup = (): void => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', cancel);
      sourceDom?.classList.remove('is-drag-source');
      setDropLine(null);
      setGhost(null);
      setDragging(false);
    };

    const finish = (): void => {
      cleanup();
      if (targetPosition !== null) {
        reorderBlock(editor, sourcePosition, targetPosition);
      }
    };

    const cancel = (): void => {
      cleanup();
    };

    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', finish, { once: true });
    window.addEventListener('pointercancel', cancel, { once: true });
  };

  if (!handle && !ghost) {
    return null;
  }

  return (
    <>
      {handle ? (
        <div
          className={`block-drag-handle${dragging ? ' is-dragging' : ''}`}
          style={{ top: handle.top }}
        >
          <button
            type="button"
            onPointerDown={beginDrag}
            aria-label="Mover bloco"
            title="Arrastar para reordenar"
          >
            ⠿
          </button>
        </div>
      ) : null}
      {dropLine === null ? null : <div className="block-drop-line" style={{ top: dropLine }} />}
      {ghost ? (
        <div
          className="block-drag-ghost has-content"
          style={{
            left: ghost.x,
            top: ghost.y,
            width: ghost.width,
          }}
          aria-hidden="true"
        >
          <div
            className="block-drag-ghost-body"
            // Conteúdo clonado do bloco (somente leitura, sanitizado de scripts).
            dangerouslySetInnerHTML={{ __html: ghost.html }}
          />
        </div>
      ) : null}
    </>
  );
}

type BlockHandlePosition = {
  pos: number;
  top: number;
  label: string;
};

type BlockDragGhost = {
  x: number;
  y: number;
  label: string;
  html: string;
  width: number;
};

const BLOCK_LABELS: Record<string, string> = {
  paragraph: 'Parágrafo',
  heading: 'Título',
  bulletList: 'Lista',
  orderedList: 'Lista numerada',
  taskList: 'Checklist',
  blockquote: 'Citação',
  codeBlock: 'Código',
  horizontalRule: 'Divisor',
  table: 'Tabela',
  image: 'Imagem',
  audioBlock: 'Áudio',
  mathBlock: 'Equação',
  toggleBlock: 'Lista expansível',
  internalPageLink: 'Link de página',
};

function resolveBlockDom(editor: Editor, pos: number): HTMLElement | null {
  const dom = editor.view.nodeDOM(pos);
  if (dom instanceof HTMLElement) {
    return dom;
  }
  if (dom?.parentElement instanceof HTMLElement) {
    return dom.parentElement;
  }
  return null;
}

function buildGhostHtml(sourceDom: HTMLElement | null, label: string): string {
  if (!sourceDom) {
    return `<div class="block-drag-ghost-fallback">${escapeHtml(label)}</div>`;
  }
  const clone = sourceDom.cloneNode(true) as HTMLElement;
  clone.querySelectorAll('script, style, iframe').forEach((node) => node.remove());
  clone.querySelectorAll('[contenteditable]').forEach((node) => {
    node.removeAttribute('contenteditable');
  });
  // Remove handles internos do clone.
  clone.querySelectorAll('.notizen-table-chrome, .block-drag-handle').forEach((node) => node.remove());
  const rawText = clone.textContent;
  const text = (rawText ? rawText.replace(/\s+/g, ' ').trim() : '') || '';
  const preview =
    text.length > 0
      ? `<div class="block-drag-ghost-text">${escapeHtml(text.slice(0, 120))}${text.length > 120 ? '…' : ''}</div>`
      : clone.outerHTML;
  // Prefer text preview for huge tables/images; keep compact media hint.
  if (clone.querySelector('img, audio, table, .notizen-math-preview, .notizen-audio-bubble')) {
    const mediaBits: string[] = [];
    if (clone.querySelector('img')) {
      mediaBits.push('🖼 imagem');
    }
    if (clone.querySelector('audio, .notizen-audio-bubble')) {
      mediaBits.push('🎤 áudio');
    }
    if (clone.querySelector('table')) {
      mediaBits.push('▦ tabela');
    }
    if (clone.querySelector('.notizen-math-preview, .notizen-math-block')) {
      mediaBits.push('∑ equação');
    }
    const extra = text ? escapeHtml(text.slice(0, 80)) : '';
    return `<div class="block-drag-ghost-fallback"><strong>${escapeHtml(label)}</strong><span>${mediaBits.join(' · ')}</span>${extra ? `<div class="block-drag-ghost-text">${extra}</div>` : ''}</div>`;
  }
  return `<div class="block-drag-ghost-fallback"><strong>${escapeHtml(label)}</strong>${preview}</div>`;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function blockLabel(nodeType: string, node?: { attrs: Record<string, unknown> }): string {
  if (nodeType === 'heading') {
    const level = typeof node?.attrs.level === 'number' ? node.attrs.level : 1;
    return `Título ${String(level)}`;
  }
  return BLOCK_LABELS[nodeType] ?? 'Bloco';
}

/** Contêineres que aceitam widgets reordenáveis (doc e lista expansível). */
function isMovableParent(typeName: string): boolean {
  return typeName === 'doc' || typeName === 'toggleBlock';
}

/**
 * Escolhe o bloco movível sob o cursor pela **linha (Y)**, preferindo o mais
 * aninhado (ex.: parágrafo dentro de toggle, não o toggle inteiro).
 * Inclui a faixa esquerda do papel (gutter do ⠿) para não “escapar” para o pai.
 */
function movableBlockAtPoint(
  editor: Editor,
  clientX: number,
  clientY: number,
): BlockHandlePosition | null {
  const paper = editor.view.dom.closest<HTMLElement>('.text-paper');
  if (!paper) {
    return null;
  }

  type Candidate = { pos: number; depth: number; top: number; bottom: number; left: number };
  const candidates: Candidate[] = [];

  editor.state.doc.descendants((node, pos) => {
    if (!node.isBlock) {
      return true;
    }
    let resolved: { depth: number; parentName: string };
    try {
      const $pos = editor.state.doc.resolve(pos);
      resolved = { depth: $pos.depth, parentName: $pos.parent.type.name };
    } catch {
      return true;
    }
    if (!isMovableParent(resolved.parentName)) {
      return true;
    }
    const dom = editor.view.nodeDOM(pos);
    const element =
      dom instanceof HTMLElement
        ? dom
        : dom?.parentElement instanceof HTMLElement
          ? dom.parentElement
          : null;
    if (!element) {
      return true;
    }
    const rect = element.getBoundingClientRect();
    if (rect.height < 1) {
      return true;
    }
    candidates.push({
      pos,
      depth: resolved.depth,
      top: rect.top,
      bottom: rect.bottom,
      left: rect.left,
    });
    return true;
  });

  if (candidates.length === 0) {
    return null;
  }

  // Faixa vertical da linha + margem esquerda para o handle.
  const GUTTER = 56;
  const hits = candidates.filter(
    (c) => clientY >= c.top && clientY <= c.bottom && clientX >= c.left - GUTTER,
  );
  const pool = hits.length > 0 ? hits : candidates.filter((c) => clientY >= c.top && clientY <= c.bottom);
  if (pool.length === 0) {
    return null;
  }

  // Mais aninhado primeiro; em empate, o menor retângulo (mais “específico”).
  pool.sort((a, b) => {
    if (b.depth !== a.depth) {
      return b.depth - a.depth;
    }
    return a.bottom - a.top - (b.bottom - b.top);
  });
  const best = pool[0];
  return best ? positionFromDocPos(editor, paper, best.pos) : null;
}

function positionFromDocPos(
  editor: Editor,
  paper: HTMLElement,
  pos: number,
): BlockHandlePosition | null {
  const node = editor.state.doc.nodeAt(pos);
  if (!node?.isBlock) {
    return null;
  }

  try {
    const $pos = editor.state.doc.resolve(pos);
    if (!isMovableParent($pos.parent.type.name)) {
      return null;
    }
  } catch {
    return null;
  }

  const dom = editor.view.nodeDOM(pos);
  const element =
    dom instanceof HTMLElement
      ? dom
      : dom?.parentElement instanceof HTMLElement
        ? dom.parentElement
        : null;
  if (!element) {
    return null;
  }

  const paperRect = paper.getBoundingClientRect();
  const elementRect = element.getBoundingClientRect();
  const scale = paper.offsetWidth > 0 ? paperRect.width / paper.offsetWidth : 1;
  return {
    pos,
    top: (elementRect.top - paperRect.top) / scale + 2,
    label: blockLabel(node.type.name, node),
  };
}

function selectedBlockPosition(editor: Editor): BlockHandlePosition | null {
  const paper = editor.view.dom.closest<HTMLElement>('.text-paper');
  if (!paper) {
    return null;
  }

  const { selection } = editor.state;
  if (selection instanceof NodeSelection && selection.node.isBlock) {
    return positionFromDocPos(editor, paper, selection.from);
  }

  const $from = selection.$from;
  for (let depth = $from.depth; depth > 0; depth -= 1) {
    const parent = $from.node(depth - 1);
    if (isMovableParent(parent.type.name)) {
      return positionFromDocPos(editor, paper, $from.before(depth));
    }
  }
  return null;
}

/**
 * Alvo de drop: antes/depois de um bloco, ou **dentro** de um toggle (meio do widget).
 */
function dropTargetAt(
  editor: Editor,
  clientX: number,
  clientY: number,
  sourcePosition: number,
): { position: number; lineTop: number } | null {
  const paper = editor.view.dom.closest<HTMLElement>('.text-paper');
  if (!paper) {
    return null;
  }

  const paperRect = paper.getBoundingClientRect();
  const scale = paper.offsetWidth > 0 ? paperRect.width / paper.offsetWidth : 1;
  const lineTopAt = (screenY: number): number => (screenY - paperRect.top) / scale;

  const sourceNode = editor.state.doc.nodeAt(sourcePosition);
  if (!sourceNode) {
    return null;
  }
  const sourceEnd = sourcePosition + sourceNode.nodeSize;

  const target = movableBlockAtPoint(editor, clientX, clientY);
  if (!target) {
    const coordinates = editor.view.posAtCoords({ left: clientX, top: clientY });
    if (!coordinates) {
      return null;
    }
    try {
      const $pos = editor.state.doc.resolve(coordinates.pos);
      // Dentro de um toggle, no fim do conteúdo.
      for (let depth = $pos.depth; depth > 0; depth -= 1) {
        if ($pos.node(depth).type.name === 'toggleBlock') {
          const togglePos = $pos.before(depth);
          const toggle = editor.state.doc.nodeAt(togglePos);
          if (!toggle) {
            break;
          }
          // Não soltar o próprio toggle dentro de si.
          if (togglePos === sourcePosition) {
            return null;
          }
          const insertPos = togglePos + toggle.nodeSize - 1;
          if (insertPos >= sourcePosition && insertPos <= sourceEnd) {
            return null;
          }
          return { position: insertPos, lineTop: lineTopAt(clientY) };
        }
      }
      if ($pos.depth === 0) {
        return { position: $pos.pos, lineTop: lineTopAt(clientY) };
      }
    } catch {
      return null;
    }
    return null;
  }

  if (target.pos === sourcePosition) {
    return null;
  }

  const node = editor.state.doc.nodeAt(target.pos);
  const element = resolveBlockDom(editor, target.pos);
  if (!node || !element) {
    return null;
  }

  const targetRect = element.getBoundingClientRect();
  const ratio = (clientY - targetRect.top) / Math.max(1, targetRect.height);

  // Toggle: zona central = entrar no contêiner; bordas = irmão antes/depois.
  // Não aninha um toggle dentro de outro via zona central (evita UX confusa).
  if (node.type.name === 'toggleBlock' && sourceNode.type.name !== 'toggleBlock') {
    if (ratio > 0.22 && ratio < 0.78) {
      const insertPos = target.pos + node.nodeSize - 1;
      if (insertPos > sourcePosition && insertPos <= sourceEnd) {
        return null;
      }
      return {
        position: insertPos,
        lineTop: lineTopAt(targetRect.top + targetRect.height * 0.5),
      };
    }
  }

  const insertAfter = ratio > 0.5;
  const screenTop = insertAfter ? targetRect.bottom : targetRect.top;
  const position = target.pos + (insertAfter ? node.nodeSize : 0);
  if (position > sourcePosition && position <= sourceEnd) {
    return null;
  }
  return {
    position,
    lineTop: lineTopAt(screenTop),
  };
}

function reorderBlock(editor: Editor, sourcePosition: number, targetPosition: number): void {
  const node = editor.state.doc.nodeAt(sourcePosition);
  if (!node) {
    return;
  }

  const sourceEnd = sourcePosition + node.nodeSize;
  if (targetPosition > sourcePosition && targetPosition < sourceEnd) {
    return;
  }
  if (targetPosition === sourcePosition || targetPosition === sourceEnd) {
    return;
  }

  const insertPosition =
    targetPosition > sourceEnd ? targetPosition - node.nodeSize : targetPosition;
  if (insertPosition === sourcePosition) {
    return;
  }

  try {
    const transaction = editor.state.tr
      .delete(sourcePosition, sourceEnd)
      .insert(insertPosition, node);
    transaction.setSelection(NodeSelection.create(transaction.doc, insertPosition));
    editor.view.dispatch(transaction.scrollIntoView());
  } catch {
    // Schema rejeitou o movimento (pai inválido) — ignora.
  }
}

function normalizeLink(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) {
    return '';
  }
  if (/^(https?:\/\/|mailto:)/i.test(trimmed)) {
    return trimmed;
  }
  return `https://${trimmed}`;
}

/**
 * Posiciona a toolbar na altura da linha do cursor.
 * Prefere logo acima da linha (sem cobrir o texto); se não couber, fica logo abaixo.
 */
function caretLineToolbarTop(editor: Editor, toolbar: HTMLElement | null): number | null {
  if (!editor.view.dom.isConnected) {
    return null;
  }

  const paper = editor.view.dom.closest<HTMLElement>('.text-paper');
  if (!paper) {
    return null;
  }

  const { selection } = editor.state;
  const pos = selection.head;
  let coords: { top: number; bottom: number };
  try {
    coords = editor.view.coordsAtPos(pos);
  } catch {
    return null;
  }

  // coordsAtPos às vezes devolve altura 0 em nós atômicos — usa o bloco.
  if (coords.bottom - coords.top < 2) {
    const blockPos =
      selection instanceof NodeSelection
        ? selection.from
        : selection.$from.depth > 0
          ? selection.$from.before(1)
          : null;
    if (blockPos !== null) {
      const dom = editor.view.nodeDOM(blockPos);
      const element =
        dom instanceof HTMLElement
          ? dom
          : dom?.parentElement instanceof HTMLElement
            ? dom.parentElement
            : null;
      if (element) {
        const rect = element.getBoundingClientRect();
        coords = { top: rect.top, bottom: Math.min(rect.top + 28, rect.bottom) };
      }
    }
  }

  const paperRect = paper.getBoundingClientRect();
  const scale = paper.offsetWidth > 0 ? paperRect.width / paper.offsetWidth : 1;
  const toolbarHeight = toolbar?.offsetHeight ?? TOOLBAR_FALLBACK_HEIGHT;
  const lineTop = (coords.top - paperRect.top) / scale;
  const lineBottom = (coords.bottom - paperRect.top) / scale;
  const minTop = TOOLBAR_EDGE_PAD;
  const maxTop = Math.max(minTop, paper.offsetHeight - toolbarHeight - TOOLBAR_EDGE_PAD);

  const above = lineTop - toolbarHeight - TOOLBAR_LINE_GAP;
  if (above >= minTop) {
    return Math.min(maxTop, above);
  }

  const below = lineBottom + TOOLBAR_LINE_GAP;
  return Math.min(maxTop, Math.max(minTop, below));
}
