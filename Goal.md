# Notizen — Guia de Construção do MVP

**Destinatário:** IA executora (agente de código).
**Revisão:** todo o código produzido será auditado por outro agente (Codex). Otimize para revisabilidade: código claro, decisões documentadas, commits pequenos.

---

## 0. Papel e regras de operação

Você é o engenheiro responsável por construir o MVP do **Notizen**: um app desktop de notas com Markdown estruturado + desenho livre sincronizado, com performance de software nativo.

Regras de operação:

1. **Siga este documento como contrato.** Não invente features fora do escopo (§2). Não remova requisitos silenciosamente.
2. **Ambiguidade:** quando a spec não decidir algo, escolha a opção que melhor responde à pergunta diretriz (§3) e registre a escolha em `DECISIONS.md` (1–3 linhas por decisão: contexto → escolha → trade-off).
3. **Meta inatingível:** se um orçamento de performance (§4) não puder ser cumprido, não maquie. Reporte com medição, causa raiz e alternativa.
4. **Avance por fases (§8).** Não inicie uma fase sem passar nos gates da anterior.
5. **Não reinvente componentes maduros.** Preserve o comportamento nativo de TipTap e TLDraw, estendendo por composição (extensions, wrappers, subscriptions), nunca por modificação interna ou fork. Isso mantém a fluidez e permite atualizar dependências.

---

## 1. Stack fixa (não negociável)

| Camada | Tecnologia | Observação |
|---|---|---|
| Shell desktop | **Tauri 2.x** (Rust) | Persistência e I/O pesado ficam no lado Rust |
| UI | **React 18+** + **TypeScript strict** | `strict: true`, proibido `any` e `@ts-ignore` sem justificativa em comentário |
| Editor de texto | **TipTap 2** (ProseMirror) | Fonte de verdade do documento: ProseMirror JSON |
| Canvas de desenho | **tldraw v3** (pacote `tldraw`) | Fonte de verdade do desenho: store snapshot do TLDraw |
| Estado de UI | **Zustand** | Apenas estado de UI (sidebar, página ativa, tema). Nunca conteúdo de documento |
| Persistência | **SQLite** via lado Rust (rusqlite/sqlx), WAL mode | Comandos Tauri assíncronos; zero I/O síncrono no webview |
| Build | **Vite** | — |

**Dependências novas exigem justificativa em `DECISIONS.md`.** Default: não adicionar. Proibido: bibliotecas de estado adicionais, editores alternativos, wrappers de canvas, ORMs pesados no frontend.

---

## 2. Escopo do MVP

### Dentro (IN)

- Sidebar hierárquica: páginas e subpáginas (árvore), criar/renomear/deletar/mover (drag & drop)
- Por página: uma camada de texto (TipTap) + uma camada de desenho (TLDraw) sobrepostas no mesmo espaço de coordenadas
- Markdown estruturado: headings, listas, checklists, code blocks, bold/italic, blockquote, atalhos de input Markdown (`# `, `- `, etc.)
- Documento conceitualmente infinito (scroll/pan/zoom contínuos)
- Autosave incremental invisível
- Busca por título de página
- Tema claro/escuro

### Fora (OUT) — não implementar nem preparar

- Colaboração, sync em nuvem, contas, mobile
- Plugins, API pública, embeds, tabelas complexas, databases estilo Notion
- Exportação (PDF/Markdown) — pós-MVP
- Histórico de versões, lixeira avançada
- Qualquer feature de IA

O MVP valida **uma experiência de escrita superior**, não paridade de features com o Notion.

---

## 3. Princípio diretor

Toda decisão de arquitetura deve responder:

> **"Isto torna a experiência de escrever mais rápida, mais natural ou mais fluida?"**

Se não, não faça. Fluidez, baixa latência e estabilidade > quantidade de funcionalidades.

Referências de sensação-alvo: Obsidian (digitação, abertura), TLDraw puro (desenho), Apple Notes (simplicidade), Notion (organização/sidebar), OneNote (liberdade espacial).

---

## 4. Orçamentos de performance (mensuráveis e obrigatórios)

| Métrica | Orçamento | Condição de teste |
|---|---|---|
| Cold start → interativo | < 2 s (alvo 1,5 s) | Máquina mid-range, 1.000 páginas no banco |
| Troca de página | < 100 ms até primeiro paint | Página com 10k linhas + 500 shapes |
| Latência de digitação (keydown → paint) | ≤ 16 ms p95 (1 frame @60 Hz) | Documento de 100k linhas |
| Latência de traço (pointermove → render) | Mesmo frame; nunca degradar o TLDraw puro | 5.000 shapes na página |
| Scroll/pan/zoom | 60 fps sustentados, zero frames longos (>50 ms) | Documento de 100k linhas + 5k shapes |
| Autosave | 0 frames perdidos durante gravação | Digitação + desenho contínuos |
| Colar 10k linhas | UI responsiva em < 500 ms | — |
| Memória | Crescimento sublinear com nº de páginas; páginas não abertas não residem em RAM | 1.000 páginas |

