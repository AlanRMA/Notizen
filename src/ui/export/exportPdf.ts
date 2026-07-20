import type { DrawingPaperOverlay, PaperPageBounds } from '../../application/pageRuntime';
import { isTauriRuntime } from '../../infrastructure/pageRepository';

const EXPORT_CLASS = 'notizen-exporting-pdf';
const PRINT_ONLY_CLASS = 'notizen-print-only';
const PRINT_ROOT_ID = 'notizen-print-root';
const ASSET_WAIT_TIMEOUT_MS = 2_500;
/** WKWebView / print dialog pode demorar; não destruir o conteúdo em 1s. */
const PRINT_CLEANUP_FALLBACK_MS = 120_000;

export type ExportPdfOptions = {
  /** Título da página, usado nos metadados e no nome sugerido pelo diálogo de impressão. */
  title: string;
  /**
   * Escala do conteúdo da folha (0.5–1). Menor = cabe em menos folhas / mais denso.
   * Default 1 (100%).
   */
  scale?: number;
  /**
   * Exporta o desenho recortado à folha (espaço de página compartilhado com o texto).
   * Quando omitido, o PDF sai só com markdown.
   */
  exportDrawingOverlay?: (bounds: PaperPageBounds) => Promise<DrawingPaperOverlay | null>;
  /** Injeções opcionais tornam o helper utilizável e testável fora do window global. */
  document?: Document;
  window?: Window;
};

/**
 * Exporta a **folha** (markdown + desenho) via diálogo nativo de impressão/PDF.
 *
 * No desktop Tauri, `iframe.print()` não funciona no WKWebView — imprimimos a
 * janela principal com um root de print dedicado (só a folha).
 */
export async function exportPageToPdf(options: ExportPdfOptions): Promise<void> {
  const targetWindow = options.window ?? window;
  const targetDocument = options.document ?? targetWindow.document;
  const paper = targetDocument.querySelector<HTMLElement>('.text-paper');

  if (!paper) {
    throw new Error('Nenhuma página aberta está pronta para exportação.');
  }
  if (isPdfExporting(targetDocument)) {
    return;
  }

  const scale = clampScale(options.scale ?? 1);
  const normalizedTitle = normalizePdfTitle(options.title);
  const html = targetDocument.documentElement;
  const previousTitle = targetDocument.title;
  const paperBounds = getPaperPageBounds(paper);
  const prepared = preparePaperForClone(targetDocument, paper, normalizedTitle);

  html.classList.add(EXPORT_CLASS);
  targetDocument.title = normalizedTitle;

  let printRoot: HTMLElement | null = null;
  let restored = false;
  const restore = (): void => {
    if (restored) {
      return;
    }
    restored = true;
    prepared.cleanup();
    printRoot?.remove();
    printRoot = null;
    html.classList.remove(EXPORT_CLASS);
    targetDocument.title = previousTitle;
  };

  const restoreAfterPrint = (): void => {
    targetWindow.removeEventListener('afterprint', restoreAfterPrint);
    restore();
  };
  targetWindow.addEventListener('afterprint', restoreAfterPrint);

  try {
    await waitForPrintableAssets(paper, targetWindow);

    let drawingOverlay: DrawingPaperOverlay | null = null;
    if (options.exportDrawingOverlay) {
      drawingOverlay = await options.exportDrawingOverlay(paperBounds);
    }

    const clone = buildPrintablePaperClone(targetDocument, paper);
    printRoot = mountPrintRoot(targetDocument, {
      scale,
      paperClone: clone,
      paperBounds,
      drawingOverlay,
    });

    await nextPaint(targetWindow);
    await nextPaint(targetWindow);

    await triggerNativePrint(targetWindow);
  } catch (error) {
    restoreAfterPrint();
    throw error;
  } finally {
    // Fallback longo: afterprint falha em alguns WebViews se o user cancelar devagar.
    targetWindow.setTimeout(restoreAfterPrint, PRINT_CLEANUP_FALLBACK_MS);
  }
}

export function isPdfExporting(targetDocument: Document = document): boolean {
  return targetDocument.documentElement.classList.contains(EXPORT_CLASS);
}

export function clampScale(scale: number): number {
  if (!Number.isFinite(scale)) {
    return 1;
  }
  return Math.min(1, Math.max(0.5, scale));
}

/** Normaliza o título sem gerar nomes vazios ou metadados com caracteres de controle. */
export function normalizePdfTitle(title: string, fallback = 'Untitled'): string {
  let withoutControls = '';
  for (const character of title) {
    const codePoint = character.codePointAt(0) ?? 0;
    withoutControls += codePoint <= 31 || codePoint === 127 ? ' ' : character;
  }
  const normalized = withoutControls.replace(/\s+/g, ' ').trim();
  return normalized || fallback;
}

/** Texto estável usado quando um player de áudio não pode existir no papel. */
export function printableAudioLabel(source: string, explicitLabel?: string | null): string {
  const label = explicitLabel?.trim();
  if (label) {
    return label;
  }
  if (!source || source.startsWith('blob:') || source.startsWith('data:')) {
    return 'Attached audio';
  }

  try {
    const url = new URL(source, 'https://notizen.local');
    const fileName = decodeURIComponent(url.pathname.split('/').filter(Boolean).at(-1) ?? '');
    return fileName || url.hostname || 'Attached audio';
  } catch {
    return source;
  }
}

