// BW View — Zero-Dependency Vanilla ES Module App
import { CATEGORY_STYLE, EDGE_STYLE, GROUP_STYLE, MODULE_COLORS, icon } from './icons.js'
import { parseWorkspace } from './parser.js'
import { layoutCallGraph, layoutProcess } from './layout.js'
import { attachViewport, edgePath } from './canvas.js'
import { mountStack3D } from './stack3d.js'

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
const shortType = (q) => { const m = String(q || '').match(/^\{.*\}(.*)$/); return m ? m[1] : (q || '—') }

const state = {
  ws: null,
  idx: null,
  rawFiles: new Map(),
  recent: [],
  route: { view: 'home' },
  history: [{ view: 'home' }],
  historyIndex: 0,
  selection: null,
  sidebarTab: 'processes',
  sidebarQuery: '',
  sidebarOpen: true,
  inspectorOpen: true,
  inspTab: 'details',
  direction: 'RIGHT',
  traceMode: true,
  groupByModule: true,
  moduleFilter: null,
  paletteOpen: false,
  paletteQuery: '',
  xmlModal: null,
  theme: localStorage.getItem('bwview-theme') === 'light' ? 'light' : 'dark',
  camera2d: { scale: null, tx: 0, ty: 0, userZoomed: false },
  cameraGraph: { scale: null, tx: 0, ty: 0, userZoomed: false },
  camera3d: { initialized: false },
  error: null
}

let cleanupStage = null

async function api(path, opts) {
  const r = await fetch(path, opts)
  if (!r.ok) throw new Error(await r.text())
  return r.status === 204 ? null : r.json()
}

function loadPayload(payload, keepRoute = false) {
  const { ws, idx, rawFiles } = parseWorkspace(payload.root, payload.files)
  state.ws = ws; state.idx = idx; state.rawFiles = rawFiles; state.error = null
  if (!keepRoute) {
    state.route = { view: 'home' }; state.history = [{ view: 'home' }]; state.historyIndex = 0; state.selection = null
  }
  render()
}

async function pickWorkspace() {
  try {
    const res = await api('/api/pick')
    if (res && !res.canceled) loadPayload(res)
  } catch (e) { state.error = e.message; render() }
}

async function openSample() {
  try { loadPayload(await api('/api/sample')) } catch (e) { state.error = e.message; render() }
}

async function openPath(root) {
  try {
    const res = await api('/api/open', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ root }) })
    loadPayload(res)
  } catch (e) { state.error = e.message; render() }
}

async function reloadWorkspace() {
  try {
    const res = await api('/api/reload')
    if (res && !res.empty) loadPayload(res, true)
  } catch { /* ignore */ }
}

function navigate(r) {
  if (JSON.stringify(r) === JSON.stringify(state.route)) return
  const h = state.history.slice(0, state.historyIndex + 1)
  h.push(r)
  state.history = h.slice(-80); state.historyIndex = state.history.length - 1; state.route = r
  if (r.view === 'process' || r.view === 'stack3d') {
    state.selection = r.focusNode ? { kind: 'node', processId: r.id, nodeId: r.focusNode } : { kind: 'process', id: r.id }
  }
  state.inspTab = 'details'
  render()
}

function back() {
  if (state.historyIndex <= 0) return
  state.historyIndex--
  state.route = state.history[state.historyIndex]
  if (state.route.view === 'process' || state.route.view === 'stack3d') state.selection = { kind: 'process', id: state.route.id }
  render()
}

function forward() {
  if (state.historyIndex >= state.history.length - 1) return
  state.historyIndex++
  state.route = state.history[state.historyIndex]
  if (state.route.view === 'process' || state.route.view === 'stack3d') state.selection = { kind: 'process', id: state.route.id }
  render()
}

function modColor(modId) {
  const i = state.ws ? state.ws.modules.findIndex((m) => m.id === modId) : 0
  return MODULE_COLORS[(i < 0 ? 0 : i) % MODULE_COLORS.length]
}

// ------------------------------------------------------------------ Renderers
function renderTopBar() {
  const { ws, route, history, historyIndex, sidebarOpen, inspectorOpen, theme } = state
  return `<header class="bw-topbar">
    <div class="bw-topbar-left">
      <button class="bw-brand" data-act="home"><span class="bw-brand-mark">BW</span><span>BW View</span></button>
      ${ws ? `
        <div class="bw-sep"></div>
        <button class="bw-icon-btn" data-act="toggleSidebar" data-active="${sidebarOpen}" title="Toggle explorer">${icon('panelL', 15)}</button>
        <button class="bw-icon-btn" data-act="back" ${historyIndex <= 0 ? 'disabled' : ''} title="Back">${icon('left', 15)}</button>
        <button class="bw-icon-btn" data-act="forward" ${historyIndex >= history.length - 1 ? 'disabled' : ''} title="Forward">${icon('right', 15)}</button>
        <nav class="bw-tabs">
          <button class="${route.view === 'home' ? 'is-active' : ''}" data-act="home">${icon('home', 13)} Overview</button>
          <button class="${route.view === 'graph' ? 'is-active' : ''}" data-act="graph">${icon('network', 13)} Dependency Map</button>
          <button class="${route.view === 'stack3d' ? 'is-active' : ''}" data-act="stack3d">${icon('box', 13)} 3D Stack</button>
        </nav>
        ${route.view === 'process' || route.view === 'stack3d' ? `<div class="bw-crumb"><span>/</span><span class="bw-crumb-proc">${esc(route.id)}</span></div>` : ''}
      ` : ''}
    </div>
    <div class="bw-topbar-right">
      ${ws ? `
        <button class="bw-search-trigger" data-act="palette">${icon('search', 13)}<span>Jump to process, activity, resource…</span><kbd>Ctrl K</kbd></button>
        <button class="bw-icon-btn" data-act="reload" title="Reload workspace">${icon('refresh', 14)}</button>
      ` : ''}
      <button class="bw-icon-btn" data-act="theme" title="Toggle theme">${icon(theme === 'dark' ? 'sun' : 'moon', 14)}</button>
      <button class="bw-icon-btn" data-act="pick" title="Open workspace folder">${icon('folder', 15)}</button>
      ${ws ? `<button class="bw-icon-btn" data-act="toggleInspector" data-active="${inspectorOpen}" title="Toggle inspector">${icon('panelR', 15)}</button>` : ''}
    </div>
  </header>`
}

