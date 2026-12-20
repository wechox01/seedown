// The outline sidebar: headings parsed from the active tab's Markdown,
// shown as an indented list. An entry scrolls the editor or the preview
// to its heading and the entry covering the current view is
// highlighted. The sidebar's visibility is a persisted setting.

import { activeTab, mode, onChange } from "./state";
import { getSettings, onChange as onSettingsChange, updateSettings } from "./settings";
import { cursorLine, onEditorActivity, scrollToLine } from "./editor";

export interface Heading {
  /** The 1-based source line the heading starts on. */
  line: number;
  /** The heading level: 1 for `#`, 6 for `######`. */
  level: number;
  text: string;
}

const ATX = /^ {0,3}(#{1,6})(.*)$/;
const SETEXT = /^ {0,3}(=+|-+)[ \t]*$/;
const FENCE = /^ {0,3}(`{3,}|~{3,})/;
const INDENTED = /^(?: {4}|\t)/;

/** headingText strips the closing hash sequence from an ATX heading. */
function headingText(rest: string): string {
  return rest.trim().replace(/[ \t]+#+[ \t]*$/, "").trim();
}

/**
 * parseHeadings returns the headings of a Markdown document in document
 * order. Fenced and indented code is skipped, ATX headings need a space
 * after the hashes and a setext underline marks the paragraph above it.
 */
export function parseHeadings(doc: string): Heading[] {
  const lines = doc.split(/\r\n|\r|\n/);
  const headings: Heading[] = [];
  let fence = ""; // the open fence's marker, "" when outside code
  let para = 0; // first line of the current paragraph run, 0 when none
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? "";
    const marker = FENCE.exec(line)?.[1];
    if (fence) {
      // A closing fence repeats the marker, at least as long, alone.
      if (marker && marker.startsWith(fence) && !line.slice(marker.length).trim()) {
        fence = "";
      }
      para = 0;
      continue;
    }
    if (marker) {
      fence = marker;
      para = 0;
      continue;
    }
    const underline = SETEXT.exec(line);
    if (underline && para) {
      headings.push({
        line: para,
        level: underline[1]?.[0] === "=" ? 1 : 2,
        text: (lines[para - 1] ?? "").trim(),
      });
      para = 0;
      continue;
    }
    const atx = ATX.exec(line);
    const rest = atx?.[2];
    if (atx && rest !== undefined && (rest === "" || /^[ \t]/.test(rest))) {
      const text = headingText(rest);
      if (text) headings.push({ line: i + 1, level: atx[1]?.length ?? 1, text });
      para = 0;
      continue;
    }
    if (!line.trim()) {
      para = 0;
      continue;
    }
    if (!para && INDENTED.test(line)) continue; // an indented code block
    if (!para) para = i + 1;
  }
  return headings;
}

/** depths maps every heading's level to a dense 1-based indent depth. */
function depths(headings: Heading[]): number[] {
  const levels = [...new Set(headings.map((h) => h.level))].sort((a, b) => a - b);
  return headings.map((h) => levels.indexOf(h.level) + 1);
}

let sidebar: HTMLElement;
let list: HTMLElement;
let previewPane: HTMLElement;
let shownTabId = 0;
let rerender = 0;
let activeEntry: HTMLElement | undefined;

/** initTOC wires the sidebar to the app state and the panes. */
export function initTOC(): void {
  sidebar = document.getElementById("toc")!;
  list = document.getElementById("toc-list")!;
  previewPane = document.getElementById("preview")!;
  document.getElementById("toc-toggle")?.addEventListener("click", toggleTOC);
  onChange(scheduleSync);
  onSettingsChange(() => applyVisibility(getSettings().tocVisible));
  onEditorActivity(() => {
    if (mode === "edit") highlight(cursorLine());
  });
  previewPane.addEventListener("scroll", () => {
    if (mode === "preview") highlight(previewLine());
  });
  applyVisibility(getSettings().tocVisible);
  scheduleSync();
}

/** applyVisibility shows or hides the sidebar and its pane reservation. */
function applyVisibility(visible: boolean): void {
  sidebar.hidden = !visible;
  sidebar.parentElement?.classList.toggle("toc-open", visible);
}

/** toggleTOC shows or hides the sidebar and stores the choice. */
export function toggleTOC(): void {
  const show = !!sidebar.hidden;
  applyVisibility(show);
  updateSettings({ tocVisible: show });
  if (show) {
    scheduleSync();
    highlight(mode === "preview" ? previewLine() : cursorLine());
  }
}

/**
 * scheduleSync re-renders the list at once when another tab comes to
 * the front and debounced while the user types.
 */
function scheduleSync(): void {
  const tab = activeTab();
  if (!tab || tab.id !== shownTabId) {
    window.clearTimeout(rerender);
    shownTabId = tab?.id ?? 0;
    render(tab ? parseHeadings(tab.state.doc.toString()) : []);
    return;
  }
  window.clearTimeout(rerender);
  rerender = window.setTimeout(() => {
    const current = activeTab();
    if (!current || current.id !== shownTabId) return;
    render(parseHeadings(current.state.doc.toString()));
  }, 200);
}

function render(headings: Heading[]): void {
  list.replaceChildren();
  activeEntry = undefined;
  if (!headings.length) {
    const empty = document.createElement("p");
    empty.className = "toc-empty";
    empty.textContent = "No headings";
    list.append(empty);
    return;
  }
  const depthsOf = depths(headings);
  headings.forEach((heading, i) => {
    const item = document.createElement("button");
    item.type = "button";
    item.className = "toc-item";
    item.style.setProperty("--toc-depth", String(depthsOf[i] ?? 1));
    item.textContent = heading.text;
    item.title = heading.text;
    item.dataset.line = String(heading.line);
    item.addEventListener("click", () => reveal(heading.line));
    list.append(item);
  });
  highlight(mode === "preview" ? previewLine() : cursorLine());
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
  let best: HTMLElement | undefined;
  for (const item of list.querySelectorAll<HTMLElement>(".toc-item")) {
    if (Number(item.dataset.line) <= line) best = item;
    else break;
  }
  if (best === activeEntry) return;
  activeEntry?.classList.remove("active");
  activeEntry = best;
  best?.classList.add("active");
}

/** previewLine returns the heading line at the preview's top edge. */
function previewLine(): number {
  const pane = previewPane;
  const max = pane.scrollHeight - pane.clientHeight;
  if (max > 0 && pane.scrollTop >= max - 4) {
    // At the end of the document the last heading owns the view.
    const marks = pane.querySelectorAll<HTMLElement>("[data-line]");
    const last = marks[marks.length - 1];
    return last ? Number(last.dataset.line) : 0;
  }
  const mark = pane.scrollTop + 96;
  let line = 0;
  for (const el of pane.querySelectorAll<HTMLElement>("[data-line]")) {
    if (el.offsetTop <= mark) line = Number(el.dataset.line);
    else break;
  }
  return line;
}
