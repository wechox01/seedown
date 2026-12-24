// Rewrites the local image paths of the rendered preview to the
// seedown-img:// scheme, which the Go side serves (internal/images).
// Remote and data URLs pass through untouched.

const SCHEME = "seedown-img";

function isExternal(src: string): boolean {
  if (/^[?#]/.test(src) || src.startsWith("//")) return true;
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(src)?.[1]?.toLowerCase();
  if (!scheme || scheme.length === 1) return false; // no scheme, or a drive
  return scheme !== "file";
}

/** directoryOf returns the directory part of path, or "" when it has none. */
export function directoryOf(path: string): string {
  if (!path) return "";
  const i = Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\"));
  if (i < 0) return "";
  if (i === 0) return path[0]!;
  return path.slice(0, i);
}

/** splitRoot separates a leading root ("/", "//") from the rest of path. */
function splitRoot(path: string): { root: string; rest: string } {
  if (path.startsWith("//")) return { root: "//", rest: path.slice(2) };
  if (path.startsWith("/")) return { root: "/", rest: path.slice(1) };
  return { root: "", rest: path };
}

/**
 * resolveLocalPath resolves src against baseDir, the directory of the
 * Markdown file, and returns the absolute path. It returns "" when the
 * path is empty, not local, or climbs above the filesystem root.
 */
export function resolveLocalPath(baseDir: string, src: string): string {
  let path = src.trim();
  if (!path) return "";
  if (/^file:/i.test(path)) {
    try {
      const url = new URL(path);
      // A host makes it a UNC path: file://server/share/a.png.
      path = url.host ? `//${url.host}${url.pathname}` : url.pathname;
    } catch {
      return "";
    }
  } else {
    path = path.replace(/[?#].*$/, "");
  }
  try {
    path = decodeURIComponent(path);
  } catch {
    // Not percent-encoded: keep the raw path.
  }
  // Browser file URLs put a slash before Windows drive letters.
  if (/^\/[A-Za-z]:\//.test(path)) path = path.slice(1);
  if (!path) return "";
  path = path.replace(/\\/g, "/");

  let root = "";
  const windowsBase = /^[A-Za-z]:/.test(baseDir) || baseDir.startsWith("\\");
  if (/^[A-Za-z]:\//.test(path)) {
    // Windows absolute: the drive letter rides along as a segment.
  } else if (windowsBase && /^[A-Za-z]:/.test(path)) {
    return ""; // a Windows drive-relative path is not a usable location
  } else if (path.startsWith("//")) {
    ({ root, rest: path } = splitRoot(path));
  } else if (path.startsWith("/")) {
    const drive = /^([A-Za-z]:)[\\/]/.exec(baseDir)?.[1];
    if (drive) {
      // On Windows a leading slash is relative to the document's drive.
      path = `${drive}${path}`;
    } else {
      ({ root, rest: path } = splitRoot(path));
    }
  } else {
    const base =
      baseDir.replace(/\\/g, "/").replace(/\/+$/, "") || (baseDir ? "/" : "");
    if (!base) return "";
    const split = splitRoot(base);
    root = split.root;
    path = split.rest ? `${split.rest}/${path}` : path;
  }

  const parts: string[] = [];
  // A drive letter or a UNC share cannot be popped by "..".
  const floor = /^[A-Za-z]:/.test(path) ? 1 : root === "//" ? 2 : 0;
  for (const seg of path.split("/")) {
    if (seg === "" || seg === ".") continue;
    if (seg === "..") {
      if (parts.length <= floor) return ""; // climbs above the root
      parts.pop();
    } else {
      parts.push(seg);
    }
  }
  if (parts.length === 0) return "";
  return root + parts.join("/");
}

/** imageURL returns the scheme URL the Go side serves path from. */
export function imageURL(path: string): string {
  return `${SCHEME}://localhost/?p=${encodeURIComponent(path)}`;
}

/**
 * rewriteLocalImages rewrites the src of every local image in root, in
 * place. Images of untitled documents cannot resolve: they keep their
 * original src.
 */
export function rewriteLocalImages(root: ParentNode, docDir: string): void {
  for (const img of Array.from(root.querySelectorAll("img"))) {
    const src = img.getAttribute("src");
    if (!src || isExternal(src)) continue;
    const path = resolveLocalPath(docDir, src);
    if (path) img.setAttribute("src", imageURL(path));
  }
}