function renderWelcome() {
  return `<div class="bw-welcome">
    <div class="bw-welcome-card">
      <div class="bw-welcome-head">
        <div class="bw-welcome-logo">BW</div>
        <div>
          <h1>BW View</h1>
          <div class="bw-welcome-tag">TIBCO BusinessWorks 6.11 · Zero-Dependency Explorer</div>
        </div>
      </div>
      <p class="bw-welcome-sub">Inspect <code>.bwp</code> process schematics, trace XSLT data mappings and SQL queries, and fly through linked subprocesses in 2D or 3D — compiled with zero external dependencies.</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button class="bw-btn-primary" data-act="pick">${icon('folder', 14)} Open Workspace Folder</button>
        <button class="bw-btn-sm" style="padding:8px 13px" data-act="sample">Load Sample BW 6.11 Workspace</button>
      </div>
      ${state.error ? `<div class="bw-alert-err">${icon('alert', 14)}<span>${esc(state.error)}</span></div>` : ''}
      <div class="bw-feature-grid">
        <div class="bw-feature">${icon('network', 16)}<div class="bw-feature-title">Dependency Map</div><div class="bw-feature-desc">See how processes &amp; shared modules join together.</div></div>
        <div class="bw-feature">${icon('box', 16)}<div class="bw-feature-title">3D Layer Stack</div><div class="bw-feature-desc">Explore callers above and callees below in 3D.</div></div>
        <div class="bw-feature">${icon('spark', 16)}<div class="bw-feature-title">Zero Dependencies</div><div class="bw-feature-desc">Pure Go stdlib + vanilla JS. Instant corporate approval.</div></div>
      </div>
      ${state.recent.length ? `
        <div class="bw-recent">
          <div class="bw-recent-title">${icon('clock', 12)} Recent Workspaces</div>
          <div class="bw-recent-list">
            ${state.recent.map((r) => `<button class="bw-recent-item" data-open-recent="${esc(r)}">
              <div class="bw-recent-info"><span class="bw-recent-name">${esc(r.split(/[\\/]/).pop())}</span><span class="bw-recent-path">${esc(r)}</span></div>
              <span class="bw-recent-del" data-del-recent="${esc(r)}">${icon('trash', 13)}</span>
            </button>`).join('')}
          </div>
        </div>` : ''}
    </div>
  </div>`
}

function renderSidebar() {
  const { ws, idx, sidebarTab, sidebarQuery, route, selection } = state
  const q = sidebarQuery.trim().toLowerCase()
  let body = ''
  if (sidebarTab === 'processes') {
    body = ws.modules.map((m) => {
      const procs = m.processIds.map((id) => idx.procs.get(id)).filter((p) => p && (!q || p.id.toLowerCase().includes(q))).sort((a, b) => a.id.localeCompare(b.id))
      if (!procs.length && q) return ''
      return `<div class="bw-tree-group">
        <div class="bw-tree-mod"><span class="bw-mod-dot" style="background:${modColor(m.id)}"></span>${icon('layers', 12)}<span class="bw-tree-mod-name">${esc(m.name)}</span><span class="bw-tree-count">${procs.length}</span></div>
        <div class="bw-tree-items">${procs.map((p) => {
          const active = (route.view === 'process' || route.view === 'stack3d') && route.id === p.id
          const out = (idx.callees.get(p.id) || []).length, inc = (idx.callers.get(p.id) || []).length
          const ic = p.starter.kind === 'service' ? icon('globe', 13, 'text-amber') : p.starter.kind === 'event' ? icon('zap', 13, 'text-amber') : icon('workflow', 13, 'text-accent')
          return `<button class="bw-tree-item ${active ? 'is-active' : ''}" data-open-proc="${esc(p.id)}">
            <span class="bw-tree-icon">${ic}</span>
            <span class="bw-tree-label"><span class="bw-tree-name">${esc(p.name)}</span><span class="bw-tree-pkg">${esc(p.pkg || p.moduleId)}</span></span>
            ${out || inc ? `<span class="bw-tree-links">${out ? '→' + out : '←' + inc}</span>` : ''}
          </button>`
        }).join('')}</div>
      </div>`
    }).join('')
  } else if (sidebarTab === 'resources') {
    body = ws.resources.filter((r) => !q || r.id.toLowerCase().includes(q)).map((r) => {
      const active = selection?.kind === 'resource' && selection.id === r.id
      const users = (idx.resourceUsers.get(r.id) || []).length
      return `<button class="bw-tree-item ${active ? 'is-active' : ''}" data-sel-res="${esc(r.id)}">
        <span class="bw-tree-icon text-amber">${icon('db', 13)}</span>
        <span class="bw-tree-label"><span class="bw-tree-name">${esc(r.name)}</span><span class="bw-tree-pkg">${esc(r.label)}</span></span>
        <span class="bw-tree-links">${users}</span>
      </button>`
    }).join('')
  } else {
    body = ws.issues.length ? ws.issues.map((i) => `<div class="bw-issue-item is-${i.severity}">${icon('alert', 13)}<div><div class="bw-issue-msg">${esc(i.message)}</div><div class="bw-issue-file">${esc(i.file)}</div></div></div>`).join('') : '<div class="bw-empty-sm">No issues found.</div>'
  }
  return `<aside class="bw-sidebar">
    <div class="bw-sidebar-tabs">
      <button class="${sidebarTab === 'processes' ? 'is-active' : ''}" data-stab="processes">Processes <span>${ws.processes.length}</span></button>
      <button class="${sidebarTab === 'resources' ? 'is-active' : ''}" data-stab="resources">Resources <span>${ws.resources.length}</span></button>
      <button class="${sidebarTab === 'issues' ? 'is-active' : ''}" data-stab="issues">Issues <span>${ws.issues.length}</span></button>
    </div>
    <div class="bw-sidebar-search">${icon('search', 13)}<input id="sb-filter" value="${esc(sidebarQuery)}" placeholder="Filter…"/></div>
    <div class="bw-sidebar-body">${body}</div>
  </aside>`
}

