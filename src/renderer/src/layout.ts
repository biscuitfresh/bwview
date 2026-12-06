import ELK, { type ElkNode, type ElkExtendedEdge } from 'elkjs/lib/elk.bundled.js'
import type { Edge, Node } from '@xyflow/react'
import type { ProcessDef, ProcessEdge, ProcessNode, Workspace } from '@shared/model'
import type { WorkspaceIndex } from './indexer'
import { neighbourhood } from './indexer'
import type { GraphSettings } from './store'

const elk = new ELK()

export const ACTIVITY_W = 216
export const ACTIVITY_H = 74
export const CALL_ACTIVITY_W = 236
export const CALL_ACTIVITY_H = 88
export const MARKER_W = 148
export const MARKER_H = 50

export function nodeSize(n: ProcessNode): { width: number; height: number } {
  if (n.category === 'start' || n.category === 'end') return { width: MARKER_W, height: MARKER_H }
  if (n.category === 'callprocess') return { width: CALL_ACTIVITY_W, height: CALL_ACTIVITY_H }
  return { width: ACTIVITY_W, height: ACTIVITY_H }
}

export interface ProcessLayoutResult {
  nodes: Node[]
  edges: Edge[]
}

/**
 * Lay out a single BW6 process with nested groups (scopes, loops, onMessage, fault handlers)
 * using ELK's hierarchical layered algorithm.
 */
export async function layoutProcess(
  proc: ProcessDef,
  direction: 'RIGHT' | 'DOWN'
): Promise<ProcessLayoutResult> {
  const byId = new Map(proc.nodes.map((n) => [n.id, n]))
  const childrenByParent = new Map<string, ProcessNode[]>()
  for (const n of proc.nodes) {
    const key = n.parentId ?? '__root__'
    if (!childrenByParent.has(key)) childrenByParent.set(key, [])
    childrenByParent.get(key)!.push(n)
  }

  const buildElkNode = (n: ProcessNode): ElkNode => {
    if (n.type === 'group') {
      const kids = childrenByParent.get(n.id) ?? []
      // Keep fault handlers visually tucked below main activities when possible
      return {
        id: n.id,
        layoutOptions: {
          'elk.algorithm': 'layered',
          'elk.direction': direction,
          'elk.padding': '[top=46,left=24,bottom=24,right=24]',
          'elk.spacing.nodeNode': direction === 'RIGHT' ? '34' : '42',
          'elk.layered.spacing.nodeNodeBetweenLayers': direction === 'RIGHT' ? '64' : '52',
          'elk.layered.nodePlacement.strategy': 'NETWORK_SIMPLEX'
        },
        children: kids.map(buildElkNode)
      }
    }
    const sz = nodeSize(n)
    return { id: n.id, width: sz.width, height: sz.height }
  }

  const rootKids = childrenByParent.get('__root__') ?? []
  const elkEdges: ElkExtendedEdge[] = proc.edges.map((e) => ({
    id: e.id,
    sources: [e.source],
    targets: [e.target]
  }))

  const graph: ElkNode = {
    id: 'root',
    layoutOptions: {
      'elk.algorithm': 'layered',
      'elk.direction': direction,
      'elk.hierarchyHandling': 'INCLUDE_CHILDREN',
      'elk.spacing.nodeNode': direction === 'RIGHT' ? '36' : '44',
      'elk.layered.spacing.nodeNodeBetweenLayers': direction === 'RIGHT' ? '72' : '56',
      'elk.spacing.componentComponent': '48',
      'elk.layered.crossingMinimization.strategy': 'LAYER_SWEEP',
      'elk.layered.nodePlacement.strategy': 'NETWORK_SIMPLEX',
      'elk.padding': '[top=24,left=24,bottom=24,right=24]'
    },
    children: rootKids.map(buildElkNode),
    edges: elkEdges
  }

  const laid = await elk.layout(graph)

  // Flatten ELK tree back to React Flow nodes, ensuring parent groups always appear before children
  const rfNodes: Node[] = []
  const visit = (en: ElkNode, parentId?: string, depth = 0) => {
    const pn = byId.get(en.id)
    if (pn) {
      if (pn.type === 'group') {
        rfNodes.push({
          id: pn.id,
          type: 'groupNode',
          parentId,
          extent: parentId ? 'parent' : undefined,
          position: { x: en.x ?? 0, y: en.y ?? 0 },
          style: { width: Math.max(en.width ?? 220, 180), height: Math.max(en.height ?? 120, 100) },
          zIndex: depth,
          data: { node: pn, direction }
        })
      } else {
        rfNodes.push({
          id: pn.id,
          type: 'activityNode',
          parentId,
          extent: parentId ? 'parent' : undefined,
          position: { x: en.x ?? 0, y: en.y ?? 0 },
          zIndex: depth + 10,
          data: { node: pn, direction }
        })
      }
    }
    for (const c of en.children ?? []) visit(c, pn ? pn.id : undefined, depth + 1)
  }
  visit(laid)

  const rfEdges: Edge[] = proc.edges.map((e: ProcessEdge) => ({
    id: e.id,
    source: e.source,
    target: e.target,
    type: 'transitionEdge',
    zIndex: 5,
    data: { edge: e }
  }))

  return { nodes: rfNodes, edges: rfEdges }
}

