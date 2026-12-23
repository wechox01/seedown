// The image lightbox: clicking an image opens it over the app fitted to
// the window. Wheel, buttons, +/− and 0 zoom, drag and the arrow keys
// pan, and a click on the backdrop or Escape closes it.

import { trapTabKey } from "./modal";

/** FIT_MARGIN is the free space kept around the fitted image. */
const FIT_MARGIN_X = 64;
const FIT_MARGIN_Y = 96;
const MIN_ZOOM = 0.05;
const MAX_ZOOM = 32;
const ZOOM_STEP = 1.25;
const PAN_STEP = 56;

interface LightboxState {
  overlay: HTMLDivElement;
  onKey: (e: KeyboardEvent) => void;
  onResize: () => void;
  close: () => void;
}

let current: LightboxState | undefined;

/**
 * openImage shows src fitted to the window; alt is shown as a caption
 * when present. Only one lightbox is open at a time.
 */
export function openImage(src: string, alt = ""): void {
  if (current) current.close();
  if (!src) return;

  const previousFocus =
    document.activeElement instanceof HTMLElement ? document.activeElement : null;

  const overlay = document.createElement("div");
  overlay.className = "lightbox";
  overlay.tabIndex = -1;
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-label", alt ? `Image: ${alt}` : "Image preview");

  const stage = document.createElement("div");
  stage.className = "lightbox-stage";

  const image = document.createElement("img");
  image.className = "lightbox-image";
  image.src = src;
  image.alt = alt;
  image.draggable = false;

  const hud = document.createElement("div");
  hud.className = "lightbox-hud";
  const zoomLabel = document.createElement("span");
  zoomLabel.className = "lightbox-zoom";
  zoomLabel.textContent = "100%";

  const button = (label: string, title: string, action: () => void): HTMLButtonElement => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "lightbox-btn";
    btn.textContent = label;
    btn.title = title;
    btn.setAttribute("aria-label", title);
    btn.addEventListener("click", action);
    return btn;
  };

  let naturalW = 0;
  let naturalH = 0;
  let zoom = 1; // relative to the fit-to-window scale
  let panX = 0;
  let panY = 0;

  const fitScale = (): number => {
    if (!naturalW || !naturalH) return 1;
    const availW = Math.max(1, stage.clientWidth - FIT_MARGIN_X);
    const availH = Math.max(1, stage.clientHeight - FIT_MARGIN_Y);
    return Math.min(availW / naturalW, availH / naturalH);
  };

  const clampPan = (): void => {
    const scale = fitScale() * zoom;
    const stageW = stage.clientWidth;
    const stageH = stage.clientHeight;
    const maxX = Math.max(0, (naturalW * scale - stageW) / 2);
    const maxY = Math.max(0, (naturalH * scale - stageH) / 2);
    panX = Math.min(maxX, Math.max(-maxX, panX));
    panY = Math.min(maxY, Math.max(-maxY, panY));
  };

  const render = (): void => {
    clampPan();
    const scale = fitScale() * zoom;
    image.style.transform =
      `translate(-50%, -50%) translate(${panX}px, ${panY}px) scale(${scale})`;
    zoomLabel.textContent = `${Math.round(zoom * 100)}%`;
  };

  const zoomBy = (factor: number, clientX?: number, clientY?: number): void => {
    if (!naturalW || !naturalH) return;
    const next = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom * factor));
    if (next === zoom) return;
    const rect = stage.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const x = clientX ?? cx;
    const y = clientY ?? cy;
    const oldScale = fitScale() * zoom;
    const newScale = fitScale() * next;
    const dx = x - cx;
    const dy = y - cy;
    panX = dx - ((dx - panX) / oldScale) * newScale;
    panY = dy - ((dy - panY) / oldScale) * newScale;
    zoom = next;
    render();
  };

  const resetFit = (): void => {
    zoom = 1;
    panX = 0;
    panY = 0;
    render();
  };

  const panBy = (dx: number, dy: number): void => {
    panX += dx;
    panY += dy;
    render();
  };

  let dragging = false;
  let moved = false;
  let downTarget: EventTarget | null = null;
  let startX = 0;
  let startY = 0;
  let startPanX = 0;
  let startPanY = 0;
  let pointerId = -1;

  stage.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    dragging = true;
    moved = false;
    downTarget = e.target;
    startX = e.clientX;
    startY = e.clientY;
    startPanX = panX;
    startPanY = panY;
    pointerId = e.pointerId;
    stage.setPointerCapture(e.pointerId);
    stage.classList.add("dragging");
  });

  stage.addEventListener("pointermove", (e) => {
    if (!dragging || e.pointerId !== pointerId) return;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    if (!moved && Math.abs(dx) + Math.abs(dy) > 3) moved = true;
    if (moved) {
      panX = startPanX + dx;
      panY = startPanY + dy;
      render();
    }
  });

  const finishDrag = (e: PointerEvent): void => {
    if (!dragging || e.pointerId !== pointerId) return;
    dragging = false;
    pointerId = -1;
    stage.classList.remove("dragging");
    if (stage.hasPointerCapture(e.pointerId)) {
      stage.releasePointerCapture(e.pointerId);
    }
    if (!moved && downTarget === stage) {
      close();
    }
  };
  stage.addEventListener("pointerup", finishDrag);
  stage.addEventListener("pointercancel", (e) => {
    if (!dragging || e.pointerId !== pointerId) return;
    dragging = false;
    pointerId = -1;
    stage.classList.remove("dragging");
  });

  overlay.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      if (!naturalW || !naturalH) return;
      const factor = Math.exp(-e.deltaY * 0.0015);
      zoomBy(factor, e.clientX, e.clientY);
    },
    { passive: false },
  );

  overlay.addEventListener("dblclick", (e) => {
    if (e.target !== image) return;
    e.preventDefault();
    if (zoom === 1) zoomBy(2, e.clientX, e.clientY);
    else resetFit();
  });

  const zoomOut = (): void => zoomBy(1 / ZOOM_STEP);
  const zoomIn = (): void => zoomBy(ZOOM_STEP);

  hud.append(
    button("−", "Zoom out (-)", zoomOut),
    zoomLabel,
    button("+", "Zoom in (+)", zoomIn),
    button("Fit", "Fit to window (0)", resetFit),
    button("×", "Close (Esc)", () => close()),
  );

  const caption = document.createElement("div");
  caption.className = "lightbox-caption";
  caption.textContent = alt;

  const hint = document.createElement("div");
  hint.className = "lightbox-hint";
  hint.textContent = "Scroll or +/− to zoom · Drag or arrow keys to move · Esc to close";

  const onKey = (e: KeyboardEvent): void => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close();
    } else if (e.key === "+" || e.key === "=") {
      e.preventDefault();
      e.stopPropagation();
      zoomIn();
    } else if (e.key === "-" || e.key === "_") {
      e.preventDefault();
      e.stopPropagation();
      zoomOut();
    } else if (e.key === "0") {
      e.preventDefault();
      e.stopPropagation();
      resetFit();
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      e.stopPropagation();
      panBy(-PAN_STEP, 0);
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      e.stopPropagation();
      panBy(PAN_STEP, 0);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      e.stopPropagation();
      panBy(0, -PAN_STEP);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      e.stopPropagation();
      panBy(0, PAN_STEP);
    } else if (e.key === "Tab") {
      trapTabKey(overlay, e);
    }
  };

  const onResize = (): void => {
    render();
  };

  const close = (): void => {
    if (current?.overlay !== overlay) return;
    current = undefined;
    window.removeEventListener("keydown", onKey, true);
    window.removeEventListener("resize", onResize);
    overlay.remove();
    if (previousFocus?.isConnected) previousFocus.focus();
  };

  const state: LightboxState = { overlay, onKey, onResize, close };
  current = state;

  stage.append(image);
  overlay.append(stage, hud, caption, hint);
  document.body.append(overlay);
  window.addEventListener("keydown", onKey, true);
  window.addEventListener("resize", onResize);
  overlay.focus({ preventScroll: true });

  let revealed = false;
  const reveal = (): void => {
    if (revealed) return;
    revealed = true;
    naturalW = image.naturalWidth || 1;
    naturalH = image.naturalHeight || 1;
    image.classList.add("loaded");
    resetFit();
  };

  image.addEventListener("load", reveal, { once: true });
  image.addEventListener(
    "error",
    () => {
      caption.textContent = alt
        ? `Image could not be loaded: ${alt}`
        : "Image could not be loaded";
      caption.classList.add("error");
      hint.hidden = true;
    },
    { once: true },
  );
  if (image.complete && image.naturalWidth > 0) reveal();
}
