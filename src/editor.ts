// The CodeMirror 6 editor. One EditorView serves every tab: switching
// tabs swaps in the tab's own EditorState, which keeps its cursor, undo
// history and scroll position.

import { EditorState, type Range } from "@codemirror/state";
import {
  Decoration,
  EditorView,
  ViewPlugin,
  drawSelection,
  dropCursor,
  highlightActiveLine,
  highlightActiveLineGutter,
  highlightSpecialChars,
  keymap,
  lineNumbers,
  rectangularSelection,
  crosshairCursor,
  type DecorationSet,
  type ViewUpdate,
} from "@codemirror/view";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { highlightSelectionMatches, searchKeymap } from "@codemirror/search";
import {
  HighlightStyle,
  bracketMatching,
  indentOnInput,
  indentUnit,
  syntaxHighlighting,
  syntaxTree,
} from "@codemirror/language";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { Tag, tags } from "@lezer/highlight";
import { activeTab, mode, notify, type Tab } from "./state";
import { searchPanelExtension } from "./search";
import { editorActions } from "./editor-actions";
import { mathPreviewExtension } from "./math-preview";

let view: EditorView | undefined;

/** shownId is the tab whose state the view currently holds, 0 before
 * any tab was shown. Scroll handlers compare against it, so a scroll
 * that lands after a tab switch writes to the right tab. */
let shownId = 0;

/** getEditorView returns the single editor view, or undefined before init. */
export function getEditorView(): EditorView | undefined {
  return view;
}

/** Activity listeners run after every editor update: cursor and scroll moves. */
type ActivityListener = () => void;
const activityListeners = new Set<ActivityListener>();

/** onEditorActivity calls fn after every editor update and returns an
 * unsubscribe. */
export function onEditorActivity(fn: ActivityListener): () => void {
  activityListeners.add(fn);
  return () => activityListeners.delete(fn);
}

function onUpdate(update: ViewUpdate): void {
  const tab = activeTab();
  if (!tab) return;
  tab.state = update.state;
  if (update.docChanged) {
    tab.dirty = true;
    notify();
  }
  for (const fn of activityListeners) fn();
}

const mathTag = Tag.define();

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
  { tag: mathTag, color: "var(--syntax-math)" },
]);

function isSpace(ch: number): boolean {
  return ch === 32 || ch === 9 || ch === 10 || ch === 13;
}

function isWordChar(ch: number): boolean {
  return (
    (ch >= 48 && ch <= 57) ||
    (ch >= 65 && ch <= 90) ||
    (ch >= 97 && ch <= 122) ||
    ch === 95
  );
}

function isEscaped(cx: { char(pos: number): number }, pos: number): boolean {
  let slashes = 0;
  for (let i = pos - 1; i >= 0 && cx.char(i) === 92; i--) slashes++;
  return slashes % 2 === 1;
}

// Math nodes keep formulas opaque to inline markup parsing, so brackets
// like \left[...\right] are not mistaken for markdown links.
const editorMarkdown = markdown({
  base: markdownLanguage,
  extensions: {
    defineNodes: [
      { name: "InlineMath", style: mathTag },
      { name: "DisplayMath", style: mathTag },
    ],
    parseInline: [
      {
        name: "Math",
        before: "Link",
        parse(cx, next, pos) {
          if (next !== 36 || isEscaped(cx, pos)) return -1;
          const display = cx.char(pos + 1) === 36;
          const start = pos + (display ? 2 : 1);
          if (start >= cx.end) return -1;
          if (!display) {
            if (isSpace(cx.char(start))) return -1;
            const before = cx.char(pos - 1);
            if (before === 36 || (before >= 0 && isWordChar(before))) {
              return -1;
            }
          }
          if (display) {
            for (let i = start; i < cx.end - 1; i++) {
              if (
                cx.char(i) === 36 &&
                cx.char(i + 1) === 36 &&
                !isEscaped(cx, i)
              ) {
                if (i === start) return -1;
                cx.addElement(cx.elt("DisplayMath", pos, i + 2));
                return i + 2;
              }
            }
            return -1;
          }
          for (let i = start; i < cx.end; i++) {
            if (cx.char(i) !== 36 || isEscaped(cx, i)) continue;
            const prev = cx.char(i - 1);
            const after = cx.char(i + 1);
            if (isSpace(prev) || after === 36) continue;
            if (after >= 0 && !isSpace(after) && isWordChar(after)) continue;
            cx.addElement(cx.elt("InlineMath", pos, i + 1));
            return i + 1;
          }
          return -1;
        },
      },
    ],
  },
});

