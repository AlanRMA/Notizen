import {
  buildPageTree,
  canMovePage,
  isSingleGraphemeIcon,
  planPageMove,
  positionBetween,
  sanitizePageIcon,
  sanitizePageTitle,
  type PageSummary,
} from './page';

const page = (id: string, parentId: string | null, position: number, title = id): PageSummary => ({
  id,
  parentId,
  position,
  title,
  icon: null,
  createdAt: 1,
  updatedAt: 1,
});

describe('árvore de páginas', () => {
  it('ordena irmãos e preserva a hierarquia', () => {
    const tree = buildPageTree([
      page('child-b', 'root', 20),
      page('root', null, 10),
      page('child-a', 'root', 10),
    ]);

    expect(tree).toHaveLength(1);
    expect(tree[0]?.children.map((child) => child.id)).toEqual(['child-a', 'child-b']);
  });

  it('promove órfãos e ciclos inválidos para a raiz', () => {
    const tree = buildPageTree([
      page('orphan', 'missing', 1),
      page('a', 'b', 2),
      page('b', 'a', 3),
    ]);

    expect(tree.map((node) => node.id).sort()).toEqual(['a', 'b', 'orphan']);
  });

  it('impede mover uma página para uma descendente', () => {
    const pages = [page('root', null, 1), page('child', 'root', 1)];

    expect(canMovePage(pages, 'root', 'child')).toBe(false);
    expect(() => planPageMove(pages, 'root', 'child', 0)).toThrow();
  });

  it('calcula uma posição estável entre irmãos', () => {
    const pages = [page('a', null, 1_000), page('b', null, 2_000), page('c', null, 3_000)];

    expect(planPageMove(pages, 'c', null, 1).position).toBe(1_500);
    expect(positionBetween(undefined, 1_000)).toBe(0);
    expect(positionBetween(1_000, undefined)).toBe(2_000);
  });

  it('normaliza títulos sem permitir título vazio', () => {
    expect(sanitizePageTitle('  Uma   nota  ')).toBe('Uma nota');
    expect(sanitizePageTitle('   ')).toBe('Untitled');
    expect(sanitizePageTitle('   ', 'Sem título')).toBe('Sem título');
    expect(sanitizePageTitle('a'.repeat(200))).toHaveLength(160);
  });

  it('aceita só emoji/símbolo único como ícone', () => {
    expect(isSingleGraphemeIcon('🧭')).toBe(true);
    expect(isSingleGraphemeIcon('⭐')).toBe(true);
    expect(isSingleGraphemeIcon('x')).toBe(true);
    expect(isSingleGraphemeIcon('note')).toBe(false);
    expect(isSingleGraphemeIcon('ab')).toBe(false);
    expect(sanitizePageIcon('  📝  ')).toBe('📝');
    expect(sanitizePageIcon('')).toBeNull();
    expect(() => sanitizePageIcon('texto')).toThrow();
  });
});
