import { Extension, type Editor } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';

import {
  deleteSlashRange,
  insertImageFile,
  runInsertAction,
  SLASH_COMMANDS,
  type InsertActionId,
  type SlashCommand,
} from '../insertActions';
import { slashBridge } from './slashBridge';

const slashKey = new PluginKey('notizenSlashCommands');

export type SlashMenuState = {
  open: boolean;
  query: string;
  from: number;
  to: number;
  items: readonly SlashCommand[];
  selectedIndex: number;
  clientRect: { left: number; top: number; bottom: number } | null;
};

type SlashHost = {
  editor: Editor;
  lastMenu: SlashMenuState | null;
};

const hostByView = new WeakMap<EditorView, SlashHost>();

/**
 * Digite `/` no parágrafo para abrir o menu.
 * /list /todo /toggle /code /quote /page /audio /image /div /tex /table
 */
export const SlashCommands = Extension.create({
  name: 'slashCommands',

  addProseMirrorPlugins() {
    const editor = this.editor;

    return [
      new Plugin({
        key: slashKey,
        view(view) {
          const host: SlashHost = {
            editor,
            lastMenu: null,
          };
          hostByView.set(view, host);
          return {
            update(v) {
              syncSlashMenu(v);
            },
            destroy() {
              slashBridge.onMenuChange(null);
              hostByView.delete(view);
            },
          };
        },
        props: {
          handleKeyDown(view, event) {
            const host = hostByView.get(view);
            const menu = host?.lastMenu;
            if (!host || !menu?.open || menu.items.length === 0) {
              return false;
            }

            if (event.key === 'ArrowDown') {
              event.preventDefault();
              const next = {
                ...menu,
                selectedIndex: (menu.selectedIndex + 1) % menu.items.length,
              };
              host.lastMenu = next;
              slashBridge.onMenuChange(next);
              return true;
            }
            if (event.key === 'ArrowUp') {
              event.preventDefault();
              const next = {
                ...menu,
                selectedIndex:
                  (menu.selectedIndex - 1 + menu.items.length) % menu.items.length,
              };
              host.lastMenu = next;
              slashBridge.onMenuChange(next);
              return true;
            }
            if (event.key === 'Enter' || event.key === 'Tab') {
              event.preventDefault();
              const item = menu.items[menu.selectedIndex];
              if (item) {
                applySlashCommand(view, menu, item.id);
              }
              return true;
            }
            if (event.key === 'Escape') {
              event.preventDefault();
              host.lastMenu = null;
              slashBridge.onMenuChange(null);
              return true;
            }
            return false;
          },
        },
      }),
    ];
  },
});

function syncSlashMenu(view: EditorView): void {
  const host = hostByView.get(view);
  if (!host) {
    return;
  }
  const menu = readSlashFromDoc(view);
  if (!menu) {
    if (host.lastMenu) {
      host.lastMenu = null;
      slashBridge.onMenuChange(null);
    }
    return;
  }

  if (host.lastMenu?.query === menu.query && host.lastMenu.from === menu.from) {
    menu.selectedIndex = Math.min(
      host.lastMenu.selectedIndex,
      Math.max(0, menu.items.length - 1),
    );
  }

  host.lastMenu = menu;
  slashBridge.onMenuChange(menu);
}

function readSlashFromDoc(view: EditorView): SlashMenuState | null {
  const { state } = view;
  const { selection } = state;
  if (!selection.empty) {
    return null;
  }

  const $from = selection.$from;
  if ($from.parent.type.name !== 'paragraph') {
    return null;
  }

  const parentStart = $from.start();
  const textBefore = $from.parent.textBetween(0, $from.parentOffset, '\0', '\0');
  const match = /(?:^|\s)\/([^\s]*)$/.exec(textBefore);
  if (!match) {
    return null;
  }

  const query = match[1] ?? '';
  const slashCharOffset = textBefore.length - query.length - 1;
  const from = parentStart + slashCharOffset;
  const to = selection.from;

  const normalized = query.toLocaleLowerCase();
  const items = SLASH_COMMANDS.filter(
    (cmd) =>
      !normalized ||
      cmd.slash.startsWith(normalized) ||
      cmd.label.toLocaleLowerCase().includes(normalized) ||
      cmd.keywords.includes(normalized),
  );

  let clientRect: SlashMenuState['clientRect'];
  try {
    const coords = view.coordsAtPos(from);
    clientRect = { left: coords.left, top: coords.top, bottom: coords.bottom };
  } catch {
    clientRect = null;
  }

  return {
    open: true,
    query,
    from,
    to,
    items,
    selectedIndex: 0,
    clientRect,
  };
}

export function applySlashCommand(
  view: EditorView,
  menu: Pick<SlashMenuState, 'from' | 'to'>,
  actionId: InsertActionId,
): void {
  const host = hostByView.get(view);
  if (!host) {
    return;
  }

  deleteSlashRange(host.editor, menu.from, menu.to);
  host.lastMenu = null;
  slashBridge.onMenuChange(null);

  const result = runInsertAction(host.editor, actionId);
  if (result.kind === 'pick-page') {
    slashBridge.onPickPage();
  } else if (result.kind === 'pick-image') {
    slashBridge.onPickImage();
  }
}

export async function applySlashImage(editor: Editor, file: File): Promise<void> {
  await insertImageFile(editor, file);
}

export type { SlashCommand };
