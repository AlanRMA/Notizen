/* eslint-disable react-refresh/only-export-components -- TipTap keeps node specs and their private React node views together. */
import { mergeAttributes, Node, type CommandProps, type JSONContent } from '@tiptap/core';
import {
  NodeViewContent,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type ReactNodeViewProps,
} from '@tiptap/react';
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from 'react';

export type SectionLayout = 'horizontal' | 'vertical';
export type ColumnCount = 2 | 3 | 4;

const DEFAULT_GROUP_MIN_HEIGHT = 160;
const MIN_GROUP_HEIGHT = 96;
const MAX_GROUP_HEIGHT = 2_400;
const MIN_COLUMN_WIDTH = 120;

declare module '@tiptap/core' {
  // TipTap's public command API is extended through interface declaration merging.
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions
  interface Commands<ReturnType> {
    sectionLayout: {
      /** Compatibility command for snapshots and callers created before column blocks. */
      insertSectionGroup: (layout: SectionLayout) => ReturnType;
      insertColumnGroup: (columnCount: ColumnCount) => ReturnType;
    };
  }
}

export const SectionNode = Node.create({
  name: 'section',
  content: 'block+',
  defining: true,
  isolating: true,

  addAttributes() {
    return {
      width: {
        default: null,
        parseHTML: (element: HTMLElement) => {
          const value = Number(element.dataset.width);
          return Number.isFinite(value) && value > 0 ? value : null;
        },
        renderHTML: (attributes: Record<string, unknown>) =>
          typeof attributes.width === 'number' ? { 'data-width': String(attributes.width) } : {},
      },
    };
  },

  parseHTML() {
    return [{ tag: 'section[data-notizen-section]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['section', mergeAttributes(HTMLAttributes, { 'data-notizen-section': '' }), 0];
  },

  addNodeView() {
    return ReactNodeViewRenderer(SectionNodeView);
  },
});

export const SectionGroupNode = Node.create({
  name: 'sectionGroup',
  group: 'block',
  content: 'section{2,4}',
  defining: true,
  isolating: true,
  draggable: true,

  addAttributes() {
    return {
      layout: {
        default: 'horizontal',
        parseHTML: (element: HTMLElement) =>
          element.dataset.layout === 'vertical' ? 'vertical' : 'horizontal',
        renderHTML: (attributes: Record<string, unknown>) => ({
          'data-layout': attributes.layout === 'vertical' ? 'vertical' : 'horizontal',
        }),
      },
      minHeight: {
        default: DEFAULT_GROUP_MIN_HEIGHT,
        parseHTML: (element: HTMLElement) => clampGroupHeight(Number(element.dataset.minHeight)),
        renderHTML: (attributes: Record<string, unknown>) => {
          const minHeight = clampGroupHeight(Number(attributes.minHeight));
          return {
            'data-min-height': String(minHeight),
            style: `min-height: ${String(minHeight)}px`,
          };
        },
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-notizen-sections]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-notizen-sections': '' }), 0];
  },

  addCommands() {
    const insertGroup =
      (layout: SectionLayout, columnCount: ColumnCount) =>
      ({ commands }: Pick<CommandProps, 'commands'>): boolean =>
        commands.insertContent(createSectionGroupContent(layout, columnCount));

    return {
      insertSectionGroup: (layout) => insertGroup(layout, 2),
      insertColumnGroup: (columnCount) => insertGroup('horizontal', columnCount),
    };
  },

  addNodeView() {
    return ReactNodeViewRenderer(SectionGroupNodeView);
  },
});

export function createSectionGroupContent(
  layout: SectionLayout,
  columnCount: ColumnCount,
): JSONContent {
  return {
    type: 'sectionGroup',
    attrs: {
      layout,
      minHeight: DEFAULT_GROUP_MIN_HEIGHT,
    },
    content: Array.from({ length: columnCount }, createEmptySection),
  };
}

function createEmptySection(): JSONContent {
  return {
    type: 'section',
    content: [{ type: 'paragraph' }],
  };
}

function SectionGroupNodeView({ node, updateAttributes }: ReactNodeViewProps) {
  const layout: SectionLayout = node.attrs.layout === 'vertical' ? 'vertical' : 'horizontal';
  const minHeight = clampGroupHeight(Number(node.attrs.minHeight));

  const setMinHeight = (value: number): void => {
    updateAttributes({ minHeight: clampGroupHeight(value) });
  };

  const resizeGroup = (event: ReactPointerEvent<HTMLButtonElement>): void => {
    event.preventDefault();
    event.stopPropagation();

    const handle = event.currentTarget;
    const group = handle.closest<HTMLElement>('[data-notizen-sections]');
    const content = group?.querySelector<HTMLElement>(':scope > .notizen-section-group-content');
    if (!group || !content) {
      return;
    }

    const pointerId = event.pointerId;
    const startedAt = event.clientY;
    const initialHeight = Math.max(minHeight, content.offsetHeight);
    const initialGroupMinHeight = group.style.minHeight;
    const initialContentMinHeight = content.style.minHeight;
    const scale = visualScale(group);
    let nextHeight = initialHeight;

    const handleMove = (pointerEvent: PointerEvent): void => {
      if (pointerEvent.pointerId !== pointerId) {
        return;
      }
      const pageSpaceDelta = (pointerEvent.clientY - startedAt) / scale;
      nextHeight = clampGroupHeight(Math.round(initialHeight + pageSpaceDelta));
      const height = `${String(nextHeight)}px`;
      group.style.minHeight = height;
      content.style.minHeight = height;
    };
    const cleanup = (): void => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleEnd);
      window.removeEventListener('pointercancel', handleCancel);
    };
    const handleEnd = (pointerEvent: PointerEvent): void => {
      if (pointerEvent.pointerId !== pointerId) {
        return;
      }
      cleanup();
      setMinHeight(nextHeight);
    };
    const handleCancel = (pointerEvent: PointerEvent): void => {
      if (pointerEvent.pointerId !== pointerId) {
        return;
      }
      cleanup();
      group.style.minHeight = initialGroupMinHeight;
      content.style.minHeight = initialContentMinHeight;
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleEnd);
    window.addEventListener('pointercancel', handleCancel);
  };

  const resizeWithKeyboard = (event: ReactKeyboardEvent<HTMLButtonElement>): void => {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    setMinHeight(minHeight + (event.key === 'ArrowDown' ? 24 : -24));
  };

  return (
    <NodeViewWrapper
      as="div"
      className="notizen-section-group"
      data-notizen-sections=""
      data-layout={layout}
      data-min-height={minHeight}
      style={{
        display: 'block',
        position: 'relative',
        minHeight: `${String(minHeight)}px`,
      }}
    >
      <button
        type="button"
        className="section-drag-handle"
        data-drag-handle
        draggable
        contentEditable={false}
        aria-label="Mover bloco de colunas"
        title="Mover bloco de colunas"
      >
        ⠿
      </button>
      <NodeViewContent
        className="notizen-section-group-content"
        data-layout={layout}
        style={{
          display: 'flex',
          minHeight: `${String(minHeight)}px`,
          alignItems: 'stretch',
          flexDirection: layout === 'vertical' ? 'column' : 'row',
          gap: '10px',
        }}
      />
      <button
        type="button"
        className="section-height-handle"
        contentEditable={false}
        onPointerDown={resizeGroup}
        onKeyDown={resizeWithKeyboard}
        aria-label="Ajustar altura mínima do bloco de colunas"
        title="Arraste para ajustar a altura das colunas"
      >
        <span aria-hidden="true" />
      </button>
    </NodeViewWrapper>
  );
}

function SectionNodeView({ node, editor, getPos }: ReactNodeViewProps) {
  const width = finitePositiveNumber(node.attrs.width);
  const nextDocumentNode = editor.state.doc.nodeAt(getPos() + node.nodeSize);
  const canResize = nextDocumentNode?.type.name === 'section';

  const resizeColumns = (event: ReactPointerEvent<HTMLSpanElement>): void => {
    event.preventDefault();
    event.stopPropagation();

    const section = event.currentTarget.closest<HTMLElement>('[data-notizen-section]');
    const nextSection = section?.nextElementSibling;
    const group = section?.closest<HTMLElement>('[data-notizen-sections]');
    if (!section || !(nextSection instanceof HTMLElement) || !group) {
      return;
    }

    const pointerId = event.pointerId;
    const startedAt = event.clientX;
    const initialCurrentWidth = section.offsetWidth;
    const initialNextWidth = nextSection.offsetWidth;
    const availableWidth = initialCurrentWidth + initialNextWidth;
    const minimumWidth = Math.min(MIN_COLUMN_WIDTH, Math.floor(availableWidth / 2));
    const scale = visualScale(group);
    const initialCurrentFlex = section.style.flex;
    const initialNextFlex = nextSection.style.flex;
    let nextCurrentWidth = initialCurrentWidth;
    let nextSiblingWidth = initialNextWidth;

    const handleMove = (pointerEvent: PointerEvent): void => {
      if (pointerEvent.pointerId !== pointerId) {
        return;
      }
      const pageSpaceDelta = (pointerEvent.clientX - startedAt) / scale;
      nextCurrentWidth = Math.round(
        clamp(initialCurrentWidth + pageSpaceDelta, minimumWidth, availableWidth - minimumWidth),
      );
      nextSiblingWidth = availableWidth - nextCurrentWidth;
      section.style.flex = `0 0 ${String(nextCurrentWidth)}px`;
      nextSection.style.flex = `0 0 ${String(nextSiblingWidth)}px`;
    };
    const cleanup = (): void => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleEnd);
      window.removeEventListener('pointercancel', handleCancel);
    };
    const handleEnd = (pointerEvent: PointerEvent): void => {
      if (pointerEvent.pointerId !== pointerId) {
        return;
      }
      cleanup();
      persistAdjacentWidths(editor, getPos(), nextCurrentWidth, nextSiblingWidth);
    };
    const handleCancel = (pointerEvent: PointerEvent): void => {
      if (pointerEvent.pointerId !== pointerId) {
        return;
      }
      cleanup();
      section.style.flex = initialCurrentFlex;
      nextSection.style.flex = initialNextFlex;
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleEnd);
    window.addEventListener('pointercancel', handleCancel);
  };

  return (
    <NodeViewWrapper
      as="section"
      className="notizen-section"
      data-notizen-section=""
      data-width={width ?? undefined}
      style={width ? { flex: `0 0 ${String(width)}px` } : undefined}
    >
      <NodeViewContent className="notizen-section-content" />
      {canResize ? (
        <span
          className="section-resize-handle"
          contentEditable={false}
          onPointerDown={resizeColumns}
          aria-hidden="true"
        />
      ) : null}
    </NodeViewWrapper>
  );
}

