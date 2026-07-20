import { Extension, type Editor } from '@tiptap/core';
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';
import { CellSelection, moveTableColumn, moveTableRow, TableMap } from '@tiptap/pm/tables';

const tableChromeKey = new PluginKey('notizenTableChrome');
const editorByView = new WeakMap<EditorView, Editor>();

/**
 * Controles de tabela (overlay no `.text-paper`, fora do node view):
 * - + linha / + coluna
 * - − remove linha/coluna sob o cursor (ou seleção)
 * - alças para reordenar linhas e colunas
 * - Backspace/Delete em célula vazia ou seleção de linha/coluna
 *
 * Células aceitam só `paragraph+` (configurado em textExtensions).
 */
export const TableChrome = Extension.create({
  name: 'tableChrome',

  addProseMirrorPlugins() {
    const editor = this.editor;

    return [
      new Plugin({
        key: tableChromeKey,
        view(view) {
          editorByView.set(view, editor);
          return new TableChromeView(view);
        },
        props: {
          handleKeyDown(view, event) {
            if (event.key !== 'Backspace' && event.key !== 'Delete') {
              return false;
            }
            return handleTableDeleteKey(view, event.key === 'Delete' ? 'forward' : 'backward');
          },
        },
      }),
    ];
  },
});

function handleTableDeleteKey(view: EditorView, direction: 'forward' | 'backward'): boolean {
  const editor = editorByView.get(view);
  if (!editor) {
    return false;
  }

  const { state } = view;
  const { selection } = state;

  if (selection instanceof CellSelection) {
    if (selection.isColSelection()) {
      return editor.chain().focus().deleteColumn().run();
    }
    if (selection.isRowSelection()) {
      return editor.chain().focus().deleteRow().run();
    }
    // Seleção parcial: Delete/Backspace limpam conteúdo (comportamento default).
    return false;
  }

  if (!(selection instanceof TextSelection) || !selection.empty) {
    return false;
  }

  const $from = selection.$from;
  const table = findTable($from);
  if (!table) {
    return false;
  }

  const cellDepth = cellDepthAt($from);
  if (cellDepth === null) {
    return false;
  }

  const cell = $from.node(cellDepth);
  const cellStart = $from.start(cellDepth);
  const cellEnd = $from.end(cellDepth);
  const isEmpty = cell.textContent.trim().length === 0 && cell.content.size <= 4;
  const atStart = selection.from <= cellStart + 1;
  const atEnd = selection.from >= cellEnd - 1;

  if (!isEmpty) {
    return false;
  }
  if (direction === 'backward' && !atStart) {
    return false;
  }
  if (direction === 'forward' && !atEnd) {
    return false;
  }

  const rowCount = table.node.childCount;
  const firstRow = table.node.childCount > 0 ? table.node.child(0) : null;
  const colCount = firstRow ? firstRow.childCount : 0;

  if (direction === 'backward') {
    if (rowCount <= 1) {
      return editor.chain().focus().deleteTable().run();
    }
    return editor.chain().focus().deleteRow().run();
  }

  if (colCount <= 1) {
    return editor.chain().focus().deleteTable().run();
  }
  return editor.chain().focus().deleteColumn().run();
}

function findTable($pos: {
  depth: number;
  node: (d: number) => {
    type: { name: string };
    nodeSize: number;
    childCount: number;
    child: (i: number) => { childCount: number };
  };
  before: (d: number) => number;
}) {
  for (let depth = $pos.depth; depth > 0; depth -= 1) {
    const node = $pos.node(depth);
    if (node.type.name === 'table') {
      return { pos: $pos.before(depth), node, depth };
    }
  }
  return null;
}

function cellDepthAt($pos: {
  depth: number;
  node: (d: number) => { type: { name: string } };
}): number | null {
  for (let depth = $pos.depth; depth > 0; depth -= 1) {
    const name = $pos.node(depth).type.name;
    if (name === 'tableCell' || name === 'tableHeader') {
      return depth;
    }
  }
  return null;
}

class TableChromeView {
  private chrome: HTMLDivElement | null = null;
  private frame = 0;
  private readonly onScrollOrResize: () => void;

  constructor(private readonly view: EditorView) {
    this.onScrollOrResize = () => {
      this.scheduleSync();
    };
    window.addEventListener('scroll', this.onScrollOrResize, true);
    window.addEventListener('resize', this.onScrollOrResize);
    this.scheduleSync();
  }

  update(): void {
    this.scheduleSync();
  }

  destroy(): void {
    cancelAnimationFrame(this.frame);
    window.removeEventListener('scroll', this.onScrollOrResize, true);
    window.removeEventListener('resize', this.onScrollOrResize);
    this.destroyChrome();
  }

