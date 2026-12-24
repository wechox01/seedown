// Package fileio opens and saves text files through native dialogs,
// detecting and applying text encodings and newline styles.
package fileio

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"sync"

	"github.com/egoist/mygo"
)

// MaxFileSize is the largest file Seedown opens.
const MaxFileSize = 10 << 20 // 10 MB

// ErrTooLarge reports a file beyond MaxFileSize.
var ErrTooLarge = errors.New("file too large")

// OpenFilesAvailable tells the frontend that files the system asked the app
// to open are waiting to be taken with FileService.TakePending.
var OpenFilesAvailable = mygo.NewEvent[struct{}]("open-files")

// pending holds the paths the system asked the app to open until the
// frontend takes them.
var pending struct {
	sync.Mutex
	paths []string
}

// AddPending records a path the system asked the app to open and tells the
// frontend about it.
func AddPending(path string) {
	pending.Lock()
	pending.paths = append(pending.paths, path)
	pending.Unlock()
	_ = OpenFilesAvailable.Broadcast(struct{}{})
}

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

// OpenFailure is a file the user picked that could not be read.
type OpenFailure struct {
	// Path is the file the read failed on.
	Path string `json:"path"`
	// Reason describes why the read failed.
	Reason string `json:"reason"`
}

// OpenResult holds the picked files Seedown read and the ones it could not.
type OpenResult struct {
	// Files are the successfully read files.
	Files []OpenedFile `json:"files"`
	// Failed names the unreadable files and why.
	Failed []OpenFailure `json:"failed"`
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
// every one of them. Files beyond MaxFileSize and unreadable files come
// back in the result's Failed field; only a dialog failure is an error.
func (FileService) Open(ctx context.Context) (OpenResult, error) {
	paths, err := mygo.Dialog.Open(mygo.OpenDialogOptions{
		Parent:   mygo.CallerWindow(ctx),
		Title:    "Open",
		Filters:  filters,
		Multiple: true,
	})
	if err != nil {
		return OpenResult{}, fmt.Errorf("open dialog: %w", err)
	}
	result := OpenResult{
		Files:  []OpenedFile{},
		Failed: []OpenFailure{},
	}
	for _, path := range paths {
		file, err := ReadFile(path)
		if err != nil {
			result.Failed = append(result.Failed, OpenFailure{
				Path:   path,
				Reason: err.Error(),
			})
			continue
		}
		result.Files = append(result.Files, file)
	}
	return result, nil
}

// Save writes content to the path of opts in its encoding and newline
// style.
func (FileService) Save(opts SaveOptions) error {
	return WriteFile(opts)
}

// Read reads the file at path, detecting its encoding and newline style.
func (FileService) Read(path string) (OpenedFile, error) {
	return ReadFile(path)
}

// TakePending returns and clears the paths the system asked the app to
// open. The frontend reads each with Read.
func (FileService) TakePending() []string {
	pending.Lock()
	defer pending.Unlock()
	paths := pending.paths
	pending.paths = nil
	if paths == nil {
		return []string{}
	}
	return paths
}

// SaveAs asks where to save with a dialog, writes the file there and
// returns the chosen path, or "" when the user canceled.
func (FileService) SaveAs(ctx context.Context, opts SaveOptions) (string, error) {
	defaultPath := filepath.Base(opts.Path)
	if defaultPath == "." || defaultPath == string(filepath.Separator) {
		// An untitled tab has no file name to suggest.
		defaultPath = "Untitled.md"
	}
	path, err := mygo.Dialog.Save(mygo.SaveDialogOptions{
		Parent:      mygo.CallerWindow(ctx),
		Title:       "Save As",
		DefaultPath: defaultPath,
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
	// A FIFO or device file reports a zero size and would block the read
	// below; only regular files are opened.
	if !info.Mode().IsRegular() {
		return OpenedFile{}, fmt.Errorf("open %s: not a regular file", path)
	}
	// Preallocate from the stat size, while the limit still bounds a file
	// that grows between the stat and the read.
	var buf bytes.Buffer
	buf.Grow(int(info.Size()) + 1)
	if _, err := buf.ReadFrom(io.LimitReader(f, MaxFileSize+1)); err != nil {
		return OpenedFile{}, fmt.Errorf("read %s: %w", path, err)
	}
	if buf.Len() > MaxFileSize {
		return OpenedFile{}, fmt.Errorf("%w: %s grew past the %d byte limit while reading",
			ErrTooLarge, path, MaxFileSize)
	}
	data := buf.Bytes()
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
// style. It replaces the file atomically, so a failed write leaves the
// previous contents intact.
func WriteFile(opts SaveOptions) error {
	if opts.Path == "" {
		return errors.New("a save needs a path")
	}
	// The frontend may hand over lone surrogates, which no encoder can
	// represent: replace them instead of failing the save.
	content := strings.ToValidUTF8(opts.Content, "\uFFFD")
	data, err := Encode(NormalizeNewline(content, opts.Newline), opts.Encoding)
	if err != nil {
		return fmt.Errorf("encode %s: %w", opts.Path, err)
	}
	if err := writeAtomically(opts.Path, data); err != nil {
		return fmt.Errorf("write %s: %w", opts.Path, err)
	}
	return nil
}

// writeAtomically writes data to a temporary file beside path and renames
// it into place. A symlink at path writes through to its target, and an
// existing file keeps its permissions.
func writeAtomically(path string, data []byte) error {
	target := path
	if info, err := os.Lstat(path); err == nil && info.Mode()&os.ModeSymlink != 0 {
		if resolved, err := filepath.EvalSymlinks(path); err == nil {
			target = resolved
		} else if dest, readErr := os.Readlink(path); readErr == nil {
			// A dangling link still names where the new file belongs.
			if !filepath.IsAbs(dest) {
				dest = filepath.Join(filepath.Dir(path), dest)
			}
			if dir, err := filepath.EvalSymlinks(filepath.Dir(dest)); err == nil {
				dest = filepath.Join(dir, filepath.Base(dest))
			}
			target = dest
		}
	}
	mode := fs.FileMode(0o644)
	if info, err := os.Stat(target); err == nil {
		mode = info.Mode().Perm()
		if mode&0o222 == 0 {
			return fs.ErrPermission
		}
	} else if !errors.Is(err, fs.ErrNotExist) {
		return err
	}
	tmp, err := os.CreateTemp(filepath.Dir(target), ".seedown-*.tmp")
	if err != nil {
		return err
	}
	name := tmp.Name()
	defer func() { _ = os.Remove(name) }() // a no-op once the rename moved it
	if _, err := tmp.Write(data); err != nil {
		_ = tmp.Close()
		return err
	}
	if err := tmp.Chmod(mode); err != nil {
		_ = tmp.Close()
		return err
	}
	if err := tmp.Sync(); err != nil {
		_ = tmp.Close()
		return err
	}
	if err := tmp.Close(); err != nil {
		return err
	}
	if err := os.Rename(name, target); err != nil {
		// Some Windows programs hold files open without delete sharing,
		// which makes a replace fail; an in-place write still saves.
		if runtime.GOOS == "windows" {
			if writeErr := os.WriteFile(target, data, mode); writeErr == nil {
				return nil
			}
		}
		return err
	}
	// Sync the directory so the rename survives a crash too.
	if d, err := os.Open(filepath.Dir(target)); err == nil {
		_ = d.Sync()
		_ = d.Close()
	}
	return nil
}
