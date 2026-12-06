import { useEffect, useMemo, useState, useCallback } from 'react'
import {
  ReactFlow,
  ReactFlowProvider,
  Background,
  Controls,
  MiniMap,
  Panel,
  MarkerType,
  useReactFlow,
  useNodesInitialized,
  type Edge,
  type Node
} from '@xyflow/react'
import {
  ArrowDown,
  ArrowRight,
  Box,
  GitBranch,
  Network,
  Sparkles,
  ArrowUpLeft,
  ArrowUpRight,
  Crosshair
} from 'lucide-react'
import type { ProcessDef } from '@shared/model'
import { layoutProcess } from '../layout'
import { useStore } from '../store'
import { ActivityNode } from './ActivityNode'
import { GroupNode } from './GroupNode'
import { TransitionEdge } from './TransitionEdge'
import { CATEGORY_STYLE } from '../theme'

const nodeTypes = { activityNode: ActivityNode, groupNode: GroupNode }
const edgeTypes = { transitionEdge: TransitionEdge }

function computeTrace(proc: ProcessDef, focusId: string | null) {
  if (!focusId) return null
  const nodes = new Set<string>([focusId])
  const edges = new Set<string>()
  const walk = (id: string, dir: 'up' | 'down') => {
    for (const e of proc.edges) {
      if (dir === 'down' && e.source === id) {
        edges.add(e.id)
        if (!nodes.has(e.target)) {
          nodes.add(e.target)
          walk(e.target, 'down')
        }
      } else if (dir === 'up' && e.target === id) {
        edges.add(e.id)
        if (!nodes.has(e.source)) {
          nodes.add(e.source)
          walk(e.source, 'up')
        }
      }
    }
  }
  walk(focusId, 'down')
  walk(focusId, 'up')
  return { nodes, edges }
}

