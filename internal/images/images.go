// Package images serves local image files to the preview through the
// seedown-img:// protocol.
//
// The frontend rewrites the src of every local image in the rendered
// Markdown to Scheme://localhost/?p=<absolute path>; the handler here reads
// the file and streams it back. Relative paths are resolved to absolutes by
// the frontend against the directory of the Markdown file, so the handler
// only accepts absolute paths to existing regular files.
package images

import (
	"log"
	"net/http"
	"os"
	"path/filepath"
	"strings"

	"github.com/egoist/mygo"
)

// Scheme is the URL scheme the preview loads local images from.
const Scheme = "seedown-img"

// Register registers the protocol handler. Call it before creating the
// windows whose pages load Scheme URLs.
func Register() error {
	return mygo.Protocol.Handle(Scheme, http.HandlerFunc(Serve))
}

// Serve writes the image file named by the p query parameter. Paths must
// be absolute, contain no ".." element, and name an existing regular file
// whose extension is a raster image one, so the preview cannot pull
// arbitrary files such as keys or run script-bearing documents.
func Serve(w http.ResponseWriter, r *http.Request) {
	path := r.URL.Query().Get("p")
	if path == "" {
		http.Error(w, "an image request needs a p parameter", http.StatusBadRequest)
		return
	}
	for _, part := range strings.FieldsFunc(path, func(r rune) bool { return r == '/' || r == '\\' }) {
		if part == ".." {
			http.Error(w, "an image path may not contain a \"..\" element", http.StatusBadRequest)
			return
		}
	}
	path = filepath.Clean(path)
	if !filepath.IsAbs(path) {
		http.Error(w, "an image path must be absolute", http.StatusBadRequest)
		return
	}
	switch strings.ToLower(filepath.Ext(path)) {
	case ".png", ".jpg", ".jpeg", ".gif", ".webp", ".bmp", ".ico", ".avif":
	default:
		http.Error(w, "not an image file", http.StatusBadRequest)
		return
	}
	info, err := os.Stat(path)
	if err != nil {
		http.Error(w, "no such image", http.StatusNotFound)
		return
	}
	if !info.Mode().IsRegular() {
		http.Error(w, "not an image file", http.StatusBadRequest)
		return
	}
	f, err := os.Open(path)
	if err != nil {
		http.Error(w, "cannot open image", http.StatusForbidden)
		return
	}
	defer func() {
		if err := f.Close(); err != nil {
			log.Printf("close %s: %v", path, err)
		}
	}()
	// ServeContent picks the content type from the file name and answers
	// range requests.
	http.ServeContent(w, r, info.Name(), info.ModTime(), f)
}
