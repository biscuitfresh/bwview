// Zero-dependency Sugiyama-style hierarchical layered DAG layout engine.
// Handles nested BW6 groups (scopes, loops, onMessage, catchAll) and Dependency Map modules.

export function nodeSize(n) {
  if (n.category === 'start' || n.category === 'end') return { w: 142, h: 46 }
  if (n.category === 'callprocess') return { w: 232, h: 82 }
  return { w: 212, h: 70 }
}

/**
 * Lay out a flat list of boxes (`items: [{id, w, h}]`) connected by `edges: [{source, target}]`.
 */
function layoutLayerGraph(items, edges, dir = 'RIGHT', gapLayer = 72, gapNode = 30) {
  if (!items.length) return { positions: new Map(), width: 0, height: 0 }
  const byId = new Map(items.map((x) => [x.id, x]))
  const out = new Map(items.map((x) => [x.id, []]))
  const inc = new Map(items.map((x) => [x.id, []]))
  for (const e of edges) {
    if (e.source === e.target || !byId.has(e.source) || !byId.has(e.target)) continue
    out.get(e.source).push(e.target)
    inc.get(e.target).push(e.source)
  }

  // Break cycles via DFS so topological ranking always terminates
  const state = new Map()
  const dagOut = new Map(items.map((x) => [x.id, []]))
  const dagInc = new Map(items.map((x) => [x.id, []]))
  const dfs = (u) => {
    state.set(u, 1)
    for (const v of out.get(u)) {
      if (state.get(v) === 1) continue // back-edge ignored for ranking
      dagOut.get(u).push(v)
      dagInc.get(v).push(u)
      if (!state.get(v)) dfs(v)
    }
    state.set(u, 2)
  }
  for (const x of items) if (!state.get(x.id)) dfs(x.id)

  // Longest-path layer assignment from roots
  const rank = new Map(items.map((x) => [x.id, 0]))
  const indeg = new Map(items.map((x) => [x.id, dagInc.get(x.id).length]))
  const q = items.filter((x) => indeg.get(x.id) === 0).map((x) => x.id)
  while (q.length) {
    const u = q.shift()
    const ru = rank.get(u)
    for (const v of dagOut.get(u)) {
      if (ru + 1 > rank.get(v)) rank.set(v, ru + 1)
      indeg.set(v, indeg.get(v) - 1)
      if (indeg.get(v) === 0) q.push(v)
    }
  }

  // Group into layers
  const maxR = Math.max(0, ...rank.values())
  const layers = Array.from({ length: maxR + 1 }, () => [])
  for (const x of items) layers[rank.get(x.id)].push(x)

  // One pass of barycenter ordering to reduce edge crossings
  for (let r = 1; r < layers.length; r++) {
    const prevPos = new Map(layers[r - 1].map((x, i) => [x.id, i]))
    layers[r].sort((a, b) => {
      const avg = (id) => {
        const ps = dagInc.get(id).map((p) => prevPos.get(p)).filter((v) => v != null)
        return ps.length ? ps.reduce((s, v) => s + v, 0) / ps.length : 999
      }
      return avg(a.id) - avg(b.id)
    })
  }

  const positions = new Map()
  let cursorMajor = 0
  let maxCross = 0

  for (const layer of layers) {
    const majorSpan = Math.max(...layer.map((x) => (dir === 'RIGHT' ? x.w : x.h)))
    let cursorCross = 0
    for (const item of layer) {
      if (dir === 'RIGHT') {
        positions.set(item.id, { x: cursorMajor, y: cursorCross, w: item.w, h: item.h })
        cursorCross += item.h + gapNode
      } else {
        positions.set(item.id, { x: cursorCross, y: cursorMajor, w: item.w, h: item.h })
        cursorCross += item.w + gapNode
      }
    }
    maxCross = Math.max(maxCross, Math.max(0, cursorCross - gapNode))
    cursorMajor += majorSpan + gapLayer
  }

  const totalMajor = Math.max(0, cursorMajor - gapLayer)
  // Vertically center shorter layers for visual balance
  for (const layer of layers) {
    const crossSum = layer.reduce((s, it) => s + (dir === 'RIGHT' ? it.h : it.w), 0) + Math.max(0, layer.length - 1) * gapNode
    const shift = Math.round((maxCross - crossSum) / 2)
    if (shift <= 0) continue
    for (const it of layer) {
      const p = positions.get(it.id)
      if (dir === 'RIGHT') p.y += shift
      else p.x += shift
    }
  }

  return dir === 'RIGHT'
    ? { positions, width: totalMajor, height: maxCross }
    : { positions, width: maxCross, height: totalMajor }
}

/**
 * Recursively lays out a BW6 process (groups + activities) returning absolute coordinates.
 */
