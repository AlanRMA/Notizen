import type { PageId, PageMove, PageSummary } from '../domain/page';

export type ProseMirrorDocument = {
  type: 'doc';
  content?: readonly Record<string, unknown>[];
};

export type PageContent = {
  pageId: PageId;
  docJson: string;
  drawingJson: string;
  updatedAt: number;
};

export type CreatePageInput = {
  parentId: PageId | null;
  title: string;
};

export type PageRepository = {
  listPages(): Promise<PageSummary[]>;
  searchPages(query: string): Promise<PageSummary[]>;
  createPage(input: CreatePageInput): Promise<PageSummary>;
  renamePage(pageId: PageId, title: string): Promise<PageSummary>;
  updatePageIcon(pageId: PageId, icon: string | null): Promise<PageSummary>;
  deletePage(pageId: PageId): Promise<void>;
  movePage(move: PageMove): Promise<PageSummary>;
  loadPageContent(pageId: PageId): Promise<PageContent>;
  saveText(pageId: PageId, docJson: string): Promise<void>;
  saveDrawing(pageId: PageId, drawingJson: string): Promise<void>;
  saveContent(content: PageContent): Promise<void>;
  flush(): Promise<void>;
};

export const EMPTY_PROSEMIRROR_DOCUMENT: ProseMirrorDocument = {
  type: 'doc',
  content: [{ type: 'paragraph' }],
};

export function parseDocument(json: string): ProseMirrorDocument {
  return tryParseDocument(json) ?? EMPTY_PROSEMIRROR_DOCUMENT;
}

export function tryParseDocument(json: string): ProseMirrorDocument | null {
  try {
    const parsed: unknown = JSON.parse(json);
    if (isDocument(parsed)) {
      return parsed;
    }
  } catch {
    // A persistência inválida nunca deve derrubar o editor; o documento vazio é recuperável.
  }

  return null;
}

function isDocument(value: unknown): value is ProseMirrorDocument {
  return (
    typeof value === 'object' &&
    value !== null &&
    'type' in value &&
    value.type === 'doc' &&
    (!('content' in value) || Array.isArray(value.content))
  );
}
