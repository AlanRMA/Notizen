import type { PageRepository } from './pageRepository';
import type { PageSummary } from '../domain/page';
import type { Locale } from '../i18n';

type WelcomeTutorial = {
  title: string;
  icon: string;
  docJson: string;
};

function text(value: string, marks?: readonly { type: string }[]): Record<string, unknown> {
  return marks ? { type: 'text', text: value, marks } : { type: 'text', text: value };
}

function paragraph(...parts: Record<string, unknown>[]): Record<string, unknown> {
  return { type: 'paragraph', content: parts };
}

function heading(level: 1 | 2 | 3, value: string): Record<string, unknown> {
  return {
    type: 'heading',
    attrs: { level },
    content: [text(value)],
  };
}

function bulletList(items: readonly string[]): Record<string, unknown> {
  return {
    type: 'bulletList',
    content: items.map((item) => ({
      type: 'listItem',
      content: [paragraph(text(item))],
    })),
  };
}

function blockquote(value: string): Record<string, unknown> {
  return {
    type: 'blockquote',
    content: [paragraph(text(value))],
  };
}

function doc(nodes: readonly Record<string, unknown>[]): string {
  return JSON.stringify({ type: 'doc', content: nodes });
}

const TUTORIALS: Record<Locale, WelcomeTutorial> = {
  en: {
    title: 'Welcome to Notizen',
    icon: '👋',
    docJson: doc([
      heading(1, 'Think in words. Explore with strokes.'),
      paragraph(
        text(
          'Notizen keeps structured notes and freehand drawing in the same space. Write first, then switch to Draw when an idea needs another language.',
        ),
      ),
      heading(2, 'Quick start'),
      bulletList([
        'Type / to insert blocks (headings, lists, tables, images…)',
        'Switch Write ↔ Draw in the toolbar',
        'Open Settings (gear) for theme, language, and backup',
        'Export the page as PDF when you want a shareable copy',
      ]),
      heading(2, 'Handy shortcuts'),
      bulletList([
        '# then Space for a heading',
        '- then Space for a bullet list',
        '[] then Space for a checklist',
        'Cmd/Ctrl + K to search pages',
      ]),
      blockquote('The best tool disappears while you use it.'),
      paragraph(text('This is your first page — rename it, edit it, or create a new one anytime.')),
    ]),
  },
  'pt-BR': {
    title: 'Bem-vindo ao Notizen',
    icon: '👋',
    docJson: doc([
      heading(1, 'Pense com palavras. Explore com traços.'),
      paragraph(
        text(
          'O Notizen mantém texto estruturado e desenho livre no mesmo espaço. Escreva primeiro e alterne para Desenhar quando a ideia pedir outra linguagem.',
        ),
      ),
      heading(2, 'Comece por aqui'),
      bulletList([
        'Digite / para inserir blocos (títulos, listas, tabelas, imagens…)',
        'Alterne Escrever ↔ Desenhar na barra de ferramentas',
        'Abra Configurações (engrenagem) para tema, idioma e backup',
        'Exporte a página em PDF quando quiser compartilhar',
      ]),
      heading(2, 'Atalhos úteis'),
      bulletList([
        '# e Espaço para um título',
        '- e Espaço para lista com marcadores',
        '[] e Espaço para checklist',
        'Cmd/Ctrl + K para buscar páginas',
      ]),
      blockquote('A melhor ferramenta desaparece durante o uso.'),
      paragraph(text('Esta é a sua primeira página — renomeie, edite ou crie outra quando quiser.')),
    ]),
  },
  es: {
    title: 'Bienvenido a Notizen',
    icon: '👋',
    docJson: doc([
      heading(1, 'Piensa con palabras. Explora con trazos.'),
      paragraph(
        text(
          'Notizen reúne notas estructuradas y dibujo libre en el mismo espacio. Escribe primero y cambia a Dibujar cuando la idea pida otro lenguaje.',
        ),
      ),
      heading(2, 'Inicio rápido'),
      bulletList([
        'Escribe / para insertar bloques (títulos, listas, tablas, imágenes…)',
        'Cambia Escribir ↔ Dibujar en la barra de herramientas',
        'Abre Ajustes (engranaje) para tema, idioma y copia de seguridad',
        'Exporta la página a PDF cuando quieras compartirla',
      ]),
      heading(2, 'Atajos útiles'),
      bulletList([
        '# y Espacio para un título',
        '- y Espacio para una lista',
        '[] y Espacio para una checklist',
        'Cmd/Ctrl + K para buscar páginas',
      ]),
      blockquote('La mejor herramienta desaparece mientras la usas.'),
      paragraph(text('Esta es tu primera página: renómbrala, edítala o crea otra cuando quieras.')),
    ]),
  },
  de: {
    title: 'Willkommen bei Notizen',
    icon: '👋',
    docJson: doc([
      heading(1, 'In Worten denken. Mit Strichen erkunden.'),
      paragraph(
        text(
          'Notizen vereint strukturierte Notizen und freies Zeichnen am selben Ort. Schreibe zuerst und wechsle zu Zeichnen, wenn die Idee eine andere Sprache braucht.',
        ),
      ),
      heading(2, 'Schnellstart'),
      bulletList([
        'Tippe / um Blöcke einzufügen (Überschriften, Listen, Tabellen, Bilder…)',
        'Wechsle Schreiben ↔ Zeichnen in der Symbolleiste',
        'Einstellungen (Zahnrad) für Design, Sprache und Backup',
        'Exportiere die Seite als PDF zum Teilen',
      ]),
      heading(2, 'Nützliche Kürzel'),
      bulletList([
        '# und Leertaste für eine Überschrift',
        '- und Leertaste für eine Liste',
        '[] und Leertaste für eine Checkliste',
        'Cmd/Ctrl + K zum Suchen von Seiten',
      ]),
      blockquote('Das beste Werkzeug verschwindet, während du es benutzt.'),
      paragraph(text('Das ist deine erste Seite — benenne sie um, bearbeite sie oder lege eine neue an.')),
    ]),
  },
  fr: {
    title: 'Bienvenue sur Notizen',
    icon: '👋',
    docJson: doc([
      heading(1, 'Pensez en mots. Explorez avec des traits.'),
      paragraph(
        text(
          'Notizen réunit notes structurées et dessin libre au même endroit. Écrivez d’abord, puis passez en Dessin quand l’idée demande un autre langage.',
        ),
      ),
      heading(2, 'Démarrage rapide'),
      bulletList([
        'Tapez / pour insérer des blocs (titres, listes, tableaux, images…)',
        'Basculez Écrire ↔ Dessiner dans la barre d’outils',
        'Ouvrez Réglages (engrenage) pour le thème, la langue et la sauvegarde',
        'Exportez la page en PDF pour la partager',
      ]),
      heading(2, 'Raccourcis utiles'),
      bulletList([
        '# puis Espace pour un titre',
        '- puis Espace pour une liste',
        '[] puis Espace pour une checklist',
        'Cmd/Ctrl + K pour chercher des pages',
      ]),
      blockquote('Le meilleur outil disparaît pendant que vous l’utilisez.'),
      paragraph(text('Ceci est votre première page — renommez-la, modifiez-la ou créez-en une autre.')),
    ]),
  },
  zh: {
    title: '欢迎使用 Notizen',
    icon: '👋',
    docJson: doc([
      heading(1, '用文字思考，用笔触探索。'),
      paragraph(
        text('Notizen 把结构化笔记和自由手绘放在同一空间。先写字，需要时再切换到绘图。'),
      ),
      heading(2, '快速开始'),
      bulletList([
        '输入 / 插入块（标题、列表、表格、图片…）',
        '在工具栏切换 书写 ↔ 绘图',
        '打开设置（齿轮）可改主题、语言和备份',
        '需要分享时将页面导出为 PDF',
      ]),
      heading(2, '实用快捷方式'),
      bulletList([
        '# 加空格：标题',
        '- 加空格：列表',
        '[] 加空格：待办',
        'Cmd/Ctrl + K：搜索页面',
      ]),
      blockquote('最好的工具在使用时会消失。'),
      paragraph(text('这是你的第一页——随时可重命名、编辑或新建。')),
    ]),
  },
  ja: {
    title: 'Notizen へようこそ',
    icon: '👋',
    docJson: doc([
      heading(1, '言葉で考え、線で探る。'),
      paragraph(
        text(
          'Notizen は構造化されたメモとフリーハンドの描画を同じ場所に置きます。まず書き、必要なら描画に切り替えます。',
        ),
      ),
      heading(2, 'クイックスタート'),
      bulletList([
        '/ でブロックを挿入（見出し、リスト、表、画像…）',
        'ツールバーで 書く ↔ 描く を切り替え',
        '設定（歯車）でテーマ・言語・バックアップ',
        '共有したいときは PDF に書き出し',
      ]),
      heading(2, '便利なショートカット'),
      bulletList([
        '# とスペースで見出し',
        '- とスペースでリスト',
        '[] とスペースでチェックリスト',
        'Cmd/Ctrl + K でページ検索',
      ]),
      blockquote('最高の道具は使っているあいだ消える。'),
      paragraph(text('これが最初のページです。いつでも名前変更・編集・新規作成できます。')),
    ]),
  },
};

