import { EMPTY_PROSEMIRROR_DOCUMENT, parseDocument, tryParseDocument } from './pageRepository';

describe('parseDocument', () => {
  it('preserva um documento ProseMirror válido', () => {
    const document = { type: 'doc' as const, content: [{ type: 'paragraph' }] };
    expect(parseDocument(JSON.stringify(document))).toEqual(document);
  });

  it('recupera conteúdo inválido como documento vazio', () => {
    expect(parseDocument('{quebrado')).toEqual(EMPTY_PROSEMIRROR_DOCUMENT);
    expect(parseDocument('{}')).toEqual(EMPTY_PROSEMIRROR_DOCUMENT);
    expect(parseDocument('{"type":"paragraph"}')).toEqual(EMPTY_PROSEMIRROR_DOCUMENT);
    expect(parseDocument('{"type":"doc","content":{}}')).toEqual(EMPTY_PROSEMIRROR_DOCUMENT);
  });

  it('expõe falha de validação sem transformar o conteúdo original', () => {
    expect(tryParseDocument('{}')).toBeNull();
    expect(tryParseDocument('{"type":"doc","content":[]}')).toEqual({
      type: 'doc',
      content: [],
    });
  });
});