  private scheduleSync(): void {
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => {
      this.sync();
    });
  }

  private sync(): void {
    const editor = editorByView.get(this.view);
    if (!editor?.isEditable || !editor.isActive('table') || !this.view.dom.isConnected) {
      this.destroyChrome();
      return;
    }

    const tableDom = findSelectedTableDom(this.view);
    const paper = this.view.dom.closest('.text-paper');
    if (!tableDom || !(paper instanceof HTMLElement)) {
      this.destroyChrome();
      return;
    }

    if (!this.chrome) {
      this.chrome = this.createChrome(editor);
      paper.appendChild(this.chrome);
    }

    const paperRect = paper.getBoundingClientRect();
    const tableRect = tableDom.getBoundingClientRect();
    const scale = paper.offsetWidth > 0 ? paperRect.width / paper.offsetWidth : 1;
    const left = (tableRect.left - paperRect.left) / scale;
    const top = (tableRect.top - paperRect.top) / scale;
    const width = tableRect.width / scale;
    const height = tableRect.height / scale;

    this.chrome.style.left = `${String(left)}px`;
    this.chrome.style.top = `${String(top)}px`;
    this.chrome.style.width = `${String(width)}px`;
    this.chrome.style.height = `${String(height)}px`;

    const cellAttrs = editor.getAttributes('tableCell') as { textAlign?: unknown };
    const headerAttrs = editor.getAttributes('tableHeader') as { textAlign?: unknown };
    const rawAlign =
      typeof cellAttrs.textAlign === 'string'
        ? cellAttrs.textAlign
        : typeof headerAttrs.textAlign === 'string'
          ? headerAttrs.textAlign
          : 'left';
    const align = rawAlign === 'center' || rawAlign === 'right' ? rawAlign : 'left';
    this.chrome.querySelectorAll('.notizen-table-align-btn').forEach((btn) => {
      if (btn instanceof HTMLButtonElement) {
        btn.classList.toggle('is-active', btn.dataset.align === align);
      }
    });

    this.layoutAxisHandles(editor, tableDom, scale);
  }

  private createChrome(editor: Editor): HTMLDivElement {
    const root = document.createElement('div');
    root.className = 'notizen-table-chrome';
    root.contentEditable = 'false';

    const colBtn = document.createElement('button');
    colBtn.type = 'button';
    colBtn.className = 'notizen-table-add-col';
    colBtn.setAttribute('aria-label', 'Adicionar coluna');
    colBtn.title = 'Adicionar coluna';
    colBtn.textContent = '+';

    const rowBtn = document.createElement('button');
    rowBtn.type = 'button';
    rowBtn.className = 'notizen-table-add-row';
    rowBtn.setAttribute('aria-label', 'Adicionar linha');
    rowBtn.title = 'Adicionar linha';
    rowBtn.textContent = '+';

    const delColBtn = document.createElement('button');
    delColBtn.type = 'button';
    delColBtn.className = 'notizen-table-del-col';
    delColBtn.setAttribute('aria-label', 'Remover coluna');
    delColBtn.title = 'Remover coluna atual';
    delColBtn.textContent = '−';

    const delRowBtn = document.createElement('button');
    delRowBtn.type = 'button';
    delRowBtn.className = 'notizen-table-del-row';
    delRowBtn.setAttribute('aria-label', 'Remover linha');
    delRowBtn.title = 'Remover linha atual';
    delRowBtn.textContent = '−';

    const tools = document.createElement('div');
    tools.className = 'notizen-table-tools';

    const alignGroup = document.createElement('div');
    alignGroup.className = 'notizen-table-align-group';
    alignGroup.setAttribute('role', 'group');
    alignGroup.setAttribute('aria-label', 'Cell alignment');

    const prevent = (event: Event): void => {
      event.preventDefault();
      event.stopPropagation();
    };

    for (const btn of [colBtn, rowBtn, delColBtn, delRowBtn]) {
      btn.addEventListener('mousedown', prevent);
    }

    colBtn.addEventListener('click', (event) => {
      prevent(event);
      editor.chain().focus().addColumnAfter().run();
    });
    rowBtn.addEventListener('click', (event) => {
      prevent(event);
      editor.chain().focus().addRowAfter().run();
    });
    delColBtn.addEventListener('click', (event) => {
      prevent(event);
      editor.chain().focus().deleteColumn().run();
    });
    delRowBtn.addEventListener('click', (event) => {
      prevent(event);
      editor.chain().focus().deleteRow().run();
    });

    for (const align of ['left', 'center', 'right'] as const) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'notizen-table-align-btn';
      btn.dataset.align = align;
      const label =
        align === 'left' ? 'Align left' : align === 'center' ? 'Align center' : 'Align right';
      btn.setAttribute('aria-label', label);
      btn.title = label;
      btn.innerHTML = alignIconSvg(align);
      btn.addEventListener('mousedown', prevent);
      btn.addEventListener('click', (event) => {
        prevent(event);
        setCellTextAlign(editor, align);
      });
      alignGroup.append(btn);
    }

    tools.append(alignGroup);
    const axis = document.createElement('div');
    axis.className = 'notizen-table-axis';
    root.append(colBtn, rowBtn, delColBtn, delRowBtn, tools, axis);
    return root;
  }

  private layoutAxisHandles(editor: Editor, tableDom: HTMLElement, scale: number): void {
    if (!this.chrome) {
      return;
    }
    const axis = this.chrome.querySelector('.notizen-table-axis');
    if (!(axis instanceof HTMLElement)) {
      return;
    }
    axis.replaceChildren();

    const rows = Array.from(tableDom.querySelectorAll(':scope > tbody > tr, :scope > tr'));
    if (rows.length === 0) {
      return;
    }

    const tableRect = tableDom.getBoundingClientRect();
    const tablePos = resolveTablePos(this.view, tableDom);

    rows.forEach((row, rowIndex) => {
      if (!(row instanceof HTMLElement)) {
        return;
      }
      const rowRect = row.getBoundingClientRect();
      const handle = document.createElement('button');
      handle.type = 'button';
      handle.className = 'notizen-table-row-handle';
      handle.setAttribute('aria-label', `Mover linha ${String(rowIndex + 1)}`);
      handle.title = 'Arrastar para reordenar linha';
      handle.textContent = '⠿';
      handle.style.top = `${String((rowRect.top - tableRect.top) / scale + rowRect.height / scale / 2 - 11)}px`;
      handle.addEventListener('mousedown', (event) => {
        event.preventDefault();
      });
      handle.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        event.stopPropagation();
        beginRowDrag(editor, this.view, tableDom, tablePos, rowIndex, event);
      });
      axis.appendChild(handle);
    });

    const firstRow = rows[0];
    if (firstRow instanceof HTMLElement) {
      const cells = Array.from(firstRow.children);
      cells.forEach((cell, colIndex) => {
        if (!(cell instanceof HTMLElement)) {
          return;
        }
        const cellRect = cell.getBoundingClientRect();
        const handle = document.createElement('button');
        handle.type = 'button';
        handle.className = 'notizen-table-col-handle';
        handle.setAttribute('aria-label', `Mover coluna ${String(colIndex + 1)}`);
        handle.title = 'Arrastar para reordenar coluna';
        handle.textContent = '⠿';
        handle.style.left = `${String((cellRect.left - tableRect.left) / scale + cellRect.width / scale / 2 - 11)}px`;
        handle.addEventListener('mousedown', (event) => {
          event.preventDefault();
        });
        handle.addEventListener('pointerdown', (event) => {
          event.preventDefault();
          event.stopPropagation();
          beginColDrag(editor, this.view, tableDom, tablePos, colIndex, event);
        });
        axis.appendChild(handle);
      });
    }
  }

  private destroyChrome(): void {
    this.chrome?.remove();
    this.chrome = null;
  }
}

