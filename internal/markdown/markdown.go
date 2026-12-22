// Package markdown renders Markdown documents into the preview pane's
// HTML. It is the Go side of the rendering pipeline in src/preview.ts:
// goldmark with GFM and footnote extensions replaces markdown-it, chroma
// replaces highlight.js, local images are rewritten to the seedown-img
// scheme here, and the source line anchors consumed by scroll sync and
// the outline are stamped during rendering.
//
// Render builds a fresh goldmark instance per call; its construction
// cost is negligible and it sidesteps the instance's concurrency rules.
package markdown

import (
	"bytes"

	"github.com/yuin/goldmark"
	"github.com/yuin/goldmark/extension"
	"github.com/yuin/goldmark/parser"
	"github.com/yuin/goldmark/renderer"
	"github.com/yuin/goldmark/util"
)

// Render renders the Markdown source into the HTML fragment shown by
// the preview pane. docPath is the path of the document the source
// belongs to, "" when it is untitled; local image sources are rewritten
// against it.
//
// Raw HTML is omitted and dangerous URLs (javascript:, data: other than
// image bitmaps, file: links) are neutralized the way the old
// DOMPurify step was.
func Render(source []byte, docPath string) ([]byte, error) {
	md := goldmark.New(
		goldmark.WithExtensions(
			extension.GFM,
			extension.Footnote,
			newMath(),
		),
		goldmark.WithParserOptions(
			parser.WithBlockParsers(
				util.Prioritized(breakParser{}, breakParserPriority),
			),
			parser.WithASTTransformers(
				util.Prioritized(imageRewriter{docPath: docPath}, 100),
				util.Prioritized(anchors{}, 101),
				util.Prioritized(taskListStyler{}, 102),
			),
		),
		goldmark.WithRendererOptions(
			renderer.WithNodeRenderers(
				util.Prioritized(codeRenderer{}, 100),
				util.Prioritized(mathRenderer{}, 101),
				util.Prioritized(taskRenderer{}, 102),
				util.Prioritized(footnoteListRenderer{}, 103),
			),
		),
	)
	var buf bytes.Buffer
	if err := md.Convert(source, &buf); err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}