### Harness de medição (entregável obrigatório, Fase 1)

- `scripts/gen-fixtures` — gerador de documentos sintéticos (10k/100k linhas; 500/5k shapes)
- `scripts/bench` — mede as métricas acima via Performance API / tracing e emite relatório
- Nenhuma fase é concluída sem rodar o bench e registrar os números no relatório da fase

**Regra anti-otimização-prematura:** meça antes de otimizar. Virtualização, memoização agressiva e caches só entram quando o bench provar necessidade — mas a arquitetura (§5) nunca pode impedir de adicioná-los depois.

---

## 5. Arquitetura

### 5.1 Camadas de código

```
src/
  domain/          # tipos, regras puras (árvore de páginas, ids, transform math) — zero React, zero I/O
  application/     # casos de uso, orquestração de autosave, dirty-tracking
  infrastructure/  # comandos Tauri, repositórios SQLite, serialização
  ui/              # componentes React, hooks, stores Zustand
src-tauri/         # Rust: comandos async, SQLite (WAL), fs
```

- Lógica de negócio proibida em componentes React.
- `domain/` e `application/` devem ser testáveis sem DOM.

### 5.2 Pipelines de renderização independentes

```
TipTap/ProseMirror ──► layout DOM ──► viewport ──► paint
tldraw ──► canvas ──► viewport ──► paint
```

- Os dois pipelines são **totalmente desacoplados**: mudança no Markdown jamais re-renderiza o TLDraw; mudança no desenho jamais re-renderiza o TipTap.
- Compartilham exclusivamente: **câmera (transform), dimensões do viewport**. Nunca estado visual, nunca props React entre si.
- Cada camada vive em componente isolado, montado uma vez por página, sem receber props mutáveis do pai.

### 5.3 Contrato da matriz de transformação (sincronização determinística)

- **Fonte única de verdade:** a câmera do TLDraw (`{x, y, z}`).
- Um módulo `domain/transform.ts` define a matriz e as conversões (page-space ↔ screen-space). É o **único** lugar com essa matemática.
- A camada de texto é posicionada aplicando `transform: translate(x·z px, y·z px) scale(z)` no container, via **manipulação direta de DOM em subscription da câmera — fora do ciclo React** (nenhum `setState` em pan/zoom/scroll).
- Transformações sempre **absolutas**, nunca deltas acumulados. Mesmas regras de arredondamento nos dois lados. Zoom/scroll/resize/mudança de fonte/largura atualizam ambas as camadas com os mesmos parâmetros, no mesmo frame.
- Teste obrigatório: um ponto marcado no texto e um shape ancorado nele permanecem alinhados (tolerância < 0,5 px) em qualquer zoom entre 0,1× e 8×.

### 5.4 Modelo de dados e persistência

Esquema mínimo (SQLite, WAL):

```sql
pages(id TEXT PK, parent_id TEXT NULL, title TEXT, position REAL,
      created_at INTEGER, updated_at INTEGER)
page_content(page_id TEXT PK, doc_json TEXT,      -- ProseMirror JSON
             drawing_json TEXT,                    -- TLDraw snapshot
             updated_at INTEGER)
```

Regras de persistência:

- **Autosave:** dirty-flag por camada (texto/desenho, independentes). Debounce 400 ms de inatividade + flush garantido a cada 2 s de edição contínua + flush em blur/troca de página/fechamento.
- Serialização e gravação ocorrem via comando Tauri **assíncrono**; a serialização do snapshot não pode rodar no caminho do input (usar `requestIdleCallback` ou agendamento equivalente).
- O usuário nunca espera pelo disco. Nenhuma API síncrona de fs/SQLite no webview.
- Carregamento lazy: só a página ativa (e opcionalmente a última visitada) em memória.

### 5.5 Uso do React

- Editor e canvas fora do fluxo de dados React: estado quente (conteúdo, câmera, strokes) vive nas engines (ProseMirror, TLDraw), não em Zustand/useState.
- Zustand somente para UI fria (árvore da sidebar, página ativa, tema), com selectors granulares.
- Componentes pequenos, `memo` onde o profiler indicar, estado o mais local possível.

---

## 6. Regras de integração com as bibliotecas

**TipTap:** estender via Extensions API (nodes, marks, input rules, keymaps). Atualizações são incrementais por natureza (transactions do ProseMirror) — jamais reconstruir o documento inteiro, jamais `setContent` em cada mudança, jamais espelhar o doc em estado React.

**TLDraw:** usar o componente e a store oficiais. Ler câmera/eventos via `editor.store` subscriptions. Não interceptar o pipeline de render, não envolver o canvas em estado React, não tocar em internals. Ocultar UI do TLDraw que não pertence ao MVP via API de customização oficial.

Se uma necessidade parecer exigir modificar internals de qualquer uma das duas: pare, registre em `DECISIONS.md` e proponha alternativa por composição.

---

## 7. Anti-padrões proibidos

