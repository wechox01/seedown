// Package appstate holds the frontend state the window's close handler
// needs: whether any editor tab has unsaved changes.
package appstate

import (
	"context"
	"sync/atomic"

	"github.com/egoist/mygo"
)

// AppStateService tracks unsaved editor tabs and closes the window on the
// frontend's behalf once it decided what to do with them.
type AppStateService struct {
	unsaved atomic.Bool
}

// SetUnsaved records whether any editor tab has unsaved changes.
func (s *AppStateService) SetUnsaved(unsaved bool) {
	s.unsaved.Store(unsaved)
}

// Unsaved reports whether any editor tab has unsaved changes.
func (s *AppStateService) Unsaved() bool {
	return s.unsaved.Load()
}

// CloseWindow closes the window of the calling page, asking OnClose
// listeners as a user close would.
func (s *AppStateService) CloseWindow(ctx context.Context) error {
	if win := mygo.CallerWindow(ctx); win != nil {
		win.Close()
	}
	return nil
}