/**
 * Coordenadas da folha no espaço de página (mesmo sistema da câmera tldraw/texto).
 * `.text-paper` fica posicionado dentro de `.text-world`.
 */
export function getPaperPageBounds(paper: HTMLElement): PaperPageBounds {
  const world = paper.closest('.text-world');
  if (world instanceof HTMLElement) {
    const paperRect = paper.getBoundingClientRect();
    const worldRect = world.getBoundingClientRect();
    const scaleX = world.offsetWidth > 0 ? worldRect.width / world.offsetWidth : 1;
    const scaleY = world.offsetHeight > 0 ? worldRect.height / world.offsetHeight : 1;
    const safeScaleX = scaleX > 0 ? scaleX : 1;
    const safeScaleY = scaleY > 0 ? scaleY : 1;
    if (paper.offsetParent === world || paper.parentElement === world) {
      return {
        x: paper.offsetLeft,
        y: paper.offsetTop,
        width: paper.offsetWidth,
        height: paper.offsetHeight,
      };
    }
    return {
      x: (paperRect.left - worldRect.left) / safeScaleX,
      y: (paperRect.top - worldRect.top) / safeScaleY,
      width: paperRect.width / safeScaleX,
      height: paperRect.height / safeScaleY,
    };
  }
  return {
    x: paper.offsetLeft,
    y: paper.offsetTop,
    width: paper.offsetWidth,
    height: paper.offsetHeight,
  };
}

/** Dispara o diálogo nativo de impressão (Tauri + fallback web). */
async function triggerNativePrint(targetWindow: Window): Promise<void> {
  if (isTauriRuntime()) {
    try {
      // Import dinâmico: o bundle web hospedado não depende do core Tauri no arranque.
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('plugin:webview|print');
      return;
    } catch {
      // Fallback: window.print() na janela principal (não em iframe).
    }
  }
  targetWindow.focus();
  targetWindow.print();
}

/** Prepara a folha viva (título estático + áudio) antes do clone. */
function preparePaperForClone(
  targetDocument: Document,
  paper: HTMLElement,
  normalizedTitle: string,
): { cleanup: () => void } {
  const createdNodes: HTMLElement[] = [];

  const identity = createPrintableIdentity(targetDocument, paper, normalizedTitle);
  if (identity) {
    createdNodes.push(identity);
  }

  for (const audio of paper.querySelectorAll<HTMLAudioElement>('audio')) {
    const surrogate = createPrintableAudio(targetDocument, audio);
    audio.insertAdjacentElement('afterend', surrogate);
    createdNodes.push(surrogate);
  }

  return {
    cleanup: () => {
      for (const node of createdNodes) {
        node.remove();
      }
    },
  };
}

function buildPrintablePaperClone(targetDocument: Document, paper: HTMLElement): HTMLElement {
  const clone = paper.cloneNode(true) as HTMLElement;
  clone.classList.add('notizen-print-source');
  clone.removeAttribute('style');

  const stripSelectors = [
    '.format-toolbar',
    '.block-drag-handle',
    '.block-drop-line',
    '.section-drag-handle',
    '.section-height-handle',
    '.section-resize-handle',
    '.notizen-table-chrome',
    '.notizen-image-resize',
    '.paper-end-mark',
    '.page-identity-header',
    'audio',
    'video',
    '.ProseMirror-widget',
    '[data-drag-handle]',
    '.notizen-block-drag-handle',
    '.notizen-math-input',
    '.notizen-audio-actions',
    '.notizen-block-url-input',
    '.notizen-block-action',
  ];
  for (const selector of stripSelectors) {
    clone.querySelectorAll(selector).forEach((node) => node.remove());
  }

  for (const input of clone.querySelectorAll('input, textarea')) {
    if (input instanceof HTMLInputElement || input instanceof HTMLTextAreaElement) {
      const span = targetDocument.createElement('span');
      span.textContent = input.value;
      input.replaceWith(span);
    }
  }

  const liveChecks = paper.querySelectorAll<HTMLInputElement>('input[type="checkbox"]');
  const cloneChecks = clone.querySelectorAll<HTMLInputElement>('input[type="checkbox"]');
  liveChecks.forEach((live, index) => {
    const target = cloneChecks[index];
    if (target) {
      if (live.checked) {
        target.setAttribute('checked', '');
      } else {
        target.removeAttribute('checked');
      }
    }
  });

  return clone;
}

/**
 * Monta o root de impressão no body da janela principal (visível só em @media print).
 * Evita iframe.print(), que o WKWebView do Tauri ignora.
 */