const PROC_CARD_W = 248
const PROC_CARD_H = 88
const RES_CARD_W = 210
const RES_CARD_H = 62

/**
 * Lay out the workspace-wide (or focused neighbourhood) process dependency graph.
 */
export async function layoutCallGraph(
  ws: Workspace,
  idx: WorkspaceIndex,
  settings: GraphSettings,
  focus?: string,
  moduleFilter?: string | null
): Promise<ProcessLayoutResult> {
  let visibleProcs = new Set<string>(ws.processes.map((p) => p.id))
  const unresolvedTargets = new Set<string>()

  if (focus && idx.procs.has(focus)) {
    visibleProcs = neighbourhood(idx, focus, settings.depth, settings.depth)
  }
  if (moduleFilter) {
    visibleProcs = new Set([...visibleProcs].filter((id) => idx.procs.get(id)?.moduleId === moduleFilter))
  }

  // Include unresolved call targets referenced by visible processes
  const visibleCalls = ws.calls.filter((c) => {
    if (!visibleProcs.has(c.source)) return false
    if (c.resolved) return visibleProcs.has(c.target)
    unresolvedTargets.add(c.target)
    return true
  })

  // Optional shared resources used by visible processes
  const visibleResources = new Set<string>()
  const resEdges: { id: string; source: string; target: string }[] = []
  if (settings.showResources) {
    for (const id of visibleProcs) {
      const p = idx.procs.get(id)
      if (!p) continue
      for (const rId of p.resourceRefs) {
        if (!idx.res.has(rId)) continue
        visibleResources.add(rId)
        resEdges.push({ id: `res:${id}->${rId}`, source: `p:${id}`, target: `r:${rId}` })
      }
    }
  }

  const elkEdges: ElkExtendedEdge[] = [
    ...visibleCalls.map((c) => ({
      id: `call:${c.source}->${c.target}:${c.spawn}`,
      sources: [`p:${c.source}`],
      targets: [`p:${c.target}`]
    })),
    ...resEdges.map((e) => ({ id: e.id, sources: [e.source], targets: [e.target] }))
  ]

  const children: ElkNode[] = []
  const modGroups = new Map<string, ElkNode>()

  if (settings.groupByModule && !moduleFilter) {
    for (const m of ws.modules) {
      const mProcs = [...visibleProcs].filter((id) => idx.procs.get(id)?.moduleId === m.id)
      const mRes = [...visibleResources].filter((id) => idx.res.get(id)?.moduleId === m.id)
      if (!mProcs.length && !mRes.length) continue
      const group: ElkNode = {
        id: `m:${m.id}`,
        layoutOptions: {
          'elk.algorithm': 'layered',
          'elk.direction': 'RIGHT',
          'elk.padding': '[top=48,left=24,bottom=24,right=24]',
          'elk.spacing.nodeNode': '28',
          'elk.layered.spacing.nodeNodeBetweenLayers': '68'
        },
        children: [
          ...mProcs.map((id) => ({ id: `p:${id}`, width: PROC_CARD_W, height: PROC_CARD_H })),
          ...mRes.map((id) => ({ id: `r:${id}`, width: RES_CARD_W, height: RES_CARD_H }))
        ]
      }
      modGroups.set(m.id, group)
      children.push(group)
    }
  } else {
    for (const id of visibleProcs) children.push({ id: `p:${id}`, width: PROC_CARD_W, height: PROC_CARD_H })
    for (const id of visibleResources) children.push({ id: `r:${id}`, width: RES_CARD_W, height: RES_CARD_H })
  }

  for (const u of unresolvedTargets) {
    children.push({ id: `p:${u}`, width: PROC_CARD_W, height: PROC_CARD_H })
  }

  const graph: ElkNode = {
    id: 'callgraph',
    layoutOptions: {
      'elk.algorithm': 'layered',
      'elk.direction': 'RIGHT',
      'elk.hierarchyHandling': 'INCLUDE_CHILDREN',
      'elk.spacing.nodeNode': '32',
      'elk.layered.spacing.nodeNodeBetweenLayers': '84',
      'elk.spacing.componentComponent': '44',
      'elk.layered.crossingMinimization.strategy': 'LAYER_SWEEP',
      'elk.padding': '[top=28,left=28,bottom=28,right=28]'
    },
    children,
    edges: elkEdges
  }

  const laid = await elk.layout(graph)

  const rfNodes: Node[] = []
  const visit = (en: ElkNode, parentId?: string) => {
    if (en.id.startsWith('m:')) {
      const modId = en.id.slice(2)
      const mod = idx.mods.get(modId)
      if (mod) {
        rfNodes.push({
          id: en.id,
          type: 'moduleGroupNode',
          position: { x: en.x ?? 0, y: en.y ?? 0 },
          style: { width: Math.max(en.width ?? 300, 260), height: Math.max(en.height ?? 160, 120) },
          zIndex: 0,
          data: { module: mod, color: idx.moduleColor.get(mod.id) ?? '#60a5fa' }
        })
      }
    } else if (en.id.startsWith('p:')) {
      const procId = en.id.slice(2)
      const proc = idx.procs.get(procId)
      rfNodes.push({
        id: en.id,
        type: 'processGraphNode',
        parentId,
        extent: parentId ? 'parent' : undefined,
        position: { x: en.x ?? 0, y: en.y ?? 0 },
        zIndex: 10,
        data: {
          procId,
          proc,
          isFocus: procId === focus,
          isUnused: idx.unused.has(procId),
          callersCount: idx.callers.get(procId)?.length ?? 0,
          calleesCount: idx.callees.get(procId)?.length ?? 0,
          moduleColor: proc ? idx.moduleColor.get(proc.moduleId) ?? '#60a5fa' : '#f87171',
          showEntryPoints: settings.showEntryPoints
        }
      })
    } else if (en.id.startsWith('r:')) {
      const resId = en.id.slice(2)
      const res = idx.res.get(resId)
      if (res) {
        rfNodes.push({
          id: en.id,
          type: 'resourceGraphNode',
          parentId,
          extent: parentId ? 'parent' : undefined,
          position: { x: en.x ?? 0, y: en.y ?? 0 },
          zIndex: 10,
          data: { resource: res, usersCount: idx.resourceUsers.get(resId)?.length ?? 0 }
        })
      }
    }
    for (const c of en.children ?? []) visit(c, en.id.startsWith('m:') ? en.id : undefined)
  }
  visit(laid)

  const rfEdges: Edge[] = [
    ...visibleCalls.map((c) => ({
      id: `call:${c.source}->${c.target}:${c.spawn}`,
      source: `p:${c.source}`,
      target: `p:${c.target}`,
      type: 'callGraphEdge',
      zIndex: 5,
      data: { call: c }
    })),
    ...resEdges.map((e) => ({
      id: e.id,
      source: e.source,
      target: e.target,
      type: 'resourceEdge',
      zIndex: 4,
      data: {}
    }))
  ]

  return { nodes: rfNodes, edges: rfEdges }
}
