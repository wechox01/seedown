// The CodeMirror 6 editor. One EditorView serves every tab: switching
// tabs swaps in the tab's own EditorState, which keeps its cursor, undo
// history and scroll position.

import { EditorState } from "@codemirror/state";
import {
  EditorView,
  drawSelection,
  dropCursor,
  highlightActiveLine,
  highlightActiveLineGutter,
  highlightSpecialChars,
  keymap,
  lineNumbers,
  rectangularSelection,
  crosshairCursor,
} from "@codemirror/view";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { highlightSelectionMatches, searchKeymap } from "@codemirror/search";
import {
  bracketMatching,
  defaultHighlightStyle,
  indentOnInput,
  indentUnit,
  syntaxHighlighting,
} from "@codemirror/language";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { activeTab, mode, notify, type Tab } from "./state";

let view: EditorView | undefined;

function onUpdate(update: import("@codemirror/view").ViewUpdate): void {
  const tab = activeTab();
  if (!tab) return;
  tab.state = update.state;
  if (update.docChanged) {
    tab.dirty = true;
    notify();
  }
}

const extensions = [
  lineNumbers(),
  highlightActiveLineGutter(),
  highlightSpecialChars(),
  history(),
  drawSelection(),
  dropCursor(),
  EditorState.allowMultipleSelections.of(true),
  indentOnInput(),
  indentUnit.of("    "),
  bracketMatching(),
  syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
  highlightActiveLine(),
  highlightSelectionMatches(),
  rectangularSelection(),
  crosshairCursor(),
  EditorView.lineWrapping,
  markdown({ base: markdownLanguage }),
  keymap.of([indentWithTab, ...defaultKeymap, ...historyKeymap, ...searchKeymap]),
  EditorView.updateListener.of(onUpdate),
];

/** initEditor mounts the editor view into host. */
export function initEditor(host: HTMLElement): void {
  view = new EditorView({ extensions, parent: host });
  view.scrollDOM.addEventListener("scroll", () => {
    const tab = activeTab();
    if (tab) tab.scrollTop = view!.scrollDOM.scrollTop;
  });
}

/** createState returns an editor state holding content. */
export function createState(content: string): EditorState {
  return EditorState.create({ doc: content, extensions });
}

/**
 * showTab swaps the tab's state into the view and restores its scroll
 * position. Call it only when the view does not already show the tab.
 */
export function showTab(tab: Tab): void {
  if (!view) return;
  view.setState(tab.state);
  view.scrollDOM.scrollTop = tab.scrollTop;
  view.requestMeasure();
  if (mode === "edit") view.focus();
}

/** refreshEditor re-measures the view, e.g. after the pane was hidden. */
export function refreshEditor(): void {
  if (!view) return;
  view.requestMeasure();
  if (mode === "edit") view.focus();
}
