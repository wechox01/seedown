// Package settings persists the user's preferences as JSON in their
// configuration directory.
package settings

import (
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"sync"

	"seedown/internal/fileio"
)

// FileName is the name of the settings file inside its directory.
const FileName = "settings.json"

// backupName is the name a corrupt settings file is kept under while the
// defaults take its place.
const backupName = FileName + ".bak"

// Theme selects whether the app follows the system color scheme or
// forces a light or dark one.
type Theme string

const (
	// ThemeSystem follows the operating system's color scheme.
	ThemeSystem Theme = "system"
	// ThemeLight always uses the light theme.
	ThemeLight Theme = "light"
	// ThemeDark always uses the dark theme.
	ThemeDark Theme = "dark"
)

const (
	// ModeEdit opens documents in the editor pane.
	ModeEdit = "edit"
	// ModePreview opens documents in the preview pane.
	ModePreview = "preview"
)

// Settings are the user's preferences.
type Settings struct {
	// Theme is the color theme: follow the system or force light or dark.
	Theme Theme `json:"theme"`
	// FontFamily is the editor font's family, or "" for the app default.
	FontFamily string `json:"fontFamily"`
	// PreviewFontFamily is the preview's prose font family, or "" for the
	// app default. Code and math keep their own fonts.
	PreviewFontFamily string `json:"previewFontFamily"`
	// FontSize is the editor font's size in pixels. Text content such as
	// the editor and the preview derives from it.
	FontSize int `json:"fontSize"`
	// UiFontSize is the app UI's font size in pixels. Interface text
	// derives from it.
	UiFontSize int `json:"uiFontSize"`
	// ImageMaxWidth is the widest preview images render, as a
	// percentage of the preview's text width.
	ImageMaxWidth int `json:"imageMaxWidth"`
	// DefaultMode is the pane a newly opened tab shows.
	DefaultMode string `json:"defaultMode"`
	// DefaultNewline is the newline style new files are written in.
	DefaultNewline fileio.Newline `json:"defaultNewline"`
}

const (
	// minFontSize and maxFontSize bound the stored font size. The
	// frontend mirrors these as FONT_MIN/FONT_MAX in src/settings.ts.
	minFontSize = 10
	maxFontSize = 32
	// minUiFontSize and maxUiFontSize bound the stored UI font size; the
	// frontend mirrors these as UI_SIZE_MIN/UI_SIZE_MAX.
	minUiFontSize = 10
	maxUiFontSize = 18
	// minImageWidth and maxImageWidth bound the stored image width; the
	// frontend mirrors these as IMAGE_WIDTH_MIN/IMAGE_WIDTH_MAX.
	minImageWidth = 10
	maxImageWidth = 100
)

// Defaults returns the settings used when none are stored.
func Defaults() Settings {
	return Settings{
		Theme:             ThemeSystem,
		FontFamily:        "",
		PreviewFontFamily: "",
		FontSize:          14,
		UiFontSize:        13,
		ImageMaxWidth:     50,
		DefaultMode:       ModeEdit,
		DefaultNewline:    fileio.NewlineLF,
	}
}

// Dir returns the directory the settings live in.
func Dir() (string, error) {
	config, err := os.UserConfigDir()
	if err != nil {
		return "", fmt.Errorf("find user config dir: %w", err)
	}
	return filepath.Join(config, "seedown"), nil
}

// SettingsService stores settings in a JSON file.
type SettingsService struct {
	mu   sync.Mutex
	path string
}

// New returns the service storing settings.json in the user's configuration
// directory.
func New() (*SettingsService, error) {
	dir, err := Dir()
	if err != nil {
		return nil, err
	}
	return NewIn(dir), nil
}

// NewIn returns the service storing settings.json in dir.
func NewIn(dir string) *SettingsService {
	return &SettingsService{path: filepath.Join(dir, FileName)}
}

// Path returns the file the settings are stored in.
func (s *SettingsService) Path() string {
	return s.path
}

