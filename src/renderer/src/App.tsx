import { useCallback, useEffect } from 'react'
import { useStore } from './store'
import { TopBar } from './components/TopBar'
import { Sidebar } from './components/Sidebar'
import { Inspector } from './components/Inspector'
import { HomeView, WelcomeView } from './components/HomeView'
import { ProcessView } from './components/ProcessView'
import { Stack3DView } from './components/Stack3DView'
import { GraphView } from './components/GraphView'
import { CommandPalette } from './components/CommandPalette'

export function App() {
  const ws = useStore((s) => s.workspace)
  const idx = useStore((s) => s.index)
  const route = useStore((s) => s.route)
  const selection = useStore((s) => s.selection)
  const sidebarOpen = useStore((s) => s.sidebarOpen)
  const inspectorOpen = useStore((s) => s.inspectorOpen)
  const theme = useStore((s) => s.theme)
  const toast = useStore((s) => s.toast)

  const setWorkspace = useStore((s) => s.setWorkspace)
  const setLoading = useStore((s) => s.setLoading)
  const setError = useStore((s) => s.setError)
  const navigate = useStore((s) => s.navigate)
  const back = useStore((s) => s.back)
  const forward = useStore((s) => s.forward)
  const setPalette = useStore((s) => s.setPalette)
  const showToast = useStore((s) => s.showToast)

  const openPath = useCallback(
    async (p: string) => {
      setLoading(true)
      try {
        const loaded = await window.bw.openWorkspace(p)
        setWorkspace(loaded)
        return loaded
      } catch (e) {
        setError((e as Error).message)
        return null
      } finally {
        setLoading(false)
      }
    },
    [setLoading, setWorkspace, setError]
  )

  const pickWorkspace = useCallback(async () => {
    setLoading(true)
    try {
      const loaded = await window.bw.pickWorkspace()
      if (loaded) setWorkspace(loaded)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setLoading(false)
    }
  }, [setLoading, setWorkspace, setError])

  const reload = useCallback(async () => {
    const loaded = await window.bw.reload()
    if (loaded) {
      setWorkspace(loaded, true)
      showToast('Workspace reloaded')
    }
  }, [setWorkspace, showToast])

  // Initial open & route from env vars (handy for CLI launch / screenshots)
  useEffect(() => {
    let mounted = true
    ;(async () => {
      const initial = await window.bw.initialOpen()
      if (!initial || !mounted) return
      const loaded = await openPath(initial)
      if (!loaded || !mounted) return
      const r = await window.bw.initialRoute()
      if (!r) return
      if (r === 'graph') navigate({ view: 'graph' })
      else if (r.startsWith('graph:')) navigate({ view: 'graph', focus: r.slice(6) })
      else if (r.startsWith('process:')) navigate({ view: 'process', id: r.slice(8) })
      else if (r.startsWith('stack3d:')) navigate({ view: 'stack3d', id: r.slice(8) })
    })()
    return () => {
      mounted = false
    }
  }, [openPath, navigate])

  // Live file-watcher updates
  useEffect(() => {
    return window.bw.onWorkspaceChanged((updated) => {
      setWorkspace(updated, true)
      showToast('Files updated — diagrams refreshed')
    })
  }, [setWorkspace, showToast])

  // Global keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setPalette(true)
      } else if (e.altKey && e.key === 'ArrowLeft') {
        e.preventDefault()
        back()
      } else if (e.altKey && e.key === 'ArrowRight') {
        e.preventDefault()
        forward()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [setPalette, back, forward])

  return (
    <div className="bw-app" data-theme={theme}>
      <TopBar onPick={pickWorkspace} onReload={reload} />

      {!ws || !idx ? (
        <WelcomeView onPick={pickWorkspace} onOpenPath={openPath} />
      ) : (
        <div className="bw-main">
          {sidebarOpen && <Sidebar />}
          <main className="bw-stage">
            {route.view === 'home' && <HomeView />}
            {route.view === 'graph' && <GraphView focus={route.focus} />}
            {route.view === 'process' && (() => {
              const proc = idx.procs.get(route.id)
              return proc ? <ProcessView proc={proc} focusNode={route.focusNode} /> : <HomeView />
            })()}
            {route.view === 'stack3d' && <Stack3DView focusId={route.id} />}
          </main>
          {inspectorOpen && (route.view !== 'home' || selection !== null) && <Inspector />}
        </div>
      )}

      <CommandPalette />
      {toast && <div className="bw-toast">{toast}</div>}
    </div>
  )
}
