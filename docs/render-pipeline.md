# Render pipeline

The Go side renders the Markdown: `DocumentService.Render` turns the
source into the preview pane's HTML through `internal/markdown`
(goldmark with GFM, footnotes and the math extension, chroma code
colors). Raw HTML is omitted and dangerous URLs are neutralized on the
Go side.
The renderer stamps every heading with its source line as `data-line`,
which the outline uses to scroll the preview, and stamps top-level
blocks (plus the items of a top-level list, which render as one tall
element) with their first source line as `data-src-line`, which scroll
sync maps through.

`preview.ts` inserts the returned HTML into the pane and renders its
math: every `.math-inline` and `.math-block` element carries the
HTML-escaped math source as its text, and `math-render.ts` uses KaTeX
to render it back into the element, keeping the source text when a
formula cannot be parsed. The whole preview stack is a dynamic import,
keeping it out of the startup bundle; KaTeX and its stylesheet live in
their own on-demand chunk shared with the editor's formula preview. The
outline learns about each completed render through `onPreviewRendered`.

The build serves only KaTeX's woff2 fonts. A small Vite plugin strips
the woff and ttf fallback sources from KaTeX's stylesheet before the
CSS is processed, which keeps all supported webviews working while
removing those files from the embedded frontend.

# Image protocol

The preview may reference local images, which the webview cannot load
from a page. `internal/images` registers a `seedown-img` protocol
handler; the Go renderer rewrites the `src` of local images to
`seedown-img://localhost/?doc=<document path>&src=<image src>` and
leaves other URL schemes untouched. On Windows WebView2 cannot load a
custom scheme URL from a page, so there the frontend uses
`http://seedown-img.localhost/?doc=<document path>&src=<image src>`,
which the MyGo backend maps back to the scheme. The handler resolves the source
against the document's directory. Resolution strips query and fragment
parts, decodes percent-escape sequences (so a file name that literally
contains `%20` must be written `%2520`), and understands Unix roots,
Windows drive letters, drive-relative leading slashes, `file://` URLs
and UNC shares. The resolved path must be absolute without a `..`
element, restricted to bitmap extensions (SVG is refused as a script
risk) that exist as regular files, and is served with
`http.ServeContent` for Range support. `DocumentService.ImageURL` exposes
the same rewriting to editor-mode image clicks, so the lightbox resolves
local paths exactly like the preview.
