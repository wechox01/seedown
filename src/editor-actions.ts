// Ctrl+click (Cmd+click on macOS) in the editor follows what the click
// targets: web links open in the browser, images open in the lightbox
// and footnote references jump to their definition and back.

import { syntaxTree } from "@codemirror/language";
import type { EditorState, Extension, Text } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { DocumentService } from "./mygo";
import { isWebLink, openWebLink } from "./links";
import { openImage } from "./lightbox";
import { alertError } from "./modal";
import { activeTab } from "./state";

type SyntaxNode = ReturnType<ReturnType<typeof syntaxTree>["resolveInner"]>;

const FOOTNOTE_DEF = /^( {0,3})\[\^([^\]]+)\]:/;
const FOOTNOTE_REF = /\[\^([^\]]+)\]/g;

interface FootnoteLabel {
  label: string;
  from: number;
  to: number;
}

interface MarkdownTarget {
  kind: "image" | "link";
  node: SyntaxNode;
}

function isModifiedClick(event: MouseEvent): boolean {
  return (
    event.button === 0 &&
    (event.ctrlKey || event.metaKey) &&
    !event.altKey &&
    !event.shiftKey
  );
}

/** inCode reports whether pos lies inside a code span or block. */
function inCode(state: EditorState, pos: number): boolean {
  let node: SyntaxNode | null = syntaxTree(state).resolveInner(pos, 1);
  for (; node; node = node.parent) {
    if (node.name.includes("Code")) return true;
  }
  return false;
}

/** footnoteDefinitionAt finds the definition label under pos. */
function footnoteDefinitionAt(
  state: EditorState,
  pos: number,
): FootnoteLabel | null {
  const line = state.doc.lineAt(pos);
  const match = FOOTNOTE_DEF.exec(line.text);
  if (!match) return null;
  const from = line.from + match[1]!.length;
  const to = line.from + match[0].length;
  if (pos < from || pos > to) return null;
  return { label: match[2]!, from, to };
}

/** footnoteReferenceAt finds the footnote reference under pos. */
function footnoteReferenceAt(
  state: EditorState,
  pos: number,
): FootnoteLabel | null {
  const line = state.doc.lineAt(pos);
  FOOTNOTE_REF.lastIndex = 0;
  for (let match = FOOTNOTE_REF.exec(line.text); match; match = FOOTNOTE_REF.exec(line.text)) {
    const from = line.from + match.index;
    const to = from + match[0].length;
    if (pos < from || pos > to) continue;
    const after = line.text[match.index + match[0].length];
    const before = line.text.slice(0, match.index);
    if (after === ":" && before.trim() === "") return null; // the definition label
    return { label: match[1]!, from, to };
  }
  return null;
}

/** findFootnoteDefinition returns the offset of label's definition. */
function findFootnoteDefinition(doc: Text, label: string): number | null {
  for (let n = 1; n <= doc.lines; n++) {
    const line = doc.line(n);
    const match = FOOTNOTE_DEF.exec(line.text);
    if (match && match[2] === label) {
      return line.from + line.text.indexOf("[^");
    }
  }
  return null;
}

/** findFootnoteReference returns the offset of label's first reference. */
function findFootnoteReference(doc: Text, label: string): number | null {
  for (let n = 1; n <= doc.lines; n++) {
    const line = doc.line(n);
    FOOTNOTE_REF.lastIndex = 0;
    for (
      let match = FOOTNOTE_REF.exec(line.text);
      match;
      match = FOOTNOTE_REF.exec(line.text)
    ) {
      if (match[1] !== label) continue;
      const after = line.text[match.index + match[0].length];
      const before = line.text.slice(0, match.index);
      if (after === ":" && before.trim() === "") continue; // the definition label
      return line.from + match.index;
    }
  }
  return null;
}

function normalizeLabel(label: string): string {
  return label.trim().replace(/\s+/g, " ").toLowerCase();
}

/** findReferenceURL returns the destination of a link reference label. */
function findReferenceURL(state: EditorState, label: string): string | null {
  const wanted = normalizeLabel(label);
  for (let n = 1; n <= state.doc.lines; n++) {
    const text = state.doc.line(n).text;
    const match = /^ {0,3}\[([^\]]+)\]:\s*(.*)$/.exec(text);
    if (!match || normalizeLabel(match[1]!) !== wanted) continue;
    const rest = match[2]!.trim();
    if (!rest) continue;
    if (rest.startsWith("<")) {
      const end = rest.indexOf(">");
      if (end > 1) return cleanURL(rest.slice(0, end + 1));
      continue;
    }
    const destination = /^\S+/.exec(rest);
    if (destination) return cleanURL(destination[0]);
  }
  return null;
}