function renderHome() {
  const { ws, idx } = state
  const broken = ws.calls.filter((c) => !c.resolved)
  return `<div class="bw-home">
    <div class="bw-home-header">
      <div>
        <div class="bw-home-kicker">WORKSPACE OVERVIEW</div>
        <h1 class="bw-home-title">${esc(ws.root.split(/[\\/]/).pop())}</h1>
        <div class="bw-home-path">${esc(ws.root)}</div>
      </div>
      <button class="bw-btn-primary" data-act="graph">${icon('network', 15)} Open Process Dependency Map</button>
    </div>
    <div class="bw-telemetry">
      <div class="bw-tele-cell"><span class="bw-tele-lbl">Modules</span><span class="bw-tele-val">${ws.modules.length}</span></div>
      <div class="bw-tele-cell"><span class="bw-tele-lbl">Processes</span><span class="bw-tele-val">${ws.processes.length}</span></div>
      <div class="bw-tele-cell"><span class="bw-tele-lbl">Process Links</span><span class="bw-tele-val">${ws.calls.length}</span></div>
      <div class="bw-tele-cell"><span class="bw-tele-lbl">Shared Resources</span><span class="bw-tele-val">${ws.resources.length}</span></div>
      <div class="bw-tele-cell"><span class="bw-tele-lbl">Activities</span><span class="bw-tele-val">${idx.totalActivities}</span></div>
    </div>
    <div class="bw-home-cols">
      <section class="bw-card">
        <div class="bw-card-head"><h2>${icon('zap', 14)} Entry Points (${idx.entryPoints.length})</h2><span class="bw-card-hint">Services, HTTP/JMS, timers</span></div>
        <div class="bw-entry-list">${idx.entryPoints.map((p) => `<button class="bw-entry-item" data-open-proc="${esc(p.id)}">
          <div class="bw-entry-icon">${icon(p.starter.kind === 'service' ? 'globe' : 'zap', 14)}</div>
          <div class="bw-entry-info"><div class="bw-entry-name">${esc(p.name)}</div><div class="bw-entry-sub"><span class="bw-pill bw-pill-amber">${esc(p.starter.label)}</span><span class="bw-mono">${esc(p.starter.detail)}</span></div></div>
          <div class="bw-entry-right">→ ${(idx.callees.get(p.id) || []).length} ${icon('upright', 13)}</div>
        </button>`).join('')}</div>
      </section>
      <section class="bw-card">
        <div class="bw-card-head"><h2>${icon('alert', 14)} Architecture Insights</h2><span class="bw-card-hint">Cross-process checks</span></div>
        <div class="bw-insights">
          <div class="bw-insight ${broken.length ? 'is-warn' : 'is-ok'}">
            <div class="bw-insight-title">Unresolved Subprocess Calls: <strong>${broken.length}</strong></div>
            ${broken.length ? `<div class="bw-insight-list">${broken.map((c) => `<button class="bw-link-chip" data-open-proc="${esc(c.source)}">${esc(c.source.split('.').pop())} → ${esc(c.target)}</button>`).join('')}</div>` : ''}
          </div>
          <div class="bw-insight">
            <div class="bw-insight-title">Unreferenced Subprocesses: <strong>${idx.unused.size}</strong></div>
            ${idx.unused.size ? `<div class="bw-insight-list">${[...idx.unused].slice(0, 8).map((id) => `<button class="bw-link-chip" data-open-proc="${esc(id)}">${esc(id.split('.').pop())}</button>`).join('')}</div>` : ''}
          </div>
        </div>
      </section>
    </div>
    <section class="bw-card">
      <div class="bw-card-head"><h2>${icon('layers', 14)} Modules (${ws.modules.length})</h2></div>
      <div class="bw-mod-grid">${ws.modules.map((m) => `<div class="bw-mod-card">
        <div class="bw-mod-card-top"><span class="bw-mod-dot" style="background:${modColor(m.id)}"></span><span class="bw-mod-card-name">${esc(m.name)}</span><span class="bw-pill ${m.kind === 'shared' ? 'bw-pill-teal' : 'bw-pill-blue'}">${m.kind === 'shared' ? 'Shared' : 'App'}</span></div>
        <div class="bw-mod-card-stats"><span>${m.processIds.length} processes</span><span>${m.resourceIds.length} resources</span>${m.bwVersion ? `<span>BW ${esc(m.bwVersion.split(' ')[0])}</span>` : ''}</div>
        <div class="bw-mod-card-procs">${m.processIds.slice(0, 6).map((pid) => `<button class="bw-link-chip" data-open-proc="${esc(pid)}">${esc(pid.split('.').pop())}</button>`).join('')}</div>
      </div>`).join('')}</div>
    </section>
  </div>`
}

