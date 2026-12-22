package markdown

import (
	gast "github.com/yuin/goldmark/ast"
	"github.com/yuin/goldmark/renderer"
	"github.com/yuin/goldmark/util"

	extast "github.com/yuin/goldmark/extension/ast"
)

// footnoteListRenderer renders the footnotes section with the class
// names the preview stylesheet expects: the separator hr carries
// footnotes-sep, which goldmark's stock renderer omits. Everything
// else, from footnote-ref links to footnote-backref backlinks, already
// matches.
type footnoteListRenderer struct{}

func (r footnoteListRenderer) RegisterFuncs(reg renderer.NodeRendererFuncRegisterer) {
	reg.Register(extast.KindFootnoteList, r.renderFootnoteList)
}

func (footnoteListRenderer) renderFootnoteList(w util.BufWriter, _ []byte, _ gast.Node, entering bool) (gast.WalkStatus, error) {
	if entering {
		_, _ = w.WriteString("<div class=\"footnotes\" role=\"doc-endnotes\">\n")
		_, _ = w.WriteString("<hr class=\"footnotes-sep\">\n")
		_, _ = w.WriteString("<ol>\n")
	} else {
		_, _ = w.WriteString("</ol>\n</div>\n")
	}
	return gast.WalkContinue, nil
}
