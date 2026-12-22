// The preview pipeline: markdown-it renders the CommonMark source with
// task lists, footnotes, KaTeX math and highlight.js code colors,
// DOMPurify cleans the HTML and local image paths get rewritten to the
// seedown-img:// scheme.

import MarkdownIt from "markdown-it";
import { katex } from "@mdit/plugin-katex";
import { tasklist } from "@mdit/plugin-tasklist";
import { footnote } from "@mdit/plugin-footnote";
import DOMPurify from "dompurify";
import "katex/dist/katex.min.css";
import { highlight, installTheme } from "./highlight";
import { rewriteLocalImages } from "./images";

installTheme();

const md = new MarkdownIt({
  html: false,
  linkify: true,
  highlight,
}).use(katex).use(tasklist).use(footnote);

// Block tokens whose element anchors a source line. Headings keep
// data-line for the outline; every top-level block (plus the items of a
// top-level list, which render as one tall element) keeps data-src-line
// for scroll sync between the editor and the preview. DOMPurify keeps
// data-* attributes.
const lineBlockTypes = new Set([
  "paragraph_open",
  "heading_open",
  "fence",
  "code_block",
  "html_block",
  "hr",
  "blockquote_open",
  "table_open",
  "bullet_list_open",
  "ordered_list_open",
  "math_block",
]);

md.core.ruler.push("seedown_source_lines", (state) => {
  let depth = 0;
  let listDepth = -1;
  for (const token of state.tokens) {
    const opens = token.nesting > 0;
    const atTop =
      depth === 0 ||
      (depth === 1 && listDepth === 1 && token.type === "list_item_open");
    if (opens && atTop && token.map && lineBlockTypes.has(token.type)) {
      token.attrSet("data-src-line", String(token.map[0] + 1));
    }
    if (opens) {
      if (
        depth === 0 &&
        (token.type === "bullet_list_open" ||
          token.type === "ordered_list_open")
      ) {
        listDepth = 1;
      }
      depth++;
    } else if (token.nesting < 0) {
      depth--;
      if (depth === 0 && token.type === "list_close") listDepth = -1;
    }
  }
  return true;
});

/**
 * renderPreview renders markdown into pane, cleaning the HTML and
 * rewriting its local images to the document's path ("" when the
 * document is untitled).
 */
export function renderPreview(
  pane: HTMLElement,
  markdown: string,
  docPath: string,
): void {
  const clean = DOMPurify.sanitize(md.render(markdown), {
    RETURN_DOM_FRAGMENT: true,
  });
  if (!clean) {
    pane.replaceChildren();
    return;
  }
  rewriteLocalImages(clean, docPath);
  const body = document.createElement("div");
  body.className = "markdown-body";
  body.append(clean);
  pane.replaceChildren(body);
}
