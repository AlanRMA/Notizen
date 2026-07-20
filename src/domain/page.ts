export type PageId = string;

export type PageSummary = {
  id: PageId;
  parentId: PageId | null;
  title: string;
  icon: string | null;
  position: number;
  createdAt: number;
  updatedAt: number;
};

export type PageTreeNode = PageSummary & {
  children: PageTreeNode[];
};

export type PageMove = {
  pageId: PageId;
  parentId: PageId | null;
  position: number;
};

export const ROOT_PAGE_ID = null;

const comparePages = (left: PageSummary, right: PageSummary): number =>
  left.position - right.position ||
  left.title.localeCompare(right.title, 'pt-BR', { sensitivity: 'base' }) ||
  left.id.localeCompare(right.id);

export function buildPageTree(pages: readonly PageSummary[]): PageTreeNode[] {
  const byId = new Map<PageId, PageTreeNode>();
  const parentById = new Map<PageId, PageId | null>();

  for (const page of pages) {
    byId.set(page.id, { ...page, children: [] });
    parentById.set(page.id, page.parentId);
  }

  const cycleIds = findCycleIds(parentById);
  const roots: PageTreeNode[] = [];

  for (const page of pages) {
    const node = byId.get(page.id);
    if (!node) {
      continue;
    }

    const parent = page.parentId ? byId.get(page.parentId) : undefined;
    if (!parent || parent.id === node.id || cycleIds.has(node.id)) {
      roots.push(node);
      continue;
    }

    parent.children.push(node);
  }

  const sortRecursively = (nodes: PageTreeNode[]): void => {
    nodes.sort(comparePages);
    for (const node of nodes) {
      sortRecursively(node.children);
    }
  };

  sortRecursively(roots);
  return roots;
}

export function flattenPageTree(nodes: readonly PageTreeNode[]): PageSummary[] {
  const result: PageSummary[] = [];

  const visit = (items: readonly PageTreeNode[]): void => {
    for (const { children, ...page } of items) {
      result.push(page);
      visit(children);
    }
  };

  visit(nodes);
  return result;
}

export function canMovePage(
  pages: readonly PageSummary[],
  pageId: PageId,
  parentId: PageId | null,
): boolean {
  if (pageId === parentId) {
    return false;
  }

  const pageIds = new Set(pages.map((page) => page.id));
  if (!pageIds.has(pageId) || (parentId !== null && !pageIds.has(parentId))) {
    return false;
  }

  const parentById = new Map(pages.map((page) => [page.id, page.parentId] as const));
  return parentId === null || !isAncestor(parentById, pageId, parentId);
}

export function planPageMove(
  pages: readonly PageSummary[],
  pageId: PageId,
  parentId: PageId | null,
  insertionIndex: number,
): PageMove {
  if (!canMovePage(pages, pageId, parentId)) {
    throw new Error(
      'Uma página não pode ser movida para dentro de si mesma ou de uma descendente.',
    );
  }

  const siblings = pages
    .filter((page) => page.id !== pageId && page.parentId === parentId)
    .sort(comparePages);
  const index = Math.max(0, Math.min(insertionIndex, siblings.length));
  const previous = siblings[index - 1];
  const next = siblings[index];

  return {
    pageId,
    parentId,
    position: positionBetween(previous?.position, next?.position),
  };
}

export function positionBetween(previous?: number, next?: number): number {
  if (previous === undefined && next === undefined) {
    return 1_000;
  }
  if (previous === undefined) {
    return (next ?? 1_000) - 1_000;
  }
  if (next === undefined) {
    return previous + 1_000;
  }
  return previous + (next - previous) / 2;
}

export function sanitizePageTitle(title: string, fallback = 'Untitled'): string {
  const normalized = title.replace(/\s+/g, ' ').trim();
  return normalized.slice(0, 160) || fallback;
}

/**
 * Ícone de página: um único grapheme (emoji ou símbolo), sem texto multi-caractere.
 * Retorna null se vazio; lança se inválido.
 */
export function sanitizePageIcon(icon: string | null | undefined): string | null {
  if (icon === null || icon === undefined) {
    return null;
  }
  const trimmed = icon.trim();
  if (!trimmed) {
    return null;
  }
  if (!isSingleGraphemeIcon(trimmed)) {
    throw new Error('O ícone deve ser um único emoji ou símbolo.');
  }
  return trimmed;
}

/** Aceita exatamente 1 grapheme (emoji ZWJ conta como 1). */
export function isSingleGraphemeIcon(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) {
    return false;
  }
  for (const ch of trimmed) {
    const code = ch.codePointAt(0) ?? 0;
    if (code <= 0x1f || code === 0x7f) {
      return false;
    }
  }
  // Segmenter cobre emoji compostos; fallback para Array.from em ambientes sem suporte.
  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    const segments = [
      ...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(trimmed),
    ];
    return segments.length === 1;
  }
  return Array.from(trimmed).length === 1;
}

function isAncestor(
  parentById: ReadonlyMap<PageId, PageId | null>,
  possibleAncestorId: PageId,
  pageId: PageId,
): boolean {
  const visited = new Set<PageId>();
  let cursor: PageId | null | undefined = pageId;

  while (cursor) {
    if (cursor === possibleAncestorId) {
      return true;
    }
    if (visited.has(cursor)) {
      return false;
    }
    visited.add(cursor);
    cursor = parentById.get(cursor);
  }

  return false;
}

function findCycleIds(parentById: ReadonlyMap<PageId, PageId | null>): Set<PageId> {
  const finished = new Set<PageId>();
  const cycleIds = new Set<PageId>();

  for (const startId of parentById.keys()) {
    if (finished.has(startId)) {
      continue;
    }

    const path: PageId[] = [];
    const indexInPath = new Map<PageId, number>();
    let cursor: PageId | null | undefined = startId;

    while (cursor && parentById.has(cursor) && !finished.has(cursor)) {
      const cycleStart = indexInPath.get(cursor);
      if (cycleStart !== undefined) {
        for (let index = cycleStart; index < path.length; index += 1) {
          const cycleId = path[index];
          if (cycleId) {
            cycleIds.add(cycleId);
          }
        }
        break;
      }

      indexInPath.set(cursor, path.length);
      path.push(cursor);
      cursor = parentById.get(cursor);
    }

    for (const pageId of path) {
      finished.add(pageId);
    }
  }

  return cycleIds;
}
