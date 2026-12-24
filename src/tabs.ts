// Tab lifecycle: opening, saving and closing the documents the user
// works on. The backend owns the file dialogs, encodings and newlines;
// the tab remembers what a file needs to be saved with.

import {
  FileService,
  type Encoding,
  type Newline,
  type OpenedFile,
  type OpenResult,
  type SaveOptions,
} from "./mygo";
import { addTab, activeId, activeTab, notify, removeTab, setActive, tabs, setMode, type Mode, type Tab } from "./state";
import { getSettings } from "./settings";
import { createState } from "./editor";
import { alertError, confirmUnsaved } from "./modal";
import { tabTitle } from "./paths";

/** savingTabs holds the save in flight per tab, so rapid saves cannot
 * overlap: an older write must not land after a newer one. */
const savingTabs = new Map<number, Promise<boolean>>();

/** addDocumentTab opens an untitled or loaded document in a new tab,
    shown in the configured default mode. */
function addDocumentTab(
  path: string,
  encoding: Encoding,
  newline: Newline,
  content: string,
): Tab {
  const tab = addTab({
    path,
    encoding,
    newline,
    state: createState(content),
    scrollTop: 0,
    dirty: false,
  });
  setMode(getSettings().defaultMode as Mode);
  return tab;
}

/** newTab opens an untitled tab holding content. */
export function newTab(content = ""): Tab {
  return addDocumentTab(
    "",
    "utf-8",
    getSettings().defaultNewline,
    content,
  );
}

/** cycleTab activates the neighbor tab in the given direction, wrapping
    around at both ends of the tab bar. */
export function cycleTab(step: 1 | -1): void {
  if (tabs.length < 2) return;
  const i = tabs.findIndex((tab) => tab.id === activeId);
  if (i < 0) return;
  const next = tabs[(i + step + tabs.length) % tabs.length];
  if (!next) return;
  setActive(next.id);
}

/** addOpenedFile opens a file read from disk in a new tab. */
function addOpenedFile(file: OpenedFile): void {
  addDocumentTab(file.path, file.encoding, file.newline, file.content);
}

/** saveOptions describes writing tab's content to path. */
function saveOptions(tab: Tab, path: string): SaveOptions {
  return {
    path,
    content: tab.state.doc.toString(),
    encoding: tab.encoding,
    newline: tab.newline,
  };
}

/** openFiles asks the user for files and opens each readable one in a
 * tab; the files the backend could not read surface in one dialog. */
export async function openFiles(): Promise<void> {
  let result: OpenResult;
  try {
    result = await FileService.open();
  } catch (err) {
    await alertError("Open Failed", String(err));
    return;
  }
  for (const file of result.files) addOpenedFile(file);
  if (result.failed.length) {
    const reasons = result.failed.map((f) => `${f.path}: ${f.reason}`);
    await alertError("Open Failed", reasons.join("\n"));
  }
}

/** openPaths reads each path and opens it in a new tab. */
async function openPaths(paths: string[]): Promise<void> {
  const results = await Promise.allSettled(
    paths.map((path) => FileService.read(path)),
  );
  const failures: string[] = [];
  for (const result of results) {
    if (result.status === "fulfilled") {
      addOpenedFile(result.value);
    } else {
      failures.push(String(result.reason));
    }
  }
  // One dialog for all failures instead of one per file.
  if (failures.length) await alertError("Open Failed", failures.join("\n"));
}

/** isMarkdownPath reports whether path has a Markdown extension. */
function isMarkdownPath(path: string): boolean {
  const lower = path.toLowerCase();
  return lower.endsWith(".md") || lower.endsWith(".markdown");
}

/** openDroppedFiles opens Markdown paths dropped onto the window. */
export async function openDroppedFiles(paths: string[]): Promise<void> {
  const markdown = paths.filter(isMarkdownPath);
  if (markdown.length) await openPaths(markdown);
}

/** openPendingFiles opens the files the system asked the app to open. */
export async function openPendingFiles(): Promise<void> {
  let paths: string[];
  try {
    paths = await FileService.takePending();
  } catch (err) {
    await alertError("Open Failed", String(err));
    return;
  }
  await openPaths(paths);
}

/** serializeSave runs save, waiting for any save of the same tab in
 * flight so writes land in request order. */
async function serializeSave(tab: Tab, save: () => Promise<boolean>): Promise<boolean> {
  const previous = savingTabs.get(tab.id);
  if (previous) await previous.catch(() => {});
  const run = save();
  savingTabs.set(tab.id, run);
  try {
    return await run;
  } finally {
    if (savingTabs.get(tab.id) === run) savingTabs.delete(tab.id);
  }
}

/** saveTab writes the tab's content with its encoding and newline. */
async function saveTab(tab: Tab): Promise<boolean> {
  return serializeSave(tab, () => saveTabNow(tab));
}

/** saveTabNow performs the write; saveTab wraps it with serialization. */
async function saveTabNow(tab: Tab): Promise<boolean> {
  if (!tab.path) return saveTabAsNow(tab);
  // Snapshot the doc before saving: if the user types while the backend
  // writes, the dirty flag reappears and the snapshot identifies it.
  const doc = tab.state.doc;
  try {
    await FileService.save(saveOptions(tab, tab.path));
  } catch (err) {
    await alertError("Save Failed", String(err));
    return false;
  }
  if (tab.state.doc === doc) {
    tab.dirty = false;
    notify();
  }
  return true;
}

/** saveTabAs asks where to write the tab's content. */
async function saveTabAs(tab: Tab): Promise<boolean> {
  return serializeSave(tab, () => saveTabAsNow(tab));
}

/** saveTabAsNow performs the write; saveTabAs wraps it with serialization. */
async function saveTabAsNow(tab: Tab): Promise<boolean> {
  let path: string;
  const doc = tab.state.doc;
  try {
    path = await FileService.saveAs(
      saveOptions(tab, tab.path || "Untitled.md"),
    );
  } catch (err) {
    await alertError("Save As Failed", String(err));
    return false;
  }
  if (!path) return false;
  tab.path = path;
  if (tab.state.doc === doc) {
    tab.dirty = false;
    notify();
  }
  return true;
}

/** saveAllDirty saves every tab with unsaved changes, in tab order. */
export async function saveAllDirty(): Promise<boolean> {
  for (const tab of tabs) {
    if (tab.dirty && !(await saveTab(tab))) return false;
  }
  return true;
}

/** closeTab closes the tab, asking first when it has unsaved changes. */
export async function closeTab(id: number): Promise<void> {
  const tab = tabs.find((t) => t.id === id);
  if (!tab) return;
  if (tab.dirty) {
    const choice = await confirmUnsaved(
      `Save changes to “${tabTitle(tab.path)}” before closing?`,
    );
    if (choice === "cancel") return;
    if (choice === "save" && !(await saveTab(tab))) return;
  }
  removeTab(id);
}

/** closeActiveTab closes the tab the user works in. */
export async function closeActiveTab(): Promise<void> {
  const tab = activeTab();
  if (tab) await closeTab(tab.id);
}

/** saveActiveTab saves the tab the user works in. */
export async function saveActiveTab(): Promise<boolean> {
  const tab = activeTab();
  return tab ? saveTab(tab) : false;
}

/** saveActiveTabAs asks where to save the tab the user works in. */
export async function saveActiveTabAs(): Promise<boolean> {
  const tab = activeTab();
  return tab ? saveTabAs(tab) : false;
}
