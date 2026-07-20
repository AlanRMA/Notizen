import type { Extensions } from '@tiptap/core';
import Blockquote from '@tiptap/extension-blockquote';
import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight';
import Link from '@tiptap/extension-link';
import Placeholder from '@tiptap/extension-placeholder';
import Table from '@tiptap/extension-table';
import TableCell from '@tiptap/extension-table-cell';
import TableHeader from '@tiptap/extension-table-header';
import TableRow from '@tiptap/extension-table-row';
import TaskItem from '@tiptap/extension-task-item';
import TaskList from '@tiptap/extension-task-list';
import StarterKit from '@tiptap/starter-kit';
import bash from 'highlight.js/lib/languages/bash';
import css from 'highlight.js/lib/languages/css';
import javascript from 'highlight.js/lib/languages/javascript';
import json from 'highlight.js/lib/languages/json';
import markdown from 'highlight.js/lib/languages/markdown';
import plaintext from 'highlight.js/lib/languages/plaintext';
import python from 'highlight.js/lib/languages/python';
import rust from 'highlight.js/lib/languages/rust';
import sql from 'highlight.js/lib/languages/sql';
import typescript from 'highlight.js/lib/languages/typescript';
import xml from 'highlight.js/lib/languages/xml';
import { createLowlight } from 'lowlight';

import { FreeImageNode } from './imageBlock';
import { MarkdownLinkInput } from './markdownLink';
import { NOTION_BLOCK_EXTENSIONS } from './notionBlocks';
import { SlashCommands } from './slashCommands';
import { TableChrome } from './tableChrome';

const lowlight = createLowlight({
  bash,
  css,
  javascript,
  json,
  markdown,
  plaintext,
  python,
  rust,
  sql,
  typescript,
  xml,
});
lowlight.registerAlias('xml', ['html']);
lowlight.registerAlias('bash', ['shell', 'sh']);

export const CODE_LANGUAGES = [
  { value: 'plaintext', label: 'Texto puro' },
  { value: 'javascript', label: 'JavaScript' },
  { value: 'typescript', label: 'TypeScript' },
  { value: 'python', label: 'Python' },
  { value: 'json', label: 'JSON' },
  { value: 'html', label: 'HTML' },
  { value: 'css', label: 'CSS' },
  { value: 'bash', label: 'Bash' },
  { value: 'sql', label: 'SQL' },
  { value: 'rust', label: 'Rust' },
  { value: 'markdown', label: 'Markdown' },
] as const;

/** Quote: apenas parágrafos de texto — sem widgets aninhados. */
const TextOnlyBlockquote = Blockquote.extend({
  content: 'paragraph+',
});

type CellTextAlign = 'left' | 'center' | 'right';

function parseCellAlign(value: string | null | undefined): CellTextAlign {
  if (value === 'center' || value === 'right') {
    return value;
  }
  return 'left';
}

const cellAlignAttribute = {
  textAlign: {
    default: 'left' as CellTextAlign,
    parseHTML: (element: HTMLElement) =>
      parseCellAlign(element.dataset.textAlign ?? element.style.textAlign),
    renderHTML: (attributes: Record<string, unknown>) => {
      const align = parseCellAlign(
        typeof attributes.textAlign === 'string' ? attributes.textAlign : 'left',
      );
      return {
        'data-text-align': align,
        style: `text-align: ${align}`,
      };
    },
  },
};

/**
 * Células/header: só parágrafos de texto (sem widgets).
 * Alinhamento: left (default) | center | right.
 */
const TextOnlyTableCell = TableCell.extend({
  content: 'paragraph+',
  isolating: true,
  addAttributes() {
    return {
      ...this.parent?.(),
      ...cellAlignAttribute,
    };
  },
}).configure({
  HTMLAttributes: {
    class: 'notizen-table-cell',
  },
});

const TextOnlyTableHeader = TableHeader.extend({
  content: 'paragraph+',
  isolating: true,
  addAttributes() {
    return {
      ...this.parent?.(),
      ...cellAlignAttribute,
    };
  },
}).configure({
  HTMLAttributes: {
    class: 'notizen-table-header',
  },
});

export const TEXT_EXTENSIONS: Extensions = [
  StarterKit.configure({
    codeBlock: false,
    blockquote: false,
    history: {
      depth: 100,
      newGroupDelay: 350,
    },
    heading: {
      levels: [1, 2, 3, 4],
    },
  }),
  TextOnlyBlockquote,
  CodeBlockLowlight.configure({
    lowlight,
    defaultLanguage: 'plaintext',
  }),
  Link.configure({
    openOnClick: true,
    autolink: true,
    linkOnPaste: true,
    defaultProtocol: 'https',
    protocols: ['http', 'https', 'mailto'],
    HTMLAttributes: {
      class: 'notizen-link',
      target: '_blank',
      rel: 'noopener noreferrer',
    },
  }),
  MarkdownLinkInput,
  Table.configure({
    resizable: true,
    lastColumnResizable: true,
    allowTableNodeSelection: true,
    HTMLAttributes: {
      class: 'notizen-table',
    },
  }),
  TableRow,
  TextOnlyTableHeader,
  TextOnlyTableCell,
  TableChrome,
  FreeImageNode,
  TaskList.configure({
    HTMLAttributes: {
      class: 'notizen-task-list',
    },
  }),
  TaskItem.configure({
    nested: true,
    HTMLAttributes: {
      class: 'notizen-task-item',
    },
  }),
  ...NOTION_BLOCK_EXTENSIONS,
  SlashCommands,
  Placeholder.configure({
    includeChildren: true,
    placeholder: ({ node, pos, editor }) => {
      // Células de tabela: sem placeholder (branco vazio).
      try {
        const $pos = editor.state.doc.resolve(pos);
        for (let depth = $pos.depth; depth > 0; depth -= 1) {
          const name = $pos.node(depth).type.name;
          if (name === 'tableCell' || name === 'tableHeader' || name === 'table') {
            return '';
          }
        }
      } catch {
        /* pos inválido durante init */
      }
      // Mensagens vêm do locale no editor via data-attr / store; fallback EN/PT genérico.
      if (node.type.name === 'heading') {
        return 'Title';
      }
      return "Write something — type '/' for blocks…";
    },
  }),
];