function persistAdjacentWidths(
  editor: ReactNodeViewProps['editor'],
  currentPosition: number,
  currentWidth: number,
  nextWidth: number,
): void {
  const currentNode = editor.state.doc.nodeAt(currentPosition);
  if (currentNode?.type.name !== 'section') {
    return;
  }
  const nextPosition = currentPosition + currentNode.nodeSize;
  const nextNode = editor.state.doc.nodeAt(nextPosition);
  if (nextNode?.type.name !== 'section') {
    return;
  }

  const transaction = editor.state.tr
    .setNodeMarkup(currentPosition, undefined, {
      ...currentNode.attrs,
      width: currentWidth,
    })
    .setNodeMarkup(nextPosition, undefined, {
      ...nextNode.attrs,
      width: nextWidth,
    });
  editor.view.dispatch(transaction);
}

function visualScale(element: HTMLElement): number {
  const visualWidth = element.getBoundingClientRect().width;
  return element.offsetWidth > 0 && visualWidth > 0 ? visualWidth / element.offsetWidth : 1;
}

function finitePositiveNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
}

function clampGroupHeight(value: number): number {
  const normalized = Number.isFinite(value) ? value : DEFAULT_GROUP_MIN_HEIGHT;
  return Math.round(clamp(normalized, MIN_GROUP_HEIGHT, MAX_GROUP_HEIGHT));
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}
