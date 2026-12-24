// The user's preferences: loaded once at startup, applied to the UI and
// persisted on every change. All settings access goes through here, so
// the UI reads the same values.

import { SettingsService, type Settings, type Theme } from "./mygo";
import { alertError } from "./modal";

/** FONT_MIN and FONT_MAX bound the font size in the UI and the backend. */
export const FONT_MIN = 10;
export const FONT_MAX = 32;

/** UI_SIZE_MIN and UI_SIZE_MAX bound the UI font size in the UI and backend. */
export const UI_SIZE_MIN = 10;
export const UI_SIZE_MAX = 18;

/** IMAGE_WIDTH_MIN and IMAGE_WIDTH_MAX bound the image width percentage. */
export const IMAGE_WIDTH_MIN = 10;
export const IMAGE_WIDTH_MAX = 100;

/** The font stack the editor falls back to when no family is set. */
export const DEFAULT_FONT_STACK =
  'ui-monospace, "Cascadia Mono", Consolas, "Noto Sans Mono CJK SC", monospace';

/** The font stack the preview falls back to when no family is set. */
export const DEFAULT_PREVIEW_FONT_STACK =
  'system-ui, -apple-system, "Segoe UI", "Noto Sans", "Noto Sans CJK SC", "PingFang SC", "Microsoft YaHei", sans-serif';

/** The values Restore Defaults puts back. */
export const DEFAULT_SETTINGS: Settings = {
  theme: "system",
  fontFamily: "",
  previewFontFamily: "",
  fontSize: 14,
  uiFontSize: 13,
  imageMaxWidth: 50,
  defaultMode: "edit",
  defaultNewline: "LF",
};

let settings: Settings = { ...DEFAULT_SETTINGS };

type SettingsListener = (patch: Partial<Settings>) => void;
const settingsListeners = new Set<SettingsListener>();

/** onSettingsChanged calls fn after the preferences change with the
 * patch that changed them, and returns an unsubscribe. */
export function onSettingsChanged(fn: SettingsListener): () => void {
  settingsListeners.add(fn);
  return () => settingsListeners.delete(fn);
}

const darkScheme = window.matchMedia("(prefers-color-scheme: dark)");
darkScheme.addEventListener("change", () => {
  if (settings.theme === "system") apply();
});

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
  // Only the preview font family and image width change what the preview
  // renders; other fields like theme or editor font need no re-render.
  for (const fn of settingsListeners) fn(patch);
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

/** apply writes the resolved theme and font variables to the root. */
function apply(): void {
  const root = document.documentElement;
  root.dataset.theme = resolveTheme(settings.theme);
  root.style.setProperty(
    "--editor-font",
    fontStack(settings.fontFamily, DEFAULT_FONT_STACK),
  );
  root.style.setProperty("--editor-font-size", `${settings.fontSize}px`);
  root.style.setProperty("--ui-font-size", `${settings.uiFontSize}px`);
  root.style.setProperty(
    "--preview-font",
    fontStack(settings.previewFontFamily, DEFAULT_PREVIEW_FONT_STACK),
  );
  root.style.setProperty("--image-max-width", `${settings.imageMaxWidth}%`);
}

/** resolveTheme turns system into the concrete light or dark theme. */
function resolveTheme(theme: Theme): "light" | "dark" {
  if (theme === "system") return darkScheme.matches ? "dark" : "light";
  return theme;
}

/** fontStack puts the user's family first and keeps the default as fallback. */
function fontStack(family: string, fallback: string): string {
  return family ? `"${family}", ${fallback}` : fallback;
}