function renderInspector() {
  const { idx, selection, route, inspTab } = state
  const eff = selection || (route.view === 'process' || route.view === 'stack3d' ? { kind: 'process', id: route.id } : null)
  if (!eff) return `<aside class="bw-inspector"><div class="bw-inspector-empty">${icon('workflow', 22)}<p>Select a process, activity, or resource to inspect.</p></div></aside>`

  if (eff.kind === 'node') {
    const proc = idx.procs.get(eff.processId)
    const node = proc?.nodes.find((n) => n.id === eff.nodeId)
    if (!proc || !node) return ''
    const st = CATEGORY_STYLE[node.category || 'other'] || CATEGORY_STYLE.other
    const targetExists = !!node.subProcess && idx.procs.has(node.subProcess)
    const mappings = (node.bindings || []).flatMap((b) => b.mappings || [])
    const hasBindings = (node.bindings || []).length > 0
    return `<aside class="bw-inspector"><div class="bw-insp-scroll">
      <div class="bw-insp-head">
        <span class="bw-insp-kicker" style="color:${st.color}">${esc(node.type === 'group' ? 'GROUP' : node.typeLabel || st.label)}</span>
        <h3>${esc(node.name)}</h3>
        ${node.activityType ? `<div class="bw-insp-sub">${esc(node.activityType)}</div>` : ''}
      </div>
      ${node.subProcess ? `<div class="bw-subproc-card ${targetExists ? '' : 'is-broken'}">
        <div><div class="bw-subproc-kicker">Linked Subprocess ${node.spawn ? '· Async' : ''}</div><div class="bw-subproc-name">${esc(node.subProcess)}</div></div>
        ${targetExists ? `<button class="bw-btn-sm-primary" data-open-proc="${esc(node.subProcess)}">Open ${icon('upright', 12)}</button>` : '<span class="bw-pill bw-pill-red">Unresolved</span>'}
      </div>` : ''}
      ${hasBindings ? `<div class="bw-insp-tabs">
        <button class="${inspTab === 'details' ? 'is-active' : ''}" data-itab="details">Details</button>
        <button class="${inspTab === 'mappings' ? 'is-active' : ''}" data-itab="mappings">Mappings (${mappings.length})</button>
        <button class="${inspTab === 'xslt' ? 'is-active' : ''}" data-itab="xslt">XSLT</button>
      </div>` : ''}
      ${inspTab === 'details' || !hasBindings ? `
        ${node.config?.sqlStatement ? `<div class="bw-insp-section"><div class="bw-insp-label">SQL Statement</div><pre class="bw-code-block bw-sql">${esc(node.config.sqlStatement.trim())}</pre></div>` : ''}
        ${node.config && Object.keys(node.config).filter((k) => k !== 'sqlStatement').length ? `<div class="bw-insp-section"><div class="bw-insp-label">Configuration</div><div class="bw-prop-list">${Object.entries(node.config).filter(([k, v]) => k !== 'sqlStatement' && v).map(([k, v]) => `<div class="bw-prop-row"><span>${esc(k)}</span><span class="bw-mono bw-prop-val">${esc(v)}</span></div>`).join('')}</div></div>` : ''}
        ${(node.resourceRefs || []).length ? `<div class="bw-insp-section"><div class="bw-insp-label">Shared Resources</div><div class="bw-ref-list">${node.resourceRefs.map((rId) => `<button class="bw-ref-item" data-sel-res="${esc(rId)}"><div><div class="bw-ref-name">${esc(rId.split('.').pop())}</div><div class="bw-ref-sub">${esc(rId)}</div></div>${icon('upright', 12)}</button>`).join('')}</div></div>` : ''}
        <div class="bw-insp-section"><button class="bw-ref-item" data-sel-proc="${esc(proc.id)}"><div><div class="bw-ref-name">${esc(proc.name)}</div><div class="bw-ref-sub">Back to process summary</div></div>${icon('upleft', 12)}</button></div>
      ` : inspTab === 'mappings' ? `
        <div class="bw-map-list">${mappings.length ? mappings.map((m) => `<div class="bw-map-row"><div class="bw-map-target">${esc(m.target)}</div><div class="bw-map-src">← ${esc(m.source)}</div></div>`).join('') : '<div class="bw-empty-sm">No scalar mappings parsed.</div>'}</div>
      ` : `
        ${node.bindings.map((b) => `<pre class="bw-code-block bw-xslt">${esc(b.expression)}</pre>`).join('')}
      `}
    </div></aside>`
  }

  if (eff.kind === 'resource') {
    const r = idx.res.get(eff.id)
    if (!r) return ''
    const users = idx.resourceUsers.get(r.id) || []
    return `<aside class="bw-inspector"><div class="bw-insp-scroll">
      <div class="bw-insp-head">
        <span class="bw-insp-kicker text-amber">${esc(r.label.toUpperCase())}</span>
        <h3>${esc(r.name)}</h3>
        <div class="bw-insp-sub">${esc(r.id)}</div>
        <div class="bw-insp-actions">
          <button class="bw-btn-sm" data-view-xml="${esc(r.file)}" data-xml-title="${esc(r.name)}">${icon('code', 13)} XML</button>
          <button class="bw-btn-sm" data-reveal="${esc(r.file)}">${icon('folder', 13)} Reveal</button>
        </div>
      </div>
      ${Object.keys(r.details).length ? `<div class="bw-insp-section"><div class="bw-insp-label">Configuration</div><div class="bw-prop-list">${Object.entries(r.details).map(([k, v]) => `<div class="bw-prop-row"><span>${esc(k)}</span><span class="bw-mono bw-prop-val">${esc(v)}</span></div>`).join('')}</div></div>` : ''}
      <div class="bw-insp-section"><div class="bw-insp-label">Used By (${users.length})</div><div class="bw-ref-list">${users.map((pid) => `<button class="bw-ref-item" data-open-proc="${esc(pid)}"><div><div class="bw-ref-name">${esc(pid.split('.').pop())}</div><div class="bw-ref-sub">${esc(pid)}</div></div>${icon('upright', 12)}</button>`).join('')}</div></div>
    </div></aside>`
  }

  const proc = idx.procs.get(eff.id)
  if (!proc) return ''
  const callers = idx.callers.get(proc.id) || []
  const callees = idx.callees.get(proc.id) || []
  return `<aside class="bw-inspector"><div class="bw-insp-scroll">
    <div class="bw-insp-head">
      <span class="bw-insp-kicker">PROCESS · ${esc(proc.moduleId)}</span>
      <h3>${esc(proc.name)}</h3>
      <div class="bw-insp-sub">${esc(proc.id)}</div>
      <div class="bw-insp-actions">
        ${route.view !== 'process' ? `<button class="bw-btn-sm-primary" data-open-proc="${esc(proc.id)}">${icon('workflow', 13)} 2D Diagram</button>` : ''}
        <button class="bw-btn-sm" data-open-3d="${esc(proc.id)}">${icon('box', 13)} 3D Stack</button>
        <button class="bw-btn-sm" data-view-xml="${esc(proc.file)}" data-xml-title="${esc(proc.name)}.bwp">${icon('code', 13)} XML</button>
        <button class="bw-btn-sm" data-reveal="${esc(proc.file)}" title="Reveal in folder">${icon('folder', 13)}</button>
      </div>
    </div>
    <div class="bw-kv-grid">
      <div><span>Starter</span><strong>${esc(proc.starter.label)}</strong></div>
      <div><span>Activities</span><strong>${proc.activityCount}</strong></div>
      <div><span>Callable</span><strong>${proc.callable ? 'Yes' : 'No'}</strong></div>
      <div><span>Stateless</span><strong>${proc.stateless ? 'Yes' : 'No'}</strong></div>
      ${proc.input ? `<div><span>Input</span><strong class="bw-mono">${esc(shortType(proc.input))}</strong></div>` : ''}
      ${proc.output ? `<div><span>Output</span><strong class="bw-mono">${esc(shortType(proc.output))}</strong></div>` : ''}
    </div>
    <div class="bw-insp-section"><div class="bw-insp-label">${icon('upleft', 12)} Called By (${callers.length})</div>
      ${callers.length ? `<div class="bw-ref-list">${callers.map((c) => `<button class="bw-ref-item" data-open-proc="${esc(c.process)}"><div><div class="bw-ref-name">${esc(c.process.split('.').pop())}</div><div class="bw-ref-sub">via ${esc(c.nodes.map((n) => n.name).join(', '))}</div></div>${icon('upright', 12)}</button>`).join('')}</div>` : '<div class="bw-empty-sm">No callers.</div>'}
    </div>
    <div class="bw-insp-section"><div class="bw-insp-label">${icon('upright', 12)} Calls (${callees.length})</div>
      ${callees.length ? `<div class="bw-ref-list">${callees.map((c) => `<button class="bw-ref-item ${c.resolved ? '' : 'is-broken'}" ${c.resolved ? `data-open-proc="${esc(c.target)}"` : 'disabled'}><div><div class="bw-ref-name">${esc(c.target.split('.').pop())}</div><div class="bw-ref-sub">${esc(c.target)} ${c.spawn ? '· async' : ''} ${c.resolved ? '' : '· unresolved'}</div></div>${icon(c.resolved ? 'upright' : 'alert', 12)}</button>`).join('')}</div>` : '<div class="bw-empty-sm">Does not call subprocesses.</div>'}
    </div>
    ${proc.resourceRefs.length ? `<div class="bw-insp-section"><div class="bw-insp-label">${icon('db', 12)} Shared Resources (${proc.resourceRefs.length})</div><div class="bw-ref-list">${proc.resourceRefs.map((rId) => `<button class="bw-ref-item" data-sel-res="${esc(rId)}"><div><div class="bw-ref-name">${esc(rId.split('.').pop())}</div><div class="bw-ref-sub">${esc(rId)}</div></div>${icon('upright', 12)}</button>`).join('')}</div></div>` : ''}
  </div></aside>`
}

