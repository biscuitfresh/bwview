import { useState } from 'react'
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpLeft,
  ArrowUpRight,
  Code2,
  Database,
  ExternalLink,
  FolderOpen,
  GitBranch,
  Layers,
  Network,
  Workflow
} from 'lucide-react'
import type { ProcessDef, ProcessNode } from '@shared/model'
import { nodeById, shortType } from '../indexer'
import { useStore } from '../store'
import { CATEGORY_STYLE, EDGE_STYLE, RESOURCE_COLOR, RESOURCE_ICON } from '../theme'

export function Inspector() {
  const idx = useStore((s) => s.index)!
  const selection = useStore((s) => s.selection)
  const route = useStore((s) => s.route)
  const navigate = useStore((s) => s.navigate)
  const select = useStore((s) => s.select)
  const [xmlModal, setXmlModal] = useState<{ title: string; content: string } | null>(null)

  const openRawFile = async (file: string, title: string) => {
    try {
      const content = await window.bw.readFile(file)
      setXmlModal({ title, content })
    } catch {
      /* ignore */
    }
  }

  // Fallback to current process when nothing explicit is selected
  const effective =
    selection ?? (route.view === 'process' ? { kind: 'process' as const, id: route.id } : null)

  if (!effective) {
    return (
      <aside className="bw-inspector">
        <div className="bw-inspector-empty">
          <Workflow size={24} />
          <p>Select a process, activity, transition, or shared resource to inspect its details and links.</p>
        </div>
      </aside>
    )
  }

  return (
    <aside className="bw-inspector">
      {effective.kind === 'node' && (() => {
        const proc = idx.procs.get(effective.processId)
        const node = proc ? nodeById(proc, effective.nodeId) : undefined
        if (!proc || !node) return null
        return <NodeInspector proc={proc} node={node} />
      })()}

      {effective.kind === 'edge' && (() => {
        const proc = idx.procs.get(effective.processId)
        const edge = proc?.edges.find((e) => e.id === effective.edgeId)
        if (!proc || !edge) return null
        const src = nodeById(proc, edge.source)
        const tgt = nodeById(proc, edge.target)
        const st = EDGE_STYLE[edge.kind]
        return (
          <div className="bw-insp-scroll">
            <div className="bw-insp-head">
              <span className="bw-insp-kicker" style={{ color: st.color }}>
                TRANSITION · {st.label.toUpperCase()}
              </span>
              <h3>{edge.name || 'Transition'}</h3>
            </div>
            <div className="bw-insp-section">
              <div className="bw-insp-label">Path</div>
              <div className="bw-edge-path-box">
                <button className="bw-link-chip" onClick={() => select({ kind: 'node', processId: proc.id, nodeId: edge.source })}>
                  {src?.name ?? edge.source}
                </button>
                <ArrowRight size={13} />
                <button className="bw-link-chip" onClick={() => select({ kind: 'node', processId: proc.id, nodeId: edge.target })}>
                  {tgt?.name ?? edge.target}
                </button>
              </div>
            </div>
            {edge.condition && (
              <div className="bw-insp-section">
                <div className="bw-insp-label">XPath Condition</div>
                <pre className="bw-code-block">{edge.condition}</pre>
              </div>
            )}
          </div>
        )
      })()}

      {effective.kind === 'process' && (() => {
        const proc = idx.procs.get(effective.id)
        if (!proc) return null
        const callers = idx.callers.get(proc.id) ?? []
        const callees = idx.callees.get(proc.id) ?? []
        return (
          <div className="bw-insp-scroll">
            <div className="bw-insp-head">
              <span className="bw-insp-kicker">PROCESS · {proc.moduleId}</span>
              <h3>{proc.name}</h3>
              <div className="bw-insp-sub">{proc.id}</div>
              <div className="bw-insp-actions">
                {route.view !== 'process' || route.id !== proc.id ? (
                  <button className="bw-btn-sm-primary" onClick={() => navigate({ view: 'process', id: proc.id })}>
                    <Workflow size={13} /> Open Diagram
                  </button>
                ) : null}
                <button className="bw-btn-sm" onClick={() => navigate({ view: 'graph', focus: proc.id })}>
                  <Network size={13} /> Dependency Map
                </button>
                <button className="bw-btn-sm" onClick={() => openRawFile(proc.file, `${proc.name}.bwp`)}>
                  <Code2 size={13} /> XML
                </button>
                <button className="bw-btn-sm" onClick={() => window.bw.reveal(proc.file)} title="Reveal in file manager">
                  <FolderOpen size={13} />
                </button>
              </div>
            </div>

            <div className="bw-kv-grid">
              <div><span>Starter</span><strong>{proc.starter.label}</strong></div>
              <div><span>Activities</span><strong>{proc.activityCount}</strong></div>
              <div><span>Callable</span><strong>{proc.callable ? 'Yes' : 'No'}</strong></div>
              <div><span>Stateless</span><strong>{proc.stateless ? 'Yes' : 'No'}</strong></div>
              {proc.input && <div><span>Input</span><strong className="bw-mono">{shortType(proc.input)}</strong></div>}
              {proc.output && <div><span>Output</span><strong className="bw-mono">{shortType(proc.output)}</strong></div>}
            </div>

            <div className="bw-insp-section">
              <div className="bw-insp-label"><ArrowUpLeft size={12} /> Called By ({callers.length})</div>
              {callers.length === 0 ? (
                <div className="bw-muted-sm">No other processes call this process.</div>
              ) : (
                <div className="bw-ref-list">
                  {callers.map((c) => (
                    <button
                      key={c.process}
                      className="bw-ref-item"
                      onClick={() => navigate({ view: 'process', id: c.process, focusNode: c.nodes[0]?.id })}
                    >
                      <div>
                        <div className="bw-ref-name">{c.process.split('.').pop()}</div>
                        <div className="bw-ref-sub">activity: {c.nodes.map((n) => n.name).join(', ')}</div>
                      </div>
                      <ArrowUpRight size={13} />
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="bw-insp-section">
              <div className="bw-insp-label"><ArrowUpRight size={12} /> Calls ({callees.length})</div>
              {callees.length === 0 ? (
                <div className="bw-muted-sm">Does not call any subprocesses.</div>
              ) : (
                <div className="bw-ref-list">
                  {callees.map((c) => (
                    <button
                      key={`${c.target}:${c.spawn}`}
                      className={`bw-ref-item ${c.resolved ? '' : 'is-broken'}`}
                      onClick={() => c.resolved && navigate({ view: 'process', id: c.target })}
                      disabled={!c.resolved}
                    >
                      <div>
                        <div className="bw-ref-name">{c.target.split('.').pop()}</div>
                        <div className="bw-ref-sub">
                          {c.target} {c.spawn ? '· async' : ''} {!c.resolved ? '· unresolved' : ''}
                        </div>
                      </div>
                      {c.resolved ? <ArrowUpRight size={13} /> : <AlertTriangle size={13} />}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {proc.resourceRefs.length > 0 && (
              <div className="bw-insp-section">
                <div className="bw-insp-label"><Database size={12} /> Shared Resources ({proc.resourceRefs.length})</div>
                <div className="bw-ref-list">
                  {proc.resourceRefs.map((rId) => {
                    const r = idx.res.get(rId)
                    return (
                      <button key={rId} className="bw-ref-item" onClick={() => r && select({ kind: 'resource', id: rId })}>
                        <div>
                          <div className="bw-ref-name">{r?.name ?? rId.split('.').pop()}</div>
                          <div className="bw-ref-sub">{r?.label ?? rId}</div>
                        </div>
                        <ArrowUpRight size={13} />
                      </button>
                    )
                  })}
                </div>
              </div>
            )}

            {proc.properties.length > 0 && (
              <div className="bw-insp-section">
                <div className="bw-insp-label">Process Properties ({proc.properties.length})</div>
                <div className="bw-prop-list">
                  {proc.properties.map((p) => (
                    <div key={p.name} className="bw-prop-row">
                      <span className="bw-mono">{p.name}</span>
                      <span className="bw-prop-val" title={p.value}>{p.value || '—'}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )
      })()}

      {effective.kind === 'resource' && (() => {
        const r = idx.res.get(effective.id)
        if (!r) return null
        const Icon = RESOURCE_ICON[r.kind] ?? Database
        const color = RESOURCE_COLOR[r.kind] ?? '#94a3b8'
        const users = idx.resourceUsers.get(r.id) ?? []
        return (
          <div className="bw-insp-scroll">
            <div className="bw-insp-head">
              <span className="bw-insp-kicker" style={{ color }}>
                <Icon size={12} /> {r.label.toUpperCase()}
              </span>
              <h3>{r.name}</h3>
              <div className="bw-insp-sub">{r.id}</div>
              <div className="bw-insp-actions">
                <button className="bw-btn-sm" onClick={() => openRawFile(r.file, r.name)}>
                  <Code2 size={13} /> XML
                </button>
                <button className="bw-btn-sm" onClick={() => window.bw.reveal(r.file)}>
                  <FolderOpen size={13} /> Reveal
                </button>
              </div>
            </div>
            {Object.keys(r.details).length > 0 && (
              <div className="bw-insp-section">
                <div className="bw-insp-label">Configuration</div>
                <div className="bw-prop-list">
                  {Object.entries(r.details).map(([k, v]) => (
                    <div key={k} className="bw-prop-row">
                      <span>{k}</span>
                      <span className="bw-mono bw-prop-val" title={v}>{v}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
            <div className="bw-insp-section">
              <div className="bw-insp-label">Used By Processes ({users.length})</div>
              {users.length === 0 ? (
                <div className="bw-muted-sm">Not directly referenced by any process.</div>
              ) : (
                <div className="bw-ref-list">
                  {users.map((pid) => (
                    <button key={pid} className="bw-ref-item" onClick={() => navigate({ view: 'process', id: pid })}>
                      <div>
                        <div className="bw-ref-name">{pid.split('.').pop()}</div>
                        <div className="bw-ref-sub">{pid}</div>
                      </div>
                      <ArrowUpRight size={13} />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        )
      })()}

      {effective.kind === 'module' && (() => {
        const m = idx.mods.get(effective.id)
        if (!m) return null
        return (
          <div className="bw-insp-scroll">
            <div className="bw-insp-head">
              <span className="bw-insp-kicker">
                <Layers size={12} /> {m.kind === 'shared' ? 'SHARED MODULE' : 'APPLICATION MODULE'}
              </span>
              <h3>{m.name}</h3>
              <div className="bw-insp-sub">{m.relPath}</div>
            </div>
            <div className="bw-kv-grid">
              <div><span>Version</span><strong>{m.version ?? '—'}</strong></div>
              <div><span>BW Version</span><strong>{m.bwVersion?.split(' ')[0] ?? '—'}</strong></div>
              <div><span>Processes</span><strong>{m.processIds.length}</strong></div>
              <div><span>Resources</span><strong>{m.resourceIds.length}</strong></div>
            </div>
            {m.services.length > 0 && (
              <div className="bw-insp-section">
                <div className="bw-insp-label">Exposed Services ({m.services.length})</div>
                <div className="bw-ref-list">
                  {m.services.map((s) => (
                    <button
                      key={s.name}
                      className="bw-ref-item"
                      onClick={() => s.processName && navigate({ view: 'process', id: s.processName })}
                      disabled={!s.processName}
                    >
                      <div>
                        <div className="bw-ref-name">{s.name}</div>
                        <div className="bw-ref-sub">
                          {s.kind.toUpperCase()} {s.path ?? ''}
                        </div>
                      </div>
                      <ArrowUpRight size={13} />
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )
      })()}

      {xmlModal && (
        <div className="bw-modal-backdrop" onClick={() => setXmlModal(null)}>
          <div className="bw-modal" onClick={(e) => e.stopPropagation()}>
            <div className="bw-modal-head">
              <span>{xmlModal.title}</span>
              <button className="bw-btn-sm" onClick={() => setXmlModal(null)}>Close</button>
            </div>
            <pre className="bw-modal-code">{xmlModal.content}</pre>
          </div>
        </div>
      )}
    </aside>
  )
}

function NodeInspector({ proc, node }: { proc: ProcessDef; node: ProcessNode }) {
  const idx = useStore((s) => s.index)!
  const navigate = useStore((s) => s.navigate)
  const select = useStore((s) => s.select)
  const [tab, setTab] = useState<'details' | 'mappings' | 'xslt'>('details')

  const cat = node.category ?? 'other'
  const st = CATEGORY_STYLE[cat] ?? CATEGORY_STYLE.other
  const targetExists = !!node.subProcess && idx.procs.has(node.subProcess)
  const allMappings = node.bindings?.flatMap((b) => b.mappings) ?? []
  const hasBindings = (node.bindings?.length ?? 0) > 0

  return (
    <div className="bw-insp-scroll">
      <div className="bw-insp-head">
        <span className="bw-insp-kicker" style={{ color: st.color }}>
          {node.type === 'group' ? `GROUP · ${node.groupKind}` : node.typeLabel || st.label}
        </span>
        <h3>{node.name}</h3>
        {node.activityType && <div className="bw-insp-sub bw-mono">{node.activityType}</div>}
      </div>

      {node.subProcess && (
        <div className={`bw-subproc-card ${targetExists ? '' : 'is-broken'}`}>
          <div>
            <div className="bw-subproc-kicker">
              <GitBranch size={11} /> Linked Subprocess {node.spawn ? '· Async Spawn' : ''}
            </div>
            <div className="bw-subproc-name">{node.subProcess}</div>
          </div>
          {targetExists ? (
            <button
              className="bw-btn-sm-primary"
              onClick={() => navigate({ view: 'process', id: node.subProcess! })}
            >
              Open <ExternalLink size={12} />
            </button>
          ) : (
            <span className="bw-pill bw-pill-red">Unresolved</span>
          )}
        </div>
      )}

      {hasBindings && (
        <div className="bw-insp-tabs">
          <button className={tab === 'details' ? 'is-active' : ''} onClick={() => setTab('details')}>
            Details
          </button>
          <button className={tab === 'mappings' ? 'is-active' : ''} onClick={() => setTab('mappings')}>
            Mappings ({allMappings.length})
          </button>
          <button className={tab === 'xslt' ? 'is-active' : ''} onClick={() => setTab('xslt')}>
            XSLT
          </button>
        </div>
      )}

      {(tab === 'details' || !hasBindings) && (
        <>
          {node.groupDetail && (
            <div className="bw-insp-section">
              <div className="bw-insp-label">Condition / Detail</div>
              <pre className="bw-code-block">{node.groupDetail}</pre>
            </div>
          )}

          {node.config?.sqlStatement && (
            <div className="bw-insp-section">
              <div className="bw-insp-label">SQL Statement</div>
              <pre className="bw-code-block bw-sql">{node.config.sqlStatement.trim()}</pre>
            </div>
          )}

          {node.partnerLink && (
            <div className="bw-insp-section">
              <div className="bw-insp-label">Service / Reference</div>
              <div className="bw-prop-list">
                <div className="bw-prop-row"><span>Partner Link</span><span className="bw-mono">{node.partnerLink}</span></div>
                {node.operation && <div className="bw-prop-row"><span>Operation</span><span className="bw-mono">{node.operation}</span></div>}
                {node.faultName && <div className="bw-prop-row"><span>Fault</span><span className="bw-mono">{node.faultName}</span></div>}
              </div>
            </div>
          )}

          {node.resourceRefs && node.resourceRefs.length > 0 && (
            <div className="bw-insp-section">
              <div className="bw-insp-label"><Database size={12} /> Shared Resources</div>
              <div className="bw-ref-list">
                {node.resourceRefs.map((rId) => {
                  const r = idx.res.get(rId)
                  return (
                    <button key={rId} className="bw-ref-item" onClick={() => r && select({ kind: 'resource', id: rId })}>
                      <div>
                        <div className="bw-ref-name">{r?.name ?? rId.split('.').pop()}</div>
                        <div className="bw-ref-sub">{r?.label ?? rId}</div>
                      </div>
                      <ArrowUpRight size={13} />
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {node.config && Object.keys(node.config).filter((k) => k !== 'sqlStatement').length > 0 && (
            <div className="bw-insp-section">
              <div className="bw-insp-label">Configuration</div>
              <div className="bw-prop-list">
                {Object.entries(node.config)
                  .filter(([k, v]) => k !== 'sqlStatement' && v !== '')
                  .map(([k, v]) => (
                    <div key={k} className="bw-prop-row">
                      <span>{k}</span>
                      <span className="bw-mono bw-prop-val" title={v}>{v}</span>
                    </div>
                  ))}
              </div>
            </div>
          )}

          <div className="bw-insp-section">
            <div className="bw-insp-label">Process</div>
            <button className="bw-ref-item" onClick={() => select({ kind: 'process', id: proc.id })}>
              <div>
                <div className="bw-ref-name">{proc.name}</div>
                <div className="bw-ref-sub">Back to process summary</div>
              </div>
              <ArrowUpLeft size={13} />
            </button>
          </div>
        </>
      )}

      {tab === 'mappings' && hasBindings && (
        <div className="bw-insp-section">
          {allMappings.length === 0 ? (
            <div className="bw-muted-sm">No scalar value mappings parsed (check XSLT tab).</div>
          ) : (
            <div className="bw-map-list">
              {allMappings.map((m, i) => (
                <div key={i} className="bw-map-row">
                  <div className="bw-map-target" title={m.target}>{m.target}</div>
                  <div className="bw-map-src" title={m.source}>← {m.source}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'xslt' && hasBindings && (
        <div className="bw-insp-section">
          {node.bindings!.map((b, i) => (
            <pre key={i} className="bw-code-block bw-xslt">{b.expression}</pre>
          ))}
        </div>
      )}
    </div>
  )
}
