// Package images serves local image files to the preview through the
// seedown-img:// protocol.
//
// The frontend rewrites the src of every local image in the rendered
// Markdown to Scheme://localhost/?doc=<document path>&src=<image src>; the
// handler here resolves the source against the document's directory, reads
// the file and streams it back. Only existing regular files with a raster
// image extension are served.
package images

import (
	"errors"
	"io/fs"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"strings"

	"github.com/egoist/mygo/protocol"
)

// Scheme is the URL scheme the preview loads local images from.
const Scheme = "seedown-img"

// Register registers the protocol handler. Call it before creating the
// windows whose pages load Scheme URLs.
func Register() error {
	return protocol.Handle(Scheme, http.HandlerFunc(Serve))
}

// Serve writes the image named by the src query parameter, resolved against
// the directory of the document named by doc. The resolved path must be
// absolute, contain no ".." element, and name an existing regular file
// whose extension is a raster image one, so the preview cannot pull
// arbitrary files such as keys or run script-bearing documents.
func Serve(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		http.Error(w, "an image request must be a GET", http.StatusMethodNotAllowed)
		return
	}
	query := r.URL.Query()
	src := query.Get("src")
	if src == "" {
		http.Error(w, "an image request needs a src parameter", http.StatusBadRequest)
		return
	}
	path, err := resolveLocal(dirOf(query.Get("doc")), src)
	if err != nil {
		http.Error(w, "cannot resolve the image path", http.StatusBadRequest)
		return
	}
	// resolveLocal already normalizes the path and rejects ".." elements,
	// so only an absolute path naming a raster image remains to check.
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
	f, err := os.Open(path)
	if err != nil {
		if errors.Is(err, fs.ErrNotExist) {
			http.Error(w, "no such image", http.StatusNotFound)
		} else {
			http.Error(w, "cannot open image", http.StatusForbidden)
		}
		return
	}
	defer func() {
		if err := f.Close(); err != nil {
			log.Printf("close %s: %v", path, err)
		}
	}()
	info, err := f.Stat()
	if err != nil {
		http.Error(w, "cannot open image", http.StatusForbidden)
		return
	}
	if !info.Mode().IsRegular() {
		http.Error(w, "not an image file", http.StatusBadRequest)
		return
	}
	// ServeContent picks the content type from the file name and answers
	// range requests.
	http.ServeContent(w, r, info.Name(), info.ModTime(), f)
}
