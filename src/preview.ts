// The preview pipeline: the Go DocumentService renders the Markdown
// source into HTML (goldmark with GFM, footnotes, KaTeX math elements,
// chroma code colors and the source line anchors used by scroll sync
// and the outline); this module inserts the HTML into the pane and
// renders the math elements with KaTeX.

import { DocumentService } from "./mygo";
import { renderMathElement } from "./math-render";
import { attachPreviewEvents } from "./preview-events";

/**
 * renderPreview renders markdown into pane with the Go side, docPath
 * being the document's path ("" when it is untitled). The returned
 * promise settles once the pane holds the new content. isStale, when
 * given, is called before the DOM write and aborts when true, so a
 * newer render cannot be overwritten by a stale response.
 */
export async function renderPreview(
  pane: HTMLElement,
  markdown: string,
  docPath: string,
  isStale?: () => boolean,
): Promise<void> {
  const html = await DocumentService.render(markdown, docPath);
  if (isStale?.()) return;
  const body = document.createElement("div");
  body.className = "markdown-body";
  // The Go renderer omits raw HTML and neutralizes dangerous URLs.
  body.innerHTML = html;
  renderMath(body);
  attachPreviewEvents(body);
  pane.replaceChildren(body);
}

/**
 * renderMath hands every math element's source, which Go left as the
 * element's text, to KaTeX. A formula KaTeX cannot parse keeps its
 * source text.
 */
function renderMath(root: HTMLElement): void {
  for (const el of root.querySelectorAll<HTMLElement>(".math-inline, .math-block")) {
    const tex = el.textContent ?? "";
    if (!renderMathElement(el, tex, el.classList.contains("math-block"))) {
      el.textContent = tex;
    }
  }
}