function ProcessCanvas({ proc, focusNode }: { proc: ProcessDef; focusNode?: string }) {
  const direction = useStore((s) => s.direction)
  const setDirection = useStore((s) => s.setDirection)
  const traceMode = useStore((s) => s.traceMode)
  const setTraceMode = useStore((s) => s.setTraceMode)
  const selection = useStore((s) => s.selection)
  const select = useStore((s) => s.select)
  const navigate = useStore((s) => s.navigate)
  const idx = useStore((s) => s.index)
  const theme = useStore((s) => s.theme)

  const [rawNodes, setRawNodes] = useState<Node[]>([])
  const [rawEdges, setRawEdges] = useState<Edge[]>([])
  const [layoutTick, setLayoutTick] = useState(0)
  const [callersOpen, setCallersOpen] = useState(false)
  const rf = useReactFlow()
  const nodesInitialized = useNodesInitialized()

  useEffect(() => {
    let cancelled = false
    layoutProcess(proc, direction).then((res) => {
      if (cancelled) return
      setRawNodes(res.nodes)
      setRawEdges(
        res.edges.map((e) => ({
          ...e,
          markerEnd: { type: MarkerType.ArrowClosed, width: 16, height: 16, color: '#64748b' }
        }))
      )
      setLayoutTick((t) => t + 1)
    })
    return () => {
      cancelled = true
    }
  }, [proc, direction])

  useEffect(() => {
    if (!nodesInitialized || rawNodes.length === 0) return
    const timer = setTimeout(() => {
      if (focusNode) {
        const target = rawNodes.find((n) => n.id === focusNode)
        if (target) {
          rf.fitView({ nodes: [target], padding: 0.9, duration: 220, maxZoom: 1.2 })
          return
        }
      }
      rf.fitView({ padding: 0.16, duration: 220, maxZoom: 1.15 })
    }, 60)
    return () => clearTimeout(timer)
  }, [nodesInitialized, layoutTick, focusNode, rawNodes, rf])

  const selectedNodeId =
    selection?.kind === 'node' && selection.processId === proc.id ? selection.nodeId : null

  const trace = useMemo(
    () => (traceMode ? computeTrace(proc, selectedNodeId) : null),
    [proc, traceMode, selectedNodeId]
  )

  const nodes = useMemo(
    () =>
      rawNodes.map((n) => {
        const isSel = n.id === selectedNodeId
        if (!trace || n.type === 'groupNode') return { ...n, selected: isSel }
        const inTrace = trace.nodes.has(n.id)
        return {
          ...n,
          selected: isSel,
          data: { ...n.data, dimmed: !inTrace, highlighted: inTrace && !isSel }
        }
      }),
    [rawNodes, selectedNodeId, trace]
  )

  const edges = useMemo(
    () =>
      rawEdges.map((e) => {
        const isSel = selection?.kind === 'edge' && selection.edgeId === e.id
        if (!trace) return { ...e, selected: isSel }
        const inTrace = trace.edges.has(e.id)
        return {
          ...e,
          selected: isSel,
          animated: inTrace,
          data: { ...e.data, dimmed: !inTrace, highlighted: inTrace }
        }
      }),
    [rawEdges, selection, trace]
  )

  const callers = idx?.callers.get(proc.id) ?? []
  const callees = idx?.callees.get(proc.id) ?? []

  const onNodeClick = useCallback(
    (_: React.MouseEvent, node: Node) => {
      select({ kind: 'node', processId: proc.id, nodeId: node.id })
    },
    [proc.id, select]
  )

  const onEdgeClick = useCallback(
    (_: React.MouseEvent, edge: Edge) => {
      select({ kind: 'edge', processId: proc.id, edgeId: edge.id })
    },
    [proc.id, select]
  )

  const onPaneClick = useCallback(() => {
    select({ kind: 'process', id: proc.id })
    setCallersOpen(false)
  }, [proc.id, select])

  return (
    <div className="bw-canvas-wrap">
      <ReactFlow
        key={`${proc.id}:${direction}:${layoutTick}`}
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodeClick={onNodeClick}
        onEdgeClick={onEdgeClick}
        onPaneClick={onPaneClick}
        nodesDraggable={false}
        nodesConnectable={false}
        fitView
        fitViewOptions={{ padding: 0.14, maxZoom: 1.05 }}
        minZoom={0.15}
        maxZoom={2.2}
        proOptions={{ hideAttribution: true }}
      >
        <Background color={theme === 'dark' ? '#232730' : '#d4d8e0'} gap={20} size={1} />
        <Controls showInteractive={false} />
        <MiniMap
          pannable
          zoomable
          nodeColor={(n) => {
            if (n.type === 'groupNode') return theme === 'dark' ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.08)'
            const cat = (n.data as { node?: { category?: keyof typeof CATEGORY_STYLE } })?.node?.category ?? 'other'
            return CATEGORY_STYLE[cat]?.color ?? '#71717a'
          }}
          maskColor={theme === 'dark' ? 'rgba(10, 11, 13, 0.72)' : 'rgba(244, 245, 247, 0.72)'}
        />

        <Panel position="top-left" className="bw-panel-row">
          <div className="bw-proc-banner">
            <span className="bw-proc-banner-name">{proc.name}</span>
            <span className="bw-proc-banner-pkg">{proc.pkg || proc.moduleId}</span>
            {proc.starter.kind !== 'none' && (
              <span className={`bw-pill ${proc.starter.kind === 'callable' ? 'bw-pill-purple' : 'bw-pill-amber'}`}>
                {proc.starter.label}
                {proc.starter.detail ? ` · ${proc.starter.detail}` : ''}
              </span>
            )}
          </div>

          {callers.length > 0 && (
            <div className="bw-popover-wrap">
              <button className="bw-chip-btn" onClick={() => setCallersOpen((v) => !v)}>
                <ArrowUpLeft size={13} />
                Called by {callers.length}
              </button>
              {callersOpen && (
                <div className="bw-popover">
                  <div className="bw-popover-title">Callers of {proc.name}</div>
                  {callers.map((c) => (
                    <button
                      key={c.process}
                      className="bw-popover-item"
                      onClick={() => {
                        setCallersOpen(false)
                        navigate({ view: 'process', id: c.process, focusNode: c.nodes[0]?.id })
                      }}
                    >
                      <span className="bw-popover-main">{c.process.split('.').pop()}</span>
                      <span className="bw-popover-sub">
                        via {c.nodes.map((n) => n.name).join(', ')}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {callees.length > 0 && (
            <button
              className="bw-chip-btn"
              onClick={() => navigate({ view: 'graph', focus: proc.id })}
              title="View this process and its connected processes in the Dependency Map"
            >
              <Network size={13} />
              Calls {callees.length} · Map
              <ArrowUpRight size={12} />
            </button>
          )}
        </Panel>

        <Panel position="bottom-center" className="bw-panel-row bw-dock">
          <div className="bw-seg">
            <button
              className={direction === 'RIGHT' ? 'is-active' : ''}
              onClick={() => setDirection('RIGHT')}
              title="Left-to-Right layout"
            >
              <ArrowRight size={13} /> LR
            </button>
            <button
              className={direction === 'DOWN' ? 'is-active' : ''}
              onClick={() => setDirection('DOWN')}
              title="Top-to-Bottom layout"
            >
              <ArrowDown size={13} /> TB
            </button>
          </div>
          <button
            className={`bw-chip-btn ${traceMode ? 'is-active' : ''}`}
            onClick={() => setTraceMode(!traceMode)}
            title="Highlight upstream & downstream execution flow when an activity is selected"
          >
            <Sparkles size={13} /> Flow Trace
          </button>
          <button
            className="bw-chip-btn"
            onClick={() => rf.fitView({ padding: 0.14, duration: 240, maxZoom: 1.15 })}
            title="Fit diagram to screen"
          >
            <Crosshair size={13} /> Fit
          </button>
          <button
            className="bw-chip-btn"
            onClick={() => navigate({ view: 'stack3d', id: proc.id })}
            title="Explode into 3D Layer Stack"
          >
            <Box size={13} /> 3D Stack
          </button>
          <button
            className="bw-chip-btn"
            onClick={() => navigate({ view: 'graph', focus: proc.id })}
            title="Focus in Dependency Map"
          >
            <GitBranch size={13} /> Dependency Map
          </button>
        </Panel>
      </ReactFlow>
    </div>
  )
}

export function ProcessView({ proc, focusNode }: { proc: ProcessDef; focusNode?: string }) {
  return (
    <ReactFlowProvider>
      <ProcessCanvas proc={proc} focusNode={focusNode} />
    </ReactFlowProvider>
  )
}
