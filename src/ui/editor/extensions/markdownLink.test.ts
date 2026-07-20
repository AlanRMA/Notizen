import { parseMarkdownLinkAtCursor } from './markdownLink';

describe('parseMarkdownLinkAtCursor', () => {
  it('reconhece um link rotulado no fim do texto', () => {
    expect(parseMarkdownLinkAtCursor('Veja [Guia](https://example.org/guia)')).toEqual({
      label: 'Guia',
      href: 'https://example.org/guia',
      index: 5,
      length: 32,
    });
  });

  it('preserva parênteses anteriores e usa o último link completo', () => {
    expect(parseMarkdownLinkAtCursor('Contexto (rascunho) [Docs](http://docs.test)')).toMatchObject(
      {
        label: 'Docs',
        href: 'http://docs.test',
      },
    );
  });

  it('rejeita sintaxe incompleta e protocolos inseguros', () => {
    expect(parseMarkdownLinkAtCursor('[Guia](https://example.org')).toBeNull();
    expect(parseMarkdownLinkAtCursor('[Guia](javascript:alert(1))')).toBeNull();
  });
});
