/** tabTitle returns the name the tab shows: the file name, or
 * Untitled while the tab has no path yet. */
export function tabTitle(path: string): string {
  if (!path) return "Untitled";
  const cut = Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\"));
  return path.slice(cut + 1) || path;
}
