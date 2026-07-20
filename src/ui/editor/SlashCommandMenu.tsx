import type { Editor } from '@tiptap/core';

import { useT } from '../../i18n/useT';
import { applySlashCommand, type SlashMenuState } from './extensions/slashCommands';

type SlashCommandMenuProps = {
  editor: Editor;
  menu: SlashMenuState;
};

export function SlashCommandMenu({ editor, menu }: SlashCommandMenuProps) {
  const { t } = useT();
  if (!menu.open || !menu.clientRect || menu.items.length === 0) {
    return null;
  }

  const { left, bottom } = menu.clientRect;

  return (
    <div
      className="slash-command-menu"
      style={{ left, top: bottom + 6 }}
      role="listbox"
      aria-label={t('insertBlock')}
    >
      <div className="slash-command-hint">{t('slashHint')}</div>
      <ul className="slash-command-list">
        {menu.items.map((item, index) => (
          <li key={item.id}>
            <button
              type="button"
              role="option"
              aria-selected={index === menu.selectedIndex}
              className={index === menu.selectedIndex ? 'is-active' : ''}
              onMouseDown={(event) => {
                event.preventDefault();
                applySlashCommand(editor.view, menu, item.id);
              }}
            >
              <span className="slash-command-slash">/{item.slash}</span>
              <span className="slash-command-copy">
                <strong>{item.label}</strong>
                <span>{item.description}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
