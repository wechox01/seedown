// KaTeX rendering shared by the preview and the editor's formula
// preview popover. Keeping both behind this module lets them load one
// copy of KaTeX and its stylesheet on demand.

import katex from "katex";
import "katex/dist/katex.min.css";

/**
 * renderMathElement renders tex into el, in display mode when asked. It
 * returns false when KaTeX cannot parse the formula, leaving the caller
 * to decide how to present the failure.
 */
export function renderMathElement(
  el: HTMLElement,
  tex: string,
  displayMode: boolean,
): boolean {
  try {
    katex.render(tex, el, { displayMode, throwOnError: true });
    return true;
  } catch {
    return false;
  }
}
