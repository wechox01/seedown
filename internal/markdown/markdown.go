// Package markdown renders Markdown documents into the preview pane's
// HTML. It is the Go side of the rendering pipeline in src/preview.ts:
// goldmark with GFM and footnote extensions replaces markdown-it, chroma
// replaces highlight.js, local images are rewritten to the seedown-img
// scheme here, and the source line anchors consumed by scroll sync and
// the outline are stamped during rendering.
//
// Rendering runs through a single package-level goldmark instance. The
// instance is read-only after construction — every parser, transformer
// and renderer registered on it is stateless — so concurrent renders
// are safe; per-render data travels through the parser context.
package markdown

import (
	"bytes"

	"github.com/yuin/goldmark"
	"github.com/yuin/goldmark/extension"
	"github.com/yuin/goldmark/parser"
	"github.com/yuin/goldmark/renderer"
	"github.com/yuin/goldmark/text"
	"github.com/yuin/goldmark/util"
)

// md is the shared goldmark configuration. It carries no per-document
// state: renders pass docPath and the source's line index through the
// parser context under the keys below.
var md = goldmark.New(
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
			util.Prioritized(imageRewriter{}, 100),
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

// Parser context keys of the per-render values.
var (
	docPathKey   = parser.NewContextKey() // path of the document being rendered
	lineIndexKey = parser.NewContextKey() // lineIndex of the source being parsed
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
	pc := parser.NewContext()
	pc.Set(docPathKey, docPath)
	doc := md.Parser().Parse(text.NewReader(source), parser.WithContext(pc))
	var buf bytes.Buffer
	buf.Grow(len(source) + len(source)/4)
	if err := md.Renderer().Render(&buf, source, doc); err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}
