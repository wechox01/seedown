// The user's preferences: loaded once at startup, applied to the UI and
// persisted on every change. All settings access goes through here, so
// the tabs, status bar and outline read the same values.

import { SettingsService, type Settings } from "./mygo";
import { alertError } from "./modal";

/** FONT_MIN and FONT_MAX bound the font size in the UI and the backend. */
export const FONT_MIN = 10;
export const FONT_MAX = 32;

/** The font stack the editor falls back to when no family is set. */
export const DEFAULT_FONT_STACK =
  'ui-monospace, "Cascadia Mono", Consolas, "Noto Sans Mono CJK SC", monospace';

/** The font stack the preview falls back to when no family is set. */
export const DEFAULT_PREVIEW_FONT_STACK =
  'system-ui, -apple-system, "Segoe UI", "Noto Sans", "Noto Sans CJK SC", "PingFang SC", "Microsoft YaHei", sans-serif';

/** The values Restore Defaults puts back. */
export const DEFAULT_SETTINGS: Settings = {
  fontFamily: "",
  previewFontFamily: "",
  fontSize: 14,
  pathFormat: navigator.userAgent.includes("Windows") ? "windows" : "unix",
  defaultNewline: "LF",
  tocVisible: false,
};

let settings: Settings = { ...DEFAULT_SETTINGS };

type Listener = () => void;
const listeners = new Set<Listener>();

/** onChange calls fn after every settings change and returns an unsubscribe. */
export function onChange(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** getSettings returns the current preferences. */
export function getSettings(): Settings {
  return settings;
}

/**
 * loadSettings reads the stored preferences once at startup and applies
 * them. A failure leaves the defaults in place.
 */
export async function loadSettings(): Promise<void> {
  try {
    settings = await SettingsService.load();
  } catch (err) {
    settings = { ...DEFAULT_SETTINGS };
    await alertError("Settings Failed", String(err));
  }
  apply();
}

/**
 * updateSettings applies a patch at once and stores it. Saving happens
 * on every change, so the dialog needs no explicit confirm step.
 */
export function updateSettings(patch: Partial<Settings>): void {
  settings = { ...settings, ...patch };
  apply();
  for (const fn of listeners) fn();
  queueSave();
}

let saving = false;
let savePending = false;

/**
 * queueSave stores the settings one write at a time. Rapid changes
 * would otherwise start concurrent writes that can land out of order
 * and leave an older snapshot on disk, so a write still running lets
 * the next one pick up the latest values when it finishes.
 */
function queueSave(): void {
  if (saving) {
    savePending = true;
    return;
  }
  saving = true;
  void SettingsService.save(settings)
    .catch(async (err) => {
      await alertError("Settings Failed", String(err));
    })
    .finally(() => {
      saving = false;
      if (savePending) {
        savePending = false;
        queueSave();
      }
    });
}

/** apply writes the font variables the editor and the preview use. */
function apply(): void {
  const root = document.documentElement;
  root.style.setProperty(
    "--editor-font",
    fontStack(settings.fontFamily, DEFAULT_FONT_STACK),
  );
  root.style.setProperty("--editor-font-size", `${settings.fontSize}px`);
  root.style.setProperty(
    "--preview-font",
    fontStack(settings.previewFontFamily, DEFAULT_PREVIEW_FONT_STACK),
  );
}

/** fontStack puts the user's family first and keeps the default as fallback. */
function fontStack(family: string, fallback: string): string {
  return family ? `"${family}", ${fallback}` : fallback;
}