function mountProcessView(stageEl, proc) {
  const { idx, direction, traceMode, selection } = state
  const laid = layoutProcess(proc, direction)
  const selNodeId = selection?.kind === 'node' && selection.processId === proc.id ? selection.nodeId : null

  // Compute flow trace
  let trace = null
  if (traceMode && selNodeId) {
    const ns = new Set([selNodeId]), es = new Set()
    const walk = (id, dir) => {
      for (const e of proc.edges) {
        if (dir === 'down' && e.source === id) { es.add(e.id); if (!ns.has(e.target)) { ns.add(e.target); walk(e.target, 'down') } }
        if (dir === 'up' && e.target === id) { es.add(e.id); if (!ns.has(e.source)) { ns.add(e.source); walk(e.source, 'up') } }
      }
    }
    walk(selNodeId, 'down'); walk(selNodeId, 'up')
    trace = { ns, es }
  }

  const edgesSvg = laid.edges.map((e) => {
    const s = laid.byId.get(e.source), t = laid.byId.get(e.target)
    if (!s || !t) return ''
    const { d, lx, ly } = edgePath(s, t, direction)
    const st = EDGE_STYLE[e.kind] || EDGE_STYLE.success
    const inT = trace ? trace.es.has(e.id) : false
    const stroke = inT ? '#14b8a6' : st.color
    const op = trace && !inT ? 0.18 : 1
    const dash = e.kind === 'otherwise' || e.kind === 'implicit' || e.kind === 'error' ? 'stroke-dasharray="5 4"' : ''
    const lbl = e.kind === 'otherwise' ? 'otherwise' : e.kind === 'error' ? 'error' : e.condition ? (e.condition.length > 28 ? e.condition.slice(0, 27) + '…' : e.condition) : ''
    return `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${inT ? 2.4 : 1.7}" opacity="${op}" ${dash} marker-end="url(#bw-arr)"/>` +
      (lbl ? `<foreignObject x="${lx - 90}" y="${ly - 12}" width="180" height="24" style="overflow:visible;pointer-events:none"><div class="bw-edge-pill bw-edge-${e.kind}" style="opacity:${op}">${esc(lbl)}</div></foreignObject>` : '')
  }).join('')

  const groupsHtml = laid.nodes.filter((n) => n.node.type === 'group').map((n) => {
    const st = GROUP_STYLE[n.node.groupKind] || GROUP_STYLE.scope
    return `<div class="bw-group ${n.node.faultHandler ? 'is-fault' : ''}" style="left:${n.x}px;top:${n.y}px;width:${n.w}px;height:${n.h}px;--g-accent:${st.color}">
      <div class="bw-group-header"><span class="bw-group-badge">${esc(st.label)}</span><span class="bw-group-name">${esc(n.node.name)}</span>${n.node.groupDetail ? `<span class="bw-group-detail">${esc(n.node.groupDetail)}</span>` : ''}</div>
    </div>`
  }).join('')

  const nodesHtml = laid.nodes.filter((n) => n.node.type === 'activity').map((n) => {
    const cat = n.node.category || 'other'
    const st = CATEGORY_STYLE[cat] || CATEGORY_STYLE.other
    const isMarker = cat === 'start' || cat === 'end'
    const isCall = cat === 'callprocess' && !!n.node.subProcess
    const exists = isCall && idx.procs.has(n.node.subProcess)
    const isSel = selNodeId === n.id
    const dim = trace && !trace.ns.has(n.id)
    const preview = n.node.subProcess || n.node.config?.sqlStatement?.replace(/\s+/g, ' ').slice(0, 42) || n.node.config?.endpointUri || n.node.config?.destinationName || ''
    if (isMarker) {
      return `<div class="bw-card-node bw-marker ${isSel ? 'is-selected' : ''} ${dim ? 'is-dimmed' : ''}" data-node="${n.id}" style="left:${n.x}px;top:${n.y}px;width:${n.w}px;height:${n.h}px;--accent:${st.color}">
        <div class="bw-marker-icon">${icon(st.icon, 13)}</div><span class="bw-marker-name">${esc(n.node.name)}</span>
      </div>`
    }
    return `<div class="bw-card-node bw-node ${isCall ? 'is-call' : ''} ${isSel ? 'is-selected' : ''} ${dim ? 'is-dimmed' : ''}" data-node="${n.id}" data-dbl-proc="${exists ? esc(n.node.subProcess) : ''}" style="left:${n.x}px;top:${n.y}px;width:${n.w}px;min-height:${n.h}px;--accent:${st.color}">
      <div class="bw-node-bar"></div>
      <div class="bw-node-body">
        <div class="bw-node-top">
          <div class="bw-node-icon">${icon(st.icon, 14)}</div>
          <div class="bw-node-titles"><div class="bw-node-name">${esc(n.node.name)}</div><div class="bw-node-type">${esc(n.node.typeLabel || st.label)} ${n.node.spawn ? '<span class="bw-pill bw-pill-teal">async</span>' : ''}</div></div>
          ${exists ? `<button class="bw-drill-btn" data-open-proc="${esc(n.node.subProcess)}" title="Open ${esc(n.node.subProcess)}">${icon('upright', 13)}</button>` : isCall ? `<span class="text-red">${icon('alert', 13)}</span>` : ''}
        </div>
        ${preview ? `<div class="bw-node-preview ${isCall ? (exists ? 'is-link' : 'is-broken') : ''}" ${exists ? `data-open-proc="${esc(n.node.subProcess)}"` : ''}><span>${esc(preview)}</span></div>` : ''}
      </div>
    </div>`
  }).join('')

  const callers = idx.callers.get(proc.id) || []
  stageEl.innerHTML = `<div class="bw-canvas-stage" id="p2d-stage">
    <div class="bw-canvas-world" id="p2d-world" style="width:${laid.width}px;height:${laid.height}px">
      <svg class="bw-canvas-svg" width="${laid.width}" height="${laid.height}">
        <defs><marker id="bw-arr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 1 L 10 5 L 0 9 z" fill="#64748b"/></marker></defs>
        ${edgesSvg}
      </svg>
      ${groupsHtml}${nodesHtml}
    </div>
    <div class="bw-hud bw-hud-tl">
      <div class="bw-proc-banner"><span class="bw-proc-banner-name">${esc(proc.name)}</span><span class="bw-proc-banner-pkg">${esc(proc.pkg || proc.moduleId)}</span></div>
      ${callers.length ? `<button class="bw-chip-btn" data-open-proc="${esc(callers[0].process)}">${icon('upleft', 12)} Called by ${esc(callers[0].process.split('.').pop())}${callers.length > 1 ? ` +${callers.length - 1}` : ''}</button>` : ''}
    </div>
    <div class="bw-hud bw-hud-bc bw-dock">
      <div class="bw-seg">
        <button class="${direction === 'RIGHT' ? 'is-active' : ''}" data-dir="RIGHT">LR</button>
        <button class="${direction === 'DOWN' ? 'is-active' : ''}" data-dir="DOWN">TB</button>
      </div>
      <button class="bw-chip-btn ${traceMode ? 'is-active' : ''}" id="p2d-trace">${icon('spark', 12)} Flow Trace</button>
      <button class="bw-chip-btn" id="p2d-fit">${icon('fit', 12)} Fit</button>
      <button class="bw-chip-btn" data-open-3d="${esc(proc.id)}">${icon('box', 12)} 3D Stack</button>
    </div>
  </div>`

  const vp = attachViewport(stageEl.querySelector('#p2d-stage'), stageEl.querySelector('#p2d-world'), laid.width, laid.height, state.camera2d)
  stageEl.querySelector('#p2d-fit').onclick = vp.fit
  stageEl.querySelector('#p2d-trace').onclick = () => { state.traceMode = !state.traceMode; render() }
  stageEl.querySelectorAll('[data-dir]').forEach((b) => { b.onclick = () => { state.direction = b.dataset.dir; render() } })
  stageEl.querySelector('#p2d-world').addEventListener('click', (e) => {
    const drill = e.target.closest('[data-open-proc]')
    if (drill) { navigate({ view: 'process', id: drill.dataset.openProc }); return }
    const card = e.target.closest('[data-node]')
    if (card) {
      state.selection = { kind: 'node', processId: proc.id, nodeId: card.dataset.node }
      state.inspTab = 'details'
      updateInspectorOnly()
      // Update selection highlight in place without resetting pan/zoom
      stageEl.querySelectorAll('.bw-card-node.is-selected').forEach((el) => el.classList.remove('is-selected'))
      card.classList.add('is-selected')
    }
  })
  stageEl.querySelector('#p2d-world').addEventListener('dblclick', (e) => {
    const card = e.target.closest('[data-dbl-proc]')
    if (card && card.dataset.dblProc) navigate({ view: 'process', id: card.dataset.dblProc })
  })
}

