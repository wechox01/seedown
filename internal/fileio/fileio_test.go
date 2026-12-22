package fileio

import (
	"errors"
	"os"
	"path/filepath"
	"runtime"
	"slices"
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

func TestPendingFiles(t *testing.T) {
	svc := FileService{}
	_ = svc.TakePending() // start empty

	AddPending("/tmp/a.md")
	AddPending("/tmp/b.txt")

	got := svc.TakePending()
	want := []string{"/tmp/a.md", "/tmp/b.txt"}
	if !slices.Equal(got, want) {
		t.Errorf("TakePending = %q, want %q", got, want)
	}
	if again := svc.TakePending(); again == nil || len(again) != 0 {
		t.Errorf("TakePending after draining = %#v, want an empty non-nil slice", again)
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

func TestWriteFileKeepsExistingOnError(t *testing.T) {
	path := filepath.Join(t.TempDir(), "out.md")
	if err := os.WriteFile(path, []byte("old"), 0o644); err != nil {
		t.Fatal(err)
	}
	err := WriteFile(SaveOptions{Path: path, Content: "𠀀", Encoding: EncodingGBK, Newline: NewlineLF})
	if err == nil {
		t.Fatal("WriteFile of an unrepresentable rune, error = nil, want an error")
	}
	got, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	if string(got) != "old" {
		t.Errorf("file = %q, want the previous contents", got)
	}
}

func TestWriteFilePreservesMode(t *testing.T) {
	path := filepath.Join(t.TempDir(), "out.md")
	if err := os.WriteFile(path, []byte("old"), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := WriteFile(SaveOptions{Path: path, Content: "new", Encoding: EncodingUTF8, Newline: NewlineLF}); err != nil {
		t.Fatalf("WriteFile error = %v", err)
	}
	info, err := os.Stat(path)
	if err != nil {
		t.Fatal(err)
	}
	if got := info.Mode().Perm(); got != 0o600 {
		t.Errorf("mode = %o, want %o", got, 0o600)
	}
}

func TestWriteFileRefusesReadOnlyFile(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("POSIX permission bits are not portable to Windows")
	}
	path := filepath.Join(t.TempDir(), "out.md")
	if err := os.WriteFile(path, []byte("old"), 0o444); err != nil {
		t.Fatal(err)
	}
	err := WriteFile(SaveOptions{Path: path, Content: "new", Encoding: EncodingUTF8, Newline: NewlineLF})
	if err == nil {
		t.Fatal("WriteFile over a read-only file, error = nil, want an error")
	}
	got, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	if string(got) != "old" {
		t.Errorf("file = %q, want the previous contents", got)
	}
}

func TestWriteFileWritesThroughSymlink(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("creating symlinks needs extra privileges on Windows")
	}
	dir := t.TempDir()
	target := filepath.Join(dir, "target.md")
	if err := os.WriteFile(target, []byte("old"), 0o644); err != nil {
		t.Fatal(err)
	}
	link := filepath.Join(dir, "link.md")
	if err := os.Symlink(target, link); err != nil {
		t.Fatal(err)
	}
	if err := WriteFile(SaveOptions{Path: link, Content: "new", Encoding: EncodingUTF8, Newline: NewlineLF}); err != nil {
		t.Fatalf("WriteFile error = %v", err)
	}
	if info, err := os.Lstat(link); err != nil {
		t.Fatal(err)
	} else if info.Mode()&os.ModeSymlink == 0 {
		t.Error("WriteFile replaced the symlink instead of writing through it")
	}
	got, err := os.ReadFile(target)
	if err != nil {
		t.Fatal(err)
	}
	if string(got) != "new" {
		t.Errorf("target = %q, want %q", got, "new")
	}
}

func TestWriteFileFollowsDanglingSymlink(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("creating symlinks needs extra privileges on Windows")
	}
	dir := t.TempDir()
	target := filepath.Join(dir, "missing.md")
	link := filepath.Join(dir, "link.md")
	if err := os.Symlink("missing.md", link); err != nil {
		t.Fatal(err)
	}
	if err := WriteFile(SaveOptions{Path: link, Content: "new", Encoding: EncodingUTF8, Newline: NewlineLF}); err != nil {
		t.Fatalf("WriteFile error = %v", err)
	}
	if info, err := os.Lstat(link); err != nil {
		t.Fatal(err)
	} else if info.Mode()&os.ModeSymlink == 0 {
		t.Error("WriteFile replaced the dangling symlink")
	}
	got, err := os.ReadFile(target)
	if err != nil {
		t.Fatalf("read the link target: %v", err)
	}
	if string(got) != "new" {
		t.Errorf("target = %q, want %q", got, "new")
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
