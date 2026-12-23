// Preview interactions: links open in the browser and in-page anchors
// such as footnotes scroll inside the rendered document instead of
// navigating the webview.

import { isWebLink, openWebLink } from "./links";
import { openImage } from "./lightbox";

/** scrollToFragment brings the element named by hash into view. */
export function scrollToFragment(root: HTMLElement, hash: string): void {
  if (!hash.startsWith("#") || hash.length < 2) return;
  let id = hash.slice(1);
  try {
    id = decodeURIComponent(id);
  } catch {
    // Keep the raw fragment when it is not percent-encoded validly.
  }
  const target = root.querySelector<HTMLElement>(`#${CSS.escape(id)}`);
  target?.scrollIntoView({ block: "center" });
}

/** attachPreviewEvents wires the rendered document's click behavior. */
export function attachPreviewEvents(root: HTMLElement): void {
  root.addEventListener("click", (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;

    const image = target.closest<HTMLImageElement>("img");
    if (image && root.contains(image)) {
      event.preventDefault();
      openImage(image.currentSrc || image.src, image.alt || image.title);
      return;
    }

    const anchor = target.closest<HTMLAnchorElement>("a[href]");
    if (!anchor || !root.contains(anchor)) return;
    const href = anchor.getAttribute("href") ?? "";
    if (href.startsWith("#")) {
      event.preventDefault();
      scrollToFragment(root, href);
      return;
    }
    // Never let the webview navigate away from the app; web links go to
    // the default browser and other destinations are ignored.
    event.preventDefault();
    if (isWebLink(href)) openWebLink(href);
  });
}
