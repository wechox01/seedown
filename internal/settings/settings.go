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
	"runtime"
	"sync"

	"seedown/internal/fileio"
)

// FileName is the name of the settings file inside its directory.
const FileName = "settings.json"

// PathFormat formats file paths in the UI.
type PathFormat string

const (
	// PathFormatWindows separates path parts with backslashes.
	PathFormatWindows PathFormat = "windows"
	// PathFormatUnix separates path parts with slashes.
	PathFormatUnix PathFormat = "unix"
)

// Settings are the user's preferences.
type Settings struct {
	// FontFamily is the editor font's family, or "" for the app default.
	FontFamily string `json:"fontFamily"`
	// PreviewFontFamily is the preview's prose font family, or "" for the
	// app default. Code and math keep their own fonts.
	PreviewFontFamily string `json:"previewFontFamily"`
	// FontSize is the editor font's size in pixels.
	FontSize int `json:"fontSize"`
	// PathFormat formats file paths in the UI.
	PathFormat PathFormat `json:"pathFormat"`
	// DefaultNewline is the newline style new files are written in.
	DefaultNewline fileio.Newline `json:"defaultNewline"`
	// TocVisible is whether the outline sidebar is shown. It starts
	// hidden, the way the app always opened.
	TocVisible bool `json:"tocVisible"`
}

const (
	// minFontSize and maxFontSize bound the stored font size.
	minFontSize = 10
	maxFontSize = 32
)

// Defaults returns the settings used when none are stored.
func Defaults() Settings {
	format := PathFormatUnix
	if runtime.GOOS == "windows" {
		format = PathFormatWindows
	}
	return Settings{
		FontFamily:        "",
		PreviewFontFamily: "",
		FontSize:          14,
		PathFormat:        format,
		DefaultNewline:    fileio.NewlineLF,
		TocVisible:        false,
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
// defaults and stores them.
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
		return Settings{}, fmt.Errorf("parse %s: %w", s.path, err)
	}
	return normalize(st), nil
}

// Save stores st, replacing the file atomically.
func (s *SettingsService) Save(st Settings) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.save(st)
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
	if err := tmp.Close(); err != nil {
		return fmt.Errorf("close %s: %w", tmp.Name(), err)
	}
	if err := os.Rename(tmp.Name(), s.path); err != nil {
		return fmt.Errorf("move %s to %s: %w", tmp.Name(), s.path, err)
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
	switch st.PathFormat {
	case PathFormatWindows, PathFormatUnix:
	default:
		st.PathFormat = def.PathFormat
	}
	switch st.DefaultNewline {
	case fileio.NewlineCRLF, fileio.NewlineLF:
	default:
		st.DefaultNewline = def.DefaultNewline
	}
	return st
}
