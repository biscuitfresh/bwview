// Zero-dependency interactive pan/zoom/fit viewport for 2D Process & Dependency graphs.
// Preserves user zoom level across process switches and only auto-fits on first load or explicit Fit click.

export function attachViewport(stageEl, worldEl, contentW, contentH, cameraState = null) {
  let tx = 0, ty = 0, scale = cameraState?.scale || 1
  let drag = null

  const apply = () => {
    worldEl.style.transform = `translate3d(${tx}px, ${ty}px, 0) scale(${scale})`
    if (cameraState) {
      cameraState.scale = scale
      cameraState.tx = tx
      cameraState.ty = ty
    }
  }

  const centerAtScale = (s) => {
    const r = stageEl.getBoundingClientRect()
    if (!r.width || !r.height) return
    scale = s
    tx = Math.round((r.width - contentW * scale) / 2)
    ty = Math.round((r.height - contentH * scale) / 2)
    apply()
  }

  const fit = () => {
    const r = stageEl.getBoundingClientRect()
    if (!r.width || !r.height) return
    const pad = 64
    const s = Math.max(0.25, Math.min(1.08, Math.min((r.width - pad * 2) / contentW, (r.height - pad * 2) / contentH)))
    centerAtScale(s)
  }

  const onDown = (e) => {
    if (e.target.closest('button, select, input, .bw-card-node, .bw-hud')) return
    drag = { x: e.clientX, y: e.clientY, tx, ty }
    stageEl.classList.add('is-dragging')
    stageEl.setPointerCapture(e.pointerId)
  }
  const onMove = (e) => {
    if (!drag) return
    tx = drag.tx + (e.clientX - drag.x)
    ty = drag.ty + (e.clientY - drag.y)
    apply()
  }
  const onUp = () => {
    drag = null
    stageEl.classList.remove('is-dragging')
  }
  const onWheel = (e) => {
    e.preventDefault()
    const r = stageEl.getBoundingClientRect()
    const mx = e.clientX - r.left
    const my = e.clientY - r.top
    const prev = scale
    scale = Math.max(0.18, Math.min(2.2, scale * (e.deltaY < 0 ? 1.1 : 0.91)))
    tx = mx - ((mx - tx) / prev) * scale
    ty = my - ((my - ty) / prev) * scale
    apply()
  }

  stageEl.addEventListener('pointerdown', onDown)
  stageEl.addEventListener('pointermove', onMove)
  stageEl.addEventListener('pointerup', onUp)
  stageEl.addEventListener('wheel', onWheel, { passive: false })

  requestAnimationFrame(() => {
    if (cameraState && cameraState.userZoomed && cameraState.scale) {
      centerAtScale(cameraState.scale)
    } else {
      fit()
    }
  })

  const markZoomed = () => { if (cameraState) cameraState.userZoomed = true }
  stageEl.addEventListener('wheel', markZoomed, { passive: true })

  return {
    fit: () => {
      if (cameraState) cameraState.userZoomed = false
      fit()
    },
    zoomIn: () => { markZoomed(); scale = Math.min(2.2, scale * 1.2); apply() },
    zoomOut: () => { markZoomed(); scale = Math.max(0.18, scale * 0.83); apply() }
  }
}

export function edgePath(s, t, dir = 'RIGHT') {
  if (dir === 'DOWN') {
    const x1 = s.x + s.w / 2, y1 = s.y + s.h
    const x2 = t.x + t.w / 2, y2 = t.y
    const my = (y1 + y2) / 2
    return { d: `M ${x1} ${y1} C ${x1} ${my}, ${x2} ${my}, ${x2} ${y2}`, lx: (x1 + x2) / 2, ly: my }
  }
  const x1 = s.x + s.w, y1 = s.y + s.h / 2
  const x2 = t.x, y2 = t.y + t.h / 2
  const mx = (x1 + x2) / 2
  return { d: `M ${x1} ${y1} C ${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}`, lx: mx, ly: (y1 + y2) / 2 }
}
