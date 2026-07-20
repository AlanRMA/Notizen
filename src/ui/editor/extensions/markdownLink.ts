import { Extension } from '@tiptap/core';
import { isAllowedUri } from '@tiptap/extension-link';
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state';

const MARKDOWN_LINK_PATTERN = /\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)$/;
const MARKDOWN_LINK_PLUGIN_KEY = new PluginKey('notizenMarkdownLink');

export type MarkdownLinkMatch = {
  label: string;
  href: string;
  index: number;
  length: number;
};

export function parseMarkdownLinkAtCursor(text: string): MarkdownLinkMatch | null {
  const match = MARKDOWN_LINK_PATTERN.exec(text);
  const label = match?.[1];
  const href = match?.[2];
  if (!match || !label || !href || !isAllowedUri(href)) {
    return null;
  }
  return {
    label,
    href,
    index: match.index,
    length: match[0].length,
  };
}

export const MarkdownLinkInput = Extension.create({
  name: 'markdownLinkInput',
  // Run before Link's autolink plugin so the Markdown source becomes one
  // labeled mark instead of turning only the URL portion into a link.
  priority: 1_100,

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: MARKDOWN_LINK_PLUGIN_KEY,
        appendTransaction: (transactions, _previousState, state) => {
          if (
            !transactions.some((transaction) => transaction.docChanged) ||
            transactions.some((transaction) => transaction.getMeta(MARKDOWN_LINK_PLUGIN_KEY))
          ) {
            return null;
          }

          const { selection } = state;
          const { $from } = selection;
          if (!selection.empty || !$from.parent.isTextblock) {
            return null;
          }

          const textBeforeCursor = $from.parent.textBetween(0, $from.parentOffset, '\0', '\0');
          const match = parseMarkdownLinkAtCursor(textBeforeCursor);
          const link = state.schema.marks.link;
          if (!match || !link) {
            return null;
          }

          const from = $from.start() + match.index;
          const to = from + match.length;
          const transaction = state.tr
            .insertText(match.label, from, to)
            .addMark(from, from + match.label.length, link.create({ href: match.href }))
            .removeStoredMark(link);
          transaction
            .setSelection(TextSelection.create(transaction.doc, from + match.label.length))
            .setMeta(MARKDOWN_LINK_PLUGIN_KEY, true);

          return transaction;
        },
      }),
    ];
  },
});