function addCodeBlockLineDecorations(
  decorations: Range<Decoration>[],
  view: EditorView,
  from: number,
  to: number,
  visibleFrom: number,
  visibleTo: number,
): void {
  if (to <= from) return;
  const doc = view.state.doc;
  const firstNumber = doc.lineAt(from).number;
  const lastNumber = doc.lineAt(to - 1).number;
  const start = Math.max(from, visibleFrom);
  const end = Math.min(to - 1, visibleTo);
  if (start > end) return;
  const startNumber = doc.lineAt(start).number;
  const endNumber = doc.lineAt(end).number;
  for (let n = startNumber; n <= endNumber; n++) {
    const classes = ["cm-codeblock-line"];
    if (n === firstNumber) classes.push("cm-codeblock-first");
    if (n === lastNumber) classes.push("cm-codeblock-last");
    const line = doc.line(n);
    decorations.push(
      Decoration.line({ class: classes.join(" ") }).range(line.from),
    );
  }
}

function buildBlockDecorations(view: EditorView): DecorationSet {
  const decorations: Range<Decoration>[] = [];
  const tree = syntaxTree(view.state);
  for (const range of view.visibleRanges) {
    tree.iterate({
      from: range.from,
      to: range.to,
      enter(node) {
        if (node.name === "FencedCode" || node.name === "CodeBlock") {
          addCodeBlockLineDecorations(
            decorations,
            view,
            node.from,
            node.to,
            range.from,
            range.to,
          );
          return false;
        }
        if (node.name === "InlineCode") {
          decorations.push(
            Decoration.mark({ class: "cm-inline-code" }).range(
              node.from,
              node.to,
            ),
          );
          return false;
        }
      },
    });
  }
  return Decoration.set(decorations, true);
}

const blockLinePlugin = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;

    constructor(view: EditorView) {
      this.decorations = buildBlockDecorations(view);
    }

    update(update: ViewUpdate) {
      if (
        update.docChanged ||
        update.viewportChanged ||
        syntaxTree(update.startState) !== syntaxTree(update.state)
      ) {
        this.decorations = buildBlockDecorations(update.view);
      }
    }
  },
  { decorations: (plugin) => plugin.decorations },
);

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
  editorMarkdown,
  blockLinePlugin,
  editorActions(),
  mathPreviewExtension(),
  keymap.of([indentWithTab, ...defaultKeymap, ...historyKeymap, ...searchKeymap]),
  EditorView.updateListener.of(onUpdate),
];

/** initEditor mounts the editor view into host. */
export function initEditor(host: HTMLElement): void {
  view = new EditorView({ extensions, parent: host });
  view.scrollDOM.addEventListener("scroll", () => {
    const tab = activeTab();
    // A scroll event can arrive after the view already shows another
    // tab; only the tab still on screen takes the position.
    if (tab && tab.id === shownId) tab.scrollTop = view!.scrollDOM.scrollTop;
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
  shownId = tab.id;
  view.setState(tab.state);
  restoreScroll(tab);
  if (mode === "edit") view.focus();
}

/** restoreScroll puts the tab's saved position back after the state
 * swap has been measured; setting it directly races the layout and
 * lands somewhere else. The tab's id is captured at schedule time so
 * the write only acts when the tab is still on screen. */
function restoreScroll(tab: Tab): void {
  const id = tab.id;
  view!.requestMeasure({
    read() {},
    write() {
      if (shownId === id) view!.scrollDOM.scrollTop = tab.scrollTop;
    },
  });
}

/** restoreEditorScroll re-applies the active tab's saved position when
 * the editor pane comes back: while hidden, the restore done at
 * showTab time had nothing to act on. */
export function restoreEditorScroll(): void {
  const tab = activeTab();
  if (!view || !tab || tab.id !== shownId) return;
  restoreScroll(tab);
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
