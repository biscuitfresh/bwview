# BW View (Zero-Dependency Edition)

A fast, visual explorer for **TIBCO BusinessWorks 6.11** workspaces with **literally zero external dependencies**:

- **0 npm packages** (no `node_modules`, no Vite, no React, no bundler)
- **0 third-party Go modules** (Go standard library only)
- **Single standalone binary** (~4–5 MB) that embeds all UI assets and launches Edge/Chrome in frameless `--app=` desktop window mode.

---

## Build Locally (Requires Only Go 1.24+)

**Windows (PowerShell):**
```powershell
go build -ldflags "-s -w -H windowsgui" -o bwview.exe .
.\bwview.exe
```

**Linux:**
```bash
go build -ldflags "-s -w" -o bwview .
./bwview
```

**macOS:**
```bash
go build -ldflags "-s -w" -o bwview .
./bwview
```

**Cross-compile Windows `.exe` from Linux/macOS:**
```bash
CGO_ENABLED=0 GOOS=windows GOARCH=amd64 go build -ldflags "-s -w -H windowsgui" -o bwview.exe .
```

---

## Features

- **Workspace Overview**: Telemetry ribbon, clickable REST/JMS/Timer entry points, module cards, and architecture insights.
- **Process Dependency Map**: Module-grouped layered graph of all cross-process calls with click-through navigation.
- **2D Process Diagram**: Custom zero-dep hierarchical DAG layout supporting nested groups (`forEach`, `onMessage`, `catchAll`), LR/TB toggle, Flow Trace, inline SQL/subprocess previews, and click-through drill-down.
- **3D Exploded Layer Stack**: Callers above (`L-1`), active process (`L0`), callees below (`L+1`) with animated vertical data conduit beams, Focus/Exploded/Flat presets, hover-linked layers, and `↑`/`↓` keyboard navigation.
- **Inspector & Command Palette (`Ctrl+K`)**: Parsed XSLT `target ← source` mappings, raw SQL/XSLT/XML viewer, shared resources, and fuzzy search.
- **Dark & Light Themes** + bundled **Sample BW 6.11 Workspace**.

---

## Test

```bash
go test -v ./...
```
