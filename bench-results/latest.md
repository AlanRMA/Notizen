# Relatório de benchmark — Notizen

Gerado em 2026-07-18T23:32:39.061Z.

| Medição automatizada | p95 / resultado | Orçamento | Gate |
|---|---:|---|---|
| parse: 10k linhas | 11.54 ms | < 500 ms (proxy de carga) | ✅ |
| parse: 100k linhas | 85.91 ms | diagnóstico; sem gate de input | ✅ |
| serialização: 10k linhas | 9.63 ms | fora do caminho de input | ✅ |
| metadados: 1.000 páginas | 1.46 ms | < 100 ms (proxy de abertura) | ✅ |
| alinhamento: zoom 0,1×–8× | 0 px | < 0,5 px de erro | ✅ |
| payload máximo em disco | 14.2 MB (doc 100k) | diagnóstico | ✅ |

## Métricas interativas pendentes

Estas métricas não são simuladas por Node; devem ser coletadas no webview real para não maquiar os números.

- **cold start Tauri → interativo** (< 2 s): requer janela Tauri e banco com 1.000 páginas.
- **keydown → paint (100k linhas)** (≤ 16 ms p95): instrumentado no Performance API; requer execução interativa.
- **pointermove → paint (5k shapes)** (mesmo frame): requer execução interativa com tldraw.
- **pan/zoom (100k linhas + 5k shapes)** (60 fps; zero frame > 50 ms): requer tracing do webview/Tauri na máquina-alvo.

Ambiente: Node v26.4.0, darwin 25.3.0, 8 CPUs.

