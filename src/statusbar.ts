// The status bar: the active tab's mode, path, newline style, encoding
// and text statistics. Statistics refresh debounced while the user
// types and at once when another tab or mode comes up.

import type { Text } from "@codemirror/state";
import { activeTab, mode, onChange } from "./state";
import { getSettings, onChange as onSettingsChange } from "./settings";
import type { Encoding } from "./mygo";

const ENCODING_LABEL: Record<Encoding, string> = {
  "utf-8": "UTF-8",
  "utf-8-bom": "UTF-8 BOM",
  gb18030: "GB18030",
  gbk: "GBK",
};

let bar: HTMLElement;
let modeLabel: HTMLElement;
let pathLabel: HTMLElement;
let newlineLabel: HTMLElement;
let encodingLabel: HTMLElement;
let charsLabel: HTMLElement;
let wordsLabel: HTMLElement;

let shownTabId = 0;
let shownMode = mode;
let refresh = 0;

/** Text objects are immutable, so a document's counts are computed once. */
const countsByDoc = new WeakMap<Text, { chars: number; words: number }>();

function countsOf(doc: Text): { chars: number; words: number } {
  let counts = countsByDoc.get(doc);
  if (!counts) {
    counts = countText(doc.toString());
    countsByDoc.set(doc, counts);
  }
  return counts;
}

/** initStatusbar wires the bar to the app state. */
export function initStatusbar(): void {
  bar = document.getElementById("statusbar")!;
  modeLabel = document.getElementById("sb-mode")!;
  pathLabel = document.getElementById("sb-path")!;
  newlineLabel = document.getElementById("sb-newline")!;
  encodingLabel = document.getElementById("sb-encoding")!;
  charsLabel = document.getElementById("sb-chars")!;
  wordsLabel = document.getElementById("sb-words")!;
  onChange(scheduleSync);
  onSettingsChange(refreshNow);
  scheduleSync();
}

/**
 * scheduleSync refreshes at once when the tab or the mode changed and
 * debounces the updates that only follow from typing.
 */
function scheduleSync(): void {
  const tab = activeTab();
  if (!tab || tab.id !== shownTabId || mode !== shownMode) {
    window.clearTimeout(refresh);
    refreshNow();
    return;
  }
  window.clearTimeout(refresh);
  refresh = window.setTimeout(refreshNow, 250);
}

function refreshNow(): void {
  const tab = activeTab();
  bar.hidden = !tab;
  if (!tab) {
    shownTabId = 0;
    return;
  }
  shownTabId = tab.id;
  shownMode = mode;
  modeLabel.textContent = mode === "edit" ? "Edit" : "Preview";
  pathLabel.textContent = formatPath(tab.path);
  pathLabel.title = pathLabel.textContent;
  newlineLabel.textContent = tab.newline;
  encodingLabel.textContent = ENCODING_LABEL[tab.encoding];
  const { chars, words } = countsOf(tab.state.doc);
  charsLabel.textContent = `${chars} chars`;
  wordsLabel.textContent = `${words} words`;
}

/** formatPath shows a path with the user's preferred separators. */
function formatPath(path: string): string {
  if (!path) return "Untitled";
  const windows = getSettings().pathFormat === "windows";
  return windows ? path.replace(/\//g, "\\") : path.replace(/\\/g, "/");
}

/** isCJK reports whether the code point is an East Asian character. */
function isCJK(code: number): boolean {
  return (
    (code >= 0x4e00 && code <= 0x9fff) || // CJK unified ideographs
    (code >= 0x3400 && code <= 0x4dbf) || // extension A
    (code >= 0xf900 && code <= 0xfaff) || // compatibility ideographs
    (code >= 0x20000 && code <= 0x2ebef) || // extensions B to F
    (code >= 0x3040 && code <= 0x30ff) || // kana
    (code >= 0xac00 && code <= 0xd7af) // hangul syllables
  );
}

/** isWordChar reports whether the code point is an ASCII letter or digit. */
function isWordChar(code: number): boolean {
  return (
    (code >= 0x30 && code <= 0x39) ||
    (code >= 0x41 && code <= 0x5a) ||
    (code >= 0x61 && code <= 0x7a)
  );
}

/**
 * countText counts the code points without newlines and the words:
 * every CJK character is one word, and every run of ASCII letters and
 * digits is one word.
 */
export function countText(text: string): { chars: number; words: number } {
  let chars = 0;
  let words = 0;
  let inWord = false;
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0;
    if (code === 0x0a || code === 0x0d) {
      inWord = false; // a newline ends the word it interrupted
      continue;
    }
    chars++;
    if (isCJK(code)) {
      words++;
      inWord = false;
    } else if (isWordChar(code)) {
      if (!inWord) words++;
      inWord = true;
    } else {
      inWord = false;
    }
  }
  return { chars, words };
}
