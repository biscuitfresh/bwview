package scanner

import (
	"encoding/json"
	"io/fs"
	"os"
	"path/filepath"
	"strings"
)

var ignoreDirs = map[string]bool{
	"node_modules":  true,
	".git":          true,
	".svn":          true,
	"target":        true,
	"bin":           true,
	".metadata":     true,
	".settings":     true,
	"out":           true,
	"dist":          true,
	".WebResources": true,
}

var resourceExts = map[string]bool{
	"jdbcResource":               true,
	"httpConnResource":           true,
	"httpClientResource":         true,
	"jmsConnResource":            true,
	"sslClientResource":          true,
	"sslServerResource":          true,
	"keystoreProviderResource":   true,
	"jndiConfigResource":         true,
	"smtpResource":               true,
	"ftpConnResource":            true,
	"javaGlobalInstanceResource": true,
	"ldapResource":               true,
	"tcpResource":                true,
	"proxyResource":              true,
	"dataFormatResource":         true,
	"xmlAuthResource":            true,
	"identityProvider":           true,
	"ftlRealmServerResource":     true,
}

// WorkspacePayload is returned to the WebView frontend for parsing.
type WorkspacePayload struct {
	Root  string            `json:"root"`
	Files map[string]string `json:"files"`
}

func IsRelevant(rel string) bool {
	rel = filepath.ToSlash(rel)
	if strings.HasSuffix(rel, ".bwp") ||
		strings.HasSuffix(rel, ".bwm") ||
		rel == "META-INF/MANIFEST.MF" ||
		strings.HasSuffix(rel, "/META-INF/MANIFEST.MF") {
		return true
	}
	ext := strings.TrimPrefix(filepath.Ext(rel), ".")
	if ext == "" {
		return false
	}
	return resourceExts[ext] || strings.HasSuffix(ext, "Resource") || strings.HasSuffix(ext, "Provider")
}

// ScanWorkspace walks a BW6 workspace directory and loads all relevant XML/manifest files.
func ScanWorkspace(root string) (*WorkspacePayload, error) {
	abs, err := filepath.Abs(root)
	if err != nil {
		return nil, err
	}
	files := make(map[string]string, 64)
	err = filepath.WalkDir(abs, func(p string, d fs.DirEntry, walkErr error) error {
		if walkErr != nil {
			return nil
		}
		rel, err := filepath.Rel(abs, p)
		if err != nil || rel == "." {
			return nil
		}
		if d.IsDir() {
			name := d.Name()
			if ignoreDirs[name] || strings.HasPrefix(name, ".") {
				return filepath.SkipDir
			}
			if strings.Count(filepath.ToSlash(rel), "/") >= 14 {
				return filepath.SkipDir
			}
			return nil
		}
		slash := filepath.ToSlash(rel)
		if !IsRelevant(slash) {
			return nil
		}
		data, err := os.ReadFile(p)
		if err != nil {
			return nil
		}
		files[slash] = string(data)
		return nil
	})
	if err != nil {
		return nil, err
	}
	return &WorkspacePayload{Root: abs, Files: files}, nil
}

type settings struct {
	Recent []string `json:"recent"`
}

func settingsPath() string {
	dir, err := os.UserConfigDir()
	if err != nil {
		dir = os.TempDir()
	}
	return filepath.Join(dir, "bwview", "settings.json")
}

func ReadRecent() []string {
	b, err := os.ReadFile(settingsPath())
	if err != nil {
		return []string{}
	}
	var s settings
	if err := json.Unmarshal(b, &s); err != nil {
		return []string{}
	}
	out := make([]string, 0, len(s.Recent))
	for _, r := range s.Recent {
		if _, err := os.Stat(r); err == nil {
			out = append(out, r)
		}
	}
	return out
}

func AddRecent(root string) {
	cur := ReadRecent()
	next := []string{root}
	for _, r := range cur {
		if r != root {
			next = append(next, r)
		}
		if len(next) >= 10 {
			break
		}
	}
	writeSettings(settings{Recent: next})
}

func RemoveRecent(root string) {
	cur := ReadRecent()
	next := make([]string, 0, len(cur))
	for _, r := range cur {
		if r != root {
			next = append(next, r)
		}
	}
	writeSettings(settings{Recent: next})
}

func writeSettings(s settings) {
	p := settingsPath()
	_ = os.MkdirAll(filepath.Dir(p), 0o755)
	b, err := json.MarshalIndent(s, "", "  ")
	if err == nil {
		_ = os.WriteFile(p, b, 0o644)
	}
}
