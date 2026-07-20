/* eslint-disable react-refresh/only-export-components -- TipTap keeps node specs and their private React node view together. */
import { mergeAttributes, Node } from '@tiptap/core';
import { NodeViewWrapper, ReactNodeViewRenderer, type ReactNodeViewProps } from '@tiptap/react';
import { useMemo, type MouseEvent } from 'react';

import { useUiStore } from '../../store/uiStore';
import { pageLinkHref, stringAttribute } from './notionBlockUtils';
import './notionBlocks.css';

export const OPEN_INTERNAL_PAGE_EVENT = 'notizen:open-page';

export type OpenInternalPageDetail = {
  pageId: string;
  title: string;
};

export type InternalPageLinkAttributes = {
  pageId: string;
  title: string;
  icon?: string | null;
};

export type InternalPageLinkOptions = {
  onOpenPage: ((pageId: string) => void) | null;
  HTMLAttributes: Record<string, unknown>;
};

declare module '@tiptap/core' {
  // TipTap's public command API is extended through interface declaration merging.
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions
  interface Commands<ReturnType> {
    internalPageLink: {
      insertPageLink: (attributes: InternalPageLinkAttributes) => ReturnType;
    };
  }
}

export const InternalPageLinkNode = Node.create<InternalPageLinkOptions>({
  name: 'internalPageLink',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,

  addOptions() {
    return {
      onOpenPage: null,
      HTMLAttributes: {},
    };
  },

  addAttributes() {
    return {
      pageId: {
        default: '',
        parseHTML: (element: HTMLElement) => element.dataset.pageId ?? '',
        renderHTML: (attributes: Record<string, unknown>) => ({
          'data-page-id': stringAttribute(attributes.pageId),
        }),
      },
      title: {
        default: 'Página sem título',
        parseHTML: (element: HTMLElement) => {
          const title = element.dataset.title ?? element.textContent.trim();
          return title || 'Página sem título';
        },
        renderHTML: (attributes: Record<string, unknown>) => ({
          'data-title': stringAttribute(attributes.title, 'Página sem título'),
        }),
      },
      icon: {
        default: null,
        parseHTML: (element: HTMLElement) => element.dataset.icon ?? null,
        renderHTML: (attributes: Record<string, unknown>) => {
          const icon = attributes.icon;
          return typeof icon === 'string' && icon ? { 'data-icon': icon } : {};
        },
      },
    };
  },

  parseHTML() {
    return [{ tag: 'a[data-notizen-page-link]' }];
  },

  renderHTML({ HTMLAttributes, node }) {
    const pageId = stringAttribute(node.attrs.pageId);
    const title = stringAttribute(node.attrs.title, 'Página sem título');
    return [
      'a',
      mergeAttributes(this.options.HTMLAttributes, HTMLAttributes, {
        'data-notizen-page-link': '',
        href: pageLinkHref(pageId),
      }),
      title,
    ];
  },

  addCommands() {
    return {
      insertPageLink:
        (attributes) =>
        ({ commands }) =>
          commands.insertContent({
            type: this.name,
            attrs: {
              pageId: attributes.pageId,
              title: attributes.title,
              icon: attributes.icon ?? null,
            },
          }),
    };
  },

  addNodeView() {
    const onOpenPage = this.options.onOpenPage;
    return ReactNodeViewRenderer((props) => (
      <InternalPageLinkNodeView {...props} onOpenPage={onOpenPage} />
    ));
  },
});

type InternalPageLinkNodeViewProps = ReactNodeViewProps & {
  onOpenPage: ((pageId: string) => void) | null;
};

function InternalPageLinkNodeView({ node, onOpenPage }: InternalPageLinkNodeViewProps) {
  const pageId = stringAttribute(node.attrs.pageId);
  const title = stringAttribute(node.attrs.title, 'Página sem título');
  const storedIcon =
    typeof node.attrs.icon === 'string' && node.attrs.icon ? node.attrs.icon : null;
  const liveIcon = useUiStore((state) => {
    const page = state.pages.find((p) => p.id === pageId);
    return page?.icon ?? null;
  });
  const icon = useMemo(() => liveIcon ?? storedIcon ?? '📄', [liveIcon, storedIcon]);

  const openPage = (event: MouseEvent<HTMLAnchorElement>): void => {
    const navigationEvent = new CustomEvent<OpenInternalPageDetail>(OPEN_INTERNAL_PAGE_EVENT, {
      cancelable: true,
      detail: { pageId, title },
    });
    window.dispatchEvent(navigationEvent);

    if (onOpenPage) {
      event.preventDefault();
      onOpenPage(pageId);
      return;
    }

    if (navigationEvent.defaultPrevented) {
      event.preventDefault();
    }
  };

  return (
    <NodeViewWrapper
      as="div"
      className="notizen-page-link-block"
      data-notizen-page-link-wrapper=""
      contentEditable={false}
    >
      <a
        className="notizen-page-link"
        data-notizen-page-link=""
        data-page-id={pageId}
        href={pageLinkHref(pageId)}
        onClick={openPage}
      >
        <span className="notizen-page-link-icon" aria-hidden="true">
          {icon}
        </span>
        <span>{title}</span>
      </a>
    </NodeViewWrapper>
  );
}
