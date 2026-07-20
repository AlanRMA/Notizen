# Fase 3 — Desenho

## Entrega

tldraw 3 oficial, store próprio por página ativa, snapshot lazy e autosave independente. A UI
nativa do tldraw aparece apenas no modo Desenhar.

## Gate

- Teste funcional no navegador: shape criado, página trocada e shape restaurado (`1 → 1`).
- Console do preview: zero warnings/erros.
- Latência com 5 mil shapes: harness e instrumentação entregues; tracing nativo ainda necessário.

## Decisão

Não há wrapper de canvas nem espelhamento de shapes em React/Zustand.