export function getWelcomeTutorial(locale: Locale): WelcomeTutorial {
  return TUTORIALS[locale];
}

/** Apaga todas as páginas e cria só a página de tutorial do idioma. */
export async function resetWorkspaceToWelcome(
  repository: PageRepository,
  locale: Locale,
): Promise<PageSummary> {
  const existing = await repository.listPages();
  const roots = existing.filter((page) => page.parentId === null);
  for (const root of roots) {
    await repository.deletePage(root.id);
  }

  const tutorial = getWelcomeTutorial(locale);
  const created = await repository.createPage({
    parentId: null,
    title: tutorial.title,
  });

  // Ícone é best-effort (emoji inválido não pode bloquear o onboarding).
  let page = created;
  try {
    page = await repository.updatePageIcon(created.id, tutorial.icon);
  } catch {
    /* keep page without icon */
  }

  // drawingJson deve ser objeto JSON (`{}`) — string vazia falha no backend Tauri.
  await repository.saveContent({
    pageId: page.id,
    docJson: tutorial.docJson,
    drawingJson: '{}',
    updatedAt: Date.now(),
  });
  return page;
}

/** Se o workspace estiver vazio, cria a página de boas-vindas do idioma. */
export async function ensureWelcomePage(
  repository: PageRepository,
  locale: Locale,
): Promise<PageSummary[]> {
  const pages = await repository.listPages();
  if (pages.length > 0) {
    return pages;
  }
  const welcome = await resetWorkspaceToWelcome(repository, locale);
  return [welcome];
}
