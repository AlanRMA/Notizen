/* eslint-disable react-refresh/only-export-components -- TipTap keeps node specs and their private React node view together. */
import { mergeAttributes, Node } from '@tiptap/core';
import { NodeViewWrapper, ReactNodeViewRenderer, type ReactNodeViewProps } from '@tiptap/react';
import {
  useCallback,
  useState,
  type PointerEvent as ReactPointerEvent,
  type SyntheticEvent,
} from 'react';

import { stringAttribute } from './notionBlockUtils';
import './notionBlocks.css';

declare module '@tiptap/core' {
  // TipTap's public command API is extended through interface declaration merging.
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions
  interface Commands<ReturnType> {
    freeImage: {
      insertFreeImage: (attributes: {
        src: string;
        alt?: string;
        width?: number;
        height?: number;
      }) => ReturnType;
    };
  }
}

const MIN_SIZE = 48;
const DEFAULT_WIDTH = 320;

function numberAttribute(value: unknown, fallback: number | null): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
  }
  return fallback;
}

export const FreeImageNode = Node.create({
  name: 'image',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,

  addAttributes() {
    return {
      src: {
        default: null,
        parseHTML: (element: HTMLElement) =>
          element.getAttribute('src') ??
          element.querySelector('img')?.getAttribute('src') ??
          null,
        renderHTML: (attributes: Record<string, unknown>) => ({
          src: stringAttribute(attributes.src) || undefined,
        }),
      },
      alt: {
        default: '',
        parseHTML: (element: HTMLElement) =>
          element.getAttribute('alt') ?? element.querySelector('img')?.getAttribute('alt') ?? '',
        renderHTML: (attributes: Record<string, unknown>) => {
          const alt = stringAttribute(attributes.alt);
          return alt ? { alt } : {};
        },
      },
      width: {
        default: null,
        parseHTML: (element: HTMLElement) => {
          const raw =
            element.getAttribute('width') ??
            element.dataset.width ??
            element.querySelector('img')?.getAttribute('width');
          return numberAttribute(raw, null);
        },
        renderHTML: (attributes: Record<string, unknown>) => {
          const width = numberAttribute(attributes.width, null);
          return width ? { width: String(Math.round(width)), 'data-width': String(Math.round(width)) } : {};
        },
      },
      height: {
        default: null,
        parseHTML: (element: HTMLElement) => {
          const raw =
            element.getAttribute('height') ??
            element.dataset.height ??
            element.querySelector('img')?.getAttribute('height');
          return numberAttribute(raw, null);
        },
        renderHTML: (attributes: Record<string, unknown>) => {
          const height = numberAttribute(attributes.height, null);
          return height
            ? { height: String(Math.round(height)), 'data-height': String(Math.round(height)) }
            : {};
        },
      },
      offsetX: {
        default: 0,
        parseHTML: (element: HTMLElement) => numberAttribute(element.dataset.offsetX, 0) ?? 0,
        renderHTML: (attributes: Record<string, unknown>) => ({
          'data-offset-x': String(numberAttribute(attributes.offsetX, 0) ?? 0),
        }),
      },
      offsetY: {
        default: 0,
        parseHTML: (element: HTMLElement) => numberAttribute(element.dataset.offsetY, 0) ?? 0,
        renderHTML: (attributes: Record<string, unknown>) => ({
          'data-offset-y': String(numberAttribute(attributes.offsetY, 0) ?? 0),
        }),
      },
    };
  },

  parseHTML() {
    return [
      { tag: 'img[src]' },
      { tag: 'figure[data-notizen-image] img[src]', getAttrs: (el) => {
        if (!(el instanceof HTMLElement)) {
          return false;
        }
        const img = el.matches('img') ? el : el.querySelector('img');
        if (!img) {
          return false;
        }
        return {
          src: img.getAttribute('src'),
          alt: img.getAttribute('alt') ?? '',
        };
      } },
    ];
  },

  renderHTML({ HTMLAttributes, node }) {
    const src = stringAttribute(node.attrs.src);
    if (!src) {
      return ['span', { 'data-notizen-image-empty': '' }];
    }
    const width = numberAttribute(node.attrs.width, null);
    const height = numberAttribute(node.attrs.height, null);
    return [
      'img',
      mergeAttributes(HTMLAttributes, {
        class: 'notizen-image',
        src,
        alt: stringAttribute(node.attrs.alt),
        ...(width ? { width: String(Math.round(width)) } : {}),
        ...(height ? { height: String(Math.round(height)) } : {}),
      }),
    ];
  },

  addCommands() {
    return {
      insertFreeImage:
        (attributes) =>
        ({ commands }) =>
          commands.insertContent({
            type: this.name,
            attrs: {
              src: attributes.src,
              alt: attributes.alt ?? '',
              width: attributes.width ?? DEFAULT_WIDTH,
              height: attributes.height ?? null,
              offsetX: 0,
              offsetY: 0,
            },
          }),
    };
  },

  addNodeView() {
    return ReactNodeViewRenderer(FreeImageNodeView);
  },
});

