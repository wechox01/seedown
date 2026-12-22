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

// Every heading keeps the source line it starts on, so the outline can
// scroll the preview to a heading. DOMPurify keeps data-* attributes.
md.core.ruler.push("seedown_heading_lines", (state) => {
  for (const token of state.tokens) {
    if (token.type === "heading_open" && token.map) {
      token.attrSet("data-line", String(token.map[0] + 1));
    }
  }
  return true;
});

/**
 * renderPreview renders markdown into pane, cleaning the HTML and
 * resolving its local images against docDir, the directory of the
 * document ("" when the document is untitled).
 */
export function renderPreview(
  pane: HTMLElement,
  markdown: string,
  docDir: string,
): void {
  const clean = DOMPurify.sanitize(md.render(markdown), {
    RETURN_DOM_FRAGMENT: true,
  });
  if (!clean) {
    pane.replaceChildren();
    return;
  }
  rewriteLocalImages(clean, docDir);
  const body = document.createElement("div");
  body.className = "markdown-body";
  body.append(clean);
  pane.replaceChildren(body);
}
