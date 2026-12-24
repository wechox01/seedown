// The status bar: the active tab's mode, path and text statistics,
// plus the newline style and encoding, whose buttons open menus to
// change how the tab is saved. Statistics refresh debounced while the
// user types and at once when another tab or mode comes up.

import { activeTab, mode, notify, onChange } from "./state";
import { analyzeDocument } from "./analysis";
import type { Text } from "@codemirror/state";
import type { Encoding, Newline } from "./mygo";

const ENCODING_LABEL: Record<Encoding, string> = {
  "utf-8": "UTF-8",
  "utf-8-bom": "UTF-8 BOM",
  "utf-16le": "UTF-16 LE",
  "utf-16be": "UTF-16 BE",
  gb18030: "GB18030",
  gbk: "GBK",
};

const NEWLINES: Newline[] = ["LF", "CRLF", "CR"];
const ENCODINGS: Encoding[] = [
  "utf-8",
  "utf-8-bom",
  "utf-16le",
  "utf-16be",
  "gb18030",
  "gbk",
];

let bar: HTMLElement;
let modeLabel: HTMLElement;
let pathLabel: HTMLElement;
let newlineButton: HTMLButtonElement;
let encodingButton: HTMLButtonElement;
let charsLabel: HTMLElement;
let wordsLabel: HTMLElement;

let shownTabId = 0;
let shownMode = mode;
let shownPath = "";
let refreshTimer = 0;
// analyzedDoc is the document the stats on display belong to; while it
// matches the active doc, no further refresh is needed.
let analyzedDoc: Text | undefined;

// menuAnchor is the status bar button whose menu is open; closeMenu
// takes it down. Only one menu is open at a time.
let menuAnchor: HTMLButtonElement | undefined;
let closeMenu: (refocus?: boolean) => void = () => {};

/** initStatusbar wires the bar to the app state. */
export function initStatusbar(): void {
  bar = document.getElementById("statusbar")!;
  modeLabel = document.getElementById("sb-mode")!;
  pathLabel = document.getElementById("sb-path")!;
  newlineButton = document.getElementById("sb-newline") as HTMLButtonElement;
  encodingButton = document.getElementById("sb-encoding") as HTMLButtonElement;
  charsLabel = document.getElementById("sb-chars")!;
  wordsLabel = document.getElementById("sb-words")!;

  newlineButton.addEventListener("click", () => {
    const tab = activeTab();
    if (!tab) return;
    toggleMenu(
      newlineButton,
      NEWLINES.map((newline) => ({ value: newline, label: newline })),
      tab.newline,
      (newline) => pickNewline(newline),
    );
  });
  encodingButton.addEventListener("click", () => {
    const tab = activeTab();
    if (!tab) return;
    toggleMenu(
      encodingButton,
      ENCODINGS.map((encoding) => ({
        value: encoding,
        label: ENCODING_LABEL[encoding],
      })),
      tab.encoding,
      (encoding) => pickEncoding(encoding),
    );
  });

  onChange(scheduleSync);
  scheduleSync();
}

/**
 * scheduleSync refreshes at once when the tab or the mode changed and
 * debounces the updates that only follow from typing.
 */
function scheduleSync(): void {
  const tab = activeTab();
  if (
    !tab ||
    tab.id !== shownTabId ||
    mode !== shownMode ||
    tab.path !== shownPath
  ) {
    closeMenu();
    window.clearTimeout(refreshTimer);
    refreshNow();
    return;
  }
  if (tab.state.doc === analyzedDoc) return;
  window.clearTimeout(refreshTimer);
  refreshTimer = window.setTimeout(refreshNow, 250);
}

function refreshNow(): void {
  const tab = activeTab();
  bar.hidden = !tab;
  if (!tab) {
    shownTabId = 0;
    analyzedDoc = undefined;
    return;
  }
  shownTabId = tab.id;
  shownMode = mode;
  shownPath = tab.path;
  modeLabel.textContent = mode === "edit" ? "Edit" : "Preview";
  pathLabel.textContent = tab.path || "Untitled";
  pathLabel.title = pathLabel.textContent;
  newlineButton.textContent = tab.newline;
  encodingButton.textContent = ENCODING_LABEL[tab.encoding];
  const doc = tab.state.doc;
  if (doc === analyzedDoc) return; // the stats on display are already current
  analyzedDoc = doc;
  void analyzeDocument(doc).then(
    (analysis) => {
      if (activeTab()?.state.doc !== doc) return;
      charsLabel.textContent = `${analysis.chars} chars`;
      wordsLabel.textContent = `${analysis.words} words`;
    },
    () => {
      if (analyzedDoc === doc) analyzedDoc = undefined; // allow a retry
    },
  );
}

