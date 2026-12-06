import { create } from 'zustand'
import type { Workspace } from '@shared/model'
import { buildIndex, type WorkspaceIndex } from './indexer'

export type Route =
  | { view: 'home' }
  | { view: 'process'; id: string; focusNode?: string }
  | { view: 'stack3d'; id: string }
  | { view: 'graph'; focus?: string }

export type Selection =
  | { kind: 'node'; processId: string; nodeId: string }
  | { kind: 'edge'; processId: string; edgeId: string }
  | { kind: 'process'; id: string }
  | { kind: 'resource'; id: string }
  | { kind: 'module'; id: string }
  | null

export interface GraphSettings {
  showResources: boolean
  showEntryPoints: boolean
  groupByModule: boolean
  depth: number
}

interface State {
  workspace: Workspace | null
  index: WorkspaceIndex | null
  loading: boolean
  error: string | null
  route: Route
  history: Route[]
  historyIndex: number
  selection: Selection
  paletteOpen: boolean
  inspectorOpen: boolean
  sidebarOpen: boolean
  direction: 'RIGHT' | 'DOWN'
  traceMode: boolean
  theme: 'dark' | 'light'
  graph: GraphSettings
  toast: string | null

  setWorkspace: (ws: Workspace, keepRoute?: boolean) => void
  setLoading: (b: boolean) => void
  setError: (e: string | null) => void
  navigate: (r: Route) => void
  back: () => void
  forward: () => void
  select: (s: Selection) => void
  setPalette: (b: boolean) => void
  toggleInspector: () => void
  toggleSidebar: () => void
  setDirection: (d: 'RIGHT' | 'DOWN') => void
  setTraceMode: (b: boolean) => void
  toggleTheme: () => void
  setGraph: (g: Partial<GraphSettings>) => void
  showToast: (t: string) => void
  closeWorkspace: () => void
}

const sameRoute = (a: Route, b: Route) => JSON.stringify(a) === JSON.stringify(b)

export const useStore = create<State>((set, get) => ({
  workspace: null,
  index: null,
  loading: false,
  error: null,
  route: { view: 'home' },
  history: [{ view: 'home' }],
  historyIndex: 0,
  selection: null,
  paletteOpen: false,
  inspectorOpen: true,
  sidebarOpen: true,
  direction: 'RIGHT',
  traceMode: true,
  theme: (typeof localStorage !== 'undefined' && localStorage.getItem('bwview-theme') === 'light' ? 'light' : 'dark'),
  graph: { showResources: false, showEntryPoints: true, groupByModule: true, depth: 99 },
  toast: null,

  setWorkspace: (ws, keepRoute) => {
    const index = buildIndex(ws)
    if (keepRoute) {
      const r = get().route
      const valid = r.view !== 'process' || index.procs.has(r.id)
      set({ workspace: ws, index, error: null, ...(valid ? {} : { route: { view: 'home' } }) })
    } else {
      set({ workspace: ws, index, error: null, route: { view: 'home' }, history: [{ view: 'home' }], historyIndex: 0, selection: null })
    }
  },
  setLoading: (loading) => set({ loading }),
  setError: (error) => set({ error }),
  navigate: (r) => {
    const { history, historyIndex, route } = get()
    if (sameRoute(r, route)) return
    const h = history.slice(0, historyIndex + 1)
    h.push(r)
    const sel: Selection =
      r.view === 'process'
        ? r.focusNode
          ? { kind: 'node', processId: r.id, nodeId: r.focusNode }
          : { kind: 'process', id: r.id }
        : r.view === 'stack3d'
          ? { kind: 'process', id: r.id }
          : get().selection
    set({ route: r, history: h.slice(-100), historyIndex: Math.min(h.length - 1, 99), selection: sel })
  },
  back: () => {
    const { history, historyIndex } = get()
    if (historyIndex <= 0) return
    const r = history[historyIndex - 1]
    set({ historyIndex: historyIndex - 1, route: r, selection: r.view === 'process' ? { kind: 'process', id: r.id } : get().selection })
  },
  forward: () => {
    const { history, historyIndex } = get()
    if (historyIndex >= history.length - 1) return
    const r = history[historyIndex + 1]
    set({ historyIndex: historyIndex + 1, route: r, selection: r.view === 'process' ? { kind: 'process', id: r.id } : get().selection })
  },
  select: (selection) => set({ selection }),
  setPalette: (paletteOpen) => set({ paletteOpen }),
  toggleInspector: () => set({ inspectorOpen: !get().inspectorOpen }),
  toggleSidebar: () => set({ sidebarOpen: !get().sidebarOpen }),
  setDirection: (direction) => set({ direction }),
  setTraceMode: (traceMode) => set({ traceMode }),
  toggleTheme: () => {
    const next = get().theme === 'dark' ? 'light' : 'dark'
    try {
      localStorage.setItem('bwview-theme', next)
    } catch {
      /* ignore */
    }
    set({ theme: next })
  },
  setGraph: (g) => set({ graph: { ...get().graph, ...g } }),
  showToast: (toast) => {
    set({ toast })
    setTimeout(() => {
      if (get().toast === toast) set({ toast: null })
    }, 2600)
  },
  closeWorkspace: () =>
    set({ workspace: null, index: null, route: { view: 'home' }, history: [{ view: 'home' }], historyIndex: 0, selection: null })
}))