1. Conteúdo do documento ou câmera em estado global/React.
2. `JSON.stringify`/diff do documento a cada keystroke.
3. Re-render do canvas ou do editor causado por props/context do pai.
4. `useEffect` encadeados para "sincronizar" camadas — a sincronização é a subscription da câmera (§5.3), ponto.
5. I/O síncrono (fs, SQLite, IPC bloqueante) no thread de UI.
6. Re-parse ou re-layout do documento inteiro após edição local.
7. Deltas acumulados de transform (drift garantido).
8. Abstrações especulativas ("pode ser útil depois"), camadas de indireção sem consumidor atual.
9. Editor, canvas, motor de layout ou store caseiros substituindo TipTap/TLDraw/Zustand.
10. Dependência nova sem entrada em `DECISIONS.md`.
11. Flickering, redraw completo, "pulo" de cursor ou de scroll em qualquer operação normal.

---

## 8. Plano de execução por fases (com gates)

Cada fase termina com: código compilando sem warnings, lint limpo, testes verdes, bench rodado, relatório curto (o que foi feito, números, decisões).

| Fase | Entrega | Gate de saída |
|---|---|---|
| **0. Scaffold** | Tauri 2 + Vite + React + TS strict, ESLint/Prettier, CI local (`check` script), estrutura §5.1, `DECISIONS.md`, `ARCHITECTURE.md` inicial | App abre janela vazia < 1,5 s |
| **1. Núcleo + harness** | Esquema SQLite, repositórios Rust, CRUD de páginas, sidebar com árvore e drag & drop, `gen-fixtures` + `bench` | CRUD íntegro com 1.000 páginas; cold start dentro do orçamento |
| **2. Editor** | TipTap integrado, atalhos Markdown, autosave do texto (dirty-flag + debounce + flush) | Digitação ≤ 16 ms p95 em 100k linhas; colar 10k linhas < 500 ms; autosave invisível; cursor nunca pula |
| **3. Desenho** | TLDraw integrado standalone na página, autosave do desenho | Latência de traço = TLDraw puro com 5k shapes; pan/zoom 60 fps |
| **4. Sincronização** | `domain/transform.ts`, câmera como fonte única, texto ancorado no page-space, teste de alinhamento | Alinhamento < 0,5 px em zoom 0,1×–8×; zero re-renders cruzados (verificar com profiler) |
| **5. Escala** | Rodar bench nos cenários máximos; aplicar virtualização/lazy rendering **onde os números exigirem** (viewport rendering, `content-visibility`, lazy mounting) | Todos os orçamentos do §4 verdes simultaneamente |
| **6. Polimento** | Tema claro/escuro, busca por título, tipografia, microanimações discretas, estados vazios | Checklist final (§11) completo |

Proibido antecipar trabalho de fases futuras, exceto decisões de arquitetura que evitem reescrita (documentar quando ocorrer).

---

## 9. Qualidade de código e preparação para revisão (Codex)

O código será revisado por outro agente. Critérios que a revisão vai cobrar — trate como requisitos:

- **TypeScript strict** integral; tipos de domínio explícitos em `domain/`.
- **SOLID quando fizer sentido; composição > herança;** separação rigorosa domínio/aplicação/infra/UI.
- **Testes:** unitários para `domain/` e `application/` (transform math, árvore de páginas, dirty-tracking/autosave scheduler). Teste de alinhamento da §5.3. Sem meta de cobertura teatral — testar o que quebra caro.
- **Commits pequenos e atômicos**, mensagem no formato `fase: o que e por quê` (ex.: `f4: câmera como fonte única do transform`).
- **Comentários explicam "porquê"**, apenas em pontos não óbvios (caminhos críticos de performance, workarounds). Zero código morto, zero `TODO` remanescente, zero `console.log` residual.
- **Entregáveis de documentação:** `README.md` (rodar, buildar, benchar), `ARCHITECTURE.md` (diagramas dos pipelines e do fluxo de persistência, atualizado por fase), `DECISIONS.md`.
- Cada dependência do `package.json`/`Cargo.toml` deve ser rastreável a uma linha deste guia ou a uma entrada em `DECISIONS.md`.

---

## 10. Critério final de aceitação

O MVP está pronto quando **todas** as respostas forem sim, com evidência do bench:

1. A digitação é tão fluida quanto no Obsidian? (≤ 16 ms p95, 100k linhas)
2. O desenho tem latência indistinguível do TLDraw puro? (5k shapes)
3. Scroll/pan/zoom sustentam 60 fps em documentos grandes?
4. Texto e desenho permanecem perfeitamente alinhados em qualquer zoom? (< 0,5 px)
5. O autosave é imperceptível e nenhum dado se perde em troca de página ou fechamento?
6. Cold start < 2 s com 1.000 páginas?
7. Nenhum congelamento, flickering, redraw completo, frame perdido ou pulo de cursor em uso normal?
8. O app transmite sensação de software desktop nativo — não de web app empacotado?
9. O código passaria em revisão rigorosa? (§9 integral)