function mountGraphView(stageEl) {
  const { ws, idx, groupByModule, moduleFilter } = state
  const laid = layoutCallGraph(ws, idx, { groupByModule, moduleFilter })

  const edgesSvg = laid.calls.map((c) => {
    const s = laid.byId.get(`p:${c.source}`), t = laid.byId.get(`p:${c.target}`)
    if (!s || !t) return ''
    const { d } = edgePath(s, t, 'RIGHT')
    const stroke = !c.resolved ? '#ef4444' : c.spawn ? '#f59e0b' : '#14b8a6'
    const dash = !c.resolved || c.spawn ? 'stroke-dasharray="6 4"' : ''
    return `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="1.9" ${dash} marker-end="url(#bw-garr)"/>`
  }).join('')

  const modsHtml = laid.nodes.filter((n) => n.kind === 'module').map((n) => `
    <div class="bw-mod-group" style="left:${n.x}px;top:${n.y}px;width:${n.w}px;height:${n.h}px;--m-accent:${modColor(n.mod.id)}">
      <div class="bw-mod-group-header"><span class="bw-mod-dot"></span><span class="bw-mod-name">${esc(n.mod.name)}</span><span class="bw-pill ${n.mod.kind === 'shared' ? 'bw-pill-teal' : 'bw-pill-blue'}">${n.mod.kind === 'shared' ? 'Shared' : 'App'}</span><span class="bw-mod-count">${n.mod.processIds.length} proc</span></div>
    </div>`).join('')

  const procsHtml = laid.nodes.filter((n) => n.kind !== 'module').map((n) => {
    if (n.kind === 'missing') {
      return `<div class="bw-card-node bw-gproc is-missing" style="left:${n.x}px;top:${n.y}px;width:${n.w}px;height:${n.h}px">${icon('alert', 14, 'text-red')}<div class="bw-gproc-titles" style="margin-left:8px"><div class="bw-gproc-name">${esc(n.procId.split('.').pop())}</div><div class="bw-gproc-pkg">Unresolved · ${esc(n.procId)}</div></div></div>`
    }
    const p = n.proc
    const isEntry = p.starter.kind === 'service' || p.starter.kind === 'event'
    const callers = (idx.callers.get(p.id) || []).length, callees = (idx.callees.get(p.id) || []).length
    return `<div class="bw-card-node bw-gproc ${isEntry ? 'is-entry' : ''}" data-sel-proc="${esc(p.id)}" data-dbl-proc="${esc(p.id)}" style="left:${n.x}px;top:${n.y}px;width:${n.w}px;height:${n.h}px;--p-accent:${modColor(p.moduleId)}">
      <div class="bw-gproc-bar"></div>
      <div class="bw-gproc-body">
        <div class="bw-gproc-top">
          <div class="bw-gproc-icon">${icon(p.starter.kind === 'service' ? 'globe' : p.starter.kind === 'event' ? 'zap' : 'workflow', 13)}</div>
          <div class="bw-gproc-titles"><div class="bw-gproc-name">${esc(p.name)}</div><div class="bw-gproc-pkg">${esc(p.pkg || p.moduleId)}</div></div>
          <button class="bw-drill-btn" data-open-proc="${esc(p.id)}" title="Open process diagram">${icon('upright', 13)}</button>
        </div>
        <div class="bw-gproc-meta">${isEntry ? `<span class="bw-pill bw-pill-amber">${esc(p.starter.label)}</span>` : ''}${idx.unused.has(p.id) ? '<span class="bw-pill bw-pill-dim">unused</span>' : ''}<span class="bw-gproc-stat">${p.activityCount} act · ←${callers} →${callees}</span></div>
      </div>
    </div>`
  }).join('')

  stageEl.innerHTML = `<div class="bw-canvas-stage" id="g2d-stage">
    <div class="bw-canvas-world" id="g2d-world" style="width:${laid.width}px;height:${laid.height}px">
      ${modsHtml}
      <svg class="bw-canvas-svg" width="${laid.width}" height="${laid.height}">
        <defs><marker id="bw-garr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 1 L 10 5 L 0 9 z" fill="#14b8a6"/></marker></defs>
        ${edgesSvg}
      </svg>
      ${procsHtml}
    </div>
    <div class="bw-hud bw-hud-tl">
      <div class="bw-proc-banner"><span class="bw-proc-banner-name">Process Dependency Map</span><span class="bw-proc-banner-pkg">${ws.processes.length} processes · ${ws.calls.length} links</span></div>
      <select class="bw-select" id="g2d-mod">
        <option value="">All modules (${ws.modules.length})</option>
        ${ws.modules.map((m) => `<option value="${esc(m.id)}" ${moduleFilter === m.id ? 'selected' : ''}>${esc(m.name)} (${m.processIds.length})</option>`).join('')}
      </select>
    </div>
    <div class="bw-hud bw-hud-bc bw-dock">
      <button class="bw-chip-btn ${groupByModule ? 'is-active' : ''}" id="g2d-grp">${icon('layers', 12)} Modules</button>
      <button class="bw-chip-btn" id="g2d-fit">${icon('fit', 12)} Fit</button>
    </div>
  </div>`

  const vp = attachViewport(stageEl.querySelector('#g2d-stage'), stageEl.querySelector('#g2d-world'), laid.width, laid.height, state.cameraGraph)
  stageEl.querySelector('#g2d-fit').onclick = vp.fit
  stageEl.querySelector('#g2d-grp').onclick = () => { state.groupByModule = !state.groupByModule; render() }
  stageEl.querySelector('#g2d-mod').onchange = (e) => { state.moduleFilter = e.target.value || null; render() }
  stageEl.querySelector('#g2d-world').addEventListener('dblclick', (e) => {
    const c = e.target.closest('[data-dbl-proc]')
    if (c) navigate({ view: 'process', id: c.dataset.dblProc })
  })
}

