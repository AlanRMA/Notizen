import type { Editor } from '@tiptap/core';

import { fileAsDataUrl } from './extensions/notionBlockUtils';

/** Ações de inserção compartilhadas entre menu + e slash commands. */
export type InsertActionId =
  | 'h1'
  | 'h2'
  | 'h3'
  | 'h4'
  | 'list'
  | 'todo'
  | 'toggle'
  | 'code'
  | 'quote'
  | 'page'
  | 'audio'
  | 'image'
  | 'div'
  | 'tex'
  | 'table';

export type SlashCommand = {
  id: InsertActionId;
  /** Comando sem a barra — sempre em inglês. */
  slash: string;
  label: string;
  description: string;
  keywords: string;
};

export const SLASH_COMMANDS: readonly SlashCommand[] = [
  {
    id: 'h1',
    slash: 'h1',
    label: 'Heading 1',
    description: 'Large title',
    keywords: 'h1 heading title',
  },
  {
    id: 'h2',
    slash: 'h2',
    label: 'Heading 2',
    description: 'Section title',
    keywords: 'h2 heading title',
  },
  {
    id: 'h3',
    slash: 'h3',
    label: 'Heading 3',
    description: 'Subsection title',
    keywords: 'h3 heading title',
  },
  {
    id: 'h4',
    slash: 'h4',
    label: 'Heading 4',
    description: 'Small heading',
    keywords: 'h4 heading title',
  },
  {
    id: 'list',
    slash: 'list',
    label: 'List',
    description: 'Bullet list',
    keywords: 'list bullet',
  },
  {
    id: 'todo',
    slash: 'todo',
    label: 'To-do',
    description: 'Checklist',
    keywords: 'todo task checklist',
  },
  {
    id: 'toggle',
    slash: 'toggle',
    label: 'Toggle',
    description: 'Expandable list',
    keywords: 'toggle',
  },
  {
    id: 'code',
    slash: 'code',
    label: 'Code',
    description: 'Code block',
    keywords: 'code pre',
  },
  {
    id: 'quote',
    slash: 'quote',
    label: 'Quote',
    description: 'Blockquote',
    keywords: 'quote blockquote',
  },
  {
    id: 'page',
    slash: 'page',
    label: 'Page link',
    description: 'Internal page reference',
    keywords: 'page link',
  },
  {
    id: 'audio',
    slash: 'audio',
    label: 'Audio',
    description: 'Record or import',
    keywords: 'audio voice',
  },
  {
    id: 'image',
    slash: 'image',
    label: 'Image',
    description: 'Insert image',
    keywords: 'image photo',
  },
  {
    id: 'div',
    slash: 'div',
    label: 'Divider',
    description: 'Horizontal rule',
    keywords: 'div divider hr',
  },
  {
    id: 'tex',
    slash: 'tex',
    label: 'Equation',
    description: 'LaTeX / KaTeX',
    keywords: 'tex latex math',
  },
  {
    id: 'table',
    slash: 'table',
    label: 'Table',
    description: '3×3 grid',
    keywords: 'table grid',
  },
] as const;

export type InsertActionResult =
  | { kind: 'done' }
  | { kind: 'pick-page' }
  | { kind: 'pick-image' };

export function runInsertAction(editor: Editor, actionId: InsertActionId): InsertActionResult {
  switch (actionId) {
    case 'h1':
      editor.chain().focus().setHeading({ level: 1 }).run();
      return { kind: 'done' };
    case 'h2':
      editor.chain().focus().setHeading({ level: 2 }).run();
      return { kind: 'done' };
    case 'h3':
      editor.chain().focus().setHeading({ level: 3 }).run();
      return { kind: 'done' };
    case 'h4':
      editor.chain().focus().setHeading({ level: 4 }).run();
      return { kind: 'done' };
    case 'list':
      editor.chain().focus().toggleBulletList().run();
      return { kind: 'done' };
    case 'todo':
      editor.chain().focus().toggleTaskList().run();
      return { kind: 'done' };
    case 'toggle':
      editor.chain().focus().insertToggleBlock('Toggle').run();
      return { kind: 'done' };
    case 'code':
      editor.chain().focus().toggleCodeBlock().run();
      return { kind: 'done' };
    case 'quote':
      editor.chain().focus().toggleBlockquote().run();
      return { kind: 'done' };
    case 'page':
      return { kind: 'pick-page' };
    case 'audio':
      editor.chain().focus().insertAudioBlock({ src: '', mimeType: '' }).run();
      return { kind: 'done' };
    case 'image':
      return { kind: 'pick-image' };
    case 'div':
      editor.chain().focus().setHorizontalRule().run();
      return { kind: 'done' };
    case 'tex':
      editor.chain().focus().insertMathBlock('').run();
      return { kind: 'done' };
    case 'table':
      editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: false }).run();
      return { kind: 'done' };
    default:
      return { kind: 'done' };
  }
}

export async function insertImageFile(editor: Editor, file: File): Promise<void> {
  if (!file.type.startsWith('image/')) {
    return;
  }
  const src = await fileAsDataUrl(file);
  editor.chain().focus().insertFreeImage({ src, alt: file.name }).run();
}

export function deleteSlashRange(editor: Editor, from: number, to: number): void {
  if (from < to) {
    editor.chain().focus().deleteRange({ from, to }).run();
  }
}
