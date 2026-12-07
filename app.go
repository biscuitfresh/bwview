package main

import (
	"context"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"

	"bwview/internal/scanner"

	wailsrt "github.com/wailsapp/wails/v2/pkg/runtime"
)

type App struct {
	ctx         context.Context
	currentRoot string
}

func NewApp() *App {
	return &App{}
}

func (a *App) startup(ctx context.Context) {
	a.ctx = ctx
}

func (a *App) PickWorkspace() (*scanner.WorkspacePayload, error) {
	dir, err := wailsrt.OpenDirectoryDialog(a.ctx, wailsrt.OpenDialogOptions{
		Title: "Open BusinessWorks 6 Workspace Folder",
	})
	if err != nil || dir == "" {
		return nil, err
	}
	return a.OpenWorkspace(dir)
}

func (a *App) OpenWorkspace(root string) (*scanner.WorkspacePayload, error) {
	res, err := scanner.ScanWorkspace(root)
	if err != nil {
		return nil, err
	}
	a.currentRoot = res.Root
	scanner.AddRecent(res.Root)
	return res, nil
}

func (a *App) Reload() (*scanner.WorkspacePayload, error) {
	if a.currentRoot == "" {
		return nil, nil
	}
	return scanner.ScanWorkspace(a.currentRoot)
}

func (a *App) Recent() []string {
	return scanner.ReadRecent()
}

func (a *App) RemoveRecent(root string) {
	scanner.RemoveRecent(root)
}

func (a *App) ReadFile(rel string) (string, error) {
	if a.currentRoot == "" {
		return "", fmt.Errorf("no workspace open")
	}
	full := filepath.Join(a.currentRoot, filepath.FromSlash(rel))
	b, err := os.ReadFile(full)
	if err != nil {
		return "", err
	}
	return string(b), nil
}

func (a *App) RevealInFolder(rel string) {
	if a.currentRoot == "" {
		return
	}
	full := filepath.Join(a.currentRoot, filepath.FromSlash(rel))
	switch runtime.GOOS {
	case "windows":
		_ = exec.Command("explorer", "/select,", full).Start()
	case "darwin":
		_ = exec.Command("open", "-R", full).Start()
	default:
		_ = exec.Command("xdg-open", filepath.Dir(full)).Start()
	}
}
