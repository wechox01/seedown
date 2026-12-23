// The outline sidebar: headings parsed by the Go side from the active
// tab's Markdown, shown as an indented list. An entry scrolls the editor
// or the preview to its heading and the entry covering the current view
// is highlighted.

import type { Text } from "@codemirror/state";
import { activeTab, mode, onChange } from "./state";
import { cursorLine, onEditorActivity, scrollToLine } from "./editor";
import { onPreviewRendered } from "./ui";
import { analyzeDocument } from "./analysis";
import type { Heading } from "./mygo";

let sidebar: HTMLElement;
let list: HTMLElement;
let previewPane: HTMLElement;
let shownTabId = 0;
let shownMode = mode;
let shownDoc: Text | undefined;
let rerender = 0;
let renderSeq = 0;
let scrollFrame = 0;
let activeEntry: HTMLElement | undefined;
let itemEls: HTMLElement[] = [];
let itemLines: number[] = [];
let previewMarks: HTMLElement[] = [];
let previewMarksDirty = true;
let previewRenderedId = 0;
let visible = false;

/** initTOC wires the sidebar to the app state and the panes. */
export function initTOC(): void {
  sidebar = document.getElementById("toc")!;
  list = document.getElementById("toc-list")!;
  previewPane = document.getElementById("preview")!;
  document.getElementById("toc-toggle")?.addEventListener("click", toggleTOC);
  onChange(() => scheduleSync());
  onEditorActivity(() => {
    if (!visible || mode !== "edit") return;
    highlight(cursorLine());
  });
  previewPane.addEventListener("scroll", () => {
    if (!visible || mode !== "preview" || scrollFrame) return;
    scrollFrame = requestAnimationFrame(() => {
      scrollFrame = 0;
      if (visible && mode === "preview") highlight(previewLine());
    });
  });
  onPreviewRendered((tabId) => {
    previewRenderedId = tabId;
    previewMarksDirty = true;
    if (visible && mode === "preview") highlight(previewLine());
  });
  applyVisibility(visible);
  scheduleSync(true);
}

/** applyVisibility shows or hides the sidebar and its pane reservation. */
function applyVisibility(visible: boolean): void {
  sidebar.hidden = !visible;
  sidebar.parentElement?.classList.toggle("toc-open", visible);
}

/** toggleTOC shows or hides the sidebar. */
export function toggleTOC(): void {
  visible = !visible;
  applyVisibility(visible);
  if (visible) scheduleSync(true);
}

/**
 * scheduleSync re-renders the list at once when another tab comes to
 * the front or the sidebar opens, and debounced while the user types.
 */
function scheduleSync(immediate = false): void {
  const tab = activeTab();
  const modeChanged = mode !== shownMode;
  shownMode = mode;
  if (!tab || tab.id !== shownTabId) {
    window.clearTimeout(rerender);
    shownTabId = tab?.id ?? 0;
    shownDoc = tab?.state.doc;
    requestRender(shownDoc);
    return;
  }
  if (immediate || modeChanged) {
    window.clearTimeout(rerender);
    shownDoc = tab.state.doc;
    requestRender(shownDoc);
    return;
  }
  window.clearTimeout(rerender);
  rerender = window.setTimeout(() => {
    const current = activeTab();
    if (!current || current.id !== shownTabId) return;
    if (current.state.doc === shownDoc) return;
    shownDoc = current.state.doc;
    requestRender(shownDoc);
  }, 200);
}

/** requestRender asks Go for the headings of doc and shows the latest. */
function requestRender(doc: Text | undefined): void {
  if (!doc) {
    render([]);
    return;
  }
  const seq = ++renderSeq;
  void analyzeDocument(doc).then(
    (analysis) => {
      if (seq === renderSeq) render(analysis.headings);
    },
    () => {
      if (seq === renderSeq) render([]);
    },
  );
}

function render(headings: Heading[]): void {
  list.replaceChildren();
  activeEntry = undefined;
  itemEls = [];
  itemLines = [];
  if (!headings.length) {
    const empty = document.createElement("p");
    empty.className = "toc-empty";
    empty.textContent = "No headings";
    list.append(empty);
    return;
  }
  const fragment = document.createDocumentFragment();
  headings.forEach((heading) => {
    const item = document.createElement("button");
    item.type = "button";
    item.className = "toc-item";
    item.style.setProperty("--toc-depth", String(heading.depth));
    item.textContent = heading.text;
    item.title = heading.text;
    item.dataset.line = String(heading.line);
    item.addEventListener("click", () => reveal(heading.line));
    fragment.append(item);
    itemEls.push(item);
    itemLines.push(heading.line);
  });
  list.append(fragment);
  if (mode === "preview") {
    // Wait for the new tab's preview before reading its heading marks.
    if (shownTabId === previewRenderedId) highlight(previewLine());
  } else {
    highlight(cursorLine());
  }
}

/** reveal scrolls the editor, or the preview, to a heading's line. */
function reveal(line: number): void {
  if (mode === "preview") {
    previewPane.querySelector(`[data-line="${line}"]`)?.scrollIntoView({ block: "start" });
  } else {
    scrollToLine(line);
  }
}

/** highlight marks the last entry that starts at or above line. */
function highlight(line: number): void {
  let lo = 0;
  let hi = itemLines.length - 1;
  let best = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (itemLines[mid]! <= line) {
      best = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  const next = best >= 0 ? itemEls[best] : undefined;
  if (next === activeEntry) return;
  activeEntry?.classList.remove("active");
  activeEntry = next;
  activeEntry?.classList.add("active");
}

/** previewLine returns the heading line at the preview's top edge. */
function previewLine(): number {
  const pane = previewPane;
  if (previewMarksDirty) {
    previewMarks = Array.from(pane.querySelectorAll<HTMLElement>("[data-line]"));
    previewMarksDirty = false;
  }
  const max = pane.scrollHeight - pane.clientHeight;
  if (max > 0 && pane.scrollTop >= max - 4) {
    // At the end of the document the last heading owns the view.
    const last = previewMarks[previewMarks.length - 1];
    return last ? Number(last.dataset.line) : 0;
  }
  const y = pane.scrollTop + 96;
  let lo = 0;
  let hi = previewMarks.length - 1;
  let line = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const mark = previewMarks[mid]!;
    if (mark.offsetTop <= y) {
      line = Number(mark.dataset.line);
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return line;
}
