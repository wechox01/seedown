// Web links open in the system browser instead of navigating the app's
// webview away from the editor.

import { LinkService } from "./mygo";
import { alertError } from "./modal";

/** linkScheme returns the lowercased scheme of href, or "" when it has none. */
function linkScheme(href: string): string {
  const match = /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(href.trim());
  return match ? match[1]!.toLowerCase() : "";
}

/** isWebLink reports whether href is a link the system browser opens. */
export function isWebLink(href: string): boolean {
  const scheme = linkScheme(href);
  return scheme === "http" || scheme === "https" || scheme === "mailto";
}

/** openWebLink opens href with the system's default browser or mail app. */
export function openWebLink(href: string): void {
  void LinkService.open(href).catch((err) => {
    void alertError("Open Link Failed", String(err));
  });
}