function renderPalette() {
  if (!state.paletteOpen || !state.ws) return ''
  const q = state.paletteQuery.trim().toLowerCase()
  const items = []
  for (const p of state.ws.processes) {
    if (!q || p.id.toLowerCase().includes(q)) items.push({ kind: 'process', title: p.name, sub: p.id, proc: p.id })
    if (q.length >= 2) {
      for (const n of p.nodes) {
        if (n.type !== 'activity') continue
        const hay = `${n.name} ${n.typeLabel || ''} ${n.subProcess || ''} ${n.config?.sqlStatement || ''}`.toLowerCase()
        if (hay.includes(q)) items.push({ kind: 'activity', title: n.name, sub: `${n.typeLabel || 'Activity'} in ${p.name}`, proc: p.id, node: n.id })
      }
    }
  }
  return `<div class="bw-palette-backdrop" data-act="closePalette">
    <div class="bw-palette" onclick="event.stopPropagation()">
      <div class="bw-palette-input">${icon('search', 15)}<input id="pal-input" value="${esc(state.paletteQuery)}" placeholder="Search processes, activities, SQL…"/><kbd>ESC</kbd></div>
      <div class="bw-palette-list">${items.slice(0, 30).map((it) => `<button class="bw-palette-item" data-pal-proc="${esc(it.proc)}" data-pal-node="${esc(it.node || '')}">
        <span class="bw-palette-icon">${icon(it.kind === 'process' ? 'workflow' : 'box', 14)}</span>
        <span class="bw-palette-text"><span class="bw-palette-title">${esc(it.title)}</span><span class="bw-palette-sub">${esc(it.sub)}</span></span>
        <span class="bw-palette-kind">${it.kind}</span>
      </button>`).join('') || '<div class="bw-empty-sm">No matches.</div>'}</div>
    </div>
  </div>`
}

function updateInspectorOnly() {
  const existing = document.querySelector('.bw-inspector')
  const main = document.querySelector('.bw-main')
  if (!main || !state.inspectorOpen) return
  const tmp = document.createElement('div')
  tmp.innerHTML = renderInspector()
  const next = tmp.firstElementChild
  if (existing && next) existing.replaceWith(next)
  else if (next) main.appendChild(next)
}

