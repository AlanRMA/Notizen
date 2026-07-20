# Fase 5 — Escala

## Entrega

Fixtures de 10k/100k linhas, 500/5k shapes e 1.000 páginas; relatório JSON/HTML/Markdown;
instrumentação de cold start, page switch, keydown e pointermove.

## Gate

- Todos os gates automatizáveis do relatório consolidado passaram.
- Chunks: shell 193 kB, TipTap 18 kB + dependência compartilhada 295 kB, tldraw 1,23 MB.
- Métricas interativas máximas continuam explicitamente pendentes; não foram substituídas por
  estimativas.

## Decisão

Code splitting entrou após o build provar que as engines formavam um chunk inicial de 1,74 MB.
Virtualização do ProseMirror não entrou sem medição nativa que justifique o risco ao cursor.