/** cleanURL unquotes a Markdown link destination. */
function cleanURL(raw: string): string {
  let url = raw.trim();
  if (url.startsWith("<") && url.endsWith(">")) url = url.slice(1, -1);
  return url.replace(/\\([\\`*{}[\]()#+\-.!_>~|])/g, "$1");
}

/** markdownDestination extracts the destination of a link or image node. */
function markdownDestination(state: EditorState, node: SyntaxNode): string | null {
  const doc = state.doc;
  if (node.name === "URL" || node.name === "Autolink") {
    return cleanURL(doc.sliceString(node.from, node.to));
  }
  const urlNode = node.getChild("URL");
  if (urlNode) return cleanURL(doc.sliceString(urlNode.from, urlNode.to));
  const raw = doc.sliceString(node.from, node.to);
  const labelNode = node.getChild("LinkLabel");
  if (labelNode) {
    const label = doc.sliceString(labelNode.from, labelNode.to).replace(/^\[|\]$/g, "");
    if (label.trim()) return findReferenceURL(state, label);
    const close = raw.indexOf("]");
    if (close > 0) {
      const start = node.name === "Image" ? 2 : 1;
      return findReferenceURL(state, raw.slice(start, close));
    }
    return null;
  }
  const close = raw.indexOf("]");
  if (close > 0 && (node.name === "Image" ? raw.startsWith("![") : raw.startsWith("["))) {
    const start = node.name === "Image" ? 2 : 1;
    return findReferenceURL(state, raw.slice(start, close));
  }
  return null;
}

/** imageAlt extracts the alt text of an image node. */
function imageAlt(state: EditorState, node: SyntaxNode): string {
  const raw = state.doc.sliceString(node.from, node.to);
  const match = /^!\[((?:[^\]\\]|\\.)*)\]/.exec(raw);
  if (!match) return "";
  return match[1]!.replace(/\\([\\`*{}[\]()#+\-.!_>~|])/g, "$1");
}

/** markdownTargetAt finds the link or image whose source covers pos. */
function markdownTargetAt(state: EditorState, pos: number): MarkdownTarget | null {
  let image: SyntaxNode | null = null;
  let link: SyntaxNode | null = null;
  let bareURL: SyntaxNode | null = null;
  let node: SyntaxNode | null = syntaxTree(state).resolveInner(pos, 1);
  for (; node; node = node.parent) {
    if (!image && node.name === "Image") image = node;
    if (!link && (node.name === "Link" || node.name === "Autolink")) link = node;
    if (!bareURL && node.name === "URL") bareURL = node;
  }
  if (image) return { kind: "image", node: image };
  if (link) return { kind: "link", node: link };
  if (bareURL) return { kind: "link", node: bareURL };
  return null;
}

function revealPos(view: EditorView, pos: number): void {
  const at = Math.max(0, Math.min(pos, view.state.doc.length));
  view.dispatch({
    selection: { anchor: at },
    effects: EditorView.scrollIntoView(at, { y: "center" }),
  });
  view.focus();
}

function openMarkdownImage(src: string, alt: string): void {
  const docPath = activeTab()?.path ?? "";
  void DocumentService.imageURL(src, docPath)
    .then((url) => {
      if (url) openImage(url, alt);
    })
    .catch((err) => {
      void alertError("Open Image Failed", String(err));
    });
}

/** followAt performs the preview's click behavior for a modified click. */
function followAt(view: EditorView, x: number, y: number): boolean {
  const pos = view.posAtCoords({ x, y });
  if (pos === null) return false;
  const state = view.state;

  if (!inCode(state, pos)) {
    const definition = footnoteDefinitionAt(state, pos);
    if (definition) {
      const reference = findFootnoteReference(state.doc, definition.label);
      if (reference !== null) revealPos(view, reference);
      return true;
    }
    const reference = footnoteReferenceAt(state, pos);
    if (reference) {
      const definitionAt = findFootnoteDefinition(state.doc, reference.label);
      if (definitionAt !== null) revealPos(view, definitionAt);
      return true;
    }
  }

  let target = markdownTargetAt(state, pos);
  if (!target && pos > 0) target = markdownTargetAt(state, pos - 1);
  if (!target) return false;
  const destination = markdownDestination(state, target.node);
  if (!destination) return false;
  if (target.kind === "image") {
    openMarkdownImage(destination, imageAlt(state, target.node));
    return true;
  }
  if (isWebLink(destination)) openWebLink(destination);
  return true;
}

/** editorActions adds Ctrl+click following to the editor. */
export function editorActions(): Extension {
  return EditorView.domEventHandlers({
    mousedown(event, view) {
      if (!isModifiedClick(event)) return false;
      if (!followAt(view, event.clientX, event.clientY)) return false;
      event.preventDefault();
      event.stopPropagation();
      return true;
    },
  });
}
