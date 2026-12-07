# BW View

A fast, visual explorer for **TIBCO BusinessWorks 6.11** workspaces — built to make navigating multi-module `.bwp` processes, cross-process calls, XSLT mappings, and shared resources cleaner and faster than TIBCO Business Studio (Eclipse).

Runs either as a **lightweight native desktop app** (Go + Wails v2 using the OS WebView — ~6 MB on Windows, no Electron) or directly as a **static web app** in Edge/Chrome.

---

## Features

- **Workspace Overview**: Telemetry ribbon (modules, processes, links, shared resources, activities), clickable entry points (REST/SOAP/HTTP/JMS/Timer starters), and architecture insights (unresolved calls, unreferenced subprocesses, circular call chains).
- **Process Dependency Map**: Project-wide ELK-laid-out graph of how processes join across Application and Shared Modules, with module grouping, shared resource links, starter badges, and hop-depth focusing.
- **Process Diagram (2D)**: Clean schematic cards with LR/TB layout switching, **Flow Trace** (highlight upstream & downstream paths), inline SQL/endpoint/subprocess previews, click-through drill-down into callees, and a **Called by** jumper.
- **3D Exploded Layer Stack**: Spatial view showing callers above (`L-1`), the active process (`L0`), callees below (`L+1`), and deep callees (`L+2`) connected by animated vertical data conduit beams, with Focus/Exploded/Flat presets, hover-linked layers, and `↑`/`↓` keyboard navigation.
- **Inspector & Command Palette (`Ctrl+K`)**: Parsed `target ← source` XSLT mappings, raw XSLT/SQL/XML viewer, shared resource usage, and instant fuzzy search across processes, activities, SQL statements, endpoints, and resources.
- **Dark & Light Themes** plus a bundled **Sample BW 6.11 Workspace** to try everything immediately.

---

## Prerequisites

- **Web mode only**: [Node.js 22+](https://nodejs.org/)
- **Native desktop build**: [Node.js 22+](https://nodejs.org/) + [Go 1.24+](https://go.dev/dl/)
  - **Windows**: Edge WebView2 runtime (preinstalled on Windows 10/11)
  - **Linux**: GTK 3 & WebKitGTK headers (`sudo apt install libgtk-3-dev libwebkit2gtk-4.1-dev`)
  - **macOS**: Xcode Command Line Tools (`xcode-select --install`)

---

## Running Locally (Web Mode — No Go Required)

```bash
npm install
npm run dev      # Vite dev server with hot reload (opens in browser)
# or
npm run start    # Builds static bundle and opens preview server
```

Click **Open Workspace Folder** (uses Chrome/Edge File System Access API with `<input webkitdirectory>` fallback) or **Load Sample BW 6.11 Workspace**.

---

## Building the Native Desktop App Locally

First, install and build the frontend assets (`dist/` is embedded directly into the Go binary via `//go:embed all:dist`):

```bash
npm install
npm run build
```

### Option A: Direct `go build` (fastest — no Wails CLI required)

**Windows (PowerShell):**
```powershell
go build -ldflags "-s -w -H windowsgui" -o bwview.exe .
.\bwview.exe
```

**Cross-compile Windows `.exe` from Linux/macOS:**
```bash
GOOS=windows GOARCH=amd64 CGO_ENABLED=0 go build -ldflags "-s -w -H windowsgui" -o bwview.exe .
```

**Linux:**
```bash
go build -tags webkit2_41 -ldflags "-s -w" -o bwview .
./bwview
```

**macOS:**
```bash
go build -ldflags "-s -w" -o bwview .
./bwview
```

### Option B: Using the Wails CLI (bundles `.app` on macOS & supports `wails dev`)

```bash
go install github.com/wailsapp/wails/v2/cmd/wails@v2.17.1

# Live native desktop dev mode
wails dev

# Production native build (outputs to build/bin/)
wails build -clean                       # Windows / macOS
wails build -clean -tags webkit2_41      # Linux (Ubuntu 24.04+)
```

---

## Testing & Verification

```bash
npm run typecheck          # TypeScript check
npm test                   # Parser unit tests (Vitest)
go test ./internal/...     # Go workspace scanner tests
npm run samples            # Regenerate samples/workspace/
```

---

## Releases (GitHub Actions)

Every push to `master` builds Windows, Linux, and macOS native binaries as downloadable workflow artifacts in [GitHub Actions](https://github.com/biscuitfresh/bwview/actions).

To publish a versioned GitHub Release with attached binaries:

```bash
git tag v0.2.0
git push origin v0.2.0
```
