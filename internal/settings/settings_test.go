package settings

import (
	"encoding/json"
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
	if _, err := os.Stat(filepath.Join(dir, FileName)); err != nil {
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
		Theme:             ThemeDark,
		FontFamily:        "JetBrains Mono",
		PreviewFontFamily: "Noto Serif",
		FontSize:          16,
		UiFontSize:        14,
		ImageMaxWidth:     75,
		DefaultMode:       ModePreview,
		DefaultNewline:    fileio.NewlineCRLF,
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

func TestSaveNormalizesInvalidValues(t *testing.T) {
	dir := t.TempDir()
	svc := NewIn(dir)

	in := Defaults()
	in.FontSize = 99
	in.Theme = "sepia"
	if err := svc.Save(in); err != nil {
		t.Fatalf("Save error = %v", err)
	}
	got, err := svc.Load()
	if err != nil {
		t.Fatalf("Load error = %v", err)
	}
	want := Defaults()
	want.FontSize = maxFontSize
	if got != want {
		t.Errorf("Load = %+v, want %+v", got, want)
	}
}

func TestLoadNormalizesUnknownValues(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, FileName)
	stored := `{"theme":"sepia","fontFamily":"X","previewFontFamily":"Y","fontSize":-3,"uiFontSize":-3,"imageMaxWidth":-3,"defaultMode":"both","defaultNewline":"CR"}`
	if err := os.WriteFile(path, []byte(stored), 0o644); err != nil {
		t.Fatal(err)
	}

	got, err := NewIn(dir).Load()
	if err != nil {
		t.Fatalf("Load error = %v", err)
	}
	def := Defaults()
	want := Settings{Theme: def.Theme, FontFamily: "X", PreviewFontFamily: "Y", FontSize: def.FontSize, UiFontSize: def.UiFontSize, ImageMaxWidth: def.ImageMaxWidth, DefaultMode: def.DefaultMode, DefaultNewline: def.DefaultNewline}
	if got != want {
		t.Errorf("Load = %+v, want %+v", got, want)
	}
}

func TestLoadTheme(t *testing.T) {
	tests := []struct {
		name   string
		stored string
		want   Theme
	}{
		{"missing uses system", `{}`, ThemeSystem},
		{"system", `{"theme":"system"}`, ThemeSystem},
		{"light", `{"theme":"light"}`, ThemeLight},
		{"dark", `{"theme":"dark"}`, ThemeDark},
		{"unknown uses system", `{"theme":"sepia"}`, ThemeSystem},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			dir := t.TempDir()
			path := filepath.Join(dir, FileName)
			if err := os.WriteFile(path, []byte(tt.stored), 0o644); err != nil {
				t.Fatal(err)
			}
			got, err := NewIn(dir).Load()
			if err != nil {
				t.Fatalf("Load error = %v", err)
			}
			if got.Theme != tt.want {
				t.Errorf("Load Theme = %q, want %q", got.Theme, tt.want)
			}
		})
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

func TestLoadClampsUiFontSize(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, FileName)
	if err := os.WriteFile(path, []byte(`{"uiFontSize":99}`), 0o644); err != nil {
		t.Fatal(err)
	}

	got, err := NewIn(dir).Load()
	if err != nil {
		t.Fatalf("Load error = %v", err)
	}
	if got.UiFontSize != maxUiFontSize {
		t.Errorf("Load uiFontSize = %d, want %d", got.UiFontSize, maxUiFontSize)
	}
}

func TestLoadClampsImageMaxWidth(t *testing.T) {
	tests := []struct {
		name   string
		stored string
		want   int
	}{
		{"below the minimum clamps", `{"imageMaxWidth":1}`, minImageWidth},
		{"above the maximum clamps", `{"imageMaxWidth":250}`, maxImageWidth},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			dir := t.TempDir()
			path := filepath.Join(dir, FileName)
			if err := os.WriteFile(path, []byte(tt.stored), 0o644); err != nil {
				t.Fatal(err)
			}
			got, err := NewIn(dir).Load()
			if err != nil {
				t.Fatalf("Load error = %v", err)
			}
			if got.ImageMaxWidth != tt.want {
				t.Errorf("Load imageMaxWidth = %d, want %d", got.ImageMaxWidth, tt.want)
			}
		})
	}
}

func TestLoadUnparsableFile(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, FileName)
	if err := os.WriteFile(path, []byte("not json"), 0o644); err != nil {
		t.Fatal(err)
	}
	svc := NewIn(dir)

	st, err := svc.Load()
	if err != nil {
		t.Fatalf("Load error = %v", err)
	}
	if st != Defaults() {
		t.Errorf("Load = %+v, want the defaults %+v", st, Defaults())
	}
	// The corrupt file is kept as a backup and the defaults replace it.
	if _, err := os.Stat(filepath.Join(dir, backupName)); err != nil {
		t.Errorf("the corrupt file was not kept as %s: %v", backupName, err)
	}
	stored, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	var back Settings
	if err := json.Unmarshal(stored, &back); err != nil {
		t.Fatalf("the defaults were not stored: %v", err)
	}
}

func TestLoadReplacesOldBackup(t *testing.T) {
	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, backupName), []byte("old backup"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, FileName), []byte("not json"), 0o644); err != nil {
		t.Fatal(err)
	}

	if _, err := NewIn(dir).Load(); err != nil {
		t.Fatalf("Load error = %v", err)
	}
	kept, err := os.ReadFile(filepath.Join(dir, backupName))
	if err != nil {
		t.Fatal(err)
	}
	if string(kept) != "not json" {
		t.Errorf("backup holds %q, want the corrupt file's contents", kept)
	}
}
