import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  Box,
  Compass,
  Crosshair,
  Layers,
  Maximize2,
  Workflow
} from 'lucide-react'
import type { ProcessDef, ProcessEdge, ProcessNode } from '@shared/model'
import { layoutProcess, nodeSize } from '../layout'
import { useStore } from '../store'
import { CATEGORY_STYLE, EDGE_STYLE, GROUP_STYLE } from '../theme'

interface LaidNode {
  id: string
  node: ProcessNode
  x: number
  y: number
  w: number
  h: number
}

interface LaidPlane {
  proc: ProcessDef
  width: number
  height: number
  nodes: LaidNode[]
  edges: ProcessEdge[]
  byId: Map<string, LaidNode>
}

async function layoutPlane(proc: ProcessDef): Promise<LaidPlane> {
  const res = await layoutProcess(proc, 'RIGHT')
  const rawById = new Map(res.nodes.map((n) => [n.id, n]))
  const absPos = (id: string): { x: number; y: number } => {
    const n = rawById.get(id)
    if (!n) return { x: 0, y: 0 }
    if (!n.parentId) return { x: n.position.x, y: n.position.y }
    const p = absPos(n.parentId)
    return { x: p.x + n.position.x, y: p.y + n.position.y }
  }

  let maxX = 480
  let maxY = 220
  const nodes: LaidNode[] = []
  for (const rn of res.nodes) {
    const pn = (rn.data as { node: ProcessNode }).node
    const pos = absPos(rn.id)
    const w = pn.type === 'group' ? Number(rn.style?.width ?? 240) : nodeSize(pn).width
    const h = pn.type === 'group' ? Number(rn.style?.height ?? 130) : nodeSize(pn).height
    nodes.push({ id: rn.id, node: pn, x: pos.x + 28, y: pos.y + 44, w, h })
    maxX = Math.max(maxX, pos.x + w + 56)
    maxY = Math.max(maxY, pos.y + h + 68)
  }

  return {
    proc,
    width: maxX,
    height: maxY,
    nodes,
    edges: proc.edges,
    byId: new Map(nodes.map((n) => [n.id, n]))
  }
}

type CameraPreset = 'focus' | 'exploded' | 'flat'

// Focus is the default: straight-on (rotZ=0) with a gentle 16° pitch so L0 text is razor-sharp
// while L-1 callers float clearly above and L+1 callees float clearly below.
const PRESETS: Record<CameraPreset, { rotX: number; rotZ: number; spread: number; yStep: number }> = {
  focus: { rotX: 16, rotZ: 0, spread: 145, yStep: 215 },
  exploded: { rotX: 44, rotZ: -18, spread: 210, yStep: 120 },
  flat: { rotX: 0, rotZ: 0, spread: 0, yStep: 0 }
}

interface PlaneDeckProps {
  plane: LaidPlane
  level: number
  offsetX: number
  offsetY: number
  z: number
  scale: number
  selectedNodeId: string | null
  linkedProcId: string | null
  onHoverProc: (procId: string | null) => void
  onSelectNode: (procId: string, nodeId: string) => void
  onDrill: (targetId: string, dir: 'up' | 'down') => void
}