function FreeImageNodeView({ node, updateAttributes, selected }: ReactNodeViewProps) {
  const src = stringAttribute(node.attrs.src);
  const alt = stringAttribute(node.attrs.alt);
  const width = numberAttribute(node.attrs.width, DEFAULT_WIDTH) ?? DEFAULT_WIDTH;
  const height = numberAttribute(node.attrs.height, null);
  const offsetX = numberAttribute(node.attrs.offsetX, 0) ?? 0;
  const offsetY = numberAttribute(node.attrs.offsetY, 0) ?? 0;
  const [aspect, setAspect] = useState<number | null>(
    height && width ? height / width : null,
  );

  const onImageLoad = useCallback(
    (event: SyntheticEvent<HTMLImageElement>): void => {
      const img = event.currentTarget;
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        const nextAspect = img.naturalHeight / img.naturalWidth;
        setAspect(nextAspect);
        if (!numberAttribute(node.attrs.height, null)) {
          updateAttributes({ height: Math.round(width * nextAspect) });
        }
      }
    },
    [node.attrs.height, updateAttributes, width],
  );

  const beginMove = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (event.button !== 0) {
      return;
    }
    // Resize handle owns the event.
    if ((event.target as HTMLElement).closest('.notizen-image-resize')) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();

    const startX = event.clientX;
    const startY = event.clientY;
    const originX = offsetX;
    const originY = offsetY;

    const move = (pointerEvent: PointerEvent): void => {
      updateAttributes({
        offsetX: Math.round(originX + (pointerEvent.clientX - startX)),
        offsetY: Math.round(originY + (pointerEvent.clientY - startY)),
      });
    };

    const finish = (): void => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', finish);
    };

    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', finish);
  };

  const beginResize = (event: ReactPointerEvent<HTMLButtonElement>): void => {
    event.preventDefault();
    event.stopPropagation();

    const startX = event.clientX;
    const startY = event.clientY;
    const originW = width;
    const originH = height ?? Math.round(width * (aspect ?? 0.75));
    const lockAspect = aspect ?? originH / Math.max(1, originW);

    const move = (pointerEvent: PointerEvent): void => {
      // Handle no canto inferior direito: o tamanho da frame acompanha o arraste.
      // Proporção natural da imagem é sempre preservada.
      const dx = pointerEvent.clientX - startX;
      const dy = pointerEvent.clientY - startY;
      const fromWidth = Math.max(MIN_SIZE, originW + dx);
      const fromHeight = Math.max(MIN_SIZE, originH + dy);
      // Escolhe o eixo dominante para não “pular” ao arrastar na diagonal.
      const nextW =
        Math.abs(dx) >= Math.abs(dy)
          ? fromWidth
          : Math.max(MIN_SIZE, Math.round(fromHeight / lockAspect));
      const nextH = Math.max(MIN_SIZE, Math.round(nextW * lockAspect));
      updateAttributes({
        width: Math.round(nextW),
        height: Math.round(nextH),
      });
    };

    const finish = (): void => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', finish);
    };

    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', finish);
  };

  if (!src) {
    return (
      <NodeViewWrapper as="div" className="notizen-image-block is-empty" contentEditable={false}>
        <span className="notizen-block-empty">Imagem sem fonte</span>
      </NodeViewWrapper>
    );
  }

  const displayHeight = height ?? (aspect ? Math.round(width * aspect) : undefined);

  return (
    <NodeViewWrapper
      as="div"
      className={`notizen-image-block${selected ? ' is-selected' : ''}`}
      data-notizen-image=""
      contentEditable={false}
      style={{
        // Slot in the document flow keeps reorder stable; visual floats freely.
        minHeight: Math.max(MIN_SIZE, (displayHeight ?? width * 0.6) + Math.max(0, offsetY) + 12),
      }}
    >
      <div
        className="notizen-image-frame"
        style={{
          width,
          height: displayHeight,
          transform: `translate(${String(offsetX)}px, ${String(offsetY)}px)`,
        }}
        onPointerDown={beginMove}
      >
        <img
          className="notizen-image"
          src={src}
          alt={alt}
          width={width}
          height={displayHeight}
          draggable={false}
          onLoad={onImageLoad}
        />
        <button
          type="button"
          className="notizen-image-resize"
          aria-label="Redimensionar imagem"
          title="Arraste para redimensionar"
          onPointerDown={beginResize}
        />
      </div>
    </NodeViewWrapper>
  );
}
