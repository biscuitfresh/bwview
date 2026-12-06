import { useEffect, useState, useCallback } from 'react'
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
import { Crosshair, Database, Layers, X, Zap } from 'lucide-react'
import { layoutCallGraph } from '../layout'
import { useStore } from '../store'
import { CallGraphEdge, ModuleGroupNode, ProcessGraphNode, ResourceEdge, ResourceGraphNode } from './GraphNodes'

const nodeTypes = {
  moduleGroupNode: ModuleGroupNode,
  processGraphNode: ProcessGraphNode,
  resourceGraphNode: ResourceGraphNode
}
const edgeTypes = {
  callGraphEdge: CallGraphEdge,
  resourceEdge: ResourceEdge
}

function GraphCanvas({ focus }: { focus?: string }) {
  const ws = useStore((s) => s.workspace)!
  const idx = useStore((s) => s.index)!
  const graph = useStore((s) => s.graph)
  const setGraph = useStore((s) => s.setGraph)
  const select = useStore((s) => s.select)
  const navigate = useStore((s) => s.navigate)
  const theme = useStore((s) => s.theme)

  const [nodes, setNodes] = useState<Node[]>([])
  const [edges, setEdges] = useState<Edge[]>([])
  const [layoutTick, setLayoutTick] = useState(0)
  const [moduleFilter, setModuleFilter] = useState<string | null>(null)
  const rf = useReactFlow()
  const nodesInitialized = useNodesInitialized()

  useEffect(() => {
    let cancelled = false
    layoutCallGraph(ws, idx, graph, focus, moduleFilter).then((res) => {
      if (cancelled) return
      setNodes(res.nodes)
      setEdges(
        res.edges.map((e) =>
          e.type === 'callGraphEdge'
            ? { ...e, markerEnd: { type: MarkerType.ArrowClosed, width: 15, height: 15, color: '#14b8a6' } }
            : e
        )
      )
      setLayoutTick((t) => t + 1)
    })
    return () => {
      cancelled = true
    }
  }, [ws, idx, graph, focus, moduleFilter])

  useEffect(() => {
    if (!nodesInitialized || nodes.length === 0) return
    const timer = setTimeout(() => {
      rf.fitView({ padding: 0.16, duration: 220, maxZoom: 1.1 })
    }, 60)
    return () => clearTimeout(timer)
  }, [nodesInitialized, layoutTick, nodes.length, rf])

  const onNodeClick = useCallback(
    (_: React.MouseEvent, node: Node) => {
      if (node.id.startsWith('p:')) {
        const procId = node.id.slice(2)
        if (idx.procs.has(procId)) select({ kind: 'process', id: procId })
      } else if (node.id.startsWith('r:')) {
        select({ kind: 'resource', id: node.id.slice(2) })
      } else if (node.id.startsWith('m:')) {
        select({ kind: 'module', id: node.id.slice(2) })
      }
    },
    [idx, select]
  )

  return (
    <div className="bw-canvas-wrap">
      <ReactFlow
        key={`${focus ?? 'all'}:${moduleFilter ?? 'all'}:${layoutTick}`}
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodeClick={onNodeClick}
        nodesDraggable={false}
        nodesConnectable={false}
        fitView
        fitViewOptions={{ padding: 0.14, maxZoom: 1.05 }}
        minZoom={0.1}
        maxZoom={2}
        proOptions={{ hideAttribution: true }}
      >
        <Background color={theme === 'dark' ? '#232730' : '#d4d8e0'} gap={20} size={1} />
        <Controls showInteractive={false} />
        <MiniMap
          pannable
          zoomable
          nodeColor={(n) => {
            if (n.type === 'moduleGroupNode') return theme === 'dark' ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.06)'
            if (n.type === 'resourceGraphNode') return '#f97316'
            return '#14b8a6'
          }}
          maskColor={theme === 'dark' ? 'rgba(10, 11, 13, 0.72)' : 'rgba(244, 245, 247, 0.72)'}
        />

        <Panel position="top-left" className="bw-panel-row">
          <div className="bw-proc-banner">
            <span className="bw-proc-banner-name">Process Dependency Map</span>
            <span className="bw-proc-banner-pkg">
              {ws.processes.length} processes · {ws.calls.length} links
            </span>
          </div>
          {focus && (
            <div className="bw-focus-pill">
              <span>Focus: {focus.split('.').pop()}</span>
              <button onClick={() => navigate({ view: 'graph' })} title="Clear focus and show all processes">
                <X size={12} />
              </button>
            </div>
          )}
          {ws.modules.length > 1 && (
            <select
              className="bw-select"
              value={moduleFilter ?? ''}
              onChange={(e) => setModuleFilter(e.target.value || null)}
            >
              <option value="">All modules ({ws.modules.length})</option>
              {ws.modules.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} ({m.processIds.length})
                </option>
              ))}
            </select>
          )}
        </Panel>

        <Panel position="bottom-center" className="bw-panel-row bw-dock">
          {focus && (
            <label className="bw-depth-ctrl">
              <span>Depth</span>
              <select
                className="bw-select"
                value={graph.depth}
                onChange={(e) => setGraph({ depth: Number(e.target.value) })}
              >
                <option value={1}>1 hop</option>
                <option value={2}>2 hops</option>
                <option value={3}>3 hops</option>
                <option value={99}>All</option>
              </select>
            </label>
          )}
          <button
            className={`bw-chip-btn ${graph.groupByModule ? 'is-active' : ''}`}
            onClick={() => setGraph({ groupByModule: !graph.groupByModule })}
          >
            <Layers size={13} /> Modules
          </button>
          <button
            className={`bw-chip-btn ${graph.showResources ? 'is-active' : ''}`}
            onClick={() => setGraph({ showResources: !graph.showResources })}
          >
            <Database size={13} /> Shared Resources
          </button>
          <button
            className={`bw-chip-btn ${graph.showEntryPoints ? 'is-active' : ''}`}
            onClick={() => setGraph({ showEntryPoints: !graph.showEntryPoints })}
          >
            <Zap size={13} /> Starters
          </button>
          <button
            className="bw-chip-btn"
            onClick={() => rf.fitView({ padding: 0.14, duration: 240, maxZoom: 1.1 })}
          >
            <Crosshair size={13} /> Fit
          </button>
        </Panel>
      </ReactFlow>
    </div>
  )
}

export function GraphView({ focus }: { focus?: string }) {
  return (
    <ReactFlowProvider>
      <GraphCanvas focus={focus} />
    </ReactFlowProvider>
  )
}