function PlaneDeck({
  plane,
  level,
  offsetX,
  offsetY,
  z,
  scale,
  selectedNodeId,
  linkedProcId,
  onHoverProc,
  onSelectNode,
  onDrill
}: PlaneDeckProps) {
  const isActive = level === 0
  const isLinked = !isActive && linkedProcId === plane.proc.id
  const levelLabel =
    level === -1 ? 'L-1 · CALLER' : level === 0 ? 'L0 · ACTIVE' : level === 1 ? 'L+1 · SUBPROCESS' : 'L+2 · DEEP'

  // Gently lift a callee/caller plane when its linked Call Process node is hovered
  const liftZ = isLinked ? z + 34 : z
  const effScale = isLinked ? scale * 1.05 : scale

  return (
    <div
      className={`bw3d-plane bw3d-level-${level < 0 ? 'up' : level} ${isLinked ? 'is-linked' : ''}`}
      style={{
        width: plane.width,
        height: plane.height,
        transform: `translate3d(${offsetX - plane.width / 2}px, ${offsetY - plane.height / 2}px, ${liftZ}px) scale(${effScale})`
      }}
      onMouseEnter={() => {
        if (!isActive) onHoverProc(plane.proc.id)
      }}
      onMouseLeave={() => {
        if (!isActive) onHoverProc(null)
      }}
      onClick={(e) => {
        e.stopPropagation()
        if (!isActive) onDrill(plane.proc.id, level < 0 ? 'up' : 'down')
      }}
    >
      <div className="bw3d-plane-header">
        <span className="bw3d-plane-level">{levelLabel}</span>
        <span className="bw3d-plane-title">{plane.proc.name}</span>
        <span className="bw3d-plane-pkg">{plane.proc.pkg || plane.proc.moduleId}</span>
        {!isActive && (
          <span className="bw3d-plane-jump">
            {level < 0 ? 'Ascend' : 'Descend'} <ArrowUpRight size={12} />
          </span>
        )}
      </div>

      <svg className="bw3d-edges" width={plane.width} height={plane.height}>
        <defs>
          <marker
            id={`arr-${plane.proc.id}`}
            viewBox="0 0 10 10"
            refX="8"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#14b8a6" />
          </marker>
        </defs>
        {plane.edges.map((e) => {
          const s = plane.byId.get(e.source)
          const t = plane.byId.get(e.target)
          if (!s || !t) return null
          const x1 = s.x + s.w
          const y1 = s.y + s.h / 2
          const x2 = t.x
          const y2 = t.y + t.h / 2
          const mx = (x1 + x2) / 2
          const st = EDGE_STYLE[e.kind] ?? EDGE_STYLE.success
          return (
            <path
              key={e.id}
              d={`M ${x1} ${y1} C ${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}`}
              fill="none"
              stroke={isActive ? (e.kind === 'success' ? '#14b8a6' : st.color) : 'rgba(148,163,184,0.45)'}
              strokeWidth={isActive ? 2 : 1.5}
              strokeDasharray={e.kind === 'otherwise' || e.kind === 'implicit' ? '5 4' : undefined}
              markerEnd={`url(#arr-${plane.proc.id})`}
            />
          )
        })}
      </svg>

      {plane.nodes
        .filter((n) => n.node.type === 'group')
        .map((n) => {
          const st = GROUP_STYLE[n.node.groupKind ?? 'scope'] ?? GROUP_STYLE.scope
          return (
            <div
              key={n.id}
              className={`bw3d-group ${n.node.faultHandler ? 'is-fault' : ''}`}
              style={
                {
                  left: n.x,
                  top: n.y,
                  width: n.w,
                  height: n.h,
                  '--g-accent': st.color
                } as React.CSSProperties
              }
            >
              <div className="bw3d-group-head">
                <span>{st.label}</span>
                <strong>{n.node.name}</strong>
              </div>
            </div>
          )
        })}

      {plane.nodes
        .filter((n) => n.node.type === 'activity')
        .map((n) => {
          const cat = n.node.category ?? 'other'
          const st = CATEGORY_STYLE[cat] ?? CATEGORY_STYLE.other
          const Icon = st.icon
          const isCall = cat === 'callprocess' && !!n.node.subProcess
          const isSel = isActive && selectedNodeId === n.id
          const isCallLinked = isActive && isCall && linkedProcId === n.node.subProcess
          return (
            <div
              key={n.id}
              className={`bw3d-node ${isCall ? 'is-call' : ''} ${isSel ? 'is-selected' : ''} ${isCallLinked ? 'is-linked' : ''}`}
              style={
                {
                  left: n.x,
                  top: n.y,
                  width: n.w,
                  height: n.h,
                  '--accent': st.color
                } as React.CSSProperties
              }
              onMouseEnter={() => {
                if (isActive && isCall && n.node.subProcess) onHoverProc(n.node.subProcess)
              }}
              onMouseLeave={() => {
                if (isActive && isCall) onHoverProc(null)
              }}
              onClick={(e) => {
                if (!isActive) return
                e.stopPropagation()
                onSelectNode(plane.proc.id, n.id)
              }}
              onDoubleClick={(e) => {
                if (!isActive || !isCall || !n.node.subProcess) return
                e.stopPropagation()
                onDrill(n.node.subProcess, 'down')
              }}
            >
              <div className="bw3d-node-bar" />
              <div className="bw3d-node-inner">
                <div className="bw3d-node-top">
                  <span className="bw3d-node-icon">
                    <Icon size={13} />
                  </span>
                  <div className="bw3d-node-titles">
                    <div className="bw3d-node-name">{n.node.name}</div>
                    <div className="bw3d-node-type">{n.node.typeLabel || st.label}</div>
                  </div>
                  {isActive && isCall && n.node.subProcess && (
                    <button
                      className="bw3d-portal-btn"
                      title={`Descend into ${n.node.subProcess}`}
                      onClick={(e) => {
                        e.stopPropagation()
                        onDrill(n.node.subProcess!, 'down')
                      }}
                    >
                      <ArrowDown size={12} />
                    </button>
                  )}
                </div>
                {isCall && n.node.subProcess && (
                  <div className="bw3d-node-sub">{n.node.subProcess}</div>
                )}
              </div>
            </div>
          )
        })}
    </div>
  )
}

