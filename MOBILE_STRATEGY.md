# Estratégia mobile do Notizen

> Status: estratégia autorizada pela rodada de melhorias posterior ao `Goal.md`. O shell
> responsivo já funciona como laboratório web; este documento não declara o backend compilável
> para mobile nem os orçamentos mobile validados em aparelho.

## Estado implementado nesta revisão

O mesmo frontend agora se adapta sem overflow da janela em três faixas:

- até 599 px: workspace em tela cheia, sidebar como drawer, toolbar compacta com zoom e câmera
  inicial enquadrando o papel;
- 600–899 px: sidebar recolhida em rail de 54 px e abertura sobreposta;
- 900 px ou mais: sidebar e workspace lado a lado.

Também foram adicionados `viewport-fit=cover`, safe areas, alvos maiores para ponteiro coarse e
fechamento automático do drawer ao escolher uma página. O documento espacial mantém geometria
fixa; no telefone ele é enquadrado pela câmera, em vez de refluir texto e romper o alinhamento com
os desenhos. Essa implementação é adequada para testar navegação, leitura, captura curta, zoom e
alternância de modo em navegador móvel.

Ela ainda não é uma promessa de produto mobile: gesto de pan durante seleção de texto, teclado
virtual, stylus/palm rejection, suspensão, hard kill e persistência SQLite precisam dos gates
abaixo em aparelhos reais. O preview web continua usando `localStorage` apenas para
desenvolvimento.

## Recomendação

A direção de produto deve ser **Tauri Mobile com reuso seletivo do frontend e do backend Rust**.
Uma PWA pode ser usada antes disso como laboratório descartável de layout e gestos, mas não deve
ser lançada como o produto offline principal.

Ordem recomendada:

1. concluir e medir o MVP desktop;
2. validar interação em navegador mobile, sem dados reais e sem promessa de persistência;
3. fazer um piloto Tauri em iPadOS;
4. validar Android em um tablet de referência;
5. só então decidir se telefones terão paridade ou uma experiência reduzida de captura.

O tablet vem primeiro porque escrita espacial, desenho, caneta e duas camadas simultâneas se
beneficiam diretamente da tela maior. Uma versão de telefone limitada a leitura/captura seria uma
mudança de escopo de produto, não apenas um breakpoint.

### Por que não PWA como produto principal

| Opção                      | Vantagem                                                                  | Custo/risco                                                                                                                                       | Decisão                          |
| -------------------------- | ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- |
| PWA                        | Protótipo rápido, uma URL, sem loja                                       | IndexedDB separado do SQLite; quota, limpeza pelo usuário e política de persistência do navegador; lifecycle restrito; não acessa o banco desktop | Somente laboratório de interação |
| Reuso web em shell próprio | Mantém React, TipTap e tldraw                                             | Criaria outra ponte nativa e outra estratégia de build/lifecycle                                                                                  | Não adotar                       |
| Tauri Mobile               | Reaproveita comandos Rust, schema SQLite, IPC e a maior parte do frontend | Exige toolchains iOS/Android, lifecycle mobile, plugins e QA por WebView                                                                          | Alvo de produção                 |

Uma PWA offline correta usaria Service Worker/Cache Storage para o shell e IndexedDB para dados;
`localStorage` é síncrono e inadequado para documentos grandes. Mesmo com
`navigator.storage.persist()`, o usuário continua podendo apagar os dados e as políticas variam
por navegador. Sem sync ou backup — ambos fora do MVP — esse é um risco desproporcional para um
aplicativo de notas.

Tauri 2 oferece comandos e builds para iOS/Android, e permite código nativo móvel em Swift/Kotlin
quando necessário. Isso não significa que o app atual “já roda no celular”: hoje faltam projetos
móveis gerados, toolchains, ícones, lifecycle, layouts e testes em dispositivo.

## Arquitetura-alvo

```text
                           código compartilhado
              ┌─────────────────────────────────────┐
              │ domain/ + application/              │
              │ TipTap, tldraw, transform e testes  │
              └─────────────────┬───────────────────┘
                                │ contratos tipados
          ┌─────────────────────┴──────────────────────┐
          │                                            │
┌─────────▼──────────┐                       ┌─────────▼──────────┐
│ Shell adaptativo   │                       │ Tauri/Rust         │
│ desktop/tablet/    │ ───── invoke async ─► │ SQLite + migrações │
│ telefone           │                       │ + lifecycle        │
└────────────────────┘                       └────────────────────┘

Laboratório PWA, isolado:
shell web ─► adapter IndexedDB ─► somente fixtures/dados descartáveis
```

