import {
  parseDocument,
  type PageContent,
  type PageRepository,
  type ProseMirrorDocument,
} from './pageRepository';
import type { PageId, PageSummary } from '../domain/page';

export const ENSURE_PAGE_LINK_EVENT = 'notizen:ensure-page-link';
export const REMOVE_PAGE_LINK_EVENT = 'notizen:remove-page-link';

export type EnsurePageLinkDetail = {
  parentId: PageId;
  child: {
    pageId: PageId;
    title: string;
    icon: string | null;
  };
};

export type RemovePageLinkDetail = {
  parentId: PageId;
  childPageId: PageId;
};

/** Verifica se o doc já contém um link para a página. */
export function documentHasPageLink(doc: ProseMirrorDocument, pageId: PageId): boolean {
  return walkNodes(doc.content ?? [], (node) => {
    if (node.type === 'internalPageLink') {
      const attrs = node.attrs as { pageId?: unknown } | undefined;
      return attrs?.pageId === pageId;
    }
    return false;
  });
}

/**
 * Garante um `internalPageLink` da página filha no final do documento da pai.
 * Se a pai estiver aberta no editor, dispara evento para inserção ao vivo.
 */
export async function ensureChildPageLink(
  repository: PageRepository,
  parentId: PageId,
  child: PageSummary,
  activePageId: PageId | null,
): Promise<void> {
  const detail: EnsurePageLinkDetail = {
    parentId,
    child: {
      pageId: child.id,
      title: child.title || 'Página sem título',
      icon: child.icon,
    },
  };

  if (activePageId === parentId) {
    window.dispatchEvent(
      new CustomEvent<EnsurePageLinkDetail>(ENSURE_PAGE_LINK_EVENT, { detail }),
    );
    return;
  }

  const content = await repository.loadPageContent(parentId);
  const next = appendPageLinkToContent(content, detail.child);
  if (next) {
    await repository.saveText(parentId, next);
  }
}

export function appendPageLinkToContent(
  content: PageContent,
  child: { pageId: PageId; title: string; icon: string | null },
): string | null {
  const doc = parseDocument(content.docJson);
  if (documentHasPageLink(doc, child.pageId)) {
    return null;
  }
  const next: ProseMirrorDocument = {
    type: 'doc',
    content: [
      ...(doc.content ?? [{ type: 'paragraph' }]),
      {
        type: 'internalPageLink',
        attrs: {
          pageId: child.pageId,
          title: child.title,
          icon: child.icon,
        },
      },
    ],
  };
  return JSON.stringify(next);
}

/**
 * Remove todas as referências `/page` à filha no documento da pai
 * (ao desaninhar da hierarquia).
 */
export async function removeChildPageLink(
  repository: PageRepository,
  parentId: PageId,
  childPageId: PageId,
  activePageId: PageId | null,
): Promise<void> {
  const detail: RemovePageLinkDetail = { parentId, childPageId };

  if (activePageId === parentId) {
    window.dispatchEvent(
      new CustomEvent<RemovePageLinkDetail>(REMOVE_PAGE_LINK_EVENT, { detail }),
    );
    return;
  }

  const content = await repository.loadPageContent(parentId);
  const next = removePageLinkFromContent(content, childPageId);
  if (next) {
    await repository.saveText(parentId, next);
  }
}

export function removePageLinkFromContent(
  content: PageContent,
  childPageId: PageId,
): string | null {
  const doc = parseDocument(content.docJson);
  if (!documentHasPageLink(doc, childPageId)) {
    return null;
  }
  const filtered = filterNodes(doc.content ?? [], (node) => {
    if (node.type === 'internalPageLink') {
      const attrs = node.attrs as { pageId?: unknown } | undefined;
      return attrs?.pageId !== childPageId;
    }
    return true;
  });
  const next: ProseMirrorDocument = {
    type: 'doc',
    content: filtered.length > 0 ? filtered : [{ type: 'paragraph' }],
  };
  return JSON.stringify(next);
}

function walkNodes(
  nodes: readonly Record<string, unknown>[],
  visit: (node: Record<string, unknown>) => boolean,
): boolean {
  for (const node of nodes) {
    if (visit(node)) {
      return true;
    }
    const children = node.content;
    if (Array.isArray(children) && walkNodes(children as Record<string, unknown>[], visit)) {
      return true;
    }
  }
  return false;
}

/** Remove nós que falham no predicate; reescreve content aninhado. */
function filterNodes(
  nodes: readonly Record<string, unknown>[],
  keep: (node: Record<string, unknown>) => boolean,
): Record<string, unknown>[] {
  const result: Record<string, unknown>[] = [];
  for (const node of nodes) {
    if (!keep(node)) {
      continue;
    }
    const children = node.content;
    if (Array.isArray(children)) {
      result.push({
        ...node,
        content: filterNodes(children as Record<string, unknown>[], keep),
      });
    } else {
      result.push(node);
    }
  }
  return result;
}
