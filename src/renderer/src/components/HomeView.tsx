import { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  ArrowUpRight,
  Clock,
  Database,
  FolderOpen,
  Globe,
  Layers,
  Network,
  Sparkles,
  Trash2,
  Workflow,
  Zap,
  RefreshCw
} from 'lucide-react'
import { findCycles } from '../indexer'
import { useStore } from '../store'

export function WelcomeView({
  onPick,
  onOpenPath
}: {
  onPick: () => void
  onOpenPath: (p: string) => void
}) {
  const [recent, setRecent] = useState<string[]>([])
  const [sample, setSample] = useState<string | null>(null)
  const error = useStore((s) => s.error)

  useEffect(() => {
    window.bw.recent().then(setRecent)
    window.bw.samplePath().then(setSample)
  }, [])

  const removeRecent = async (p: string, e: React.MouseEvent) => {
    e.stopPropagation()
    await window.bw.removeRecent(p)
    setRecent((r) => r.filter((x) => x !== p))
  }

  return (
    <div className="bw-welcome">
      <div className="bw-welcome-glow" />
      <div className="bw-welcome-card">
        <div className="bw-welcome-logo">
          <Workflow size={28} />
        </div>
        <h1>BW View</h1>
        <p className="bw-welcome-sub">
          A fast, visual explorer for <strong>TIBCO BusinessWorks 6.11</strong> workspaces. Inspect
          processes, trace data mappings, and click straight through linked subprocesses across modules.
        </p>

        <div className="bw-welcome-actions" style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
          <button className="bw-btn-primary" onClick={onPick}>
            <FolderOpen size={16} />
            Open BusinessWorks Workspace
          </button>
          {sample && (
            <button className="bw-btn-sm" style={{ padding: '10px 16px', fontSize: 13 }} onClick={() => onOpenPath(sample)}>
              <Sparkles size={15} />
              Try Sample BW 6.11 Workspace
            </button>
          )}
        </div>

        {error && (
          <div className="bw-alert-err">
            <AlertTriangle size={15} />
            <span>{error}</span>
          </div>
        )}

        <div className="bw-feature-grid">
          <div className="bw-feature">
            <Network size={18} />
            <div>
              <div className="bw-feature-title">Dependency Map</div>
              <div className="bw-feature-desc">See how processes &amp; shared modules join together.</div>
            </div>
          </div>
          <div className="bw-feature">
            <ArrowUpRight size={18} />
            <div>
              <div className="bw-feature-title">Click-Through Subprocesses</div>
              <div className="bw-feature-desc">Jump into callees and trace back up to callers.</div>
            </div>
          </div>
          <div className="bw-feature">
            <Sparkles size={18} />
            <div>
              <div className="bw-feature-title">Flow Trace &amp; Mappings</div>
              <div className="bw-feature-desc">Readable XSLT mappings, SQL previews &amp; XPath conditions.</div>
            </div>
          </div>
        </div>

        {recent.length > 0 && (
          <div className="bw-recent">
            <div className="bw-recent-title">
              <Clock size={13} /> Recent Workspaces
            </div>
            <div className="bw-recent-list">
              {recent.map((p) => (
                <button key={p} className="bw-recent-item" onClick={() => onOpenPath(p)}>
                  <div className="bw-recent-info">
                    <span className="bw-recent-name">{p.split(/[\\/]/).pop()}</span>
                    <span className="bw-recent-path">{p}</span>
                  </div>
                  <span className="bw-recent-del" onClick={(e) => removeRecent(p, e)} title="Remove">
                    <Trash2 size={13} />
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

export function HomeView() {
  const ws = useStore((s) => s.workspace)!
  const idx = useStore((s) => s.index)!
  const navigate = useStore((s) => s.navigate)
  const select = useStore((s) => s.select)

  const cycles = useMemo(() => findCycles(idx), [idx])
  const brokenCalls = useMemo(() => ws.calls.filter((c) => !c.resolved), [ws.calls])

  return (
    <div className="bw-home">
      <div className="bw-home-header">
        <div>
          <div className="bw-home-kicker">WORKSPACE OVERVIEW</div>
          <h1 className="bw-home-title">{ws.root.split(/[\\/]/).pop()}</h1>
          <div className="bw-home-path">{ws.root}</div>
        </div>
        <button className="bw-btn-primary" onClick={() => navigate({ view: 'graph' })}>
          <Network size={16} />
          Open Process Dependency Map
        </button>
      </div>

      <div className="bw-stats-grid">
        <div className="bw-stat-card">
          <div className="bw-stat-icon blue"><Layers size={18} /></div>
          <div>
            <div className="bw-stat-val">{ws.modules.length}</div>
            <div className="bw-stat-lbl">Modules</div>
          </div>
        </div>
        <div className="bw-stat-card">
          <div className="bw-stat-icon purple"><Workflow size={18} /></div>
          <div>
            <div className="bw-stat-val">{ws.processes.length}</div>
            <div className="bw-stat-lbl">Processes</div>
          </div>
        </div>
        <div className="bw-stat-card">
          <div className="bw-stat-icon cyan"><Network size={18} /></div>
          <div>
            <div className="bw-stat-val">{ws.calls.length}</div>
            <div className="bw-stat-lbl">Process Links</div>
          </div>
        </div>
        <div className="bw-stat-card">
          <div className="bw-stat-icon amber"><Database size={18} /></div>
          <div>
            <div className="bw-stat-val">{ws.resources.length}</div>
            <div className="bw-stat-lbl">Shared Resources</div>
          </div>
        </div>
        <div className="bw-stat-card">
          <div className="bw-stat-icon emerald"><Sparkles size={18} /></div>
          <div>
            <div className="bw-stat-val">{idx.totalActivities}</div>
            <div className="bw-stat-lbl">Activities</div>
          </div>
        </div>
      </div>

      <div className="bw-home-cols">
        <section className="bw-card">
          <div className="bw-card-head">
            <h2><Zap size={15} /> Entry Points ({idx.entryPoints.length})</h2>
            <span className="bw-card-hint">Services, HTTP/JMS receivers, timers</span>
          </div>
          {idx.entryPoints.length === 0 ? (
            <div className="bw-empty-sm">No service or event starters detected.</div>
          ) : (
            <div className="bw-entry-list">
              {idx.entryPoints.map((p) => (
                <button
                  key={p.id}
                  className="bw-entry-item"
                  onClick={() => navigate({ view: 'process', id: p.id })}
                >
                  <div className="bw-entry-icon">
                    {p.starter.kind === 'service' ? <Globe size={15} /> : <Zap size={15} />}
                  </div>
                  <div className="bw-entry-info">
                    <div className="bw-entry-name">{p.name}</div>
                    <div className="bw-entry-sub">
                      <span className="bw-pill bw-pill-amber">{p.starter.label}</span>
                      {p.starter.detail && <span className="bw-mono">{p.starter.detail}</span>}
                    </div>
                  </div>
                  <div className="bw-entry-right">
                    <span>→ {idx.callees.get(p.id)?.length ?? 0}</span>
                    <ArrowUpRight size={14} />
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>

        <section className="bw-card">
          <div className="bw-card-head">
            <h2><AlertTriangle size={15} /> Architecture Insights</h2>
            <span className="bw-card-hint">Cross-process checks</span>
          </div>
          <div className="bw-insights">
            <div className={`bw-insight ${brokenCalls.length ? 'is-warn' : 'is-ok'}`}>
              <div className="bw-insight-title">
                Unresolved Subprocess Calls: <strong>{brokenCalls.length}</strong>
              </div>
              {brokenCalls.length > 0 && (
                <div className="bw-insight-list">
                  {brokenCalls.map((c) => (
                    <button
                      key={`${c.source}->${c.target}`}
                      className="bw-link-chip"
                      onClick={() => navigate({ view: 'process', id: c.source })}
                    >
                      {c.source.split('.').pop()} → {c.target}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className={`bw-insight ${idx.unused.size ? 'is-info' : 'is-ok'}`}>
              <div className="bw-insight-title">
                Unreferenced Subprocesses: <strong>{idx.unused.size}</strong>
              </div>
              {idx.unused.size > 0 && (
                <div className="bw-insight-list">
                  {[...idx.unused].slice(0, 8).map((id) => (
                    <button
                      key={id}
                      className="bw-link-chip"
                      onClick={() => navigate({ view: 'process', id })}
                    >
                      {id.split('.').pop()}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className={`bw-insight ${cycles.length ? 'is-warn' : 'is-ok'}`}>
              <div className="bw-insight-title">
                <RefreshCw size={12} /> Circular Call Chains: <strong>{cycles.length}</strong>
              </div>
              {cycles.length > 0 && (
                <div className="bw-insight-list">
                  {cycles.map((c, i) => (
                    <span key={i} className="bw-mono-sm">
                      {c.map((x) => x.split('.').pop()).join(' → ')}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>
      </div>

      <section className="bw-card">
        <div className="bw-card-head">
          <h2><Layers size={15} /> Modules ({ws.modules.length})</h2>
        </div>
        <div className="bw-mod-grid">
          {ws.modules.map((m) => (
            <div
              key={m.id}
              className="bw-mod-card"
              style={{ '--m-accent': idx.moduleColor.get(m.id) ?? '#60a5fa' } as React.CSSProperties}
              onClick={() => select({ kind: 'module', id: m.id })}
            >
              <div className="bw-mod-card-top">
                <span className="bw-mod-dot" />
                <span className="bw-mod-card-name">{m.name}</span>
                <span className={`bw-pill ${m.kind === 'shared' ? 'bw-pill-teal' : 'bw-pill-blue'}`}>
                  {m.kind === 'shared' ? 'Shared' : 'App'}
                </span>
              </div>
              <div className="bw-mod-card-stats">
                <span>{m.processIds.length} processes</span>
                <span>{m.resourceIds.length} resources</span>
                {m.bwVersion && <span>BW {m.bwVersion.split(' ')[0]}</span>}
              </div>
              <div className="bw-mod-card-procs">
                {m.processIds.slice(0, 6).map((pid) => (
                  <button
                    key={pid}
                    className="bw-link-chip"
                    onClick={(e) => {
                      e.stopPropagation()
                      navigate({ view: 'process', id: pid })
                    }}
                  >
                    {pid.split('.').pop()}
                  </button>
                ))}
                {m.processIds.length > 6 && (
                  <span className="bw-more">+{m.processIds.length - 6} more</span>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}
