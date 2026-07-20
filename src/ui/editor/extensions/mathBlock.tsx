/* eslint-disable react-refresh/only-export-components -- TipTap keeps node specs and their private React node view together. */
import { mergeAttributes, Node } from '@tiptap/core';
import { NodeViewWrapper, ReactNodeViewRenderer, type ReactNodeViewProps } from '@tiptap/react';
import katex from 'katex';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';

import { stringAttribute } from './notionBlockUtils';
import 'katex/dist/katex.min.css';
import './notionBlocks.css';

declare module '@tiptap/core' {
  // TipTap's public command API is extended through interface declaration merging.
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions
  interface Commands<ReturnType> {
    mathBlock: {
      insertMathBlock: (latex?: string) => ReturnType;
    };
  }
}

export const MathBlockNode = Node.create({
  name: 'mathBlock',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,

  addAttributes() {
    return {
      expression: {
        default: '',
        parseHTML: (element: HTMLElement) =>
          element.dataset.expression ??
          element.querySelector<HTMLElement>('[data-notizen-math-source]')?.textContent ??
          '',
        renderHTML: (attributes: Record<string, unknown>) => ({
          'data-expression': stringAttribute(attributes.expression),
        }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-notizen-math]' }];
  },

  renderHTML({ HTMLAttributes, node }) {
    const expression = stringAttribute(node.attrs.expression);
    return [
      'div',
      mergeAttributes(HTMLAttributes, { 'data-notizen-math': '' }),
      ['pre', { 'data-notizen-math-source': '' }, expression],
    ];
  },

  addCommands() {
    return {
      insertMathBlock:
        (latex = '') =>
        ({ commands }) =>
          commands.insertContent({
            type: this.name,
            attrs: { expression: latex },
          }),
    };
  },

  addNodeView() {
    return ReactNodeViewRenderer(MathBlockNodeView);
  },
});

function MathBlockNodeView({ node, updateAttributes, selected }: ReactNodeViewProps) {
  const expression = stringAttribute(node.attrs.expression);
  const [editing, setEditing] = useState(() => expression.trim().length === 0);
  const [draft, setDraft] = useState(expression);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!editing) {
      return;
    }
    const input = inputRef.current;
    if (!input) {
      return;
    }
    input.focus();
    input.select();
  }, [editing]);

  const renderedFormula = useMemo(
    () =>
      katex.renderToString(expression || String.raw`\square`, {
        displayMode: true,
        output: 'htmlAndMathml',
        strict: 'warn',
        throwOnError: false,
        trust: false,
      }),
    [expression],
  );

  const beginEdit = (): void => {
    setDraft(expression);
    setEditing(true);
  };

  const commit = (): void => {
    updateAttributes({ expression: draft });
    setEditing(false);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>): void => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      event.stopPropagation();
      commit();
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      setDraft(expression);
      setEditing(false);
    }
  };

  return (
    <NodeViewWrapper
      as="div"
      className={`notizen-math-block${selected ? ' is-selected' : ''}${editing ? ' is-editing' : ''}`}
      data-notizen-math=""
      contentEditable={false}
    >
      {editing ? (
        <textarea
          ref={inputRef}
          className="notizen-math-input"
          value={draft}
          onChange={(event) => {
            setDraft(event.currentTarget.value);
          }}
          onBlur={commit}
          onKeyDown={onKeyDown}
          rows={2}
          spellCheck={false}
          aria-label="Equação em LaTeX"
          placeholder={String.raw`Ex.: \frac{a}{b} = c  ·  Enter para aplicar`}
        />
      ) : (
        <div
          role="button"
          tabIndex={0}
          className="notizen-math-preview"
          aria-label={expression ? `Equação: ${expression}. Clique para editar.` : 'Inserir equação'}
          title="Clique para editar o LaTeX"
          onClick={beginEdit}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              beginEdit();
            }
          }}
          // KaTeX generates sanitized markup here because trust stays disabled.
          dangerouslySetInnerHTML={{ __html: renderedFormula }}
        />
      )}
    </NodeViewWrapper>
  );
}