export function Stack3DView({ focusId }: { focusId: string }) {
  const idx = useStore((s) => s.index)!
  const selection = useStore((s) => s.selection)
  const select = useStore((s) => s.select)
  const navigate = useStore((s) => s.navigate)

  const stageRef = useRef<HTMLDivElement>(null)
  const [stageSize, setStageSize] = useState({ w: 960, h: 720 })

  const [preset, setPreset] = useState<CameraPreset>('focus')
  const [rotX, setRotX] = useState(PRESETS.focus.rotX)
  const [rotZ, setRotZ] = useState(PRESETS.focus.rotZ)
  const [spread, setSpread] = useState(PRESETS.focus.spread)
  const [yStep, setYStep] = useState(PRESETS.focus.yStep)
  const [zoom, setZoom] = useState(0.75)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [dragging, setDragging] = useState(false)
  const [animDir, setAnimDir] = useState<'up' | 'down' | 'none'>('none')
  const [animKey, setAnimKey] = useState(0)
  const [hoveredProc, setHoveredProc] = useState<string | null>(null)

  const [activePlane, setActivePlane] = useState<LaidPlane | null>(null)
  const [callerPlanes, setCallerPlanes] = useState<LaidPlane[]>([])
  const [calleePlanes, setCalleePlanes] = useState<LaidPlane[]>([])
  const [deepPlanes, setDeepPlanes] = useState<LaidPlane[]>([])

  const dragRef = useRef<{
    x: number
    y: number
    rotX: number
    rotZ: number
    panX: number
    panY: number
    mode: 'orbit' | 'pan'
  } | null>(null)

  const activeProc = idx.procs.get(focusId)

  // Track stage dimensions for auto-fit zoom
  useEffect(() => {
    const el = stageRef.current
    if (!el) return
    const ro = new ResizeObserver((entries) => {
      const r = entries[0]?.contentRect
      if (r && r.width > 0) setStageSize({ w: r.width, h: r.height })
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const computeFitZoom = useCallback(
    (plane: LaidPlane | null) => {
      if (!plane) return 0.78
      // Reserve comfortable space for the left elevator rail + top/bottom HUD
      const availW = Math.max(stageSize.w - 250, 320)
      const availH = Math.max(stageSize.h - 210, 260)
      const fit = Math.min(availW / plane.width, availH / plane.height)
      return Math.max(0.45, Math.min(1.0, fit * 0.92))
    },
    [stageSize.w, stageSize.h]
  )

  // Lay out L0, L-1 callers, L+1 callees, and L+2 deep callees sequentially
  useEffect(() => {
    if (!activeProc) return
    let cancelled = false

    const callers = (idx.callers.get(focusId) ?? [])
      .map((c) => idx.procs.get(c.process))
      .filter((p): p is ProcessDef => !!p && p.id !== focusId)
      .slice(0, 3)

    const callees = (idx.callees.get(focusId) ?? [])
      .filter((c) => c.resolved)
      .map((c) => idx.procs.get(c.target))
      .filter((p): p is ProcessDef => !!p && p.id !== focusId)
      .slice(0, 4)

    const seen = new Set([focusId, ...callees.map((p) => p.id)])
    const deep: ProcessDef[] = []
    for (const c of callees) {
      for (const next of idx.callees.get(c.id) ?? []) {
        if (!next.resolved || seen.has(next.target)) continue
        const p = idx.procs.get(next.target)
        if (p) {
          seen.add(p.id)
          deep.push(p)
        }
        if (deep.length >= 3) break
      }
      if (deep.length >= 3) break
    }

    ;(async () => {
      try {
        const act = await layoutPlane(activeProc)
        const up: LaidPlane[] = []
        for (const p of callers) up.push(await layoutPlane(p))
        const down: LaidPlane[] = []
        for (const p of callees) down.push(await layoutPlane(p))
        const dp: LaidPlane[] = []
        for (const p of deep) dp.push(await layoutPlane(p))
        if (cancelled) return
        setActivePlane(act)
        setCallerPlanes(up)
        setCalleePlanes(down)
        setDeepPlanes(dp)
        setPan({ x: 52, y: 0 })
        setHoveredProc(null)
      } catch (err) {
        console.error('3D layout failed:', err)
      }
    })()

    return () => {
      cancelled = true
    }
  }, [activeProc, focusId, idx])

  // Auto-fit zoom whenever activePlane changes or stage resizes
  useEffect(() => {
    if (activePlane) setZoom(computeFitZoom(activePlane))
  }, [activePlane, computeFitZoom])

  const applyPreset = useCallback(
    (p: CameraPreset) => {
      setPreset(p)
      setRotX(PRESETS[p].rotX)
      setRotZ(PRESETS[p].rotZ)
      setSpread(PRESETS[p].spread)
      setYStep(PRESETS[p].yStep)
      setZoom(computeFitZoom(activePlane))
      setPan({ x: 52, y: 0 })
    },
    [activePlane, computeFitZoom]
  )

  const drillTo = useCallback(
    (targetId: string, dir: 'up' | 'down') => {
      if (!idx.procs.has(targetId)) return
      setAnimDir(dir)
      setAnimKey((k) => k + 1)
      navigate({ view: 'stack3d', id: targetId })
    },
    [idx, navigate]
  )

  // Keyboard shortcuts: ArrowUp = ascend to caller, ArrowDown = descend to first callee, Space = toggle Focus/Exploded
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return
      if (e.key === 'ArrowUp' && !e.altKey && callerPlanes[0]) {
        e.preventDefault()
        drillTo(callerPlanes[0].proc.id, 'up')
      } else if (e.key === 'ArrowDown' && !e.altKey && calleePlanes[0]) {
        e.preventDefault()
        drillTo(calleePlanes[0].proc.id, 'down')
      } else if (e.key === ' ') {
        e.preventDefault()
        applyPreset(preset === 'focus' ? 'exploded' : 'focus')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [callerPlanes, calleePlanes, drillTo, applyPreset, preset])

  const layoutRow = (planes: LaidPlane[], scale: number, gap = 46) => {
    const widths = planes.map((p) => p.width * scale)
    const total = widths.reduce((a, b) => a + b, 0) + Math.max(planes.length - 1, 0) * gap
    let cursor = -total / 2
    return planes.map((p, i) => {
      const cx = cursor + widths[i] / 2
      cursor += widths[i] + gap
      return { plane: p, x: cx }
    })
  }

  const callerRow = useMemo(() => layoutRow(callerPlanes, 0.5, 42), [callerPlanes])
  const calleeRow = useMemo(() => layoutRow(calleePlanes, 0.54, 44), [calleePlanes])
  const deepRow = useMemo(() => layoutRow(deepPlanes, 0.4, 38), [deepPlanes])

  // 3D vertical beams from Call Process nodes on L0 down into L+1
  const pillars = useMemo(() => {
    if (!activePlane || spread < 20) return []
    const out: { id: string; x: number; y: number; height: number; subProcess: string; color: string }[] = []
    for (const n of activePlane.nodes) {
      if (n.node.category !== 'callprocess' || !n.node.subProcess) continue
      if (!calleeRow.some((c) => c.plane.proc.id === n.node.subProcess)) continue
      out.push({
        id: `beam-${n.id}`,
        x: n.x + n.w / 2 - activePlane.width / 2,
        y: n.y + n.h / 2 - activePlane.height / 2,
        height: spread,
        subProcess: n.node.subProcess,
        color: n.node.spawn ? '#f59e0b' : '#14b8a6'
      })
    }
    return out
  }, [activePlane, calleeRow, spread])

  const selectedNodeId =
    selection?.kind === 'node' && selection.processId === focusId ? selection.nodeId : null

  // Left-drag = natural Pan; Right-drag or Shift+drag = Orbit/Tilt (clamped to readable angles!)
  const onPointerDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('button, input, .bw3d-node, .bw3d-hud')) return
    const mode = e.button === 2 || e.shiftKey ? 'orbit' : 'pan'
    setDragging(true)
    dragRef.current = { x: e.clientX, y: e.clientY, rotX, rotZ, panX: pan.x, panY: pan.y, mode }
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  }

  const onPointerMove = (e: React.PointerEvent) => {
    const d = dragRef.current
    if (!d) return
    const dx = e.clientX - d.x
    const dy = e.clientY - d.y
    if (d.mode === 'orbit') {
      // Clamp orbit angles so the active layer never flips upside-down or becomes unreadable
      setRotZ(Math.max(-38, Math.min(38, d.rotZ - dx * 0.22)))
      setRotX(Math.max(0, Math.min(58, d.rotX - dy * 0.22)))
    } else {
      setPan({ x: d.panX + dx, y: d.panY + dy })
    }
  }

  const onPointerUp = () => {
    setDragging(false)
    dragRef.current = null
  }

  const onWheel = (e: React.WheelEvent) => {
    setZoom((z) => Math.max(0.35, Math.min(1.4, z - e.deltaY * 0.0007)))
  }

  return (
    <div
      ref={stageRef}
      className={`bw3d-stage ${dragging ? 'is-dragging' : ''}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onWheel={onWheel}
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* Top-left HUD */}
      <div className="bw3d-hud bw3d-hud-tl">
        <div className="bw-proc-banner">
          <Box size={14} className="text-purple" />
          <span className="bw-proc-banner-name">{activeProc?.name ?? focusId}</span>
          <span className="bw-proc-banner-pkg">3D Stack</span>
        </div>
        <button
          className="bw-chip-btn"
          onClick={() => navigate({ view: 'process', id: focusId })}
          title="Switch to classic 2D Process Diagram"
        >
          <Workflow size={13} /> 2D View
        </button>
      </div>

      {/* Left vertical layer elevator rail */}
      <div className="bw3d-hud bw3d-elevator">
        <div className="bw3d-elev-section">
          <div className="bw3d-elev-lbl">
            <ArrowUp size={11} /> L-1 CALLERS ({callerPlanes.length})
          </div>
          {callerPlanes.length === 0 ? (
            <span className="bw3d-elev-empty">Entry point</span>
          ) : (
            callerPlanes.map((p) => (
              <button
                key={p.proc.id}
                className={`bw3d-elev-btn ${hoveredProc === p.proc.id ? 'is-hi' : ''}`}
                onMouseEnter={() => setHoveredProc(p.proc.id)}
                onMouseLeave={() => setHoveredProc(null)}
                onClick={() => drillTo(p.proc.id, 'up')}
              >
                {p.proc.name}
              </button>
            ))
          )}
        </div>

        <div className="bw3d-elev-section is-active">
          <div className="bw3d-elev-lbl">L0 ACTIVE</div>
          <div className="bw3d-elev-cur">{activeProc?.name}</div>
        </div>

        <div className="bw3d-elev-section">
          <div className="bw3d-elev-lbl">
            <ArrowDown size={11} /> L+1 CALLEES ({calleePlanes.length})
          </div>
          {calleePlanes.length === 0 ? (
            <span className="bw3d-elev-empty">Leaf process</span>
          ) : (
            calleePlanes.map((p) => (
              <button
                key={p.proc.id}
                className={`bw3d-elev-btn ${hoveredProc === p.proc.id ? 'is-hi' : ''}`}
                onMouseEnter={() => setHoveredProc(p.proc.id)}
                onMouseLeave={() => setHoveredProc(null)}
                onClick={() => drillTo(p.proc.id, 'down')}
              >
                {p.proc.name}
              </button>
            ))
          )}
        </div>

        {deepPlanes.length > 0 && (
          <div className="bw3d-elev-section">
            <div className="bw3d-elev-lbl">L+2 DEEP ({deepPlanes.length})</div>
            {deepPlanes.map((p) => (
              <button
                key={p.proc.id}
                className={`bw3d-elev-btn is-dim ${hoveredProc === p.proc.id ? 'is-hi' : ''}`}
                onMouseEnter={() => setHoveredProc(p.proc.id)}
                onMouseLeave={() => setHoveredProc(null)}
                onClick={() => drillTo(p.proc.id, 'down')}
              >
                {p.proc.name}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* 3D Perspective Viewport */}
      <div className="bw3d-viewport">
        <div
          key={animKey}
          className={`bw3d-world bw3d-anim-${animDir}`}
          style={{
            transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom}) rotateX(${rotX}deg) rotateZ(${rotZ}deg)`
          }}
        >
          <div
            className="bw3d-floor"
            style={{ transform: `translate3d(-700px, -450px, ${-(spread * (deepPlanes.length ? 2.3 : 1.5))}px)` }}
          />

          {/* L+2 Deep callees */}
          {spread > 10 &&
            deepRow.map(({ plane, x }) => (
              <PlaneDeck
                key={`deep-${plane.proc.id}`}
                plane={plane}
                level={2}
                offsetX={x}
                offsetY={yStep * 1.75}
                z={-spread * 2}
                scale={0.4}
                selectedNodeId={null}
                linkedProcId={hoveredProc}
                onHoverProc={setHoveredProc}
                onSelectNode={() => {}}
                onDrill={drillTo}
              />
            ))}

          {/* L+1 Callees */}
          {spread > 10 &&
            calleeRow.map(({ plane, x }) => (
              <PlaneDeck
                key={`down-${plane.proc.id}`}
                plane={plane}
                level={1}
                offsetX={x}
                offsetY={yStep}
                z={-spread}
                scale={0.54}
                selectedNodeId={null}
                linkedProcId={hoveredProc}
                onHoverProc={setHoveredProc}
                onSelectNode={() => {}}
                onDrill={drillTo}
              />
            ))}

          {/* Vertical 3D Data Conduit Beams */}
          {pillars.map((b) => {
            const hi = hoveredProc === b.subProcess
            return (
              <div
                key={b.id}
                className={`bw3d-beam ${hi ? 'is-hi' : ''}`}
                style={
                  {
                    left: 0,
                    top: 0,
                    height: b.height,
                    '--beam-color': b.color,
                    transform: `translate3d(${b.x}px, ${b.y}px, 0px) rotateX(-90deg)`
                  } as React.CSSProperties
                }
              >
                <div className="bw3d-beam-line" />
                <div className="bw3d-beam-pulse" />
              </div>
            )
          })}

          {/* L0 Active Process */}
          {activePlane && (
            <PlaneDeck
              plane={activePlane}
              level={0}
              offsetX={0}
              offsetY={0}
              z={0}
              scale={1}
              selectedNodeId={selectedNodeId}
              linkedProcId={hoveredProc}
              onHoverProc={setHoveredProc}
              onSelectNode={(pid, nid) => select({ kind: 'node', processId: pid, nodeId: nid })}
              onDrill={drillTo}
            />
          )}

          {/* L-1 Callers floating cleanly above */}
          {spread > 10 &&
            callerRow.map(({ plane, x }) => (
              <PlaneDeck
                key={`up-${plane.proc.id}`}
                plane={plane}
                level={-1}
                offsetX={x}
                offsetY={-yStep * 0.92}
                z={spread}
                scale={0.5}
                selectedNodeId={null}
                linkedProcId={hoveredProc}
                onHoverProc={setHoveredProc}
                onSelectNode={() => {}}
                onDrill={drillTo}
              />
            ))}
        </div>
      </div>

      {/* Bottom Camera Controls Dock */}
      <div className="bw3d-hud bw3d-dock">
        <div className="bw-seg">
          <button className={preset === 'focus' ? 'is-active' : ''} onClick={() => applyPreset('focus')}>
            <Compass size={12} /> Focus
          </button>
          <button className={preset === 'exploded' ? 'is-active' : ''} onClick={() => applyPreset('exploded')}>
            <Layers size={12} /> Exploded
          </button>
          <button className={preset === 'flat' ? 'is-active' : ''} onClick={() => applyPreset('flat')}>
            <Maximize2 size={12} /> Flat
          </button>
        </div>

        <label className="bw3d-slider">
          <span>Spread</span>
          <input
            type="range"
            min={0}
            max={260}
            value={spread}
            onChange={(e) => setSpread(Number(e.target.value))}
          />
        </label>

        <button className="bw-chip-btn" onClick={() => applyPreset(preset)} title="Re-center & fit active layer">
          <Crosshair size={12} /> Fit
        </button>

        <span className="bw3d-hint">Drag pan · Right-drag tilt · ↑↓ switch layers · Space explode</span>
      </div>
    </div>
  )
}
