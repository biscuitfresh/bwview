package main

import (
	"embed"
	"encoding/json"
	"flag"
	"fmt"
	"io/fs"
	"log"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"sync"

	"bwview/internal/scanner"
)

//go:embed all:web
var webFS embed.FS

//go:embed all:samples/workspace
var sampleFS embed.FS

type serverState struct {
	mu          sync.RWMutex
	currentRoot string
}

func main() {
	port := flag.Int("port", 0, "HTTP port (0 = random available port)")
	noOpen := flag.Bool("no-open", false, "Do not launch browser automatically")
	flag.Parse()

	st := &serverState{}
	mux := http.NewServeMux()

	webSub, err := fs.Sub(webFS, "web")
	if err != nil {
		log.Fatal(err)
	}
	mux.Handle("/", http.FileServer(http.FS(webSub)))

	mux.HandleFunc("/api/sample", func(w http.ResponseWriter, r *http.Request) {
		files := make(map[string]string, 32)
		_ = fs.WalkDir(sampleFS, "samples/workspace", func(p string, d fs.DirEntry, err error) error {
			if err != nil || d.IsDir() {
				return nil
			}
			rel := strings.TrimPrefix(p, "samples/workspace/")
			if !scanner.IsRelevant(rel) {
				return nil
			}
			b, err := sampleFS.ReadFile(p)
			if err == nil {
				files[rel] = string(b)
			}
			return nil
		})
		st.mu.Lock()
		st.currentRoot = "__sample__"
		st.mu.Unlock()
		writeJSON(w, scanner.WorkspacePayload{Root: "BW 6.11 Sample Workspace", Files: files})
	})

	mux.HandleFunc("/api/pick", func(w http.ResponseWriter, r *http.Request) {
		dir, err := pickDirectory()
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		if dir == "" {
			writeJSON(w, map[string]any{"canceled": true})
			return
		}
		res, err := scanner.ScanWorkspace(dir)
		if err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		st.mu.Lock()
		st.currentRoot = res.Root
		st.mu.Unlock()
		scanner.AddRecent(res.Root)
		writeJSON(w, res)
	})

	mux.HandleFunc("/api/open", func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Root string `json:"root"`
		}
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil || body.Root == "" {
			http.Error(w, "missing root", http.StatusBadRequest)
			return
		}
		res, err := scanner.ScanWorkspace(body.Root)
		if err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		st.mu.Lock()
		st.currentRoot = res.Root
		st.mu.Unlock()
		scanner.AddRecent(res.Root)
		writeJSON(w, res)
	})

	mux.HandleFunc("/api/reload", func(w http.ResponseWriter, r *http.Request) {
		st.mu.RLock()
		root := st.currentRoot
		st.mu.RUnlock()
		if root == "" || root == "__sample__" {
			writeJSON(w, map[string]any{"empty": true})
			return
		}
		res, err := scanner.ScanWorkspace(root)
		if err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		writeJSON(w, res)
	})

	mux.HandleFunc("/api/recent", func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodDelete {
			var body struct {
				Root string `json:"root"`
			}
			_ = json.NewDecoder(r.Body).Decode(&body)
			if body.Root != "" {
				scanner.RemoveRecent(body.Root)
			}
			writeJSON(w, scanner.ReadRecent())
			return
		}
		writeJSON(w, scanner.ReadRecent())
	})

	mux.HandleFunc("/api/reveal", func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Path string `json:"path"`
		}
		_ = json.NewDecoder(r.Body).Decode(&body)
		st.mu.RLock()
		root := st.currentRoot
		st.mu.RUnlock()
		if root == "" || root == "__sample__" || body.Path == "" {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		full := filepath.Join(root, filepath.FromSlash(body.Path))
		switch runtime.GOOS {
		case "windows":
			_ = exec.Command("explorer", "/select,", full).Start()
		case "darwin":
			_ = exec.Command("open", "-R", full).Start()
		default:
			_ = exec.Command("xdg-open", filepath.Dir(full)).Start()
		}
		w.WriteHeader(http.StatusNoContent)
	})

	ln, err := net.Listen("tcp", fmt.Sprintf("127.0.0.1:%d", *port))
	if err != nil {
		log.Fatal(err)
	}
	url := fmt.Sprintf("http://%s", ln.Addr().String())
	log.Printf("BW View listening at %s (zero external dependencies)", url)

	if !*noOpen {
		go openAppWindow(url)
	}

	if err := http.Serve(ln, mux); err != nil {
		log.Fatal(err)
	}
}

