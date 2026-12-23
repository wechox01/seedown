package markdown

import (
	"net/url"
	"regexp"
	"runtime"
	"strings"

	gast "github.com/yuin/goldmark/ast"
	"github.com/yuin/goldmark/parser"
	"github.com/yuin/goldmark/text"

	"seedown/internal/images"
)

var schemeRe = regexp.MustCompile(`^([a-zA-Z][a-zA-Z0-9+.\-]*):`)

// isExternal reports whether src points away from the document's
// directory: query or fragment only, protocol-relative, or carrying a
// scheme other than file:. A one letter scheme is a Windows drive
// (C:\pics\a.png), a local path like any other.
func isExternal(src string) bool {
	if strings.HasPrefix(src, "?") || strings.HasPrefix(src, "#") ||
		strings.HasPrefix(src, "//") {
		return true
	}
	scheme := schemeRe.FindStringSubmatch(src)
	if scheme == nil || len(scheme[1]) == 1 {
		return false
	}
	return !strings.EqualFold(scheme[1], "file")
}

// imageURL returns the URL the internal/images handler resolves src
// from. On Windows the WebView serves custom schemes at
// http://<scheme>.localhost, mirroring the frontend's win32 branch.
// The document's path travels in the query so the rewriter stays
// stateless across concurrent renders.
func imageURL(docPath, src string) string {
	query := url.Values{"doc": {docPath}, "src": {src}}.Encode()
	if runtime.GOOS == "windows" {
		return "http://" + images.Scheme + ".localhost/?" + query
	}
	return images.Scheme + "://localhost/?" + query
}

// ImageURL returns the URL the preview loads src from for the document
// at docPath: local sources are rewritten to the image protocol, remote
// and data sources pass through, and an empty source stays empty. The
// editor uses it to open the same image the preview shows.
func ImageURL(src, docPath string) string {
	if src == "" || isExternal(src) {
		return src
	}
	return imageURL(docPath, src)
}

// imageRewriter rewrites the destination of every local image to the
// seedown-img scheme. Remote and data URLs pass through, and dangerous
// ones are left for the stock image renderer to strip. The document's
// path comes from the parser context, keeping the transformer stateless
// and safe for concurrent renders.
type imageRewriter struct{}

func (imageRewriter) Transform(doc *gast.Document, _ text.Reader, pc parser.Context) {
	docPath, _ := pc.Get(docPathKey).(string)
	_ = gast.Walk(doc, func(n gast.Node, entering bool) (gast.WalkStatus, error) {
		img, ok := n.(*gast.Image)
		if !ok || !entering {
			return gast.WalkContinue, nil
		}
		src := string(img.Destination)
		if src != "" && !isExternal(src) {
			img.Destination = []byte(imageURL(docPath, src))
		}
		return gast.WalkSkipChildren, nil
	})
}
