// Tab lifecycle: opening, saving and closing the documents the user
// works on. The backend owns the file dialogs, encodings and newlines;
// the tab remembers what a file needs to be saved with.

import {
  FileService,
  type OpenedFile,
} from "./mygo";
import { addTab, activeTab, notify, removeTab, tabs, type Tab } from "./state";
import { getSettings } from "./settings";
import { createState } from "./editor";
import { alertError, confirmUnsaved } from "./modal";

/** tabTitle returns the name the tab shows. */
export function tabTitle(tab: Tab): string {
  if (!tab.path) return "Untitled";
  const parts = tab.path.replace(/\\/g, "/").split("/");
  return parts[parts.length - 1] || tab.path;
}

/** newTab opens an untitled tab holding content. */
export function newTab(content = ""): Tab {
  return addTab({
    path: "",
    encoding: "utf-8",
    newline: getSettings().defaultNewline,
    state: createState(content),
    scrollTop: 0,
    dirty: false,
  });
}

/** addOpenedFile opens a file read from disk in a new tab. */
function addOpenedFile(file: OpenedFile): void {
  addTab({
    path: file.path,
    encoding: file.encoding,
    newline: file.newline,
    state: createState(file.content),
    scrollTop: 0,
    dirty: false,
  });
}

/** openFiles asks the user for files and opens each in a tab. */
export async function openFiles(): Promise<void> {
  let files: OpenedFile[];
  try {
    files = await FileService.open();
  } catch (err) {
    await alertError("Open Failed", String(err));
    return;
  }
  for (const file of files) addOpenedFile(file);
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
  const results = await Promise.allSettled(
    paths.map((path) => FileService.read(path)),
  );
  for (let i = 0; i < results.length; i++) {
    const result = results[i]!;
    if (result.status === "fulfilled") {
      addOpenedFile(result.value);
    } else {
      await alertError("Open Failed", String(result.reason));
    }
  }
}

/** saveTab writes the tab's content with its encoding and newline. */
export async function saveTab(tab: Tab): Promise<boolean> {
  if (!tab.path) return saveTabAs(tab);
  try {
    await FileService.save({
      path: tab.path,
      content: tab.state.doc.toString(),
      encoding: tab.encoding,
      newline: tab.newline,
    });
  } catch (err) {
    await alertError("Save Failed", String(err));
    return false;
  }
  tab.dirty = false;
  notify();
  return true;
}

/** saveTabAs asks where to write the tab's content. */
export async function saveTabAs(tab: Tab): Promise<boolean> {
  let path: string;
  try {
    path = await FileService.saveAs({
      path: tab.path || "Untitled.md",
      content: tab.state.doc.toString(),
      encoding: tab.encoding,
      newline: tab.newline,
    });
  } catch (err) {
    await alertError("Save As Failed", String(err));
    return false;
  }
  if (!path) return false; // the user canceled the dialog
  tab.path = path;
  tab.dirty = false;
  notify();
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
      `Save changes to “${tabTitle(tab)}” before closing?`,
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
