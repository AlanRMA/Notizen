# Fase 6 — Polimento

## Entrega

Temas claro/escuro/sistema, quatro texturas, busca por título, estados vazio/loading/erro,
atalhos, hierarquia visual, confirmação de exclusão, título/ícone de página e controles de
câmera. O editor inclui links Markdown, linguagens de código, seções e reordenação de blocos.

## Gate

- Validação visual em temas claro e escuro.
- Criação, renomeação, edição, autosave, troca de página, desenho e restauração exercitados.
- Console do browser sem warnings ou erros.
- Navegação e controles principais expõem nomes acessíveis.
- Viewports 390×844, 768×1024 e 1440×900 validados sem overflow da janela.
- Desenho confirmado acima do texto (`z-index: 2 > 1`) e sem captura de ponteiro ao escrever.

## Decisão

O modo Escrever/Desenhar alterna somente eventos de ponteiro; ambas as engines permanecem
montadas, preservando câmera, seleção e fluidez.

O telefone usa câmera inicial de enquadramento, não reflow do papel, para preservar as mesmas
coordenadas do desenho. Esse shell é laboratório; produção mobile depende dos gates de
`MOBILE_STRATEGY.md`.
