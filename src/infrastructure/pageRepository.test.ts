import { createPageRepository } from './pageRepository';

describe('pageRepository browser adapter', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('persiste e remove o ícone de uma página', async () => {
    const repository = createPageRepository();
    const page = await repository.createPage({ parentId: null, title: 'Test page' });
    expect(page).toBeDefined();

    const withIcon = await repository.updatePageIcon(page.id, '🧭');
    expect(withIcon.icon).toBe('🧭');

    const withoutIcon = await repository.updatePageIcon(page.id, null);
    expect(withoutIcon.icon).toBeNull();
  });

  it('normaliza páginas do storage legado sem ícone', async () => {
    const legacyPage = {
      id: 'legacy-page',
      parentId: null,
      title: 'Legado',
      position: 1_000,
      createdAt: 1,
      updatedAt: 1,
    };
    const stored = JSON.stringify({
      pages: [legacyPage],
      content: {
        [legacyPage.id]: {
          pageId: legacyPage.id,
          docJson: '{"type":"doc"}',
          drawingJson: '',
          updatedAt: 1,
        },
      },
    });
    vi.stubGlobal('localStorage', {
      getItem: vi.fn(() => stored),
      setItem: vi.fn(),
    });

    const pages = await createPageRepository().listPages();

    expect(pages).toEqual([{ ...legacyPage, icon: null }]);
  });
});
