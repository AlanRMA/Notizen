/* eslint-disable react-refresh/only-export-components -- TipTap keeps node specs and their private React node view together. */
import { mergeAttributes, Node } from '@tiptap/core';
import {
  NodeViewContent,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type ReactNodeViewProps,
} from '@tiptap/react';
import type { ChangeEvent, MouseEvent, SyntheticEvent } from 'react';

import { booleanAttribute, stringAttribute } from './notionBlockUtils';
import './notionBlocks.css';

declare module '@tiptap/core' {
  // TipTap's public command API is extended through interface declaration merging.
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions
  interface Commands<ReturnType> {
    toggleBlock: {
      insertToggleBlock: (label?: string) => ReturnType;
    };
  }
}

export const ToggleBlockNode = Node.create({
  name: 'toggleBlock',
  group: 'block',
  content: 'block+',
  defining: true,
  isolating: true,
  draggable: true,

  addAttributes() {
    return {
      title: {
        default: 'Alternar',
        parseHTML: (element: HTMLElement) =>
          element.dataset.title ??
          element.querySelector<HTMLElement>('[data-notizen-toggle-summary]')?.textContent ??
          'Alternar',
        renderHTML: (attributes: Record<string, unknown>) => ({
          'data-title': stringAttribute(attributes.title, 'Alternar'),
        }),
      },
      open: {
        default: true,
        parseHTML: (element: HTMLElement) =>
          element.hasAttribute('open') || element.dataset.open !== 'false',
        renderHTML: (attributes: Record<string, unknown>) => ({
          'data-open': booleanAttribute(attributes.open, true) ? 'true' : 'false',
        }),
      },
    };
  },

  parseHTML() {
    return [
      {
        tag: 'details[data-notizen-toggle]',
        contentElement: '[data-notizen-toggle-content]',
      },
    ];
  },

  renderHTML({ HTMLAttributes, node }) {
    const title = stringAttribute(node.attrs.title, 'Alternar');
    const isOpen = booleanAttribute(node.attrs.open, true);
    return [
      'details',
      mergeAttributes(HTMLAttributes, { 'data-notizen-toggle': '' }, isOpen ? { open: '' } : {}),
      ['summary', { 'data-notizen-toggle-summary': '' }, title],
      ['div', { 'data-notizen-toggle-content': '' }, 0],
    ];
  },

  addCommands() {
    return {
      insertToggleBlock:
        (label = 'Alternar') =>
        ({ commands }) =>
          commands.insertContent({
            type: this.name,
            attrs: {
              title: label,
              open: true,
            },
            content: [{ type: 'paragraph' }],
          }),
    };
  },

  addNodeView() {
    return ReactNodeViewRenderer(ToggleBlockNodeView);
  },
});

function ToggleBlockNodeView({ node, updateAttributes }: ReactNodeViewProps) {
  const title = stringAttribute(node.attrs.title, 'Alternar');
  const isOpen = booleanAttribute(node.attrs.open, true);

  const updateTitle = (event: ChangeEvent<HTMLInputElement>): void => {
    updateAttributes({ title: event.currentTarget.value });
  };

  const keepSummaryOpen = (event: MouseEvent<HTMLInputElement>): void => {
    event.stopPropagation();
  };

  return (
    <NodeViewWrapper
      as="details"
      className="notizen-toggle-block"
      data-notizen-toggle=""
      data-open={isOpen ? 'true' : 'false'}
      open={isOpen}
      onToggle={(event: SyntheticEvent<HTMLDetailsElement>) => {
        const nextOpen = event.currentTarget.open;
        if (nextOpen !== isOpen) {
          updateAttributes({ open: nextOpen });
        }
      }}
    >
      <summary className="notizen-toggle-summary" contentEditable={false}>
        <span className="notizen-toggle-chevron" aria-hidden="true">
          ▸
        </span>
        <input
          className="notizen-toggle-title"
          value={title}
          onChange={updateTitle}
          onClick={keepSummaryOpen}
          aria-label="Título da lista expansível"
          placeholder="Título"
        />
      </summary>
      <NodeViewContent as="div" className="notizen-toggle-content" data-notizen-toggle-content="" />
    </NodeViewWrapper>
  );
}
