// The settings dialog: a modal that applies and persists every change
// at once, so it needs no confirm step. Restore Defaults puts the
// factory values back.

import { FontService, type Newline, type PathFormat } from "./mygo";
import { trapTabKey } from "./modal";
import {
  DEFAULT_SETTINGS,
  FONT_MAX,
  FONT_MIN,
  getSettings,
  updateSettings,
} from "./settings";

let backdrop: HTMLElement | undefined;
let previousFocus: HTMLElement | null = null;

/** openSettings shows the dialog; it does not stack with itself. */
export function openSettings(): void {
  if (backdrop) return;
  previousFocus =
    document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
  backdrop = build();
  document.body.append(backdrop);
  backdrop.querySelector<HTMLInputElement>(".settings-font")?.focus();
}

function close(): void {
  window.removeEventListener("keydown", onKey, true);
  backdrop?.remove();
  backdrop = undefined;
  if (previousFocus?.isConnected) previousFocus.focus();
  previousFocus = null;
}

function onKey(e: KeyboardEvent): void {
  if (e.key === "Escape") {
    e.preventDefault();
    e.stopPropagation();
    close();
  } else if (backdrop) {
    trapTabKey(backdrop, e);
  }
}

function build(): HTMLElement {
  const root = document.createElement("div");
  root.className = "modal-backdrop";
  root.addEventListener("mousedown", (e) => {
    if (e.target === root) close();
  });
  window.addEventListener("keydown", onKey, true);

  const card = document.createElement("div");
  card.className = "modal settings";
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-modal", "true");
  card.setAttribute("aria-label", "Settings");

  const title = document.createElement("h2");
  title.className = "modal-title";
  title.textContent = "Settings";

  const grid = document.createElement("div");
  grid.className = "settings-grid";

  // -- Editor --
  const font = document.createElement("input");
  font.type = "text";
  font.className = "settings-font";
  font.placeholder = "Default";
  font.setAttribute("list", "system-fonts");
  font.setAttribute("aria-label", "Font family");
  font.value = getSettings().fontFamily;
  const families = document.createElement("datalist");
  families.id = "system-fonts";
  // The list arrives asynchronously; the input stays freely editable, so a
  // slow or failed lookup never blocks choosing a font.
  void FontService.list()
    .then((names) => {
      const options = document.createDocumentFragment();
      for (const name of names) {
        const option = document.createElement("option");
        option.value = name;
        options.append(option);
      }
      families.replaceChildren(options);
    })
    .catch(() => {});
  font.addEventListener("change", () => {
    const family = font.value.trim();
    font.value = family;
    updateSettings({ fontFamily: family });
  });
  grid.append(row("Font", font, families));

  const size = document.createElement("input");
  size.type = "number";
  size.className = "settings-size";
  size.min = String(FONT_MIN);
  size.max = String(FONT_MAX);
  size.step = "1";
  size.setAttribute("aria-label", "Font size in pixels");
  size.value = String(getSettings().fontSize);
  size.addEventListener("change", () => {
    const parsed = Number.parseInt(size.value, 10);
    const px = Number.isNaN(parsed)
      ? getSettings().fontSize
      : Math.min(FONT_MAX, Math.max(FONT_MIN, parsed));
    size.value = String(px);
    updateSettings({ fontSize: px });
  });
  grid.append(row("Font size", size));

  const pathFormat = radioGroup(
    "path-format",
    [
      ["windows", "Windows \\"],
      ["unix", "Unix /"],
    ],
    getSettings().pathFormat,
    (value) => updateSettings({ pathFormat: value as PathFormat }),
  );
  grid.append(row("Path separators", pathFormat));

  const newline = radioGroup(
    "default-newline",
    [
      ["LF", "LF"],
      ["CRLF", "CRLF"],
    ],
    getSettings().defaultNewline,
    (value) => updateSettings({ defaultNewline: value as Newline }),
  );
  grid.append(row("Newline for new files", newline));

  const outline = document.createElement("input");
  outline.type = "checkbox";
  outline.id = "settings-outline";
  outline.checked = getSettings().tocVisible;
  outline.addEventListener("change", () => {
    updateSettings({ tocVisible: outline.checked });
  });
  const outlineLabel = document.createElement("label");
  outlineLabel.className = "settings-check";
  outlineLabel.htmlFor = "settings-outline";
  outlineLabel.textContent = "Show the outline sidebar";
  const outlineRow = document.createElement("div");
  outlineRow.className = "settings-row";
  outlineRow.append(outline, outlineLabel);
  grid.append(outlineRow);

  // -- Footer --
  const reset = document.createElement("button");
  reset.type = "button";
  reset.className = "btn";
  reset.textContent = "Restore Defaults";
  reset.addEventListener("click", () => {
    updateSettings({ ...DEFAULT_SETTINGS });
    font.value = getSettings().fontFamily;
    size.value = String(getSettings().fontSize);
    pathFormat
      .querySelector<HTMLInputElement>(`:scope input[value="${getSettings().pathFormat}"]`)
      ?.click();
    newline
      .querySelector<HTMLInputElement>(`:scope input[value="${getSettings().defaultNewline}"]`)
      ?.click();
    outline.checked = getSettings().tocVisible;
  });

  const done = document.createElement("button");
  done.type = "button";
  done.className = "btn primary";
  done.textContent = "Done";
  done.addEventListener("click", close);

  const footer = document.createElement("div");
  footer.className = "modal-buttons";
  footer.append(reset, done);

  card.append(title, grid, footer);
  root.append(card);
  return root;
}

/** row lays out one labeled setting. */
function row(label: string, control: HTMLElement, ...extra: HTMLElement[]): HTMLElement {
  const name = document.createElement("span");
  name.className = "settings-label";
  name.textContent = label;
  const line = document.createElement("div");
  line.className = "settings-row";
  line.append(name, control, ...extra);
  return line;
}

/** radioGroup builds a labeled radio list that reports its changes. */
function radioGroup(
  name: string,
  options: [string, string][],
  checked: string,
  onPick: (value: string) => void,
): HTMLElement {
  const group = document.createElement("div");
  group.className = "settings-radio";
  group.setAttribute("role", "radiogroup");
  for (const [value, label] of options) {
    const input = document.createElement("input");
    input.type = "radio";
    input.name = name;
    input.value = value;
    input.checked = value === checked;
    input.addEventListener("change", () => {
      if (input.checked) onPick(value);
    });
    const tag = document.createElement("label");
    tag.className = "settings-option";
    tag.textContent = label;
    tag.prepend(input);
    group.append(tag);
  }
  return group;
}
