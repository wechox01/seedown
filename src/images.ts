// Rewrites the local image paths of the rendered preview to the
// seedown-img:// scheme, which the Go side resolves and serves
// (internal/images). Remote and data URLs pass through untouched.

import { isMyGo, runtime } from "mygo-runtime";

const SCHEME = "seedown-img";

function isExternal(src: string): boolean {
  if (/^[?#]/.test(src) || src.startsWith("//")) return true;
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(src)?.[1]?.toLowerCase();
  if (!scheme || scheme.length === 1) return false; // no scheme, or a drive
  return scheme !== "file";
}

/** imageURL returns the scheme URL the Go side resolves src from. */
export function imageURL(docPath: string, src: string): string {
  const query = new URLSearchParams({ doc: docPath, src });
  if (isMyGo() && runtime().platform === "win32") {
    // WebView2 serves custom schemes at http://<scheme>.localhost.
    return `http://${SCHEME}.localhost/?${query}`;
  }
  return `${SCHEME}://localhost/?${query}`;
}

/**
 * rewriteLocalImages rewrites the src of every local image in root, in
 * place, against the document at docPath ("" when it is untitled).
 */
export function rewriteLocalImages(root: ParentNode, docPath: string): void {
  for (const img of Array.from(root.querySelectorAll("img"))) {
    const src = img.getAttribute("src");
    if (!src || isExternal(src)) continue;
    img.setAttribute("src", imageURL(docPath, src));
  }
}
