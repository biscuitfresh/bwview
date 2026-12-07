import { describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { DOMParser } from '@xmldom/xmldom'
import { IGNORE_DIRS, isRelevantFile, parseWorkspaceFiles } from '../src/parser/workspace'
import { setNodeDomParser } from '../src/parser/xml'

setNodeDomParser(DOMParser as unknown as new (opts?: unknown) => globalThis.DOMParser)

function loadDirFromDisk(root: string) {
  const files = new Map<string, string>()
  if (!fs.existsSync(root)) return parseWorkspaceFiles(path.basename(root), files)
  const walk = (dir: string, depth: number) => {
    if (depth > 14) return
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, e.name)
      if (e.isDirectory()) {
        if (IGNORE_DIRS.has(e.name) || e.name.startsWith('.')) continue
        walk(full, depth + 1)
      } else {
        const rel = path.relative(root, full).split(path.sep).join('/')
        if (isRelevantFile(rel)) files.set(rel, fs.readFileSync(full, 'utf8'))
      }
    }
  }
  walk(root, 0)
  return parseWorkspaceFiles(path.basename(root), files)
}

const REAL = '/tmp/bwref/bw-samples/TN2018/Apps'
const SAMPLES = path.join(__dirname, '..', 'samples', 'workspace')

describe.skipIf(!fs.existsSync(REAL))('real TIBCO samples', () => {
  const ws = loadDirFromDisk(REAL)

  it('finds modules and dedupes .application copies', () => {
    const ids = ws.modules.map((m) => m.id).sort()
    expect(ids).toContain('CreditCheckService')
    expect(ids).toContain('LoggingService')
    expect(ids.filter((i) => i === 'CreditCheckService').length).toBe(1)
    expect(ws.modules.find((m) => m.id === 'LoggingService')!.kind).toBe('shared')
  })

  it('parses call process links', () => {
    const p = ws.processes.find((p) => p.id === 'creditapp.module.MainProcess')!
    expect(p.calls.map((c) => c.target).sort()).toEqual(['creditapp.module.EquifaxScore', 'creditapp.module.ExperianScore'])
    expect(p.starter.kind).toBe('service')
    expect(p.starter.detail).toBe('/creditdetails')
    expect(ws.calls.every((c) => c.resolved)).toBe(true)
  })

  it('parses transitions with conditions', () => {
    const p = ws.processes.find((p) => p.id === 'creditcheckservice.LookupDatabase')!
    const kinds = p.edges.map((e) => e.kind).sort()
    expect(kinds).toContain('condition')
    expect(kinds).toContain('otherwise')
    const q = p.nodes.find((n) => n.name === 'QueryRecords')!
    expect(q.category).toBe('jdbc')
    expect(q.config?.sqlStatement).toMatch(/select/i)
    expect(q.resourceRefs).toEqual(['creditcheckservice.JDBCConnectionResource'])
    expect(p.callable).toBe(true)
  })

  it('parses fault handlers and onMessage groups', () => {
    const p = ws.processes.find((p) => p.id === 'creditcheckservice.Process')!
    expect(p.nodes.some((n) => n.groupKind === 'catchAll')).toBe(true)
    expect(p.nodes.some((n) => n.groupKind === 'onMessage')).toBe(true)
    const call = p.nodes.find((n) => n.category === 'callprocess')!
    expect(call.subProcess).toBe('creditcheckservice.LookupDatabase')
    expect(call.bindings?.[0].mappings.length).toBeGreaterThan(0)
  })

  it('parses HTTP receiver starters', () => {
    const p = ws.processes.find((p) => p.id === 'experianservice.module.Process')!
    expect(p.starter.kind).toBe('event')
    expect(p.starter.label).toBe('HTTP Receiver')
    expect(p.resourceRefs.length).toBeGreaterThan(0)
  })

  it('every edge references existing nodes', () => {
    for (const p of ws.processes) {
      const ids = new Set(p.nodes.map((n) => n.id))
      for (const e of p.edges) {
        expect(ids.has(e.source), `${p.id} ${e.id}`).toBe(true)
        expect(ids.has(e.target), `${p.id} ${e.id}`).toBe(true)
      }
      for (const n of p.nodes) if (n.parentId) expect(ids.has(n.parentId)).toBe(true)
    }
  })
})

describe.skipIf(!fs.existsSync(SAMPLES))('generated sample workspace', () => {
  const ws = loadDirFromDisk(SAMPLES)

  it('loads all modules without errors', () => {
    expect(ws.issues.filter((i) => i.severity === 'error')).toEqual([])
    expect(ws.modules.length).toBeGreaterThanOrEqual(2)
    expect(ws.processes.length).toBeGreaterThanOrEqual(8)
  })

  it('resolves cross-module calls into the shared module', () => {
    const unresolved = ws.calls.filter((c) => !c.resolved)
    expect(unresolved.map((c) => c.target)).toEqual(['orders.legacy.ArchiveOrder'])
    expect(ws.calls.some((c) => c.target.startsWith('common.') && c.resolved)).toBe(true)
    expect(ws.calls.some((c) => c.spawn)).toBe(true)
  })

  it('builds nested groups (loops, catch)', () => {
    const p = ws.processes.find((p) => p.id === 'orders.core.ProcessOrder')!
    expect(p.nodes.some((n) => n.groupKind === 'forEach')).toBe(true)
    expect(p.nodes.some((n) => n.groupKind === 'catchAll')).toBe(true)
    const ids = new Set(p.nodes.map((n) => n.id))
    for (const e of p.edges) expect(ids.has(e.source) && ids.has(e.target)).toBe(true)
  })
})
