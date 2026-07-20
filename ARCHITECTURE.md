# Arquitetura do Notizen

## Limites

O Notizen separa regras puras, orquestração, adaptadores e apresentação:

```text
src/domain          tipos, árvore e matemática de transformação
src/application     autosave, dirty tracking e contratos de repositório
src/infrastructure  IPC Tauri e fallback de desenvolvimento
src/ui              composição React e estado frio
src-tauri           SQLite, comandos assíncronos e ciclo de vida desktop
```

Conteúdo de texto, shapes e câmera não passam pelo Zustand. A árvore da sidebar, a página ativa,
o modo de interação e o tema são estado frio.

## Pipelines quentes

```text
TipTap transaction ──► ProseMirror DOM ──► viewport ──► paint
                           │
                           └── idle snapshot ──► autosave ──► IPC

tldraw store update ──► tldraw renderer ──► viewport ──► paint
       │                         │
       ├── idle snapshot ──► autosave ──► IPC
       └── camera subscription ──► DOM transform da camada de texto
```

`PageRuntime` é uma ponte imperativa com vida igual à página ativa. Ela permite que o canvas
publique câmera e que o texto aplique a matriz diretamente no elemento, sem `setState` e sem
render cruzado.

## Persistência

```text
update quente
  └─ marca camada suja (O(1))
       ├─ 400 ms sem atividade ─┐
       ├─ deadline de 2 s ──────├─ requestIdleCallback ─► snapshot ─► invoke async
       ├─ falha ─► mantém dirty ┴─► retry agendado
       └─ blur/troca/close força flush e propaga erro
```

SQLite usa WAL, foreign keys e transações. Só a página ativa tem conteúdo carregado. A listagem
da sidebar contém apenas metadados, incluindo o ícone opcional da página. O autosave do tldraw
persiste apenas o snapshot de documento; câmera, seleção e estado transitório de sessão não entram
em `drawing_json`.

## Coordenadas

A câmera `{x, y, z}` do tldraw é a fonte única. `src/domain/transform.ts` produz a transformação
absoluta:

```text
screenX = (pageX + x) × z
screenY = (pageY + y) × z
css = translate(x × z, y × z) scale(z)
```

Não há deltas acumulados. A subscription escreve a câmera absoluta diretamente em
`style.transform`, no mesmo tick que observa a alteração do store.

## Blocos e layout

O documento continua sendo uma única árvore ProseMirror. Parágrafos, headings, listas, código e
grupos de seções são nodes independentes; o arraste move somente o intervalo do node envolvido.
`sectionGroup` contém de duas a quatro `section`, e cada seção usa um NodeView React oficial para
alça e redimensionamento sem criar editores aninhados.

## Shell adaptativo

O papel mantém geometria fixa no page-space para não romper a sobreposição de desenhos.
Breakpoints alteram somente navegação e toolbar; em telefone, a câmera inicial enquadra o papel e
os controles de zoom permanecem disponíveis. A persistência web continua sendo um adaptador de
preview, enquanto o caminho móvel de produção proposto reutiliza Rust/SQLite via Tauri Mobile.
