package fileio

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestReadFile(t *testing.T) {
	tests := []struct {
		name     string
		content  []byte
		want     string
		encoding Encoding
		newline  Newline
	}{
		{
			name:     "utf-8 with lf",
			content:  []byte("# Title\n\nbody"),
			want:     "# Title\n\nbody",
			encoding: EncodingUTF8,
			newline:  NewlineLF,
		},
		{
			name:     "utf-8 with bom and crlf",
			content:  append(append([]byte{}, BOM...), "# 标题\r\n\r\n正文\r\n"...),
			want:     "# 标题\r\n\r\n正文\r\n",
			encoding: EncodingUTF8BOM,
			newline:  NewlineCRLF,
		},
		{
			name:     "gbk",
			content:  []byte{0xC4, 0xE3, 0xBA, 0xC3, 0x0A}, // "你好\n" in GBK
			want:     "你好\n",
			encoding: EncodingGB18030,
			newline:  NewlineLF,
		},
		{
			name:     "empty file",
			content:  nil,
			want:     "",
			encoding: EncodingUTF8,
			newline:  NewlineLF,
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			path := filepath.Join(t.TempDir(), "note.md")
			if err := os.WriteFile(path, tt.content, 0o644); err != nil {
				t.Fatal(err)
			}
			got, err := ReadFile(path)
			if err != nil {
				t.Fatalf("ReadFile error = %v", err)
			}
			if got.Path != path {
				t.Errorf("Path = %q, want %q", got.Path, path)
			}
			if got.Content != tt.want {
				t.Errorf("Content = %q, want %q", got.Content, tt.want)
			}
			if got.Encoding != tt.encoding {
				t.Errorf("Encoding = %q, want %q", got.Encoding, tt.encoding)
			}
			if got.Newline != tt.newline {
				t.Errorf("Newline = %q, want %q", got.Newline, tt.newline)
			}
		})
	}
}

func TestReadFileTooLarge(t *testing.T) {
	path := filepath.Join(t.TempDir(), "big.md")
	if err := os.WriteFile(path, make([]byte, MaxFileSize+1), 0o644); err != nil {
		t.Fatal(err)
	}
	if _, err := ReadFile(path); !errors.Is(err, ErrTooLarge) {
		t.Errorf("ReadFile error = %v, want %v", err, ErrTooLarge)
	}
}

func TestReadFileMissing(t *testing.T) {
	if _, err := ReadFile(filepath.Join(t.TempDir(), "gone.md")); err == nil {
		t.Error("ReadFile of a missing file, error = nil, want an error")
	}
}

func TestWriteFile(t *testing.T) {
	tests := []struct {
		name     string
		opts     SaveOptions
		want     []byte
		wantPath string
	}{
		{
			name: "utf-8 lf",
			opts: SaveOptions{Content: "a\nb", Encoding: EncodingUTF8, Newline: NewlineLF},
			want: []byte("a\nb"),
		},
		{
			name: "utf-8 converts to crlf",
			opts: SaveOptions{Content: "a\nb\rc", Encoding: EncodingUTF8, Newline: NewlineCRLF},
			want: []byte("a\r\nb\r\nc"),
		},
		{
			name: "utf-8 bom prepends mark",
			opts: SaveOptions{Content: "hi", Encoding: EncodingUTF8BOM, Newline: NewlineLF},
			want: append(append([]byte{}, BOM...), 'h', 'i'),
		},
		{
			name: "gbk with crlf",
			opts: SaveOptions{Content: "你好\n世界", Encoding: EncodingGBK, Newline: NewlineCRLF},
			want: []byte{0xC4, 0xE3, 0xBA, 0xC3, 0x0D, 0x0A, 0xCA, 0xC0, 0xBD, 0xE7},
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			path := filepath.Join(t.TempDir(), "out.md")
			tt.opts.Path = path
			if err := WriteFile(tt.opts); err != nil {
				t.Fatalf("WriteFile error = %v", err)
			}
			got, err := os.ReadFile(path)
			if err != nil {
				t.Fatal(err)
			}
			if string(got) != string(tt.want) {
				t.Errorf("file = % x, want % x", got, tt.want)
			}
		})
	}
}

func TestWriteFileUnrepresentable(t *testing.T) {
	path := filepath.Join(t.TempDir(), "out.md")
	err := WriteFile(SaveOptions{Path: path, Content: "𠀀", Encoding: EncodingGBK, Newline: NewlineLF})
	if err == nil {
		t.Error("WriteFile of a rune GBK cannot represent, error = nil, want an error")
	}
	if _, statErr := os.Stat(path); !errors.Is(statErr, os.ErrNotExist) {
		t.Errorf("the failed save left a file behind: %v", statErr)
	}
}

func TestWriteFileNeedsPath(t *testing.T) {
	err := WriteFile(SaveOptions{Content: "hi", Encoding: EncodingUTF8, Newline: NewlineLF})
	if err == nil || !strings.Contains(err.Error(), "path") {
		t.Errorf("WriteFile without a path, error = %v, want a path error", err)
	}
}

func TestReadWriteRoundTrip(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "roundtrip.md")

	want := SaveOptions{Path: path, Content: "你好\n世界\n", Encoding: EncodingGBK, Newline: NewlineLF}
	if err := WriteFile(want); err != nil {
		t.Fatalf("WriteFile error = %v", err)
	}
	got, err := ReadFile(path)
	if err != nil {
		t.Fatalf("ReadFile error = %v", err)
	}
	if got.Content != want.Content {
		t.Errorf("Content = %q, want %q", got.Content, want.Content)
	}
	// GBK is a subset of GB18030, so the bytes it writes detect as the
	// superset's encoding.
	if got.Encoding != EncodingGB18030 {
		t.Errorf("Encoding = %q, want %q", got.Encoding, EncodingGB18030)
	}
	if got.Newline != want.Newline {
		t.Errorf("Newline = %q, want %q", got.Newline, want.Newline)
	}
}
