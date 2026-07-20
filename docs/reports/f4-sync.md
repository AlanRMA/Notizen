# Fase 4 — Sincronização

## Entrega

Câmera tldraw como fonte única, canal imperativo, subscription de sessão e transformação direta
de DOM da camada TipTap. Pan/zoom usam câmera e viewport reais do editor.

## Gate

- 80 mil amostras entre zoom 0,1× e 8×: erro máximo `0 px` no harness.
- Teste unitário de ida/volta e matriz absoluta: verde.
- Zoom visual, reset e sobreposição transparente: validados no navegador.

## Decisão

Nenhum `setState` participa da câmera. Transformações são absolutas e arredondadas a 1/1024 px.
