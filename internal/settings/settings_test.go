package settings

import (
	"os"
	"path/filepath"
	"testing"

	"seedown/internal/fileio"
)

func TestLoadCreatesDefaults(t *testing.T) {
	dir := t.TempDir()
	svc := NewIn(dir)

	st, err := svc.Load()
	if err != nil {
		t.Fatalf("Load error = %v", err)
	}
	if st != Defaults() {
		t.Errorf("Load = %+v, want the defaults %+v", st, Defaults())
	}
	// The defaults are stored, so the file now exists.
	if _, err := os.Stat(svc.Path()); err != nil {
		t.Errorf("the defaults were not stored: %v", err)
	}
}

func TestLoadMissingParentDir(t *testing.T) {
	svc := NewIn(filepath.Join(t.TempDir(), "nested", "seedown"))

	if _, err := svc.Load(); err != nil {
		t.Fatalf("Load error = %v", err)
	}
}

func TestSaveLoadRoundTrip(t *testing.T) {
	dir := t.TempDir()
	svc := NewIn(dir)

	want := Settings{
		FontFamily:        "JetBrains Mono",
		PreviewFontFamily: "Noto Serif",
		FontSize:          16,
		PathFormat:        PathFormatWindows,
		DefaultNewline:    fileio.NewlineCRLF,
		TocVisible:        true,
	}
	if err := svc.Save(want); err != nil {
		t.Fatalf("Save error = %v", err)
	}
	got, err := svc.Load()
	if err != nil {
		t.Fatalf("Load error = %v", err)
	}
	if got != want {
		t.Errorf("Load = %+v, want %+v", got, want)
	}
}

func TestLoadNormalizesUnknownValues(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, FileName)
	stored := `{"fontFamily":"X","previewFontFamily":"Y","fontSize":-3,"pathFormat":"amiga","defaultNewline":"CR"}`
	if err := os.WriteFile(path, []byte(stored), 0o644); err != nil {
		t.Fatal(err)
	}

	got, err := NewIn(dir).Load()
	if err != nil {
		t.Fatalf("Load error = %v", err)
	}
	def := Defaults()
	want := Settings{FontFamily: "X", PreviewFontFamily: "Y", FontSize: def.FontSize, PathFormat: def.PathFormat, DefaultNewline: def.DefaultNewline}
	if got != want {
		t.Errorf("Load = %+v, want %+v", got, want)
	}
}

func TestLoadClampsFontSize(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, FileName)
	if err := os.WriteFile(path, []byte(`{"fontSize":99}`), 0o644); err != nil {
		t.Fatal(err)
	}

	got, err := NewIn(dir).Load()
	if err != nil {
		t.Fatalf("Load error = %v", err)
	}
	if got.FontSize != maxFontSize {
		t.Errorf("Load fontSize = %d, want %d", got.FontSize, maxFontSize)
	}
}

func TestLoadUnparsableFile(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, FileName)
	if err := os.WriteFile(path, []byte("not json"), 0o644); err != nil {
		t.Fatal(err)
	}

	if _, err := NewIn(dir).Load(); err == nil {
		t.Error("Load of an unparsable file, error = nil, want an error")
	}
}
