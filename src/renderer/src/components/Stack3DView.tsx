import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  Box,
  Compass,
  Layers,
  Maximize2,
  RotateCcw,
  Workflow
} from 'lucide-react'
import type { ProcessDef, ProcessEdge, ProcessNode } from '@shared/model'
import { layoutProcess, nodeSize } from '../layout'
import { useStore } from '../store'
import { CATEGORY_STYLE, EDGE_STYLE, GROUP_STYLE } from '../theme'

interface LaidNode {
  id: string
  node: ProcessNode
  x: number // absolute within plane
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
    const w =
      pn.type === 'group'
        ? Number(rn.style?.width ?? 240)
        : nodeSize(pn).width
    const h =
      pn.type === 'group'
        ? Number(rn.style?.height ?? 130)
        : nodeSize(pn).height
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

type CameraPreset = 'exploded' | 'cinematic' | 'flat'

const PRESETS: Record<CameraPreset, { rotX: number; rotZ: number; spread: number; zoom: number }> = {
  exploded: { rotX: 54, rotZ: -26, spread: 195, zoom: 0.72 },
  cinematic: { rotX: 38, rotZ: -12, spread: 155, zoom: 0.8 },
  flat: { rotX: 0, rotZ: 0, spread: 0, zoom: 0.9 }
}

interface PlaneBoxProps {
  plane: LaidPlane
  level: number // -1 callers, 0 active, 1 callees, 2 deep
  offsetX: number
  offsetY: number
  z: number
  scale: number
  selectedNodeId: string | null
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
  onSelectNode,
  onDrill
}: PlaneBoxProps) {
  const isActive = level === 0
  const levelLabel =
    level === -1 ? 'L-1 · CALLER' : level === 0 ? 'L0 · ACTIVE PROCESS' : level === 1 ? 'L+1 · SUBPROCESS' : 'L+2 · DEEP'

  return (
    <div
      className={`bw3d-plane bw3d-level-${level < 0 ? 'up' : level}`}
      style={{
        width: plane.width,
        height: plane.height,
        transform: `translate3d(${offsetX - plane.width / 2}px, ${offsetY - plane.height / 2}px, ${z}px) scale(${scale})`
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
            Focus layer <ArrowUpRight size={12} />
          </span>
        )}
      </div>

      {/* SVG edges inside this plane */}
      <svg className="bw3d-edges" width={plane.width} height={plane.height}>
        <defs>
          <marker id={`arr-${plane.proc.id}`} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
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

      {/* Group containers */}
      {plane.nodes
        .filter((n) => n.node.type === 'group')
        .map((n) => {
          const st = GROUP_STYLE[n.node.groupKind ?? 'scope'] ?? GROUP_STYLE.scope
          return (
            <div
              key={n.id}
              className={`bw3d-group ${n.node.faultHandler ? 'is-fault' : ''}`}
              style={{
                left: n.x,
                top: n.y,
                width: n.w,
                height: n.h,
                '--g-accent': st.color
              } as React.CSSProperties}
            >
              <div className="bw3d-group-head">
                <span>{st.label}</span>
                <strong>{n.node.name}</strong>
              </div>
            </div>
          )
        })}

      {/* Activity cards */}
      {plane.nodes
        .filter((n) => n.node.type === 'activity')
        .map((n) => {
          const cat = n.node.category ?? 'other'
          const st = CATEGORY_STYLE[cat] ?? CATEGORY_STYLE.other
          const Icon = st.icon
          const isCall = cat === 'callprocess' && !!n.node.subProcess
          const isSel = isActive && selectedNodeId === n.id
          return (
            <div
              key={n.id}
              className={`bw3d-node ${isCall ? 'is-call' : ''} ${isSel ? 'is-selected' : ''}`}
              style={{
                left: n.x,
                top: n.y,
                width: n.w,
                height: n.h,
                '--accent': st.color
              } as React.CSSProperties}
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

  const [preset, setPreset] = useState<CameraPreset>('exploded')
  const [rotX, setRotX] = useState(PRESETS.exploded.rotX)
  const [rotZ, setRotZ] = useState(PRESETS.exploded.rotZ)
  const [spread, setSpread] = useState(PRESETS.exploded.spread)
  const [zoom, setZoom] = useState(PRESETS.exploded.zoom)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [animDir, setAnimDir] = useState<'up' | 'down' | 'none'>('none')
  const [animKey, setAnimKey] = useState(0)

  const [activePlane, setActivePlane] = useState<LaidPlane | null>(null)
  const [callerPlanes, setCallerPlanes] = useState<LaidPlane[]>([])
  const [calleePlanes, setCalleePlanes] = useState<LaidPlane[]>([])
  const [deepPlanes, setDeepPlanes] = useState<LaidPlane[]>([])

  const dragRef = useRef<{ x: number; y: number; rotX: number; rotZ: number; panX: number; panY: number; mode: 'orbit' | 'pan' } | null>(null)

  const activeProc = idx.procs.get(focusId)

  // Compute neighbouring layers and lay them out with ELK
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

    const calleeIds = new Set([focusId, ...callees.map((p) => p.id)])
    const deep: ProcessDef[] = []
    for (const c of callees) {
      for (const next of idx.callees.get(c.id) ?? []) {
        if (!next.resolved || calleeIds.has(next.target)) continue
        const p = idx.procs.get(next.target)
        if (p) {
          calleeIds.add(p.id)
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
      } catch (err) {
        console.error('3D layout failed:', err)
      }
    })()

    return () => {
      cancelled = true
    }
  }, [activeProc, focusId, idx])

  const applyPreset = (p: CameraPreset) => {
    setPreset(p)
    setRotX(PRESETS[p].rotX)
    setRotZ(PRESETS[p].rotZ)
    setSpread(PRESETS[p].spread)
    setZoom(PRESETS[p].zoom)
    setPan({ x: 0, y: 0 })
  }

  const drillTo = (targetId: string, dir: 'up' | 'down') => {
    if (!idx.procs.has(targetId)) return
    setAnimDir(dir)
    setAnimKey((k) => k + 1)
    navigate({ view: 'stack3d', id: targetId })
  }

  // Horizontal positions for sibling planes on a layer
  const layoutRow = (planes: LaidPlane[], scale: number, gap = 64) => {
    const widths = planes.map((p) => p.width * scale)
    const total = widths.reduce((a, b) => a + b, 0) + Math.max(planes.length - 1, 0) * gap
    let cursor = -total / 2
    return planes.map((p, i) => {
      const cx = cursor + widths[i] / 2
      cursor += widths[i] + gap
      return { plane: p, x: cx }
    })
  }

  const callerRow = useMemo(() => layoutRow(callerPlanes, 0.54, 48), [callerPlanes])
  const calleeRow = useMemo(() => layoutRow(calleePlanes, 0.58, 52), [calleePlanes])
  const deepRow = useMemo(() => layoutRow(deepPlanes, 0.44, 42), [deepPlanes])

  // Compute 3D vertical beam pillars from Call Process nodes on L0 -> L+1
  const pillars = useMemo(() => {
    if (!activePlane || spread < 20) return []
    const out: { id: string; x: number; y: number; height: number; zTop: number; label: string; color: string }[] = []
    for (const n of activePlane.nodes) {
      if (n.node.category !== 'callprocess' || !n.node.subProcess) continue
      const exists = calleeRow.some((c) => c.plane.proc.id === n.node.subProcess)
      if (!exists) continue
      const x = n.x + n.w / 2 - activePlane.width / 2
      const y = n.y + n.h / 2 - activePlane.height / 2
      out.push({
        id: `beam-${n.id}`,
        x,
        y,
        height: spread,
        zTop: 0,
        label: n.node.subProcess.split('.').pop() ?? n.node.subProcess,
        color: n.node.spawn ? '#f59e0b' : '#14b8a6'
      })
    }
    return out
  }, [activePlane, calleeRow, spread])

  const selectedNodeId =
    selection?.kind === 'node' && selection.processId === focusId ? selection.nodeId : null

  const onPointerDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('button, input, .bw3d-node, .bw3d-hud')) return
    const mode = e.button === 2 || e.shiftKey ? 'pan' : 'orbit'
    dragRef.current = { x: e.clientX, y: e.clientY, rotX, rotZ, panX: pan.x, panY: pan.y, mode }
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  }

  const onPointerMove = (e: React.PointerEvent) => {
    const d = dragRef.current
    if (!d) return
    const dx = e.clientX - d.x
    const dy = e.clientY - d.y
    if (d.mode === 'orbit') {
      setRotZ(d.rotZ - dx * 0.28)
      setRotX(Math.max(0, Math.min(72, d.rotX - dy * 0.25)))
    } else {
      setPan({ x: d.panX + dx, y: d.panY + dy })
    }
  }

  const onPointerUp = () => {
    dragRef.current = null
  }

  const onWheel = (e: React.WheelEvent) => {
    setZoom((z) => Math.max(0.32, Math.min(1.5, z - e.deltaY * 0.0008)))
  }

  return (
    <div
      className="bw3d-stage"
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
          <span className="bw-proc-banner-pkg">3D Spatial Stack</span>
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
              <button key={p.proc.id} className="bw3d-elev-btn" onClick={() => drillTo(p.proc.id, 'up')}>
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
              <button key={p.proc.id} className="bw3d-elev-btn" onClick={() => drillTo(p.proc.id, 'down')}>
                {p.proc.name}
              </button>
            ))
          )}
        </div>
        {deepPlanes.length > 0 && (
          <div className="bw3d-elev-section">
            <div className="bw3d-elev-lbl">L+2 DEEP ({deepPlanes.length})</div>
            {deepPlanes.map((p) => (
              <button key={p.proc.id} className="bw3d-elev-btn is-dim" onClick={() => drillTo(p.proc.id, 'down')}>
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
          {/* Reference architectural floor grid at bottom */}
          <div
            className="bw3d-floor"
            style={{ transform: `translate3d(-700px, -450px, ${-(spread * (deepPlanes.length ? 2.4 : 1.5))}px)` }}
          />

          {/* L+2 Deep callees */}
          {spread > 10 &&
            deepRow.map(({ plane, x }) => (
              <PlaneDeck
                key={`deep-${plane.proc.id}`}
                plane={plane}
                level={2}
                offsetX={x}
                offsetY={36}
                z={-spread * 2}
                scale={0.44}
                selectedNodeId={null}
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
                offsetY={16}
                z={-spread}
                scale={0.58}
                selectedNodeId={null}
                onSelectNode={() => {}}
                onDrill={drillTo}
              />
            ))}

          {/* Vertical 3D Data Conduit Beams dropping from L0 Call Process nodes to L+1 */}
          {pillars.map((b) => (
            <div
              key={b.id}
              className="bw3d-beam"
              style={{
                left: 0,
                top: 0,
                height: b.height,
                '--beam-color': b.color,
                transform: `translate3d(${b.x}px, ${b.y}px, ${b.zTop}px) rotateX(-90deg)`
              } as React.CSSProperties}
            >
              <div className="bw3d-beam-line" />
              <div className="bw3d-beam-pulse" />
            </div>
          ))}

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
              onSelectNode={(pid, nid) => select({ kind: 'node', processId: pid, nodeId: nid })}
              onDrill={drillTo}
            />
          )}

          {/* L-1 Callers floating above */}
          {spread > 10 &&
            callerRow.map(({ plane, x }) => (
              <PlaneDeck
                key={`up-${plane.proc.id}`}
                plane={plane}
                level={-1}
                offsetX={x}
                offsetY={-20}
                z={spread}
                scale={0.54}
                selectedNodeId={null}
                onSelectNode={() => {}}
                onDrill={drillTo}
              />
            ))}
        </div>
      </div>

      {/* Bottom Camera Controls Dock */}
      <div className="bw3d-hud bw3d-dock">
        <div className="bw-seg">
          <button className={preset === 'exploded' ? 'is-active' : ''} onClick={() => applyPreset('exploded')}>
            <Layers size={12} /> Exploded
          </button>
          <button className={preset === 'cinematic' ? 'is-active' : ''} onClick={() => applyPreset('cinematic')}>
            <Compass size={12} /> Tilt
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

        <button className="bw-chip-btn" onClick={() => applyPreset(preset)} title="Reset camera">
          <RotateCcw size={12} /> Reset
        </button>

        <span className="bw3d-hint">Drag to orbit · Shift+Drag to pan · Scroll to zoom · Click any layer to fly</span>
      </div>
    </div>
  )
}
