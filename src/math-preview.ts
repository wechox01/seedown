// The editor's floating formula preview: while the cursor sits inside an
// inline or display math node, the rendered formula appears near it and
// updates as the source is edited. KaTeX loads only when first needed,
// keeping the startup path light.

import { syntaxTree } from "@codemirror/language";
import type { EditorState, Extension } from "@codemirror/state";
import { EditorView, ViewPlugin, type ViewUpdate } from "@codemirror/view";
import { activeTab, mode, onChange } from "./state";

type SyntaxNode = ReturnType<ReturnType<typeof syntaxTree>["resolveInner"]>;
type RenderMath = typeof import("./math-render")["renderMathElement"];

interface MathTarget {
  /** The full math node including its delimiters. */
  from: number;
  to: number;
  /** The TeX source without delimiters. */
  tex: string;
  display: boolean;
}

let popover: HTMLDivElement | undefined;
let renderedKey = "";
let renderMathElement: RenderMath | undefined;
let loadingMath: Promise<void> | undefined;
let latestView: EditorView | undefined;
let scheduled = 0;

function ensurePopover(): HTMLDivElement {
  if (!popover) {
    popover = document.createElement("div");
    popover.className = "math-preview";
    popover.hidden = true;
    popover.setAttribute("role", "tooltip");
    popover.setAttribute("aria-label", "Rendered formula");
    document.body.append(popover);
  }
  return popover;
}

function hideMathPreview(): void {
  renderedKey = "";
  if (popover) popover.hidden = true;
}

/** mathTargetAt returns the math node containing the cursor, if any. */
function mathTargetAt(state: EditorState, pos: number): MathTarget | null {
  let node: SyntaxNode | null = syntaxTree(state).resolveInner(pos, -1);
  for (; node; node = node.parent) {
    if (node.name !== "InlineMath" && node.name !== "DisplayMath") continue;
    if (pos <= node.from || pos >= node.to) return null;
    const display = node.name === "DisplayMath";
    const pad = display ? 2 : 1;
    const tex = state.doc.sliceString(node.from + pad, node.to - pad);
    if (!tex.trim()) return null;
    return { from: node.from, to: node.to, tex, display };
  }
  return null;
}

function renderTarget(view: EditorView, target: MathTarget): void {
  const el = ensurePopover();
  const key = `${target.display ? "D" : "I"}\u0000${target.tex}`;
  if (key !== renderedKey) {
    el.replaceChildren();
    if (renderMathElement!(el, target.tex, target.display)) {
      renderedKey = key;
      el.hidden = false;
    } else {
      // Keep an invalid formula while typing quiet until the source changes.
      renderedKey = key;
      el.hidden = true;
    }
  }
  if (el.hidden) return;
  positionPopover(view, target, el);
}

function positionPopover(
  view: EditorView,
  target: MathTarget,
  el: HTMLDivElement,
): void {
  const cursor = view.coordsAtPos(view.state.selection.main.head);
  const start = view.coordsAtPos(target.from) ?? cursor;
  const end = view.coordsAtPos(target.to) ?? cursor;
  if (!start || !end || !cursor) {
    hideMathPreview();
    return;
  }
  const bottom = Math.max(start.bottom, end.bottom);
  const topEdge = Math.min(start.top, end.top);
  const editor = view.scrollDOM.getBoundingClientRect();
  if (
    bottom < Math.max(editor.top, 0) ||
    topEdge > Math.min(editor.bottom, window.innerHeight)
  ) {
    hideMathPreview();
    return;
  }
  const pad = 8;
  const gap = 8;
  const width = el.offsetWidth;
  const height = el.offsetHeight;
  const left = Math.min(
    window.innerWidth - pad - width,
    Math.max(pad, start.left),
  );
  // Prefer showing the preview above the formula, flipping below when
  // there is not enough room above it.
  let top = topEdge - height - gap;
  if (top < pad) top = bottom + gap;
  top = Math.max(pad, Math.min(window.innerHeight - pad - height, top));
  el.style.left = `${Math.round(left)}px`;
  el.style.top = `${Math.round(top)}px`;
}

function loadRenderMath(): void {
  if (loadingMath || renderMathElement) return;
  loadingMath = import("./math-render")
    .then((module) => {
      renderMathElement = module.renderMathElement;
    })
    .catch(() => {
      // Retry on a later edit instead of giving up for the session.
    })
    .finally(() => {
      loadingMath = undefined;
      if (renderMathElement && latestView) syncMathPreview(latestView);
    });
}

function syncMathPreview(view: EditorView): void {
  latestView = view;
  if (
    !view.dom.isConnected ||
    !view.hasFocus ||
    mode !== "edit" ||
    !activeTab()
  ) {
    hideMathPreview();
    return;
  }
  const target = mathTargetAt(view.state, view.state.selection.main.head);
  if (!target) {
    hideMathPreview();
    return;
  }
  if (!renderMathElement) {
    loadRenderMath();
    return;
  }
  renderTarget(view, target);
}

function scheduleMathPreview(view: EditorView): void {
  latestView = view;
  if (scheduled) return;
  scheduled = requestAnimationFrame(() => {
    scheduled = 0;
    if (latestView) syncMathPreview(latestView);
  });
}

const mathPreviewPlugin = ViewPlugin.fromClass(
  class {
    private onScroll = (): void => scheduleMathPreview(this.view);
    private onResize = (): void => scheduleMathPreview(this.view);

    constructor(private view: EditorView) {
      view.scrollDOM.addEventListener("scroll", this.onScroll, { passive: true });
      window.addEventListener("resize", this.onResize);
      scheduleMathPreview(view);
    }

    update(update: ViewUpdate): void {
      if (
        update.docChanged ||
        update.selectionSet ||
        update.focusChanged ||
        update.viewportChanged ||
        syntaxTree(update.startState) !== syntaxTree(update.state)
      ) {
        scheduleMathPreview(update.view);
      }
    }

    destroy(): void {
      cancelAnimationFrame(scheduled);
      scheduled = 0;
      this.view.scrollDOM.removeEventListener("scroll", this.onScroll);
      window.removeEventListener("resize", this.onResize);
      hideMathPreview();
    }
  },
);

/** mathPreviewExtension shows the rendered formula while editing math. */
export function mathPreviewExtension(): Extension {
  return mathPreviewPlugin;
}

// The popover belongs to the edit mode; leave it down elsewhere.
onChange(() => {
  if (mode !== "edit" || !activeTab()) hideMathPreview();
});