function mountPrintRoot(
  targetDocument: Document,
  options: {
    scale: number;
    paperClone: HTMLElement;
    paperBounds: PaperPageBounds;
    drawingOverlay: DrawingPaperOverlay | null;
  },
): HTMLElement {
  targetDocument.getElementById(PRINT_ROOT_ID)?.remove();

  const { scale, paperClone, paperBounds, drawingOverlay } = options;
  const paperWidthPx = String(Math.max(1, Math.round(paperBounds.width)));
  const paperHeightPx = String(Math.max(1, Math.round(paperBounds.height)));

  const root = targetDocument.createElement('div');
  root.id = PRINT_ROOT_ID;
  root.className = 'notizen-print-root';
  root.setAttribute('aria-hidden', 'true');

  const frame = targetDocument.createElement('div');
  frame.className = 'notizen-print-frame';
  frame.style.setProperty('--notizen-pdf-scale', String(scale));

  const stack = targetDocument.createElement('div');
  stack.className = 'notizen-print-paper-stack';
  stack.style.width = `${paperWidthPx}px`;
  stack.style.minHeight = `${paperHeightPx}px`;

  paperClone.style.width = `${paperWidthPx}px`;
  paperClone.style.minHeight = `${paperHeightPx}px`;
  stack.appendChild(paperClone);

  if (drawingOverlay?.svg) {
    const overlay = targetDocument.createElement('div');
    overlay.className = 'notizen-print-drawing-overlay';
    overlay.setAttribute('aria-hidden', 'true');
    overlay.style.width = `${paperWidthPx}px`;
    overlay.style.height = `${paperHeightPx}px`;
    overlay.innerHTML = drawingOverlay.svg;
    const svg = overlay.querySelector('svg');
    if (svg) {
      svg.setAttribute('width', '100%');
      svg.setAttribute('height', '100%');
      svg.style.width = '100%';
      svg.style.height = '100%';
      svg.style.display = 'block';
    }
    stack.appendChild(overlay);
  }

  frame.appendChild(stack);
  root.appendChild(frame);
  targetDocument.body.appendChild(root);
  return root;
}

function createPrintableIdentity(
  targetDocument: Document,
  paper: HTMLElement,
  fallbackTitle: string,
): HTMLElement | null {
  const identity = paper.querySelector<HTMLElement>('.page-identity-header');
  if (!identity) {
    return null;
  }

  const titleInput = identity.querySelector<HTMLInputElement>('h1 input');
  const iconButton = identity.querySelector<HTMLElement>('.page-icon-button:not(.empty)');
  const snapshot = targetDocument.createElement('header');
  snapshot.className = `${PRINT_ONLY_CLASS} notizen-print-page-identity`;

  const iconText = iconButton?.textContent.trim();
  if (iconText) {
    const icon = targetDocument.createElement('div');
    icon.className = 'notizen-print-page-icon';
    icon.textContent = iconText;
    snapshot.append(icon);
  }

  const heading = targetDocument.createElement('h1');
  heading.textContent = normalizePdfTitle(titleInput?.value ?? fallbackTitle);
  snapshot.append(heading);
  identity.insertAdjacentElement('beforebegin', snapshot);
  return snapshot;
}

function createPrintableAudio(targetDocument: Document, audio: HTMLAudioElement): HTMLElement {
  const source =
    [audio.currentSrc, audio.src, audio.querySelector('source')?.src].find((candidate) =>
      candidate?.trim(),
    ) ?? '';
  const explicitLabel = audio.getAttribute('aria-label') ?? audio.getAttribute('title');
  const card = targetDocument.createElement('figure');
  card.className = `${PRINT_ONLY_CLASS} notizen-print-audio`;

  const type = targetDocument.createElement('strong');
  type.textContent = 'Audio';
  const label = targetDocument.createElement('span');
  label.textContent = printableAudioLabel(source, explicitLabel);
  card.append(type, label);

  if (isPrintableUrl(source)) {
    const link = targetDocument.createElement('a');
    link.href = source;
    link.textContent = source;
    card.append(link);
  } else {
    const note = targetDocument.createElement('small');
    note.textContent = 'Audio file is attached to the original page.';
    card.append(note);
  }
  return card;
}

function isPrintableUrl(source: string): boolean {
  return /^(https?:|file:)/i.test(source);
}

async function waitForPrintableAssets(
  root: ParentNode,
  targetWindow: Window,
): Promise<void> {
  const fontsReady =
    'fonts' in targetWindow.document ? targetWindow.document.fonts.ready : Promise.resolve();
  const imagePromises = [...root.querySelectorAll<HTMLImageElement>('img')]
    .filter((image) => !image.complete)
    .map(
      (image) =>
        new Promise<void>((resolve) => {
          const done = (): void => resolve();
          image.addEventListener('load', done, { once: true });
          image.addEventListener('error', done, { once: true });
        }),
    );

  await Promise.race([
    Promise.all([fontsReady, ...imagePromises]),
    new Promise<void>((resolve) => {
      targetWindow.setTimeout(resolve, ASSET_WAIT_TIMEOUT_MS);
    }),
  ]);
}

function nextPaint(targetWindow: Window): Promise<void> {
  return new Promise((resolve) => {
    targetWindow.requestAnimationFrame(() => {
      targetWindow.requestAnimationFrame(() => resolve());
    });
  });
}
