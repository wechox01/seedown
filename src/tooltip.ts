// The single hover tooltip the preview's links, images and footnotes
// share. It follows the pointer and stays inside the window.

let tip: HTMLDivElement | undefined;
let shown = false;
let text = "";

/** showTooltip displays text near the pointer. */
export function showTooltip(value: string, x: number, y: number): void {
  if (!value) {
    hideTooltip();
    return;
  }
  if (!tip) {
    tip = document.createElement("div");
    tip.className = "hover-tooltip";
    tip.setAttribute("role", "tooltip");
    document.body.append(tip);
  }
  if (!shown || value !== text) {
    text = value;
    tip.textContent = value;
    tip.hidden = false;
    shown = true;
  }
  moveTooltip(x, y);
}

/** moveTooltip places the tooltip beside the pointer, clamped on screen. */
export function moveTooltip(x: number, y: number): void {
  if (!tip || !shown) return;
  const pad = 8;
  const offset = 14;
  const width = tip.offsetWidth;
  const height = tip.offsetHeight;
  let left = x + offset;
  let top = y + offset + 4;
  if (left + width > window.innerWidth - pad) {
    left = Math.max(pad, x - width - offset);
  }
  if (top + height > window.innerHeight - pad) {
    top = Math.max(pad, y - height - offset);
  }
  tip.style.left = `${Math.round(left)}px`;
  tip.style.top = `${Math.round(top)}px`;
}

/** hideTooltip takes the tooltip down. */
export function hideTooltip(): void {
  if (!tip || !shown) return;
  shown = false;
  text = "";
  tip.hidden = true;
}