function resolveTablePos(view: EditorView, tableDom: HTMLElement): number | null {
  try {
    // tableWrapper ou table
    const wrapper = tableDom.closest('.tableWrapper');
    const host = wrapper instanceof HTMLElement ? wrapper : tableDom;
    const pos = view.posAtDOM(host, 0);
    const $pos = view.state.doc.resolve(pos);
    const table = findTable($pos);
    return table?.pos ?? null;
  } catch {
    const found = findSelectedTableDom(view);
    if (!found) {
      return null;
    }
    try {
      const $pos = view.state.doc.resolve(view.state.selection.from);
      return findTable($pos)?.pos ?? null;
    } catch {
      return null;
    }
  }
}

function beginRowDrag(
  editor: Editor,
  view: EditorView,
  tableDom: HTMLElement,
  tablePos: number | null,
  fromIndex: number,
  event: PointerEvent,
): void {
  let targetIndex = fromIndex;
  const rows = () =>
    Array.from(tableDom.querySelectorAll(':scope > tbody > tr, :scope > tr')).filter(
      (node): node is HTMLElement => node instanceof HTMLElement,
    );

  // Feedback visual + seleção da linha de origem.
  rows().forEach((row, i) => {
    row.classList.toggle('is-table-drag-source', i === fromIndex);
  });
  focusTableCell(editor, tablePos, fromIndex, 0);

  const ghost = document.createElement('div');
  ghost.className = 'notizen-table-drag-ghost';
  ghost.textContent = `Linha ${String(fromIndex + 1)}`;
  ghost.style.left = `${String(event.clientX + 12)}px`;
  ghost.style.top = `${String(event.clientY + 12)}px`;
  document.body.appendChild(ghost);

  const move = (pointerEvent: PointerEvent): void => {
    ghost.style.left = `${String(pointerEvent.clientX + 12)}px`;
    ghost.style.top = `${String(pointerEvent.clientY + 12)}px`;
    const list = rows();
    targetIndex = fromIndex;
    for (let i = 0; i < list.length; i += 1) {
      const rowEl = list[i];
      if (!rowEl) {
        continue;
      }
      const rect = rowEl.getBoundingClientRect();
      if (pointerEvent.clientY >= rect.top && pointerEvent.clientY <= rect.bottom) {
        targetIndex = i;
        break;
      }
    }
    list.forEach((row, i) => {
      row.classList.toggle('is-table-drop-target', i === targetIndex && i !== fromIndex);
    });
  };

  const finish = (): void => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', finish);
    window.removeEventListener('pointercancel', finish);
    ghost.remove();
    rows().forEach((row) => {
      row.classList.remove('is-table-drag-source', 'is-table-drop-target');
    });
    if (targetIndex !== fromIndex) {
      const options =
        tablePos !== null
          ? { from: fromIndex, to: targetIndex, select: true as const, pos: tablePos + 1 }
          : { from: fromIndex, to: targetIndex, select: true as const };
      const ok = moveTableRow(options)(editor.state, editor.view.dispatch);
      if (!ok) {
        moveTableRow({ from: fromIndex, to: targetIndex, select: true })(
          editor.state,
          editor.view.dispatch,
        );
      }
      // Nenhuma linha é "header especial" — normaliza th → td após mover.
      normalizeTableCellTypes(editor, tablePos);
    }
  };

  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', finish, { once: true });
  window.addEventListener('pointercancel', finish, { once: true });
}

