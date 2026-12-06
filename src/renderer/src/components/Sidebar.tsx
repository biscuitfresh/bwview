import { useMemo, useState } from 'react'
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  Database,
  Globe,
  Layers,
  Search,
  Workflow,
  Zap
} from 'lucide-react'
import { useStore } from '../store'
import { RESOURCE_COLOR, RESOURCE_ICON } from '../theme'

export function Sidebar() {
  const ws = useStore((s) => s.workspace)!
  const idx = useStore((s) => s.index)!
  const route = useStore((s) => s.route)
  const selection = useStore((s) => s.selection)
  const navigate = useStore((s) => s.navigate)
  const select = useStore((s) => s.select)

  const [tab, setTab] = useState<'processes' | 'resources' | 'issues'>('processes')
  const [query, setQuery] = useState('')
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({})

  const q = query.trim().toLowerCase()

  const filteredModules = useMemo(() => {
    return ws.modules
      .map((m) => {
        const procs = m.processIds
          .map((id) => idx.procs.get(id)!)
          .filter(Boolean)
          .filter((p) => !q || p.id.toLowerCase().includes(q) || p.starter.label.toLowerCase().includes(q))
          .sort((a, b) => a.id.localeCompare(b.id))
        return { mod: m, procs }
      })
      .filter((x) => x.procs.length > 0 || (!q && x.mod.processIds.length === 0))
  }, [ws.modules, idx.procs, q])

  const filteredResources = useMemo(
    () =>
      ws.resources
        .filter((r) => !q || r.id.toLowerCase().includes(q) || r.label.toLowerCase().includes(q))
        .sort((a, b) => a.id.localeCompare(b.id)),
    [ws.resources, q]
  )

  const toggleMod = (id: string) => setCollapsed((c) => ({ ...c, [id]: !c[id] }))

  return (
    <aside className="bw-sidebar">
      <div className="bw-sidebar-tabs">
        <button className={tab === 'processes' ? 'is-active' : ''} onClick={() => setTab('processes')}>
          Processes <span>{ws.processes.length}</span>
        </button>
        <button className={tab === 'resources' ? 'is-active' : ''} onClick={() => setTab('resources')}>
          Resources <span>{ws.resources.length}</span>
        </button>
        <button className={tab === 'issues' ? 'is-active' : ''} onClick={() => setTab('issues')}>
          Issues <span>{ws.issues.length}</span>
        </button>
      </div>

      <div className="bw-sidebar-search">
        <Search size={13} />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={tab === 'processes' ? 'Filter processes…' : 'Filter resources…'}
        />
      </div>

      <div className="bw-sidebar-body">
        {tab === 'processes' &&
          filteredModules.map(({ mod, procs }) => {
            const isClosed = !!collapsed[mod.id] && !q
            return (
              <div key={mod.id} className="bw-tree-group">
                <button className="bw-tree-mod" onClick={() => toggleMod(mod.id)}>
                  {isClosed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
                  <span
                    className="bw-mod-dot"
                    style={{ background: idx.moduleColor.get(mod.id) ?? '#60a5fa' }}
                  />
                  <Layers size={13} />
                  <span className="bw-tree-mod-name" title={mod.id}>
                    {mod.name}
                  </span>
                  <span className="bw-tree-count">{procs.length}</span>
                </button>
                {!isClosed && (
                  <div className="bw-tree-items">
                    {procs.map((p) => {
                      const active = route.view === 'process' && route.id === p.id
                      const callees = idx.callees.get(p.id)?.length ?? 0
                      const callers = idx.callers.get(p.id)?.length ?? 0
                      return (
                        <button
                          key={p.id}
                          className={`bw-tree-item ${active ? 'is-active' : ''}`}
                          onClick={() => navigate({ view: 'process', id: p.id })}
                          title={p.id}
                        >
                          <span className="bw-tree-icon">
                            {p.starter.kind === 'service' ? (
                              <Globe size={13} className="text-amber" />
                            ) : p.starter.kind === 'event' ? (
                              <Zap size={13} className="text-amber" />
                            ) : (
                              <Workflow size={13} className="text-purple" />
                            )}
                          </span>
                          <span className="bw-tree-label">
                            <span className="bw-tree-name">{p.name}</span>
                            {p.pkg && <span className="bw-tree-pkg">{p.pkg}</span>}
                          </span>
                          {(callers > 0 || callees > 0) && (
                            <span className="bw-tree-links" title={`${callers} callers, ${callees} calls`}>
                              {callees > 0 ? `→${callees}` : `←${callers}`}
                            </span>
                          )}
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>
            )
          })}

        {tab === 'resources' &&
          filteredResources.map((r) => {
            const Icon = RESOURCE_ICON[r.kind] ?? Database
            const color = RESOURCE_COLOR[r.kind] ?? '#94a3b8'
            const users = idx.resourceUsers.get(r.id)?.length ?? 0
            const active = selection?.kind === 'resource' && selection.id === r.id
            return (
              <button
                key={r.id}
                className={`bw-tree-item ${active ? 'is-active' : ''}`}
                onClick={() => select({ kind: 'resource', id: r.id })}
                title={r.id}
              >
                <span className="bw-tree-icon" style={{ color }}>
                  <Icon size={13} />
                </span>
                <span className="bw-tree-label">
                  <span className="bw-tree-name">{r.name}</span>
                  <span className="bw-tree-pkg">{r.label}</span>
                </span>
                <span className="bw-tree-links">{users}</span>
              </button>
            )
          })}

        {tab === 'issues' &&
          (ws.issues.length === 0 ? (
            <div className="bw-empty-sm">No parse warnings or errors.</div>
          ) : (
            ws.issues.map((iss, i) => (
              <div key={i} className={`bw-issue-item is-${iss.severity}`}>
                <AlertTriangle size={13} />
                <div>
                  <div className="bw-issue-msg">{iss.message}</div>
                  <div className="bw-issue-file">{iss.file.split(/[\\/]/).slice(-2).join('/')}</div>
                </div>
              </div>
            ))
          ))}
      </div>
    </aside>
  )
}
