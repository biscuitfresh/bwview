import type { BwModule, CallEdge, ProcessDef, ProcessNode, SharedResource, Workspace } from '@shared/model'

export interface CallerRef {
  process: string
  nodes: { id: string; name: string }[]
  spawn: boolean
}

export interface WorkspaceIndex {
  procs: Map<string, ProcessDef>
  mods: Map<string, BwModule>
  res: Map<string, SharedResource>
  callers: Map<string, CallerRef[]> // target -> who calls it
  callees: Map<string, CallEdge[]> // source -> what it calls
  resourceUsers: Map<string, string[]> // resource id -> process ids
  unused: Set<string> // processes not called and not entry points
  entryPoints: ProcessDef[]
  totalActivities: number
  moduleColor: Map<string, string>
}

const MODULE_PALETTE = ['#60a5fa', '#a78bfa', '#34d399', '#f472b6', '#fbbf24', '#22d3ee', '#fb7185', '#a3e635', '#c084fc', '#f97316']

export function buildIndex(ws: Workspace): WorkspaceIndex {
  const procs = new Map(ws.processes.map((p) => [p.id, p]))
  const mods = new Map(ws.modules.map((m) => [m.id, m]))
  const res = new Map(ws.resources.map((r) => [r.id, r]))
  const callers = new Map<string, CallerRef[]>()
  const callees = new Map<string, CallEdge[]>()
  for (const c of ws.calls) {
    if (!callees.has(c.source)) callees.set(c.source, [])
    callees.get(c.source)!.push(c)
  }
  for (const p of ws.processes) {
    const byTarget = new Map<string, CallerRef>()
    for (const c of p.calls) {
      let ref = byTarget.get(c.target)
      if (!ref) {
        ref = { process: p.id, nodes: [], spawn: c.spawn }
        byTarget.set(c.target, ref)
      }
      ref.nodes.push({ id: c.fromNode, name: c.fromName })
    }
    for (const [t, ref] of byTarget) {
      if (!callers.has(t)) callers.set(t, [])
      callers.get(t)!.push(ref)
    }
  }
  const resourceUsers = new Map<string, string[]>()
  for (const p of ws.processes)
    for (const r of p.resourceRefs) {
      if (!resourceUsers.has(r)) resourceUsers.set(r, [])
      resourceUsers.get(r)!.push(p.id)
    }
  const componentProcs = new Set(ws.modules.flatMap((m) => m.components.map((c) => c.processName)))
  const entryPoints = ws.processes.filter((p) => p.starter.kind === 'service' || p.starter.kind === 'event')
  const unused = new Set<string>()
  for (const p of ws.processes) {
    if (callers.has(p.id)) continue
    if (p.starter.kind === 'service' || p.starter.kind === 'event') continue
    if (componentProcs.has(p.id) && !p.callable) continue
    unused.add(p.id)
  }
  const moduleColor = new Map<string, string>()
  ws.modules.forEach((m, i) => moduleColor.set(m.id, MODULE_PALETTE[i % MODULE_PALETTE.length]))
  return {
    procs,
    mods,
    res,
    callers,
    callees,
    resourceUsers,
    unused,
    entryPoints,
    totalActivities: ws.processes.reduce((a, p) => a + p.activityCount, 0),
    moduleColor
  }
}

/** Callers recursively (upstream) and callees recursively (downstream). */
export function neighbourhood(idx: WorkspaceIndex, focus: string, up = 99, down = 99): Set<string> {
  const out = new Set<string>([focus])
  const walk = (id: string, depth: number, dir: 'up' | 'down') => {
    if (depth <= 0) return
    const next = dir === 'down' ? (idx.callees.get(id) ?? []).map((c) => c.target) : (idx.callers.get(id) ?? []).map((c) => c.process)
    for (const n of next) {
      if (out.has(n)) continue
      out.add(n)
      walk(n, depth - 1, dir)
    }
  }
  walk(focus, down, 'down')
  walk(focus, up, 'up')
  return out
}

export function findCycles(idx: WorkspaceIndex): string[][] {
  const cycles: string[][] = []
  const state = new Map<string, number>()
  const stack: string[] = []
  const dfs = (id: string) => {
    state.set(id, 1)
    stack.push(id)
    for (const c of idx.callees.get(id) ?? []) {
      const s = state.get(c.target)
      if (s === 1) {
        const i = stack.indexOf(c.target)
        if (i >= 0 && cycles.length < 20) cycles.push([...stack.slice(i), c.target])
      } else if (!s && idx.procs.has(c.target)) dfs(c.target)
    }
    stack.pop()
    state.set(id, 2)
  }
  for (const id of idx.procs.keys()) if (!state.get(id)) dfs(id)
  return cycles
}

export function nodeById(p: ProcessDef, id: string): ProcessNode | undefined {
  return p.nodes.find((n) => n.id === id)
}

export function shortType(qname?: string): string {
  if (!qname) return '—'
  const m = qname.match(/^\{(.*)\}(.*)$/)
  return m ? m[2] : qname
}
