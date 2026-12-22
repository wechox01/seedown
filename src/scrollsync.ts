// Scroll sync between the editor and the preview: switching modes keeps
// the same part of the document in view. The renderer stamps every
// top-level preview block with its first source line (data-src-line),
// which both directions map through. Within a block the position is
// spread evenly over its source lines, close enough to feel aligned.

import { getEditorView } from "./editor";
import { activeTab } from "./state";

/** The preview blocks carry their first source line in this attribute. */
const SRC_LINE = "data-src-line";

/** blockMarks returns the preview's line-anchoring blocks in order. */
function blockMarks(pane: HTMLElement): HTMLElement[] {
  return Array.from(pane.querySelectorAll<HTMLElement>(`[${SRC_LINE}]`));
}

/** markBeforeLine finds the last mark whose source line is at or
 * before line. */
function markBeforeLine(marks: HTMLElement[], line: number): number {
  let lo = 0;
  let hi = marks.length - 1;
  let best = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (Number(marks[mid]!.dataset.srcLine) <= line) {
      best = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return best;
}

/** blockSpan returns how many source lines mark and its neighbours up
 * to the next mark span. */
function blockSpan(marks: HTMLElement[], index: number): number {
  const start = Number(marks[index]!.dataset.srcLine);
  if (index + 1 >= marks.length) return 1;
  return Math.max(1, Number(marks[index + 1]!.dataset.srcLine) - start);
}

/** perSourceLine returns the pixels one source line takes in mark. */
function perSourceLine(marks: HTMLElement[], index: number): number {
  return marks[index]!.offsetHeight / blockSpan(marks, index);
}

/**
 * scrollPreviewToEditor brings the preview to the position the editor
 * shows, its stored scroll position of the active tab.
 */
export function scrollPreviewToEditor(pane: HTMLElement): void {
  const view = getEditorView();
  const tab = activeTab();
  if (!view || !tab) return;
  const doc = view.state.doc;
  const top = Math.max(0, tab.scrollTop - view.documentPadding.top);
  const block = view.lineBlockAtHeight(top);
  const line = doc.lineAt(block.from).number;
  const marks = blockMarks(pane);
  if (!marks.length) {
    pane.scrollTop = 0;
    return;
  }
  if (line === doc.lines && tab.scrollTop > 0) {
    // The editor shows the end of the document, so does the preview.
    pane.scrollTop = pane.scrollHeight;
    return;
  }
  const index = markBeforeLine(marks, line);
  if (index < 0) {
    pane.scrollTop = 0;
    return;
  }
  const mark = marks[index]!;
  const fraction =
    block.height > 0
      ? Math.min(1, Math.max(0, (top - block.top) / block.height))
      : 0;
  pane.scrollTop = Math.max(
    0,
    mark.offsetTop + fraction * perSourceLine(marks, index),
  );
}

/**
 * previewTargetLine returns the editor line to show when leaving the
 * preview: the source line at the pane's top edge, or the document's
 * last line when the preview is scrolled to its end.
 */
export function previewTargetLine(pane: HTMLElement): number {
  const view = getEditorView();
  if (!view) return 0;
  const marks = blockMarks(pane);
  if (!marks.length) return 0;
  const max = pane.scrollHeight - pane.clientHeight;
  if (max > 0 && pane.scrollTop >= max - 4) {
    return view.state.doc.lines;
  }
  const y = pane.scrollTop + 1;
  let lo = 0;
  let hi = marks.length - 1;
  let index = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (marks[mid]!.offsetTop <= y) {
      index = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  if (index < 0) return 1;
  const mark = marks[index]!;
  const start = Number(mark.dataset.srcLine);
  // A position in the margin below the block counts as its last source
  // line, not the next block's first.
  const perLine = perSourceLine(marks, index);
  const span = blockSpan(marks, index);
  const into =
    perLine > 0
      ? Math.min(
          Math.max(0, Math.floor((y - mark.offsetTop) / perLine)),
          span - 1,
        )
      : 0;
  return Math.max(1, Math.min(start + into, view.state.doc.lines));
}
