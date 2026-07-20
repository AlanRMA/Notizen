# Fase 1 — Núcleo e persistência

## Entrega

SQLite em WAL, migração v1, CRUD hierárquico, busca, prevenção de ciclos, cascata, seed de
fixtures, IPC assíncrono com `spawn_blocking`, sidebar recursiva e drag-and-drop nativo.

## Gate

- Metadados de 1.000 páginas: 5,77 ms p95 no harness de Node.
- CRUD, renomeação e troca de página: validados no preview.
- 7 testes Rust escritos; execução pendente porque as crates não puderam ser baixadas.

## Decisão

Metadados permanecem na UI; `page_content` é carregado somente para a página ativa.
