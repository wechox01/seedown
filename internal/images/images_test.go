package images

import (
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
)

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
	text := filepath.Join(dir, "notes.txt")
	if err := os.WriteFile(text, []byte("plain"), 0o644); err != nil {
		t.Fatal(err)
	}
	svg := filepath.Join(dir, "vector.svg")
	if err := os.WriteFile(svg, []byte("<svg xmlns='http://www.w3.org/2000/svg'/>"), 0o644); err != nil {
		t.Fatal(err)
	}

	tests := []struct {
		name string
		p    string
		code int
	}{
		{"existing file", img, 200},
		{"dots in file name", dots, 200},
		{"missing file", filepath.Join(dir, "nope.png"), 404},
		{"relative path", "pic.png", 400},
		{"empty path", "", 400},
		{"traversal", img + "/../../pic.png", 400},
		{"directory", dir, 400},
		{"not an image", text, 400},
		{"script image", svg, 400},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			url := "/?p=" + tt.p
			rec := httptest.NewRecorder()
			Serve(rec, httptest.NewRequest("GET", url, nil))
			if rec.Code != tt.code {
				t.Errorf("Serve(%q) = %d, want %d", url, rec.Code, tt.code)
			}
		})
	}
}
