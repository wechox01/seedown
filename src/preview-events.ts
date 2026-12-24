// Preview interactions: links open in the browser, in-page anchors such
// as footnotes scroll inside the rendered document, images open in the
// lightbox, and hovering links shows the destination or footnote.

import { isWebLink, openWebLink } from "./links";
import { openImage } from "./lightbox";
import { mode, onChange } from "./state";
import { hideTooltip, moveTooltip, showTooltip } from "./tooltip";

/** scrollToFragment brings the element named by hash into view. */
function scrollToFragment(root: HTMLElement, hash: string): void {
  fragmentTarget(root, hash)?.scrollIntoView({ block: "center" });
}

/** fragmentTarget returns the element named by hash inside root. */
function fragmentTarget(root: HTMLElement, hash: string): HTMLElement | null {
  if (!hash.startsWith("#") || hash.length < 2) return null;
  let id = hash.slice(1);
  try {
    id = decodeURIComponent(id);
  } catch {
    // Keep the raw fragment when it is not percent-encoded validly.
  }
  return root.querySelector<HTMLElement>(`#${CSS.escape(id)}`);
}

/** imageDescription returns the alt text, or the Markdown title fallback. */
function imageDescription(image: HTMLImageElement): string {
  return (image.alt || image.dataset.description || "").trim();
}

/** footnoteText returns a footnote's text without its backlink. */
function footnoteText(root: HTMLElement, hash: string): string {
  const target = fragmentTarget(root, hash);
  if (!target) return "";
  const copy = target.cloneNode(true) as HTMLElement;
  for (const backref of copy.querySelectorAll(".footnote-backref")) {
    backref.remove();
  }
  return (copy.textContent ?? "")
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** hoverText returns the tooltip text for an anchor in root. */
function hoverText(root: HTMLElement, hit: Element): string {
  if (!(hit instanceof HTMLAnchorElement)) return "";
  const href = hit.getAttribute("href") ?? "";
  if (href.startsWith("#fn:")) return footnoteText(root, href);
  if (href.startsWith("#fnref:")) return "Back to reference";
  if (href.startsWith("#")) return href;
  return hit.href || href;
}

/** attachPreviewEvents wires the rendered document's interactions. */
export function attachPreviewEvents(root: HTMLElement): void {
  hideTooltip();
  for (const image of root.querySelectorAll<HTMLImageElement>("img[title]")) {
    const title = image.getAttribute("title") ?? "";
    if (!image.alt.trim() && title) image.dataset.description = title;
    image.removeAttribute("title");
  }
  for (const anchor of root.querySelectorAll<HTMLAnchorElement>("a[title]")) {
    anchor.removeAttribute("title");
  }

  root.addEventListener("click", (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;

    const image = target.closest<HTMLImageElement>("img");
    if (image && root.contains(image)) {
      event.preventDefault();
      openImage(image.currentSrc || image.src, imageDescription(image));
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

  let hovered: Element | null = null;
  let raf = 0;
  const updateHover = (event: MouseEvent): void => {
    const target = event.target instanceof Element ? event.target : null;
    const hit = target?.closest("a[href]") ?? null;
    if (!hit || !root.contains(hit)) {
      if (hovered) {
        hovered = null;
        hideTooltip();
      }
      return;
    }
    if (hit !== hovered) {
      hovered = hit;
      const value = hoverText(root, hit);
      if (!value) {
        hideTooltip();
        return;
      }
      showTooltip(value, event.clientX, event.clientY);
      return;
    }
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      moveTooltip(event.clientX, event.clientY);
    });
  };
  root.addEventListener("mouseover", updateHover);
  root.addEventListener("mousemove", updateHover);
  root.addEventListener("mouseleave", () => {
    hovered = null;
    cancelAnimationFrame(raf);
    raf = 0;
    hideTooltip();
  });
}

// The tooltip belongs to the preview: take it down when the pane changes.
onChange(() => {
  if (mode !== "preview") hideTooltip();
});
