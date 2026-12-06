import {
  ArrowLeft,
  ArrowRight,
  Box,
  FolderOpen,
  Home,
  Moon,
  Network,
  PanelLeft,
  PanelRight,
  RefreshCw,
  Search,
  Sun
} from 'lucide-react'
import { useStore } from '../store'

export function TopBar({ onPick, onReload }: { onPick: () => void; onReload: () => void }) {
  const ws = useStore((s) => s.workspace)
  const idx = useStore((s) => s.index)
  const route = useStore((s) => s.route)
  const history = useStore((s) => s.history)
  const historyIndex = useStore((s) => s.historyIndex)
  const navigate = useStore((s) => s.navigate)
  const back = useStore((s) => s.back)
  const forward = useStore((s) => s.forward)
  const setPalette = useStore((s) => s.setPalette)
  const sidebarOpen = useStore((s) => s.sidebarOpen)
  const toggleSidebar = useStore((s) => s.toggleSidebar)
  const inspectorOpen = useStore((s) => s.inspectorOpen)
  const toggleInspector = useStore((s) => s.toggleInspector)
  const theme = useStore((s) => s.theme)
  const toggleTheme = useStore((s) => s.toggleTheme)

  return (
    <header className="bw-topbar">
      <div className="bw-topbar-left">
        <button className="bw-brand" onClick={() => ws && navigate({ view: 'home' })} title="Overview">
          <span className="bw-brand-mark">BW</span>
          <span>BW View</span>
        </button>

        {ws && (
          <>
            <div className="bw-sep" />
            <button className="bw-icon-btn" onClick={toggleSidebar} title="Toggle explorer" data-active={sidebarOpen}>
              <PanelLeft size={15} />
            </button>
            <div className="bw-nav-arrows">
              <button className="bw-icon-btn" onClick={back} disabled={historyIndex <= 0} title="Back (Alt+Left)">
                <ArrowLeft size={15} />
              </button>
              <button
                className="bw-icon-btn"
                onClick={forward}
                disabled={historyIndex >= history.length - 1}
                title="Forward (Alt+Right)"
              >
                <ArrowRight size={15} />
              </button>
            </div>

            <nav className="bw-tabs">
              <button className={route.view === 'home' ? 'is-active' : ''} onClick={() => navigate({ view: 'home' })}>
                <Home size={13} /> Overview
              </button>
              <button className={route.view === 'graph' ? 'is-active' : ''} onClick={() => navigate({ view: 'graph' })}>
                <Network size={13} /> Dependency Map
              </button>
              <button
                className={route.view === 'stack3d' ? 'is-active' : ''}
                onClick={() => {
                  const target =
                    route.view === 'process' || route.view === 'stack3d'
                      ? route.id
                      : idx?.entryPoints[0]?.id ?? ws.processes[0]?.id
                  if (target) navigate({ view: 'stack3d', id: target })
                }}
                title="Experimental 3D Exploded Layer Stack"
              >
                <Box size={13} /> 3D Stack
              </button>
            </nav>

            {(route.view === 'process' || route.view === 'stack3d') && (
              <div className="bw-crumb">
                <span>/</span>
                <span className="bw-crumb-proc" title={route.id}>
                  {route.id}
                </span>
              </div>
            )}
          </>
        )}
      </div>

      <div className="bw-topbar-right">
        {ws && (
          <>
            <button className="bw-search-trigger" onClick={() => setPalette(true)}>
              <Search size={13} />
              <span>Jump to process, activity, resource…</span>
              <kbd>Ctrl K</kbd>
            </button>
            <button className="bw-icon-btn" onClick={onReload} title="Reload workspace">
              <RefreshCw size={15} />
            </button>
          </>
        )}
        <button className="bw-icon-btn" onClick={toggleTheme} title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}>
          {theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
        </button>
        <button className="bw-icon-btn" onClick={onPick} title="Open workspace folder">
          <FolderOpen size={15} />
        </button>
        {ws && (
          <button className="bw-icon-btn" onClick={toggleInspector} title="Toggle inspector" data-active={inspectorOpen}>
            <PanelRight size={15} />
          </button>
        )}
      </div>
    </header>
  )
}