/** Ícones de alinhamento (linhas de texto L / C / R). */
function alignIconSvg(align: 'left' | 'center' | 'right'): string {
  if (align === 'center') {
    return `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M3 4h10M5 8h6M3 12h10"/></svg>`;
  }
  if (align === 'right') {
    return `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M5 4h8M7 8h6M5 12h8"/></svg>`;
  }
  return `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M3 4h8M3 8h6M3 12h8"/></svg>`;
}

/** Aplica alinhamento de texto à célula (ou seleção de células) atual. */
function setCellTextAlign(editor: Editor, align: 'left' | 'center' | 'right'): void {
  const { state } = editor;
  const { selection } = state;
  if (selection instanceof CellSelection) {
    let tr = state.tr;
    selection.forEachCell((node, pos) => {
      if (node.type.name === 'tableCell' || node.type.name === 'tableHeader') {
        tr = tr.setNodeMarkup(pos, undefined, { ...node.attrs, textAlign: align });
      }
    });
    editor.view.dispatch(tr);
    return;
  }
  if (editor.isActive('tableCell')) {
    editor.chain().focus().updateAttributes('tableCell', { textAlign: align }).run();
    return;
  }
  if (editor.isActive('tableHeader')) {
    editor.chain().focus().updateAttributes('tableHeader', { textAlign: align }).run();
  }
}

/**
 * Converte todas as células `tableHeader` em `tableCell` para que nenhuma linha
 * fique "presa" como header e todas possam ser reordenadas igualmente.
 */
function normalizeTableCellTypes(editor: Editor, tablePos: number | null): void {
  if (tablePos === null) {
    return;
  }
  const { state } = editor;
  const table = state.doc.nodeAt(tablePos);
  if (table?.type.name !== 'table') {
    return;
  }
  const cellType = state.schema.nodes.tableCell;
  const headerType = state.schema.nodes.tableHeader;
  if (!cellType || !headerType) {
    return;
  }

  const headerPositions: number[] = [];
  table.descendants((node, pos) => {
    if (node.type === headerType) {
      headerPositions.push(tablePos + 1 + pos);
    }
    return true;
  });
  if (headerPositions.length === 0) {
    return;
  }
  let tr = state.tr;
  // Do fim para o início para não invalidar offsets.
  for (let i = headerPositions.length - 1; i >= 0; i -= 1) {
    const absolute = headerPositions[i];
    if (absolute === undefined) {
      continue;
    }
    const current = tr.doc.nodeAt(absolute);
    if (current?.type === headerType) {
      tr = tr.setNodeMarkup(absolute, cellType, current.attrs, current.marks);
    }
  }
  editor.view.dispatch(tr);
}