### O que deve ser compartilhado

- `src/domain`: tipos, árvore e matemática de câmera sem condicionais de plataforma;
- `src/application`: autosave e casos de uso, dependentes apenas de `PageRepository`;
- schema/migrações, validação e transações do backend Rust;
- TipTap e tldraw oficiais, sem forks;
- testes de domínio, autosave e alinhamento;
- tokens visuais e componentes sem pressupostos de hover, mouse ou largura fixa.

### O que deve ser adaptativo

- shell de navegação, toolbar, sidebar e menus;
- política de gestos por modo e por tipo de ponteiro;
- lifecycle (foreground, background, suspensão e encerramento);
- permissões, safe areas, teclado virtual e botão Voltar do Android;
- budgets de memória e política de montagem das engines.

Não criar uma árvore `mobile/` copiando componentes desktop. Preferir um shell por composição,
com componentes de conteúdo compartilhados e poucas políticas explícitas de plataforma.

## Persistência offline

### Tauri Mobile

Manter o SQLite como fonte durável e o mesmo schema lógico:

```sql
pages(...)
page_content(page_id, doc_json, drawing_json, updated_at)
```

Requisitos:

- banco no diretório privado do app, com foreign keys, migrações e transações;
- saves de texto e desenho independentes, preservando a outra camada;
- nenhuma operação SQLite no thread do WebView ou no main thread nativo;
- carga somente da página ativa;
- timestamp monotônico e migrações idempotentes;
- flush em `visibilitychange/pagehide` e em eventos nativos de background, sem depender de um
  evento de fechamento que pode não chegar;
- teste de `WAL + synchronous=NORMAL` contra hard kill e energia interrompida; promover
  `synchronous=FULL` se a evidência de dispositivo exigir, documentando o custo.

O evento de background é uma última barreira, não a estratégia primária. O autosave deve manter a
janela de perda curta antes da suspensão. O fluxo atual de snapshot completo precisa ser medido em
dispositivo: `requestIdleCallback` apenas agenda o trabalho e não torna `getJSON()` ou
`JSON.stringify()` preemptivos.

Se serializar 100k linhas ou 5k shapes ultrapassar um frame, não maquiar o resultado como “idle”.
As alternativas, nesta ordem, são:

1. reduzir cópias e separar captura da confirmação de disco;
2. serializar em worker somente estruturas realmente clonáveis;
3. introduzir um journal técnico de mudanças ProseMirror/tldraw com snapshots compactados
   periodicamente.

Esse journal seria recuperação de crash, não histórico de versões. Ele só deve entrar após um
benchmark demonstrar a necessidade, porque replay e migração de operações entre versões das
engines aumentam bastante o risco.

### Laboratório PWA

Se o laboratório precisar persistir durante uma sessão:

- Cache Storage para assets versionados;
- IndexedDB com stores separados para `pages`, `page_content` e `meta/schema_version`;
- transações por camada e migração explícita;
- `navigator.storage.estimate()` e tentativa de `navigator.storage.persist()`;
- banner claro: “protótipo local; dados podem ser removidos pelo navegador”.

Não oferecer migração automática PWA → Tauri antes de definir um formato de intercâmbio com
checksum, versão e teste de round-trip. Não usar dados pessoais reais no laboratório.

## Layout adaptativo

Breakpoints são ponto de partida; capacidade de entrada (`pointer: coarse`, hover, caneta e
teclado externo) tem precedência sobre largura.

| Classe    |    Largura CSS | Layout                                                                                             |
| --------- | -------------: | -------------------------------------------------------------------------------------------------- |
| Compacta  |     até 599 px | navegação em pilha, páginas em drawer/tela própria, toolbar inferior, uma tarefa principal por vez |
| Média     |     600–899 px | drawer recolhível, toolbar compacta, editor em tela cheia                                          |
| Expandida | 900 px ou mais | sidebar + workspace, próxima do desktop                                                            |

Regras:

- respeitar `env(safe-area-inset-*)` e `viewport-fit=cover`;
- reagir a `window.visualViewport` quando o teclado virtual reduzir a área visível;
- alvos mínimos de 44×44 pt em iOS/iPadOS e 48×48 dp em Android;
- nenhuma ação essencial exclusiva de hover, clique direito ou drag-and-drop HTML;
- mover página/subpágina por uma folha de ações acessível (“Mover para…”) além de gesto;
- não abrir o teclado automaticamente ao restaurar uma página;
- toolbar de formatação móvel ancorada acima do teclado ou em bottom sheet, não por hover.

