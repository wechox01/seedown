// Package fileio opens and saves text files through native dialogs,
// detecting and applying text encodings and newline styles.
package fileio

import (
	"context"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"

	"github.com/egoist/mygo"
)

// MaxFileSize is the largest file Seedown opens.
const MaxFileSize = 10 << 20 // 10 MB

// ErrTooLarge reports a file beyond MaxFileSize.
var ErrTooLarge = errors.New("file too large")

// filters limit the file dialogs to Markdown and text files, with an
// escape hatch for every file.
var filters = []mygo.FileFilter{
	{Name: "Markdown", Extensions: []string{"md", "markdown", "txt"}},
	{Name: "All Files", Extensions: []string{"*"}},
}

// FileService opens and saves files for the frontend.
type FileService struct{}

// OpenedFile is a file the user opened.
type OpenedFile struct {
	Path     string   `json:"path"`
	Content  string   `json:"content"`
	Encoding Encoding `json:"encoding"`
	Newline  Newline  `json:"newline"`
}

// SaveOptions describes a file to write: the UTF-8 text of content, the
// encoding and newline style to write it in.
type SaveOptions struct {
	Path     string   `json:"path"`
	Content  string   `json:"content"`
	Encoding Encoding `json:"encoding"`
	Newline  Newline  `json:"newline"`
}

// Open shows a dialog where the user picks one or more files, and reads
// every one of them. It fails when a file exceeds MaxFileSize.
func (FileService) Open(ctx context.Context) ([]OpenedFile, error) {
	paths, err := mygo.Dialog.Open(mygo.OpenDialogOptions{
		Parent:   mygo.CallerWindow(ctx),
		Title:    "Open",
		Filters:  filters,
		Multiple: true,
	})
	if err != nil {
		return nil, fmt.Errorf("open dialog: %w", err)
	}
	files := make([]OpenedFile, 0, len(paths))
	for _, path := range paths {
		file, err := ReadFile(path)
		if err != nil {
			return nil, err
		}
		files = append(files, file)
	}
	return files, nil
}

// Save writes content to the path of opts in its encoding and newline
// style.
func (FileService) Save(opts SaveOptions) error {
	return WriteFile(opts)
}

// SaveAs asks where to save with a dialog, writes the file there and
// returns the chosen path, or "" when the user canceled.
func (FileService) SaveAs(ctx context.Context, opts SaveOptions) (string, error) {
	path, err := mygo.Dialog.Save(mygo.SaveDialogOptions{
		Parent:      mygo.CallerWindow(ctx),
		Title:       "Save As",
		DefaultPath: filepath.Base(opts.Path),
		Filters:     filters,
	})
	if err != nil {
		return "", fmt.Errorf("save dialog: %w", err)
	}
	if path == "" {
		return "", nil
	}
	opts.Path = path
	if err := WriteFile(opts); err != nil {
		return "", err
	}
	return path, nil
}

// ReadFile reads the file at path, detecting its encoding and newline
// style. The content it returns holds no byte order mark.
func ReadFile(path string) (OpenedFile, error) {
	f, err := os.Open(path)
	if err != nil {
		return OpenedFile{}, fmt.Errorf("open %s: %w", path, err)
	}
	defer func() { _ = f.Close() }()
	info, err := f.Stat()
	if err != nil {
		return OpenedFile{}, fmt.Errorf("stat %s: %w", path, err)
	}
	if info.Size() > MaxFileSize {
		return OpenedFile{}, fmt.Errorf("%w: %s is %d bytes, more than the %d byte limit",
			ErrTooLarge, path, info.Size(), MaxFileSize)
	}
	// Limit the read as well: the file may grow between the stat and the read.
	data, err := io.ReadAll(io.LimitReader(f, MaxFileSize+1))
	if err != nil {
		return OpenedFile{}, fmt.Errorf("read %s: %w", path, err)
	}
	if len(data) > MaxFileSize {
		return OpenedFile{}, fmt.Errorf("%w: %s grew past the %d byte limit while reading",
			ErrTooLarge, path, MaxFileSize)
	}
	enc := Detect(data)
	content, err := Decode(data, enc)
	if err != nil {
		return OpenedFile{}, fmt.Errorf("decode %s: %w", path, err)
	}
	return OpenedFile{
		Path:     path,
		Content:  content,
		Encoding: enc,
		Newline:  DetectNewline(content),
	}, nil
}

// WriteFile writes content to the path of opts in its encoding and newline
// style.
func WriteFile(opts SaveOptions) error {
	if opts.Path == "" {
		return errors.New("a save needs a path")
	}
	data, err := Encode(NormalizeNewline(opts.Content, opts.Newline), opts.Encoding)
	if err != nil {
		return fmt.Errorf("encode %s: %w", opts.Path, err)
	}
	if err := os.WriteFile(opts.Path, data, 0o644); err != nil {
		return fmt.Errorf("write %s: %w", opts.Path, err)
	}
	return nil
}