function beginColDrag(
  editor: Editor,
  view: EditorView,
  tableDom: HTMLElement,
  tablePos: number | null,
  fromIndex: number,
  event: PointerEvent,
): void {
  let targetIndex = fromIndex;
  const firstRow = () => tableDom.querySelector(':scope > tbody > tr, :scope > tr');

  focusTableCell(editor, tablePos, 0, fromIndex);

  const ghost = document.createElement('div');
  ghost.className = 'notizen-table-drag-ghost';
  ghost.textContent = `Coluna ${String(fromIndex + 1)}`;
  ghost.style.left = `${String(event.clientX + 12)}px`;
  ghost.style.top = `${String(event.clientY + 12)}px`;
  document.body.appendChild(ghost);

  // Marca células da coluna de origem.
  tableDom.querySelectorAll('tr').forEach((row) => {
    const cell = row.children[fromIndex];
    if (cell instanceof HTMLElement) {
      cell.classList.add('is-table-drag-source');
    }
  });

  const move = (pointerEvent: PointerEvent): void => {
    ghost.style.left = `${String(pointerEvent.clientX + 12)}px`;
    ghost.style.top = `${String(pointerEvent.clientY + 12)}px`;
    const row = firstRow();
    if (!row) {
      return;
    }
    const cells = Array.from(row.children);
    targetIndex = fromIndex;
    for (let i = 0; i < cells.length; i += 1) {
      const cell = cells[i];
      if (!(cell instanceof HTMLElement)) {
        continue;
      }
      const rect = cell.getBoundingClientRect();
      if (pointerEvent.clientX >= rect.left && pointerEvent.clientX <= rect.right) {
        targetIndex = i;
        break;
      }
    }
    tableDom.querySelectorAll('tr').forEach((tr) => {
      Array.from(tr.children).forEach((cell, i) => {
        if (cell instanceof HTMLElement) {
          cell.classList.toggle('is-table-drop-target', i === targetIndex && i !== fromIndex);
        }
      });
    });
  };

  const finish = (): void => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', finish);
    window.removeEventListener('pointercancel', finish);
    ghost.remove();
    tableDom.querySelectorAll('.is-table-drag-source, .is-table-drop-target').forEach((el) => {
      el.classList.remove('is-table-drag-source', 'is-table-drop-target');
    });
    if (targetIndex !== fromIndex) {
      const options =
        tablePos !== null
          ? { from: fromIndex, to: targetIndex, select: true as const, pos: tablePos + 1 }
          : { from: fromIndex, to: targetIndex, select: true as const };
      const ok = moveTableColumn(options)(editor.state, editor.view.dispatch);
      if (!ok) {
        moveTableColumn({ from: fromIndex, to: targetIndex, select: true })(
          editor.state,
          editor.view.dispatch,
        );
      }
    }
  };

  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', finish, { once: true });
  window.addEventListener('pointercancel', finish, { once: true });
}

function focusTableCell(
  editor: Editor,
  tablePos: number | null,
  rowIndex: number,
  colIndex: number,
): void {
  if (tablePos === null) {
    return;
  }
  try {
    const table = editor.state.doc.nodeAt(tablePos);
    if (table?.type.name !== 'table') {
      return;
    }
    const map = TableMap.get(table);
    const offset = map.map[rowIndex * map.width + colIndex];
    if (offset === undefined) {
      return;
    }
    const cellPos = tablePos + 1 + offset;
    const $cell = editor.state.doc.resolve(cellPos);
    const selection = CellSelection.create(editor.state.doc, $cell.pos);
    editor.view.dispatch(editor.state.tr.setSelection(selection));
  } catch {
    /* ignore */
  }
}

function findSelectedTableDom(view: EditorView): HTMLElement | null {
  const { selection } = view.state;
  let pos = selection.from;
  if (selection instanceof CellSelection) {
    pos = selection.$anchorCell.pos;
  }
  try {
    const $pos = view.state.doc.resolve(pos);
    const table = findTable($pos);
    if (!table) {
      return null;
    }
    const dom = view.nodeDOM(table.pos);
    if (dom instanceof HTMLTableElement) {
      return dom;
    }
    if (dom instanceof HTMLElement) {
      return dom.querySelector('table');
    }
  } catch {
    return null;
  }
  return null;
}
