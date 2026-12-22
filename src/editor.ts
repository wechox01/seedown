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
  HighlightStyle,
  bracketMatching,
  indentOnInput,
  indentUnit,
  syntaxHighlighting,
} from "@codemirror/language";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { tags } from "@lezer/highlight";
import { activeTab, mode, notify, type Tab } from "./state";
import { searchPanelExtension } from "./search";

let view: EditorView | undefined;

/** getEditorView returns the single editor view, or undefined before init. */
export function getEditorView(): EditorView | undefined {
  return view;
}

/** Activity listeners run after every editor update: cursor and scroll moves. */
type ActivityListener = () => void;
const activityListeners = new Set<ActivityListener>();

/** onEditorActivity calls fn after every editor update and unsubscribes on call. */
export function onEditorActivity(fn: ActivityListener): () => void {
  activityListeners.add(fn);
  return () => activityListeners.delete(fn);
}

function onUpdate(update: import("@codemirror/view").ViewUpdate): void {
  const tab = activeTab();
  if (!tab) return;
  tab.state = update.state;
  if (update.docChanged) {
    tab.dirty = true;
    notify();
  }
  for (const fn of activityListeners) fn();
}


// Syntax colors come from CSS variables, so both editor and preview follow
// the light and dark themes without reconfiguring the state.
const editorHighlightStyle = HighlightStyle.define([
  { tag: tags.meta, color: "var(--syntax-muted)" },
  { tag: tags.comment, color: "var(--syntax-comment)", fontStyle: "italic" },
  { tag: tags.link, color: "var(--accent)", textDecoration: "underline" },
  { tag: tags.heading, color: "var(--fg)", fontWeight: "700" },
  { tag: tags.emphasis, fontStyle: "italic" },
  { tag: tags.strong, fontWeight: "700" },
  { tag: tags.strikethrough, textDecoration: "line-through" },
  { tag: tags.quote, color: "var(--muted)", fontStyle: "italic" },
  { tag: tags.contentSeparator, color: "var(--syntax-muted)" },
  { tag: tags.processingInstruction, color: "var(--syntax-muted)" },
  { tag: tags.keyword, color: "var(--syntax-keyword)" },
  { tag: tags.operator, color: "var(--syntax-muted)" },
  { tag: tags.url, color: "var(--accent)" },
  {
    tag: [tags.atom, tags.bool, tags.labelName, tags.character],
    color: "var(--syntax-constant)",
  },
  { tag: [tags.literal, tags.inserted], color: "var(--syntax-inserted)" },
  { tag: tags.string, color: "var(--syntax-string)" },
  { tag: tags.deleted, color: "var(--syntax-deleted)" },
  {
    tag: [tags.regexp, tags.escape, tags.special(tags.string)],
    color: "var(--syntax-variable)",
  },
  { tag: tags.definition(tags.variableName), color: "var(--syntax-function)" },
  { tag: tags.local(tags.variableName), color: "var(--syntax-variable)" },
  { tag: [tags.typeName, tags.namespace], color: "var(--syntax-type)" },
  { tag: tags.className, color: "var(--syntax-type)" },
  {
    tag: [tags.special(tags.variableName), tags.macroName],
    color: "var(--syntax-constant)",
  },
  {
    tag: tags.definition(tags.propertyName),
    color: "var(--syntax-constant)",
  },
  { tag: tags.invalid, color: "var(--syntax-invalid)" },
]);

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
  syntaxHighlighting(editorHighlightStyle, { fallback: true }),
  highlightActiveLine(),
  highlightSelectionMatches(),
  searchPanelExtension(),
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

/** cursorLine returns the 1-based line the primary cursor sits on. */
export function cursorLine(): number {
  if (!view) return 0;
  return view.state.doc.lineAt(view.state.selection.main.head).number;
}

/** scrollToLine moves the cursor to line and scrolls it to the top. */
export function scrollToLine(line: number): void {
  if (!view) return;
  const clamped = Math.max(1, Math.min(line, view.state.doc.lines));
  const pos = view.state.doc.line(clamped).from;
  view.dispatch({
    selection: { anchor: pos },
    effects: EditorView.scrollIntoView(pos, { y: "start" }),
  });
  view.focus();
}
