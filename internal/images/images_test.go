package images

import (
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func serveURL(doc, src string) string {
	q := url.Values{}
	if doc != "" {
		q.Set("doc", doc)
	}
	q.Set("src", src)
	return "/?" + q.Encode()
}

func fileURL(path string) string {
	p := filepath.ToSlash(path)
	if !strings.HasPrefix(p, "/") {
		p = "/" + p
	}
	return (&url.URL{Scheme: "file", Path: p}).String()
}

func TestServe(t *testing.T) {
	dir := t.TempDir()
	img := filepath.Join(dir, "pic.png")
	if err := os.WriteFile(img, []byte("png data"), 0o644); err != nil {
		t.Fatal(err)
	}
	dots := filepath.Join(dir, "a..b.png")
	if err := os.WriteFile(dots, []byte("png data"), 0o644); err != nil {
		t.Fatal(err)
	}
	space := filepath.Join(dir, "a b.png")
	if err := os.WriteFile(space, []byte("png data"), 0o644); err != nil {
		t.Fatal(err)
	}
	sub := filepath.Join(dir, "sub")
	if err := os.Mkdir(sub, 0o755); err != nil {
		t.Fatal(err)
	}
	text := filepath.Join(dir, "notes.txt")
	if err := os.WriteFile(text, []byte("plain"), 0o644); err != nil {
		t.Fatal(err)
	}
	svg := filepath.Join(dir, "vector.svg")
	if err := os.WriteFile(svg, []byte("<svg xmlns='http://www.w3.org/2000/svg'/>"), 0o644); err != nil {
		t.Fatal(err)
	}
	doc := filepath.Join(dir, "doc.md")

	tests := []struct {
		name string
		doc  string
		src  string
		code int
	}{
		{"relative to document", doc, "pic.png", 200},
		{"dot relative", doc, "./pic.png", 200},
		{"inside subdirectory", doc, "sub/../pic.png", 200},
		{"query and fragment stripped", doc, "pic.png?v=1#top", 200},
		{"percent escaped name", doc, "a%20b.png", 200},
		{"dots in file name", doc, "a..b.png", 200},
		{"absolute path", "", img, 200},
		{"file URL", "", fileURL(img), 200},
		{"missing file", doc, "nope.png", 404},
		{"relative without document", "", "pic.png", 400},
		{"empty src", doc, "", 400},
		{"climbs above root", "/doc.md", strings.Repeat("../", 6) + "pic.png", 400},
		{"directory", "", dir, 400},
		{"not an image", "", text, 400},
		{"script image", "", svg, 400},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			u := serveURL(tt.doc, tt.src)
			rec := httptest.NewRecorder()
			Serve(rec, httptest.NewRequest("GET", u, nil))
			if rec.Code != tt.code {
				t.Errorf("Serve(%q) = %d, want %d", u, rec.Code, tt.code)
			}
		})
	}
}

func TestServeRejectsNonGet(t *testing.T) {
	for _, method := range []string{"POST", "PUT", "DELETE", "HEAD"} {
		rec := httptest.NewRecorder()
		Serve(rec, httptest.NewRequest(method, serveURL("", "pic.png"), nil))
		if rec.Code != http.StatusMethodNotAllowed {
			t.Errorf("Serve with %s = %d, want %d", method, rec.Code, http.StatusMethodNotAllowed)
		}
	}
}

func TestResolveLocal(t *testing.T) {
	tests := []struct {
		name    string
		baseDir string
		src     string
		want    string
		ok      bool
	}{
		{"POSIX relative", "/home/user/docs", "pic.png", "/home/user/docs/pic.png", true},
		{"POSIX parent", "/home/user/docs", "../pic.png", "/home/user/pic.png", true},
		{"POSIX absolute", "/home/user/docs", "/images/pic.png", "/images/pic.png", true},
		{"POSIX file URL", "/home/user/docs", "file:///images/pic.png", "/images/pic.png", true},
		{"UNC path", "/home/user/docs", "//server/share/pic.png", "//server/share/pic.png", true},
		{"POSIX root base", "/", "pic.png", "/pic.png", true},
		{"climbs above POSIX root", "/home/user", "../../../pic.png", "", false},
		{"empty source", "/home/user/docs", "", "", false},
		{"only query", "/home/user/docs", "?v=1", "", false},
		{"percent decoded", "/home/user/docs", "a%20b.png", "/home/user/docs/a b.png", true},
		{"query and fragment stripped", "/home/user/docs", "pic.png?v=1#top", "/home/user/docs/pic.png", true},
		{"no base relative", "", "pic.png", "", false},
		{"no base absolute", "", "/pic.png", "/pic.png", true},
		{"Windows relative", `C:\docs`, "pic.png", "C:/docs/pic.png", true},
		{"Windows drive root base", `C:\`, "pic.png", "C:/pic.png", true},
		{"Windows leading slash", `C:\docs`, "/pic.png", "C:/pic.png", true},
		{"Windows other drive", `C:\docs`, "D:/pic.png", "D:/pic.png", true},
		{"Windows drive relative rejected", `C:\docs`, "D:pic.png", "", false},
		{"Windows parent", `C:\docs`, `..\pic.png`, "C:/pic.png", true},
		{"Windows above drive", `C:\docs`, `..\..\pic.png`, "", false},
		{"Windows UNC path", `C:\docs`, `\\server\share\pic.png`, "//server/share/pic.png", true},
		{"Windows file URL", `C:\docs`, "file:///D:/pic.png", "D:/pic.png", true},
		{"Windows file URL drive host", `C:\docs`, "file://D:/pic.png", "D:/pic.png", true},
		{"relative file URL", "/home/user", "file:pic.png", "/home/user/pic.png", true},
		{"file URL with percent-encoded root", "/home/user", "file:%2Fpic.png", "//pic.png", true},
		{"opaque drive file URL", `C:\docs`, "file:D:/pic.png", "D:/pic.png", true},
		{"UNC file URL", `C:\docs`, "file://server/share/pic.png", "//server/share/pic.png", true},
		{"UNC base relative", "//server/share/docs", "pic.png", "//server/share/docs/pic.png", true},
		{"UNC base parent", "//server/share/docs", "../pic.png", "//server/share/pic.png", true},
		{"UNC base above share", "//server/share/docs", "../../pic.png", "", false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, err := resolveLocal(tt.baseDir, tt.src)
			if (err == nil) != tt.ok {
				t.Fatalf("resolveLocal(%q, %q) error = %v, want ok %v", tt.baseDir, tt.src, err, tt.ok)
			}
			if got != tt.want {
				t.Errorf("resolveLocal(%q, %q) = %q, want %q", tt.baseDir, tt.src, got, tt.want)
			}
		})
	}
}