func writeJSON(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	_ = json.NewEncoder(w).Encode(v)
}

func openAppWindow(url string) {
	switch runtime.GOOS {
	case "windows":
		// Launch Edge or Chrome in frameless --app= desktop window mode
		candidates := []string{
			filepath.Join(os.Getenv("ProgramFiles(x86)"), "Microsoft", "Edge", "Application", "msedge.exe"),
			filepath.Join(os.Getenv("ProgramFiles"), "Microsoft", "Edge", "Application", "msedge.exe"),
			filepath.Join(os.Getenv("ProgramFiles"), "Google", "Chrome", "Application", "chrome.exe"),
			filepath.Join(os.Getenv("ProgramFiles(x86)"), "Google", "Chrome", "Application", "chrome.exe"),
		}
		for _, exe := range candidates {
			if _, err := os.Stat(exe); err == nil {
				if err := exec.Command(exe, "--app="+url, "--window-size=1480,920").Start(); err == nil {
					return
				}
			}
		}
		_ = exec.Command("cmd", "/c", "start", "", url).Start()
	case "darwin":
		for _, app := range []string{"Google Chrome", "Microsoft Edge", "Chromium"} {
			if err := exec.Command("open", "-na", app, "--args", "--app="+url).Start(); err == nil {
				return
			}
		}
		_ = exec.Command("open", url).Start()
	default:
		for _, bin := range []string{"google-chrome", "chromium", "chromium-browser", "microsoft-edge"} {
			if p, err := exec.LookPath(bin); err == nil {
				if err := exec.Command(p, "--app="+url, "--window-size=1480,920").Start(); err == nil {
					return
				}
			}
		}
		_ = exec.Command("xdg-open", url).Start()
	}
}

func pickDirectory() (string, error) {
	switch runtime.GOOS {
	case "windows":
		ps := `Add-Type -AssemblyName System.Windows.Forms; $f = New-Object System.Windows.Forms.FolderBrowserDialog; $f.Description = 'Select TIBCO BusinessWorks 6 Workspace Folder'; if ($f.ShowDialog() -eq 'OK') { Write-Output $f.SelectedPath }`
		out, err := exec.Command("powershell", "-NoProfile", "-STA", "-Command", ps).Output()
		if err != nil {
			return "", nil
		}
		return strings.TrimSpace(string(out)), nil
	case "darwin":
		out, err := exec.Command("osascript", "-e", `POSIX path of (choose folder with prompt "Select TIBCO BusinessWorks 6 Workspace Folder")`).Output()
		if err != nil {
			return "", nil
		}
		return strings.TrimSpace(string(out)), nil
	default:
		if p, err := exec.LookPath("zenity"); err == nil {
			out, err := exec.Command(p, "--file-selection", "--directory", "--title=Select BusinessWorks 6 Workspace").Output()
			if err != nil {
				return "", nil
			}
			return strings.TrimSpace(string(out)), nil
		}
		if p, err := exec.LookPath("kdialog"); err == nil {
			out, err := exec.Command(p, "--getexistingdirectory", ".").Output()
			if err != nil {
				return "", nil
			}
			return strings.TrimSpace(string(out)), nil
		}
		return "", fmt.Errorf("no OS folder picker available (use path input or browser picker)")
	}
}
