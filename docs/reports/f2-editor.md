# Fase 2 — Editor

## Entrega

TipTap 2 com StarterKit, headings, listas, checklist, code block, bold/italic, blockquote,
atalhos Markdown e autosave independente de texto.

## Gate

- Teste funcional: texto sobreviveu a troca de página após o debounce de 400 ms.
- Parse de 10 mil linhas: 25,03 ms p95; serialização: 18,5 ms p95, sempre agendada fora do input.
- Digitação em 100 mil linhas e colagem real de 10 mil linhas: instrumentadas, mas não medidas em
  um webview Tauri nesta execução. O proxy de parse não substitui esses gates.

## Decisão

O documento permanece exclusivamente no ProseMirror; React não recebe JSON por transaction.