### Matriz mínima de dispositivos

- iPhone compacto, 375×667 CSS px;
- iPhone atual com recorte, aproximadamente 390×844;
- iPad mini, 768×1024, toque e orientação dupla;
- iPad 10/11", aproximadamente 834×1194, Apple Pencil e teclado;
- Android de referência, aproximadamente 412×915;
- tablet Android 800×1280 com stylus quando disponível;
- pelo menos um aparelho físico iOS e um Android; simuladores não validam pressão, palm rejection,
  teclado real, memória ou suspensão.

Testar também rotação, split view de tablet, zoom de acessibilidade, teclado Bluetooth, trackpad,
tema escuro e fonte ampliada.

## Política de interação

### TipTap

Riscos principais:

- seleção de texto versus pan do espaço infinito;
- composição IME, autocorreção e texto acentuado;
- teclado virtual alterando apenas o visual viewport;
- toolbar cobrindo seleção/caret;
- foco programático reabrindo o teclado ou movendo o cursor;
- DOM de documentos muito grandes em WebViews com menos memória.

Direção:

- no modo Escrever, um toque e seleção pertencem ao `contenteditable`;
- pan/zoom deve ter gesto explícito e testável — por exemplo, dois dedos em qualquer área e um
  dedo somente nas margens — sem capturar a seleção nativa;
- não aplicar `touch-action: none` globalmente sobre o editor;
- respeitar `compositionstart/compositionend` e não salvar/recriar conteúdo no meio da composição;
- foco apenas após ação do usuário;
- preservar a regra atual: ProseMirror é a fonte de verdade, sem espelhar conteúdo em React.

A disputa entre seleção e câmera é o maior bloqueador de paridade em telefone. Se o protótipo não
produzir um gesto natural, a decisão correta é adiar a versão de telefone, não criar uma camada
caseira sobre o ProseMirror.

### tldraw

tldraw já normaliza mouse, toque e caneta, mantém coordenadas screen/page e oferece thresholds
para ponteiro coarse. Usar essas APIs em vez de interceptar o pipeline.

Validar:

- `forceMobile`/UI móvel e targets coarse;
- Pencil/stylus com pressão e `pointercancel`;
- caneta desenha enquanto dedos navegam, sem traços de palma;
- pinch, pan e rotação sem drift entre texto e shape;
- long press e gestos do sistema sem menus inesperados;
- 60 fps com 5k shapes no tablet de referência;
- ausência de listeners React no hot path de `pointermove`.

Em telefone, as duas engines podem continuar montadas apenas para a página ativa se a memória
permitir. Desmontar tldraw ao alternar modo perde seleção/câmera e exige restauração; só aceitar
essa otimização com profiler e teste de continuidade.

## Plano incremental e gates

### M0 — Desktop aceito

Não iniciar port enquanto os gates desktop nativos estiverem pendentes. O estado atual ainda não
tem medição Tauri completa nem build mobile.

Gate:

- `npm run check` e build Tauri nativo verdes;
- budgets desktop medidos com fixtures reais;
- formato de banco/migrações congelado para o piloto.

### M1 — Laboratório de interação

Usar o mesmo React em navegador mobile com fixtures descartáveis. Implementar apenas shell
adaptativo, safe areas, teclado e política de gestos.

Gate:

- tarefas criar, escrever, selecionar, desenhar, pan, zoom e mover página concluídas por 5 pessoas
  sem instrução;
- zero perda de caret e zero zoom da página do navegador;
- decisão registrada sobre paridade de telefone.

### M2 — Piloto Tauri iPadOS

Gerar target iOS, reutilizar comandos Rust/SQLite e adicionar lifecycle. Não adicionar sync,
contas ou nuvem.

Gate:

- matriz de persistência/hard kill verde;
- Apple Pencil e teclado virtual validados em aparelho físico;
- nenhuma divergência de schema com desktop.

### M3 — Tablet Android

Compilar com NDK suportado, validar WebView, botão Voltar, suspensão e stylus.

Gate:

- mesmos testes funcionais/persistência do iPad;
- APK/AAB release reproduzível;
- nenhum trabalho bloqueante em main thread nativo.

### M4 — Produção e decisão sobre telefone

