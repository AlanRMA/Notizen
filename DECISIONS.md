# Registro de decisões

## D-001 — Dependências estritamente ligadas ao contrato

Usar apenas Tauri, React/Vite, TipTap 2, tldraw 3, Zustand e ferramentas de qualidade. Ícones e
drag-and-drop são implementados com SVG/HTML nativos para evitar dependências sem impacto na
fluidez.

## D-002 — Fallback do repositório no navegador

O produto persiste em SQLite via Tauri; uma implementação `localStorage` existe somente para
preview e testes visuais no navegador. Isso mantém o ciclo de UI rápido sem alterar o caminho de
produção.

## D-003 — Alternância Escrever/Desenhar

As camadas permanecem montadas e sobrepostas, mas apenas a ferramenta ativa recebe eventos de
ponteiro. A escolha elimina disputa de gestos entre ProseMirror e tldraw sem desmontar engines ou
perder câmera.

## D-004 — Snapshots fora do caminho do input

Updates apenas marcam dirty e guardam um produtor de snapshot; serialização ocorre em idle
callback, no debounce ou no flush obrigatório. O trade-off é uma pequena complexidade no
orquestrador em troca de nenhuma serialização por tecla/traço.

## D-005 — Engines carregadas sob demanda

TipTap e tldraw são chunks independentes, carregados somente depois do conteúdo da página ativa.
Isso retira aproximadamente 1,7 MB do bundle inicial e favorece o cold start; a primeira página
mostra o mesmo skeleton enquanto os chunks são resolvidos.

## D-006 — Dependências auxiliares rastreáveis

`uuid`, `serde` e `serde_json` sustentam IDs, IPC tipado e validação do JSON no backend; as
extensions Placeholder/TaskList/TaskItem são composição oficial do TipTap. ESLint, Prettier,
Vitest e tipos existem somente para cumprir os gates de revisão, testes e build.

## D-007 — Checkpoint somente no fechamento

Troca de página força o snapshot e a transação SQLite, mas não executa `wal_checkpoint(FULL)`.
O checkpoint fica no fechamento explícito, evitando inserir uma operação global no orçamento de
100 ms da navegação.

## D-008 — Links e código por extensões oficiais

`@tiptap/extension-link`, `@tiptap/extension-code-block-lowlight`, `lowlight` e `highlight.js`
foram adicionados em versões exatas. Só 11 linguagens são registradas para manter o chunk do
editor previsível; texto puro é o padrão e evita detecção automática em documentos grandes.

## D-009 — Blocos e seções sem colaboração transitiva

Seções são nodes TipTap com NodeViews oficiais; o arraste de blocos usa transações ProseMirror
localizadas. O pacote DragHandle foi descartado porque trazia Collaboration/Yjs, explicitamente
fora do escopo, e substituiria uma operação local por dependências sem consumidor.

## D-010 — Identidade de página como metadado

Título e ícone pertencem à tabela `pages`, não ao JSON do editor. Uma migração SQLite v1→v2
adiciona `icon` nullable, preservando páginas existentes e mantendo a sidebar leve.

## D-011 — Tema local; fundo sempre liso

Claro/escuro/sistema permanece como preferência local. Texturas de canvas (grade/pontos/papel)
foram removidas: o fundo fica sempre liso para reduzir ruído visual e opções mortas na sidebar.

## D-012 — Mobile de produção via Tauri Mobile

O shell web responsivo serve como laboratório de layout; PWA não é fonte durável porque criaria
uma persistência IndexedDB diferente do SQLite. A direção de produção é Tauri Mobile, começando
por tablet, com gates de lifecycle, gesto, stylus e hard kill em aparelho real.

## D-013 — Blocos estilo Notion por composição TipTap

Tabela, imagem, toggle, link interno, áudio e KaTeX entram como extensions oficiais ou NodeViews
React. Não há fork de ProseMirror; o menu “+” só dispara commands. KaTeX e as extensions de
tabela/imagem são dependências explícitas do produto de escrita pós-MVP.

## D-014 — Colunas substituem seções rígidas

`sectionGroup` com 2–4 colunas redimensionáveis e altura mínima ajustável substitui divisores de
seção estáticos. O grupo é um bloco arrastável de nível superior; larguras e minHeight persistem
em attrs do node.

## D-015 — Export PDF via diálogo nativo de impressão

`exportPageToPdf` reutiliza o DOM da página ativa e `window.print()` (Salvar como PDF). Evita
dependências de render HTML→PDF no webview e preserva tipografia, tabelas, KaTeX e links.

## D-016 — Página contínua por ResizeObserver

A altura mínima do papel acompanha `scrollHeight` do ProseMirror + respiro inferior. Não há
paginação forçada; o espaço cresce com o uso, como no Notion, sem re-render React da câmera.
