# Fase 0 — Scaffold

## Entrega

Tauri 2, Vite 8, React 18, TypeScript strict, ESLint, Prettier, Vitest e separação
domínio/aplicação/infra/UI. TipTap e tldraw são chunks lazy.

## Gate

- `typecheck`, lint e build web: verdes.
- Build web de produção: 317 ms na última medição anterior ao relatório.
- Bundle inicial JS: 193 kB; engines ficam fora do caminho inicial.
- Cold start Tauri: não medido. As crates não estavam em cache e a autorização de rede para o
  Cargo foi recusada, portanto não há número nativo a reportar.

## Decisão

Carregar as engines apenas depois dos metadados e do conteúdo da página ativa reduz o caminho
crítico sem criar cache especulativo.