Só promover após telemetria local de benchmark e testes manuais. Se o telefone não sustentar o
modelo espacial completo, documentar um escopo separado antes de construir uma versão reduzida.

## Critérios de validação

Não reduzir silenciosamente os budgets do desktop. No tablet de referência, exigir:

- cold start → editor realmente pronto: `< 2 s`;
- troca desde o toque até conteúdo pintado: `< 100 ms`, incluindo captura do flush;
- keydown/composição → paint: `≤ 16 ms p95`;
- stylus/pointermove → render: mesmo frame;
- pan/zoom: 60 fps, zero frame `> 50 ms`;
- alinhamento texto/shape: erro `< 0,5 px` em zoom 0,1×–8× e após rotação;
- autosave: zero frame perdido e zero dado perdido;
- resume de background com página/câmera consistentes: `< 500 ms`;
- apenas página ativa residente, comprovado por memória em 1.000 páginas.

Matriz de durabilidade obrigatória, repetida para texto e desenho:

1. editar e matar o processo antes de 400 ms;
2. matar durante serialização;
3. matar durante IPC/transação;
4. background/foreground 50 vezes;
5. reiniciar o aparelho;
6. preencher armazenamento próximo da quota;
7. migrar banco de uma versão anterior;
8. corromper um snapshot e comprovar que o original não é sobrescrito.

Critérios de UX/acessibilidade:

- VoiceOver e TalkBack alcançam todas as ações;
- controles atendem 44 pt/48 dp;
- ações por gesto têm alternativa visível;
- teclado, seleção, IME e autocorreção funcionam em português;
- safe areas e teclado não cobrem caret, menus ou botão de salvar/voltar;
- drag-and-drop da sidebar tem alternativa por toque e teclado;
- teste de 30 minutos alternando escrita/desenho sem cursor saltar, gesto fantasma ou drift.

Para telefone, o piloto pode começar em 10k linhas/500 shapes para pesquisa, mas isso não autoriza
chamá-lo de paridade. Produção com paridade exige os cenários máximos; qualquer limite menor deve
ser uma decisão de produto explícita e comunicada.

## Riscos que impedem promessa mobile hoje

| Risco atual                            | Impacto                                 | Critério para fechar           |
| -------------------------------------- | --------------------------------------- | ------------------------------ |
| UI fixa, hover e sidebar desktop       | Fluxos inacessíveis por toque           | M1 em todos os breakpoints     |
| Pan por wheel no modo escrita          | Sem equivalente natural em touch        | gesto aprovado em teste de uso |
| Snapshot completo no main thread       | frames perdidos/suspensão antes do save | bench real de 100k/5k verde    |
| Lifecycle baseado em blur/close        | hard kill pode perder edição            | matriz de durabilidade verde   |
| HTML drag-and-drop                     | não confiável em touch                  | fluxo “Mover para…” acessível  |
| Duas engines pesadas                   | pressão de RAM/thermal                  | profiler em aparelhos físicos  |
| Persistência PWA atual em localStorage | síncrona e não escalável                | não usar em produção mobile    |
| Sem build/ícones/permissões mobile     | app não distribuível                    | builds release iOS/Android     |

## Referências oficiais

- [Tauri — pré-requisitos e targets mobile](https://v2.tauri.app/start/prerequisites/)
- [Tauri — CLI Android/iOS](https://v2.tauri.app/reference/cli/)
- [Tauri — desenvolvimento de plugins mobile](https://v2.tauri.app/develop/plugins/develop-mobile/)
- [tldraw — detecção de ambiente e ponteiro coarse](https://tldraw.dev/sdk-features/environment)
- [tldraw — normalização de touch/caneta](https://tldraw.dev/sdk-features/input-handling)
- [tldraw — opções e thresholds mobile](https://tldraw.dev/sdk-features/options)
- [tldraw — pressão e comportamento da ferramenta de desenho](https://tldraw.dev/sdk-features/draw-shape)
- [Tiptap — documento ProseMirror como fonte de verdade](https://tiptap.dev/docs/editor/core-concepts/introduction)
- [web.dev — dados offline em PWA](https://web.dev/learn/pwa/offline-data)
- [MDN — Visual Viewport e teclado virtual](https://developer.mozilla.org/en-US/docs/Web/API/VisualViewport)
- [Apple HIG — acessibilidade e alvos de toque](https://developer.apple.com/design/human-interface-guidelines/accessibility)
- [Android Developers — alvo mínimo de 48 dp](https://developer.android.com/guide/topics/ui/accessibility/views/apps-views)