/** pickNewline saves the active tab with the newline style from now on. */
function pickNewline(next: Newline): void {
  const tab = activeTab();
  if (!tab || tab.newline === next) return;
  // The editor normalizes line breaks to LF, so the style lives as tab
  // metadata; the backend converts the content when writing the file.
  tab.newline = next;
  tab.dirty = true; // the file on disk still has the old style
  notify();
  // The doc is unchanged, so the state change would not refresh the bar.
  refreshNow();
}

/** pickEncoding writes the active tab with the encoding from now on. */
function pickEncoding(next: Encoding): void {
  const tab = activeTab();
  if (!tab || tab.encoding === next) return;
  tab.encoding = next;
  tab.dirty = true; // the file on disk still has the old encoding
  notify();
  refreshNow();
}

interface MenuOption<T> {
  value: T;
  label: string;
}

/** toggleMenu opens the dropdown of anchor, or closes it when open. */
function toggleMenu<T>(
  anchor: HTMLButtonElement,
  options: MenuOption<T>[],
  current: T,
  pick: (value: T) => void,
): void {
  if (menuAnchor === anchor) {
    closeMenu();
    return;
  }
  closeMenu();
  const menu = document.createElement("div");
  menu.className = "sb-menu";
  menu.setAttribute("role", "menu");
  let currentItem: HTMLButtonElement | undefined;
  for (const option of options) {
    const item = document.createElement("button");
    item.type = "button";
    item.className = "sb-menu-item";
    item.setAttribute("role", "menuitemradio");
    item.setAttribute("aria-checked", String(option.value === current));
    const check = document.createElement("span");
    check.className = "sb-menu-check";
    check.textContent = option.value === current ? "✓" : "";
    const label = document.createElement("span");
    label.textContent = option.label;
    item.append(check, label);
    item.addEventListener("click", () => {
      closeMenu();
      pick(option.value);
    });
    if (option.value === current) currentItem = item;
    menu.append(item);
  }

  // The bar sits on the window's bottom edge: hang the menu above the
  // anchor, starting at its left edge so it reads as attached to the
  // button. When the menu would overflow the window's right edge, clamp
  // it as far right as possible instead.
  const placeMenu = (): void => {
    const rect = anchor.getBoundingClientRect();
    menu.style.bottom = `${window.innerHeight - rect.top + 4}px`;
    menu.style.left = `${rect.left}px`;
    menu.style.right = "";
    if (rect.left + menu.offsetWidth > window.innerWidth - 8) {
      menu.style.left = "";
      menu.style.right = "8px";
    }
  };

  const onOutside = (e: MouseEvent): void => {
    if (
      e.target instanceof Node &&
      !menu.contains(e.target) &&
      !anchor.contains(e.target)
    )
      closeMenu();
  };
  const onKey = (e: KeyboardEvent): void => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      closeMenu(true);
    }
  };
  const onResize = (): void => placeMenu();

  // closeMenu takes the menu down; only an Escape hands the keyboard
  // back to the anchor, clicks let it fall where the user aimed.
  menuAnchor = anchor;
  anchor.setAttribute("aria-expanded", "true");
  document.body.append(menu);
  placeMenu();
  closeMenu = (refocus = false) => {
    closeMenu = () => {};
    menuAnchor = undefined;
    menu.remove();
    anchor.removeAttribute("aria-expanded");
    if (refocus) anchor.focus();
    window.removeEventListener("mousedown", onOutside, true);
    window.removeEventListener("keydown", onKey, true);
    window.removeEventListener("resize", onResize);
  };
  window.addEventListener("mousedown", onOutside, true);
  window.addEventListener("keydown", onKey, true);
  window.addEventListener("resize", onResize);
  currentItem?.focus();
}