// Load returns the stored settings. When no file exists yet it returns the
// defaults and stores them. When the file does not parse it is kept as
// FileName.bak when possible and the defaults take its place, so the
// user's data survives under the backup while the app keeps working.
func (s *SettingsService) Load() (Settings, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	data, err := os.ReadFile(s.path)
	if errors.Is(err, fs.ErrNotExist) {
		def := Defaults()
		return def, s.save(def)
	}
	if err != nil {
		return Settings{}, fmt.Errorf("read %s: %w", s.path, err)
	}
	var st Settings
	if err := json.Unmarshal(data, &st); err != nil {
		// An old backup does not matter: the corrupt file replaces it.
		// When the file cannot be kept, leave it untouched for the next
		// attempt instead of overwriting the user's only copy.
		if os.Rename(s.path, filepath.Join(filepath.Dir(s.path), backupName)) == nil {
			def := Defaults()
			return def, s.save(def)
		}
		return Defaults(), nil
	}
	return normalize(st), nil
}

// Save stores st, replacing the file atomically. Invalid fields are
// normalized to their defaults before writing.
func (s *SettingsService) Save(st Settings) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.save(normalize(st))
}

func (s *SettingsService) save(st Settings) error {
	data, err := json.MarshalIndent(st, "", "  ")
	if err != nil {
		return fmt.Errorf("encode settings: %w", err)
	}
	data = append(data, '\n')
	dir := filepath.Dir(s.path)
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return fmt.Errorf("create %s: %w", dir, err)
	}
	tmp, err := os.CreateTemp(dir, FileName+".*")
	if err != nil {
		return fmt.Errorf("create temp file in %s: %w", dir, err)
	}
	defer func() { _ = os.Remove(tmp.Name()) }() // a no-op once the rename moved it
	if _, err := tmp.Write(data); err != nil {
		_ = tmp.Close()
		return fmt.Errorf("write %s: %w", tmp.Name(), err)
	}
	if err := tmp.Chmod(0o644); err != nil {
		_ = tmp.Close()
		return fmt.Errorf("chmod %s: %w", tmp.Name(), err)
	}
	if err := tmp.Sync(); err != nil {
		_ = tmp.Close()
		return fmt.Errorf("sync %s: %w", tmp.Name(), err)
	}
	if err := tmp.Close(); err != nil {
		return fmt.Errorf("close %s: %w", tmp.Name(), err)
	}
	if err := os.Rename(tmp.Name(), s.path); err != nil {
		return fmt.Errorf("move %s to %s: %w", tmp.Name(), s.path, err)
	}
	// Sync the directory so the rename survives a crash too.
	if d, err := os.Open(dir); err == nil {
		_ = d.Sync()
		_ = d.Close()
	}
	return nil
}

// normalize replaces missing and unknown values with the defaults.
func normalize(st Settings) Settings {
	def := Defaults()
	switch {
	case st.FontSize <= 0:
		st.FontSize = def.FontSize
	case st.FontSize < minFontSize:
		st.FontSize = minFontSize
	case st.FontSize > maxFontSize:
		st.FontSize = maxFontSize
	}
	switch {
	case st.UiFontSize <= 0:
		st.UiFontSize = def.UiFontSize
	case st.UiFontSize < minUiFontSize:
		st.UiFontSize = minUiFontSize
	case st.UiFontSize > maxUiFontSize:
		st.UiFontSize = maxUiFontSize
	}
	switch {
	case st.ImageMaxWidth <= 0:
		st.ImageMaxWidth = def.ImageMaxWidth
	case st.ImageMaxWidth < minImageWidth:
		st.ImageMaxWidth = minImageWidth
	case st.ImageMaxWidth > maxImageWidth:
		st.ImageMaxWidth = maxImageWidth
	}
	switch st.Theme {
	case ThemeSystem, ThemeLight, ThemeDark:
	default:
		st.Theme = def.Theme
	}
	switch st.DefaultNewline {
	case fileio.NewlineCRLF, fileio.NewlineLF:
	default:
		st.DefaultNewline = def.DefaultNewline
	}
	switch st.DefaultMode {
	case ModeEdit, ModePreview:
	default:
		st.DefaultMode = def.DefaultMode
	}
	return st
}
