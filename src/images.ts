// Rewrites the local image paths of the rendered preview to the
// seedown-img:// scheme, which the Go side serves (internal/images).
// Remote and data URLs pass through untouched.

const SCHEME = "seedown-img";

function isExternal(src: string): boolean {
  return (
    /^(https?:|data:|blob:|mailto:|[?#])/i.test(src) ||
    src.startsWith("//") ||
    src.startsWith(`${SCHEME}:`)
  );
}

/**
 * resolveLocalPath resolves src against baseDir, the directory of the
 * Markdown file, and returns the absolute path. It returns "" when the
 * path is empty, not local, or climbs above the filesystem root.
 */
export function resolveLocalPath(baseDir: string, src: string): string {
  let path = src.trim();
  if (path.startsWith("file://")) {
    try {
      path = new URL(path).pathname;
    } catch {
      return "";
    }
  }
  if (!path) return "";
  path = path.replace(/\\/g, "/");

  let root = "";
  if (path.startsWith("/")) {
    root = "/";
  } else if (/^[A-Za-z]:\//.test(path)) {
    // Windows absolute: the drive letter rides along as a segment.
  } else {
    baseDir = baseDir.replace(/\\/g, "/").replace(/\/+$/, "");
    if (!baseDir) return "";
    path = `${baseDir}/${path}`;
    if (baseDir.startsWith("/")) root = "/";
  }

  const parts: string[] = [];
  for (const seg of path.split("/")) {
    if (seg === "" || seg === ".") continue;
    if (seg === "..") {
      const up = parts.pop();
      if (up === undefined) return ""; // climbs above the root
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
