// Zero-dependency 3D Exploded Layer Stack view (Focus / Exploded / Flat + vertical beams)
// Preserves user camera angle, spread, and zoom across process switches.
import { CATEGORY_STYLE, EDGE_STYLE, GROUP_STYLE, icon } from './icons.js'
import { layoutProcess } from './layout.js'
import { edgePath } from './canvas.js'

const PRESETS = {
  focus: { rotX: 18, rotZ: 0, spread: 145, yStep: 215 },
  exploded: { rotX: 44, rotZ: -18, spread: 205, yStep: 120 },
  flat: { rotX: 0, rotZ: 0, spread: 0, yStep: 0 }
}

const HEADER_PAD = 24
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

export function mountStack3D(container, { idx, focusId, selectedNodeId, camera, onSelectNode, onNavigate }) {
  const activeProc = idx.procs.get(focusId)
  if (!activeProc) return () => {}

  const callers = (idx.callers.get(focusId) || []).map((c) => idx.procs.get(c.process)).filter((p) => p && p.id !== focusId).slice(0, 3)
  const callees = (idx.callees.get(focusId) || []).filter((c) => c.resolved).map((c) => idx.procs.get(c.target)).filter((p) => p && p.id !== focusId).slice(0, 4)

  const padPlane = (proc) => {
    const laid = layoutProcess(proc, 'RIGHT')
    return { proc, ...laid, height: laid.height + HEADER_PAD }
  }
  const activePlane = padPlane(activeProc)
  const callerPlanes = callers.map(padPlane)
  const calleePlanes = callees.map(padPlane)

  // Restore persisted 3D camera state so zoom/tilt/spread never snap back
  if (!camera.initialized) {
    camera.preset = 'focus'
    camera.rotX = PRESETS.focus.rotX
    camera.rotZ = PRESETS.focus.rotZ
    camera.spread = PRESETS.focus.spread
    camera.yStep = PRESETS.focus.yStep
    camera.zoom = null
    camera.panX = 54
    camera.panY = 0
    camera.initialized = true
  }

  const layoutRow = (planes, sc, gap = 42) => {
    const widths = planes.map((p) => p.width * sc)
    const total = widths.reduce((a, b) => a + b, 0) + Math.max(planes.length - 1, 0) * gap
    let cur = -total / 2
    return planes.map((p, i) => {
      const cx = cur + widths[i] / 2
      cur += widths[i] + gap
      return { plane: p, x: cx }
    })
  }
  const callerRow = layoutRow(callerPlanes, 0.5)
  const calleeRow = layoutRow(calleePlanes, 0.54)

  const renderPlane = (plane, level, ox, oy, z, sc) => {
    const isActive = level === 0
    const lbl = level === -1 ? 'L-1 · CALLER' : level === 0 ? 'L0 · ACTIVE' : 'L+1 · SUBPROCESS'
    const edgesSvg = plane.edges.map((e) => {
      const s = plane.byId.get(e.source), t = plane.byId.get(e.target)
      if (!s || !t) return ''
      const { d } = edgePath({ ...s, y: s.y + HEADER_PAD }, { ...t, y: t.y + HEADER_PAD }, 'RIGHT')
      const st = EDGE_STYLE[e.kind] || EDGE_STYLE.success
      const stroke = isActive ? (e.kind === 'success' ? '#14b8a6' : st.color) : 'rgba(148,163,184,0.45)'
      const dash = e.kind === 'otherwise' || e.kind === 'implicit' ? 'stroke-dasharray="5 4"' : ''
      return `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${isActive ? 2 : 1.5}" ${dash}/>`
    }).join('')

    const groupsHtml = plane.nodes.filter((n) => n.node.type === 'group').map((n) => {
      const st = GROUP_STYLE[n.node.groupKind] || GROUP_STYLE.scope
      return `<div class="bw3d-group ${n.node.faultHandler ? 'is-fault' : ''}" style="left:${n.x}px;top:${n.y + HEADER_PAD}px;width:${n.w}px;height:${n.h}px;--g-accent:${st.color}">
        <div class="bw3d-group-head"><span>${esc(st.label)}</span><strong>${esc(n.node.name)}</strong></div>
      </div>`
    }).join('')

    const nodesHtml = plane.nodes.filter((n) => n.node.type === 'activity').map((n) => {
      const cat = n.node.category || 'other'
      const st = CATEGORY_STYLE[cat] || CATEGORY_STYLE.other
      const isCall = cat === 'callprocess' && !!n.node.subProcess
      const isSel = isActive && selectedNodeId === n.id
      return `<div class="bw3d-node ${isCall ? 'is-call' : ''} ${isSel ? 'is-selected' : ''}" data-node="${n.id}" data-sub="${esc(n.node.subProcess || '')}" style="left:${n.x}px;top:${n.y + HEADER_PAD}px;width:${n.w}px;height:${n.h}px;--accent:${st.color}">
        <div class="bw3d-node-bar"></div>
        <div class="bw3d-node-inner">
          <div class="bw3d-node-top">
            <span class="bw3d-node-icon">${icon(st.icon, 13)}</span>
            <div class="bw3d-node-titles">
              <div class="bw3d-node-name">${esc(n.node.name)}</div>
              <div class="bw3d-node-type">${esc(n.node.typeLabel || st.label)}</div>
            </div>
            ${isActive && isCall ? `<button class="bw3d-portal-btn" data-drill="${esc(n.node.subProcess)}" title="Descend into ${esc(n.node.subProcess)}">${icon('down', 12)}</button>` : ''}
          </div>
          ${isCall ? `<div class="bw3d-node-sub">${esc(n.node.subProcess)}</div>` : ''}
        </div>
      </div>`
    }).join('')

    return `<div class="bw3d-plane bw3d-level-${level < 0 ? 'up' : level}" data-plane-proc="${esc(plane.proc.id)}" data-level="${level}" style="width:${plane.width}px;height:${plane.height}px;transform:translate3d(${ox - plane.width / 2}px,${oy - plane.height / 2}px,${z}px) scale(${sc})">
      <div class="bw3d-plane-header">
        <span class="bw3d-plane-level">${lbl}</span>
        <span class="bw3d-plane-title">${esc(plane.proc.name)}</span>
        <span class="bw3d-plane-pkg">${esc(plane.proc.pkg || plane.proc.moduleId)}</span>
        ${!isActive ? `<span class="bw3d-plane-jump">${level < 0 ? 'Ascend' : 'Descend'} ${icon('upright', 12)}</span>` : ''}
      </div>
      <svg class="bw3d-edges" width="${plane.width}" height="${plane.height}">${edgesSvg}</svg>
      ${groupsHtml}
      ${nodesHtml}
    </div>`
  }

  container.innerHTML = `
    <div class="bw3d-stage">
      <div class="bw3d-hud bw3d-hud-tl">
        <div class="bw-proc-banner">
          ${icon('box', 14, 'text-accent')}
          <span class="bw-proc-banner-name">${esc(activeProc.name)}</span>
          <span class="bw-proc-banner-pkg">3D Stack</span>
        </div>
        <button class="bw-chip-btn" id="b3d-2d">${icon('workflow', 13)} 2D View</button>
      </div>

      <div class="bw3d-hud bw3d-elevator">
        <div class="bw3d-elev-section">
          <div class="bw3d-elev-lbl">${icon('up', 11)} L-1 CALLERS (${callerPlanes.length})</div>
          ${callerPlanes.length ? callerPlanes.map((p) => `<button class="bw3d-elev-btn" data-jump="${esc(p.proc.id)}">${esc(p.proc.name)}</button>`).join('') : '<span class="bw3d-elev-empty">Entry point</span>'}
        </div>
        <div class="bw3d-elev-section is-active">
          <div class="bw3d-elev-lbl">L0 ACTIVE</div>
          <div class="bw3d-elev-cur">${esc(activeProc.name)}</div>
        </div>
        <div class="bw3d-elev-section">
          <div class="bw3d-elev-lbl">${icon('down', 11)} L+1 CALLEES (${calleePlanes.length})</div>
          ${calleePlanes.length ? calleePlanes.map((p) => `<button class="bw3d-elev-btn" data-jump="${esc(p.proc.id)}">${esc(p.proc.name)}</button>`).join('') : '<span class="bw3d-elev-empty">Leaf process</span>'}
        </div>
      </div>

      <div class="bw3d-viewport">
        <div class="bw3d-world" id="b3d-world"></div>
      </div>

      <div class="bw3d-hud bw3d-dock">
        <div class="bw-seg">
          <button data-preset="focus" class="${camera.preset === 'focus' ? 'is-active' : ''}">Focus</button>
          <button data-preset="exploded" class="${camera.preset === 'exploded' ? 'is-active' : ''}">Exploded</button>
          <button data-preset="flat" class="${camera.preset === 'flat' ? 'is-active' : ''}">Flat</button>
        </div>
        <label class="bw3d-slider"><span>Spread</span><input id="b3d-spread" type="range" min="0" max="240" value="${camera.spread}"/></label>
        <button class="bw-chip-btn" id="b3d-fit">${icon('fit', 12)} Fit</button>
        <span class="bw3d-hint">Drag pan · Right-drag tilt · ↑↓ switch layers · Space explode</span>
      </div>
    </div>`

  const stage = container.querySelector('.bw3d-stage')
  const world = container.querySelector('#b3d-world')

  const fitZoom = () => {
    const r = stage.getBoundingClientRect()
    const aw = Math.max(r.width - 260, 300), ah = Math.max(r.height - 200, 240)
    camera.zoom = Math.max(0.45, Math.min(1.0, Math.min(aw / activePlane.width, ah / activePlane.height) * 0.9))
    camera.panX = 54; camera.panY = 0
  }

  const updateTransform = () => {
    world.style.transform = `translate3d(${camera.panX}px, ${camera.panY}px, 0) scale(${camera.zoom}) rotateX(${camera.rotX}deg) rotateZ(${camera.rotZ}deg)`
  }

  const renderWorld = () => {
    const { spread, yStep } = camera
    const beams = spread >= 20 ? activePlane.nodes.filter((n) => n.node.category === 'callprocess' && calleeRow.some((c) => c.plane.proc.id === n.node.subProcess)).map((n) => {
      const bx = n.x + n.w / 2 - activePlane.width / 2
      const by = n.y + HEADER_PAD + n.h / 2 - activePlane.height / 2
      const col = n.node.spawn ? '#f59e0b' : '#14b8a6'
      return `<div class="bw3d-beam" data-beam="${esc(n.node.subProcess)}" style="height:${spread}px;--beam-color:${col};transform:translate3d(${bx}px,${by}px,0) rotateX(-90deg)"><div class="bw3d-beam-line"></div><div class="bw3d-beam-pulse"></div></div>`
    }).join('') : ''

    world.innerHTML = `
      <div class="bw3d-floor" style="transform:translate3d(-700px,-450px,${-spread * 1.5}px)"></div>
      ${spread > 10 ? calleeRow.map(({ plane, x }) => renderPlane(plane, 1, x, yStep, -spread, 0.54)).join('') : ''}
      ${beams}
      ${renderPlane(activePlane, 0, 0, 0, 0, 1)}
      ${spread > 10 ? callerRow.map(({ plane, x }) => renderPlane(plane, -1, x, -yStep * 0.92, spread, 0.5)).join('') : ''}
    `
    updateTransform()
  }

  const applyPreset = (p) => {
    camera.preset = p
    camera.rotX = PRESETS[p].rotX; camera.rotZ = PRESETS[p].rotZ; camera.spread = PRESETS[p].spread; camera.yStep = PRESETS[p].yStep
    container.querySelector('#b3d-spread').value = String(camera.spread)
    container.querySelectorAll('[data-preset]').forEach((b) => b.classList.toggle('is-active', b.dataset.preset === p))
    fitZoom()
    renderWorld()
  }

  world.addEventListener('mouseover', (e) => {
    const node = e.target.closest('.bw3d-node[data-sub]')
    const plane = e.target.closest('.bw3d-plane[data-plane-proc]')
    const target = node?.dataset.sub || (plane && plane.dataset.level !== '0' ? plane.dataset.planeProc : '')
    world.querySelectorAll('.is-linked').forEach((el) => el.classList.remove('is-linked'))
    if (target) {
      world.querySelectorAll(`[data-plane-proc="${CSS.escape(target)}"], [data-sub="${CSS.escape(target)}"], [data-beam="${CSS.escape(target)}"]`).forEach((el) => el.classList.add('is-linked'))
    }
  })

  world.addEventListener('click', (e) => {
    const drill = e.target.closest('[data-drill]')
    if (drill) { onNavigate({ view: 'stack3d', id: drill.dataset.drill }); return }
    const node = e.target.closest('.bw3d-level-0 .bw3d-node')
    if (node) {
      world.querySelectorAll('.bw3d-node.is-selected').forEach((el) => el.classList.remove('is-selected'))
      node.classList.add('is-selected')
      onSelectNode(focusId, node.dataset.node)
      return
    }
    const plane = e.target.closest('.bw3d-plane')
    if (plane && plane.dataset.level !== '0') onNavigate({ view: 'stack3d', id: plane.dataset.planeProc })
  })

  container.querySelector('#b3d-2d').onclick = () => onNavigate({ view: 'process', id: focusId })
  container.querySelector('#b3d-fit').onclick = () => { fitZoom(); updateTransform() }
  container.querySelector('#b3d-spread').oninput = (e) => { camera.spread = Number(e.target.value); renderWorld() }
  container.querySelectorAll('[data-preset]').forEach((b) => { b.onclick = () => applyPreset(b.dataset.preset) })
  container.querySelectorAll('[data-jump]').forEach((b) => { b.onclick = () => onNavigate({ view: 'stack3d', id: b.dataset.jump }) })

  let drag = null
  stage.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button, input, .bw3d-hud, .bw3d-node')) return
    drag = { x: e.clientX, y: e.clientY, rotX: camera.rotX, rotZ: camera.rotZ, panX: camera.panX, panY: camera.panY, mode: e.button === 2 || e.shiftKey ? 'orbit' : 'pan' }
    stage.classList.add('is-dragging')
    stage.setPointerCapture(e.pointerId)
  })
  stage.addEventListener('pointermove', (e) => {
    if (!drag) return
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y
    if (drag.mode === 'orbit') {
      camera.rotZ = Math.max(-38, Math.min(38, drag.rotZ - dx * 0.22))
      camera.rotX = Math.max(0, Math.min(58, drag.rotX - dy * 0.22))
    } else {
      camera.panX = drag.panX + dx; camera.panY = drag.panY + dy
    }
    updateTransform()
  })
  stage.addEventListener('pointerup', () => { drag = null; stage.classList.remove('is-dragging') })
  stage.addEventListener('contextmenu', (e) => e.preventDefault())
  stage.addEventListener('wheel', (e) => {
    e.preventDefault()
    camera.zoom = Math.max(0.35, Math.min(1.4, (camera.zoom || 0.72) - e.deltaY * 0.0007))
    updateTransform()
  }, { passive: false })

  const onKey = (e) => {
    if (e.target.tagName === 'INPUT') return
    if (e.key === 'ArrowUp' && callerPlanes[0]) { e.preventDefault(); onNavigate({ view: 'stack3d', id: callerPlanes[0].proc.id }) }
    else if (e.key === 'ArrowDown' && calleePlanes[0]) { e.preventDefault(); onNavigate({ view: 'stack3d', id: calleePlanes[0].proc.id }) }
    else if (e.key === ' ') { e.preventDefault(); applyPreset(camera.preset === 'focus' ? 'exploded' : 'focus') }
  }
  window.addEventListener('keydown', onKey)

  requestAnimationFrame(() => {
    if (!camera.zoom) fitZoom()
    else { camera.panX = 54; camera.panY = 0 }
    renderWorld()
  })
  return () => window.removeEventListener('keydown', onKey)
}
