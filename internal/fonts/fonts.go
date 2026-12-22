// Package fonts lists the font families installed on the system.
package fonts

import (
	"bufio"
	"bytes"
	"io/fs"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"sort"
	"strings"

	"golang.org/x/image/font/sfnt"
)

// FontService lists the system font families offered by the settings dialog.
type FontService struct{}

// List returns the installed font family names, sorted and without
// duplicates. On Linux it asks fontconfig first and scans the font
// directories when fontconfig is unavailable; elsewhere it scans the
// platform's font directories. Unreadable fonts and directories are skipped.
func (FontService) List() []string {
	var families []string
	if runtime.GOOS == "linux" {
		if names, ok := fontconfigFamilies(); ok {
			families = names
		}
	}
	if families == nil {
		families = scanFontDirs()
	}
	return uniqueSorted(families)
}

// fontconfigFamilies asks fc-list for the family names. It reports false when
// fc-list is missing, fails or finds no fonts, so the caller can fall back to
// scanning the directories.
func fontconfigFamilies() ([]string, bool) {
	out, err := exec.Command("fc-list", "--format=%{family}\n").Output()
	if err != nil {
		return nil, false
	}
	var families []string
	scanner := bufio.NewScanner(bytes.NewReader(out))
	scanner.Buffer(make([]byte, 0, 64*1024), 1024*1024)
	for scanner.Scan() {
		families = append(families, splitFamilies(scanner.Text())...)
	}
	if scanner.Err() != nil {
		return nil, false
	}
	cleaned := uniqueSorted(families)
	if len(cleaned) == 0 {
		return nil, false
	}
	return cleaned, true
}

// splitFamilies splits one fc-list family line into its comma-separated
// family names, keeping escaped commas inside a name.
func splitFamilies(line string) []string {
	var families []string
	var current strings.Builder
	escaped := false
	for _, r := range line {
		switch {
		case escaped:
			current.WriteRune(r)
			escaped = false
		case r == '\\':
			escaped = true
		case r == ',':
			families = append(families, current.String())
			current.Reset()
		default:
			current.WriteRune(r)
		}
	}
	if escaped {
		current.WriteRune('\\')
	}
	families = append(families, current.String())
	return families
}

// scanFontDirs reads the family names of every supported font file in the
// system and user font directories.
func scanFontDirs() []string {
	var families []string
	for _, dir := range fontDirs() {
		_ = filepath.WalkDir(dir, func(path string, d fs.DirEntry, err error) error {
			if err != nil {
				return nil
			}
			if d.IsDir() {
				return nil
			}
			switch strings.ToLower(filepath.Ext(path)) {
			case ".ttf", ".otf", ".ttc", ".otc":
				families = append(families, familiesFromFontFile(path)...)
			}
			return nil
		})
	}
	return families
}

// fontDirs returns the directories the platform installs system and user
// fonts in.
func fontDirs() []string {
	home, _ := os.UserHomeDir()
	var dirs []string
	switch runtime.GOOS {
	case "linux":
		data := os.Getenv("XDG_DATA_HOME")
		if data == "" && home != "" {
			data = filepath.Join(home, ".local", "share")
		}
		if data != "" {
			dirs = append(dirs, filepath.Join(data, "fonts"))
		}
		if home != "" {
			dirs = append(dirs, filepath.Join(home, ".fonts"))
		}
		dirs = append(dirs, "/usr/local/share/fonts", "/usr/share/fonts")
	case "darwin":
		if home != "" {
			dirs = append(dirs, filepath.Join(home, "Library", "Fonts"))
		}
		dirs = append(dirs, "/Library/Fonts", "/System/Library/Fonts")
	case "windows":
		if windir := os.Getenv("WINDIR"); windir != "" {
			dirs = append(dirs, filepath.Join(windir, "Fonts"))
		}
		if local := os.Getenv("LOCALAPPDATA"); local != "" {
			dirs = append(dirs, filepath.Join(local, "Microsoft", "Windows", "Fonts"))
		}
	}
	return dirs
}

// familiesFromFontFile reads the family names of a TTF, OTF or font
// collection file. It prefers the typographic family and falls back to the
// legacy family name.
func familiesFromFontFile(path string) []string {
	f, err := os.Open(path)
	if err != nil {
		return nil
	}
	defer func() { _ = f.Close() }()

	var fonts []*sfnt.Font
	switch strings.ToLower(filepath.Ext(path)) {
	case ".ttc", ".otc":
		collection, err := sfnt.ParseCollectionReaderAt(f)
		if err != nil {
			return nil
		}
		for i := 0; i < collection.NumFonts(); i++ {
			font, err := collection.Font(i)
			if err == nil {
				fonts = append(fonts, font)
			}
		}
	default:
		font, err := sfnt.ParseReaderAt(f)
		if err != nil {
			return nil
		}
		fonts = append(fonts, font)
	}

	var names []string
	var buf sfnt.Buffer
	for _, font := range fonts {
		for _, id := range []sfnt.NameID{sfnt.NameIDTypographicFamily, sfnt.NameIDFamily} {
			name, err := font.Name(&buf, id)
			if err != nil {
				continue
			}
			name = strings.TrimSpace(strings.ReplaceAll(name, "\x00", ""))
			if name != "" {
				names = append(names, name)
				break
			}
		}
	}
	return names
}

// uniqueSorted trims, deduplicates and case-insensitively sorts family names.
func uniqueSorted(names []string) []string {
	seen := make(map[string]struct{}, len(names))
	result := make([]string, 0, len(names))
	for _, name := range names {
		name = strings.TrimSpace(name)
		if name == "" {
			continue
		}
		key := strings.ToLower(name)
		if _, ok := seen[key]; ok {
			continue
		}
		seen[key] = struct{}{}
		result = append(result, name)
	}
	sort.Slice(result, func(i, j int) bool {
		a := strings.ToLower(result[i])
		b := strings.ToLower(result[j])
		if a != b {
			return a < b
		}
		return result[i] < result[j]
	})
	return result
}
