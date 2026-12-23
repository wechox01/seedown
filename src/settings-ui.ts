// The settings dialog: a modal that applies and persists every change
// at once, so it needs no confirm step. Restore Defaults puts the
// factory values back.

import { FontService, type Newline, type Theme } from "./mygo";
import { trapTabKey } from "./modal";
import {
  DEFAULT_SETTINGS,
  FONT_MAX,
  FONT_MIN,
  IMAGE_WIDTH_MAX,
  IMAGE_WIDTH_MIN,
  getSettings,
  updateSettings,
} from "./settings";

let backdrop: HTMLElement | undefined;
let previousFocus: HTMLElement | null = null;
let systemFonts: Promise<string[]> | undefined;

/** fontList caches the system font list, the backend caches it too. */
function fontList(): Promise<string[]> {
  systemFonts ??= FontService.list().catch((err) => {
    systemFonts = undefined;
    throw err;
  });
  return systemFonts;
}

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

  const theme = radioGroup(
    "theme",
    [
      ["system", "System"],
      ["light", "Light"],
      ["dark", "Dark"],
    ],
    getSettings().theme,
    (value) => updateSettings({ theme: value as Theme }),
  );
  grid.append(row("Theme", theme));

  // -- Editor --
  const families = document.createElement("datalist");
  families.id = "system-fonts";
  // The list arrives asynchronously; the inputs stay freely editable, so a
  // slow or failed lookup never blocks choosing a font.
  void fontList()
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
  const font = fontInput(
    "Editor font family",
    getSettings().fontFamily,
    (fontFamily) => updateSettings({ fontFamily }),
  );
  const previewFont = fontInput(
    "Preview font family",
    getSettings().previewFontFamily,
    (previewFontFamily) => updateSettings({ previewFontFamily }),
  );
  grid.append(
    row("Editor font", font),
    row("Preview font", previewFont),
    families,
  );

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

  const imageWidth = document.createElement("input");
  imageWidth.type = "number";
  imageWidth.className = "settings-size";
  imageWidth.min = String(IMAGE_WIDTH_MIN);
  imageWidth.max = String(IMAGE_WIDTH_MAX);
  imageWidth.step = "5";
  imageWidth.setAttribute("aria-label", "Maximum image width in percent");
  imageWidth.value = String(getSettings().imageMaxWidth);
  imageWidth.addEventListener("change", () => {
    const parsed = Number.parseInt(imageWidth.value, 10);
    const pct = Number.isNaN(parsed)
      ? getSettings().imageMaxWidth
      : Math.min(IMAGE_WIDTH_MAX, Math.max(IMAGE_WIDTH_MIN, parsed));
    imageWidth.value = String(pct);
    updateSettings({ imageMaxWidth: pct });
  });
  const percent = document.createElement("span");
  percent.className = "settings-suffix";
  percent.textContent = "%";
  percent.setAttribute("aria-hidden", "true");
  grid.append(row("Image width", imageWidth, percent));

  const openMode = radioGroup(
    "default-mode",
    [
      ["edit", "Edit"],
      ["preview", "Preview"],
    ],
    getSettings().defaultMode,
    (value) => updateSettings({ defaultMode: value }),
  );
  grid.append(row("Open mode", openMode));

  const newline = radioGroup(
    "default-newline",
    [
      ["LF", "LF"],
      ["CRLF", "CRLF"],
    ],
    getSettings().defaultNewline,
    (value) => updateSettings({ defaultNewline: value as Newline }),
  );
  grid.append(row("Newline", newline));

  // -- Footer --
  const reset = document.createElement("button");
  reset.type = "button";
  reset.className = "btn";
  reset.textContent = "Restore Defaults";
  reset.addEventListener("click", () => {
    updateSettings({ ...DEFAULT_SETTINGS });
    font.value = getSettings().fontFamily;
    previewFont.value = getSettings().previewFontFamily;
    size.value = String(getSettings().fontSize);
    imageWidth.value = String(getSettings().imageMaxWidth);
    selectRadio(theme, getSettings().theme);
    selectRadio(openMode, getSettings().defaultMode);
    selectRadio(newline, getSettings().defaultNewline);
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

/** fontInput builds a font-family field fed by the system-fonts datalist. */
function fontInput(
  label: string,
  value: string,
  onPick: (family: string) => void,
): HTMLInputElement {
  const input = document.createElement("input");
  input.type = "text";
  input.className = "settings-font";
  input.placeholder = "Default";
  input.setAttribute("list", "system-fonts");
  input.setAttribute("aria-label", label);
  input.value = value;
  input.addEventListener("change", () => {
    const family = input.value.trim();
    input.value = family;
    onPick(family);
  });
  return input;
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

/** selectRadio checks the option in group whose value matches. */
function selectRadio(group: HTMLElement, value: string): void {
  for (const input of group.querySelectorAll<HTMLInputElement>(
    'input[type="radio"]',
  )) {
    if (input.value === value) input.checked = true;
  }
}