function render() {
  if (cleanupStage) { cleanupStage(); cleanupStage = null }
  const root = document.getElementById('root')
  const showInsp = state.inspectorOpen && (state.route.view !== 'home' || state.selection !== null)

  root.innerHTML = `<div class="bw-app" data-theme="${state.theme}">
    ${renderTopBar()}
    ${!state.ws ? renderWelcome() : `
      <div class="bw-main">
        ${state.sidebarOpen ? renderSidebar() : ''}
        <main class="bw-stage" id="bw-stage">${state.route.view === 'home' ? renderHome() : ''}</main>
        ${showInsp ? renderInspector() : ''}
      </div>
    `}
    ${renderPalette()}
    ${state.xmlModal ? `<div class="bw-modal-backdrop" data-act="closeXml"><div class="bw-modal" onclick="event.stopPropagation()"><div class="bw-modal-head"><span>${esc(state.xmlModal.title)}</span><button class="bw-btn-sm" data-act="closeXml">Close</button></div><pre class="bw-modal-code">${esc(state.xmlModal.content)}</pre></div></div>` : ''}
  </div>`

  if (state.ws) {
    const stageEl = document.getElementById('bw-stage')
    if (state.route.view === 'process') {
      const proc = state.idx.procs.get(state.route.id)
      if (proc) mountProcessView(stageEl, proc)
    } else if (state.route.view === 'graph') {
      mountGraphView(stageEl)
    } else if (state.route.view === 'stack3d') {
      const selNodeId = state.selection?.kind === 'node' && state.selection.processId === state.route.id ? state.selection.nodeId : null
      cleanupStage = mountStack3D(stageEl, {
        idx: state.idx,
        focusId: state.route.id,
        selectedNodeId: selNodeId,
        camera: state.camera3d,
        onSelectNode: (pid, nid) => { state.selection = { kind: 'node', processId: pid, nodeId: nid }; state.inspTab = 'details'; updateInspectorOnly() },
        onNavigate: navigate
      })
    }
  }

  const sb = document.getElementById('sb-filter')
  if (sb) {
    sb.oninput = (e) => { state.sidebarQuery = e.target.value; const pos = e.target.selectionStart; render(); const el = document.getElementById('sb-filter'); el?.focus(); el?.setSelectionRange(pos, pos) }
  }
  const pi = document.getElementById('pal-input')
  if (pi) {
    pi.focus(); pi.setSelectionRange(pi.value.length, pi.value.length)
    pi.oninput = (e) => { state.paletteQuery = e.target.value; render() }
  }
}

// Delegated click handler
document.addEventListener('click', (e) => {
  const del = e.target.closest('[data-del-recent]')
  if (del) { e.stopPropagation(); api('/api/recent', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ root: del.dataset.delRecent }) }).then((r) => { state.recent = r || []; render() }); return }
  const openR = e.target.closest('[data-open-recent]')
  if (openR) { openPath(openR.dataset.openRecent); return }
  const act = e.target.closest('[data-act]')
  if (act) {
    const a = act.dataset.act
    if (a === 'pick') pickWorkspace()
    else if (a === 'sample') openSample()
    else if (a === 'reload') reloadWorkspace()
    else if (a === 'home' && state.ws) navigate({ view: 'home' })
    else if (a === 'graph' && state.ws) navigate({ view: 'graph' })
    else if (a === 'stack3d' && state.ws) {
      const id = (state.route.view === 'process' || state.route.view === 'stack3d') ? state.route.id : (state.idx.entryPoints[0]?.id || state.ws.processes[0]?.id)
      if (id) navigate({ view: 'stack3d', id })
    }
    else if (a === 'back') back()
    else if (a === 'forward') forward()
    else if (a === 'toggleSidebar') { state.sidebarOpen = !state.sidebarOpen; render() }
    else if (a === 'toggleInspector') { state.inspectorOpen = !state.inspectorOpen; render() }
    else if (a === 'palette') { state.paletteOpen = true; state.paletteQuery = ''; render() }
    else if (a === 'closePalette') { state.paletteOpen = false; render() }
    else if (a === 'closeXml') { state.xmlModal = null; render() }
    else if (a === 'theme') { state.theme = state.theme === 'dark' ? 'light' : 'dark'; localStorage.setItem('bwview-theme', state.theme); render() }
    return
  }
  const stab = e.target.closest('[data-stab]')
  if (stab) { state.sidebarTab = stab.dataset.stab; render(); return }
  const itab = e.target.closest('[data-itab]')
  if (itab) { state.inspTab = itab.dataset.itab; updateInspectorOnly(); return }
  const openP = e.target.closest('[data-open-proc]')
  if (openP) {
    // Stay in 3D Stack when clicking a process in the sidebar/inspector while already in 3D Stack
    const keep3d = state.route.view === 'stack3d' && !openP.closest('.bw-insp-actions')
    navigate({ view: keep3d ? 'stack3d' : 'process', id: openP.dataset.openProc })
    return
  }
  const open3 = e.target.closest('[data-open-3d]')
  if (open3) { navigate({ view: 'stack3d', id: open3.getAttribute('data-open-3d') }); return }
  const selP = e.target.closest('[data-sel-proc]')
  if (selP) { state.selection = { kind: 'process', id: selP.dataset.selProc }; updateInspectorOnly(); return }
  const selR = e.target.closest('[data-sel-res]')
  if (selR) { state.selection = { kind: 'resource', id: selR.dataset.selRes }; updateInspectorOnly(); return }
  const vx = e.target.closest('[data-view-xml]')
  if (vx) { state.xmlModal = { title: vx.dataset.xmlTitle, content: state.rawFiles.get(vx.dataset.viewXml) || '' }; render(); return }
  const rev = e.target.closest('[data-reveal]')
  if (rev) { api('/api/reveal', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path: rev.dataset.reveal }) }); return }
  const pal = e.target.closest('[data-pal-proc]')
  if (pal) { state.paletteOpen = false; navigate({ view: 'process', id: pal.dataset.palProc, focusNode: pal.dataset.palNode || undefined }); return }
})

window.addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k' && state.ws) { e.preventDefault(); state.paletteOpen = !state.paletteOpen; state.paletteQuery = ''; render() }
  else if (e.key === 'Escape' && (state.paletteOpen || state.xmlModal)) { state.paletteOpen = false; state.xmlModal = null; render() }
  else if (e.altKey && e.key === 'ArrowLeft') { e.preventDefault(); back() }
  else if (e.altKey && e.key === 'ArrowRight') { e.preventDefault(); forward() }
})

// Boot
api('/api/recent').then((r) => { state.recent = r || []; render() }).catch(() => render())