export function layoutProcess(proc, dir = 'RIGHT') {
  const byParent = new Map()
  for (const n of proc.nodes) {
    const k = n.parentId || '__root__'
    if (!byParent.has(k)) byParent.set(k, [])
    byParent.get(k).push(n)
  }

  const PAD_TOP = 42, PAD_X = 22, PAD_B = 22

  const solveContainer = (containerId) => {
    const children = byParent.get(containerId) || []
    const childLayouts = new Map()
    const boxes = children.map((c) => {
      if (c.type === 'group') {
        const sub = solveContainer(c.id)
        childLayouts.set(c.id, sub)
        return { id: c.id, w: Math.max(sub.width + PAD_X * 2, 200), h: Math.max(sub.height + PAD_TOP + PAD_B, 110) }
      }
      return { id: c.id, ...nodeSize(c) }
    })

    // Map edges between descendants up to direct children of this container
    const ownerInContainer = new Map()
    const tag = (nId, topId) => {
      ownerInContainer.set(nId, topId)
      for (const ch of byParent.get(nId) || []) tag(ch.id, topId)
    }
    for (const c of children) tag(c.id, c.id)

    const localEdges = []
    for (const e of proc.edges) {
      const s = ownerInContainer.get(e.source)
      const t = ownerInContainer.get(e.target)
      if (s && t && s !== t) localEdges.push({ source: s, target: t })
    }

    const laid = layoutLayerGraph(boxes, localEdges, dir, dir === 'RIGHT' ? 68 : 54, dir === 'RIGHT' ? 30 : 36)
    return { ...laid, children, childLayouts }
  }

  const root = solveContainer('__root__')
  const nodes = []
  const flatten = (res, ox, oy) => {
    for (const c of res.children) {
      const pos = res.positions.get(c.id)
      const x = ox + pos.x
      const y = oy + pos.y
      nodes.push({ id: c.id, node: c, x, y, w: pos.w, h: pos.h })
      if (c.type === 'group') {
        flatten(res.childLayouts.get(c.id), x + PAD_X, y + PAD_TOP)
      }
    }
  }
  flatten(root, 32, 32)

  return {
    nodes,
    byId: new Map(nodes.map((n) => [n.id, n])),
    edges: proc.edges,
    width: Math.max(root.width + 64, 420),
    height: Math.max(root.height + 64, 220)
  }
}

/**
 * Lays out the project-wide Process Dependency Map grouped by Module.
 */
export function layoutCallGraph(ws, idx, { groupByModule = true, moduleFilter = null } = {}) {
  const procs = ws.processes.filter((p) => !moduleFilter || p.moduleId === moduleFilter)
  const procSet = new Set(procs.map((p) => p.id))
  const unresolved = new Set()
  const visibleCalls = ws.calls.filter((c) => {
    if (!procSet.has(c.source)) return false
    if (c.resolved) return procSet.has(c.target)
    unresolved.add(c.target)
    return true
  })

  const PW = 244, PH = 82
  const nodes = []

  if (groupByModule && !moduleFilter) {
    const modBoxes = []
    const modSubs = new Map()
    for (const m of ws.modules) {
      const mp = procs.filter((p) => p.moduleId === m.id)
      if (!mp.length) continue
      const sub = layoutLayerGraph(
        mp.map((p) => ({ id: p.id, w: PW, h: PH })),
        visibleCalls.filter((c) => mp.some((p) => p.id === c.source) && mp.some((p) => p.id === c.target)),
        'RIGHT', 62, 26
      )
      modSubs.set(m.id, { mod: m, procs: mp, sub })
      modBoxes.push({ id: `m:${m.id}`, w: sub.width + 44, h: sub.height + 66 })
    }
    for (const u of unresolved) modBoxes.push({ id: `u:${u}`, w: PW, h: PH })

    const modEdges = []
    for (const c of visibleCalls) {
      const sm = idx.procs.get(c.source)?.moduleId
      const tm = idx.procs.get(c.target)?.moduleId
      if (sm && tm && sm !== tm) modEdges.push({ source: `m:${sm}`, target: `m:${tm}` })
      else if (sm && !tm) modEdges.push({ source: `m:${sm}`, target: `u:${c.target}` })
    }

    const outer = layoutLayerGraph(modBoxes, modEdges, 'RIGHT', 84, 38)
    for (const b of modBoxes) {
      const p = outer.positions.get(b.id)
      if (b.id.startsWith('m:')) {
        const { mod, procs: mp, sub } = modSubs.get(b.id.slice(2))
        nodes.push({ id: b.id, kind: 'module', mod, x: p.x + 32, y: p.y + 32, w: p.w, h: p.h })
        for (const pr of mp) {
          const pp = sub.positions.get(pr.id)
          nodes.push({ id: `p:${pr.id}`, kind: 'process', proc: pr, procId: pr.id, x: p.x + 54 + pp.x, y: p.y + 76 + pp.y, w: PW, h: PH })
        }
      } else {
        const uid = b.id.slice(2)
        nodes.push({ id: `p:${uid}`, kind: 'missing', procId: uid, x: p.x + 32, y: p.y + 32, w: PW, h: PH })
      }
    }
    return { nodes, byId: new Map(nodes.map((n) => [n.id, n])), calls: visibleCalls, width: outer.width + 64, height: outer.height + 64 }
  }

  const items = [
    ...procs.map((p) => ({ id: p.id, w: PW, h: PH })),
    ...[...unresolved].map((u) => ({ id: u, w: PW, h: PH }))
  ]
  const laid = layoutLayerGraph(items, visibleCalls, 'RIGHT', 78, 28)
  for (const it of items) {
    const pos = laid.positions.get(it.id)
    const proc = idx.procs.get(it.id)
    nodes.push({ id: `p:${it.id}`, kind: proc ? 'process' : 'missing', proc, procId: it.id, x: pos.x + 32, y: pos.y + 32, w: PW, h: PH })
  }
  return { nodes, byId: new Map(nodes.map((n) => [n.id, n])), calls: visibleCalls, width: laid.width + 64, height: laid.height + 64 }
}
