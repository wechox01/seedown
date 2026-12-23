package main

import (
	"log"

	"github.com/egoist/mygo"

	"seedown/internal/appstate"
	"seedown/internal/document"
	"seedown/internal/fileio"
	"seedown/internal/fonts"
	"seedown/internal/images"
	"seedown/internal/links"
	"seedown/internal/settings"
)

// mainWindow is the app's single window, focused when another launch hands
// its command line over.
var mainWindow *mygo.Window

func main() {
	// A second launch hands its command line to the running instance, so
	// files opened from the file manager reach the existing window.
	if !mygo.App.RequestSingleInstanceLock() {
		return
	}

	// Bind the backend services: `mygo generate` turns their methods into
	// typed TypeScript functions in src/mygo.ts.
	preferences, err := settings.New()
	if err != nil {
		log.Fatal(err)
	}
	state := &appstate.AppStateService{}
	mygo.Bind(document.DocumentService{})
	mygo.Bind(fileio.FileService{})
	mygo.Bind(fonts.FontService{})
	mygo.Bind(links.LinkService{})
	mygo.Bind(preferences)
	mygo.Bind(state)

	// Command-line launches open these types too; mygo.config.ts declares
	// them as file associations so the file manager offers Seedown.
	mygo.App.SetOpenFileExtensions("md", "markdown", "txt")
	mygo.App.OnOpenFile(fileio.AddPending)
	mygo.App.OnSecondInstance(func(args []string, workingDir string) {
		if mainWindow != nil {
			mainWindow.Restore()
			mainWindow.Focus()
		}
	})

	mygo.App.WhenReady(func() {
		// The preview loads local images from this scheme.
		if err := images.Register(); err != nil {
			log.Printf("register the %s protocol: %v", images.Scheme, err)
		}
		win := mygo.NewWindow(mygo.WindowOptions{
			Title:           "Seedown",
			Width:           960,
			Height:          640,
			MinWidth:        480,
			MinHeight:       360,
			BackgroundColor: "light-dark(#f6f7f9, #0f1115)", // the page's --bg in src/style.css
			// Opens where the user left it last time.
			StateKey: "main",
			// The frontend: devUrl during `mygo dev`, frontendDist
			// embedded by `mygo build` otherwise (see mygo.json).
			URL: "/",
		})
		mainWindow = win
		win.OnClose(func(e *mygo.CloseEvent) {
			if !state.Unsaved() {
				return
			}
			// The page knows the open tabs: let it ask the user what to
			// do with the unsaved ones before the window goes away.
			e.PreventDefault()
			go func() {
				if _, err := win.Page().Eval("window.__seedownQuitConfirm?.()"); err != nil {
					log.Printf("ask the page about unsaved tabs: %v", err)
				}
			}()
		})
	})
	if err := mygo.App.Run(); err != nil {
		log.Fatal(err)
	}
}
