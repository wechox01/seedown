// The status bar: the active tab's mode, path, newline style, encoding
// and text statistics. Statistics refresh debounced while the user
// types and at once when another tab or mode comes up.

import { activeTab, mode, onChange } from "./state";
import { getSettings, onChange as onSettingsChange } from "./settings";
import { analyzeDocument } from "./analysis";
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
  const doc = tab.state.doc;
  void analyzeDocument(doc).then(
    (analysis) => {
      if (activeTab()?.state.doc !== doc) return;
      charsLabel.textContent = `${analysis.chars} chars`;
      wordsLabel.textContent = `${analysis.words} words`;
    },
    () => {},
  );
}

/** formatPath shows a path with the user's preferred separators. */
function formatPath(path: string): string {
  if (!path) return "Untitled";
  const windows = getSettings().pathFormat === "windows";
  return windows ? path.replace(/\//g, "\\") : path.replace(/\\/g, "/");
}
