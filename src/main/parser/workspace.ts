import * as fs from 'node:fs'
import * as path from 'node:path'
import type { BwModule, CallEdge, ParseIssue, ProcessDef, SharedResource, Workspace } from '../../shared/model'
import { parseBwp } from './bwp'
import { isResourceFile, parseResource, readModuleInfo } from './module'

const IGNORE_DIRS = new Set(['node_modules', '.git', '.svn', 'target', 'bin', '.metadata', '.settings', 'out', 'dist', '.WebResources'])
const MAX_DEPTH = 14

interface CacheEntry {
  mtimeMs: number
  size: number
  def?: ProcessDef
  error?: string
}

/** Per-file parse cache so file-watcher reloads only re-parse changed files. */
export class WorkspaceLoader {
  private cache = new Map<string, CacheEntry>()

  load(root: string): Workspace {
    root = path.resolve(root)
    const issues: ParseIssue[] = []
    const moduleDirs: string[] = []
    const looseBwps: string[] = []

    // 1. discover module directories (folders containing META-INF/MANIFEST.MF)
    const scan = (dir: string, depth: number, insideModule: boolean) => {
      if (depth > MAX_DEPTH) return
      let entries: fs.Dirent[]
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true })
      } catch {
        return
      }
      let isModule = false
      if (!insideModule && entries.some((e) => e.isDirectory() && e.name === 'META-INF')) {
        if (fs.existsSync(path.join(dir, 'META-INF', 'MANIFEST.MF'))) {
          const hasProcesses = entries.some((e) => e.isDirectory() && e.name === 'Processes')
          const mf = fs.readFileSync(path.join(dir, 'META-INF', 'MANIFEST.MF'), 'utf8')
          if (hasProcesses || /TIBCO-BW-(Application|Shared)Module/.test(mf)) {
            moduleDirs.push(dir)
            isModule = true
          }
        }
      }
      for (const e of entries) {
        if (e.isDirectory()) {
          if (IGNORE_DIRS.has(e.name) || e.name.startsWith('.')) continue
          scan(path.join(dir, e.name), depth + 1, insideModule || isModule)
        } else if (!insideModule && !isModule && e.name.endsWith('.bwp')) {
          looseBwps.push(path.join(dir, e.name))
        }
      }
    }
    scan(root, 0, false)

    // 2. build modules (dedupe copies that live inside .application projects etc.)
    const modules: BwModule[] = []
    const byId = new Map<string, BwModule>()
    moduleDirs.sort((a, b) => a.split(path.sep).length - b.split(path.sep).length || a.length - b.length)
    for (const dir of moduleDirs) {
      const m = readModuleInfo(dir, root)
      if (!m) continue
      if (byId.has(m.id)) {
        issues.push({ file: dir, severity: 'warning', message: `Duplicate module "${m.id}" ignored (already loaded from ${byId.get(m.id)!.relPath})` })
        continue
      }
      byId.set(m.id, m)
      modules.push(m)
    }

    const looseFiltered = looseBwps.filter((f) => !moduleDirs.some((d) => f.startsWith(d + path.sep)))
    if (looseFiltered.length) {
      const m: BwModule = {
        id: path.basename(root),
        name: path.basename(root),
        kind: 'unknown',
        path: root,
        relPath: '.',
        services: [],
        components: [],
        properties: [],
        processIds: [],
        resourceIds: [],
        requires: []
      }
      modules.push(m)
      byId.set(m.id, m)
    }

    // 3. parse processes and resources
    const processes: ProcessDef[] = []
    const resources: SharedResource[] = []
    const seenProc = new Map<string, ProcessDef>()
    const seenFiles = new Set<string>()

    for (const mod of modules) {
      const files: string[] = []
      const walk = (dir: string, depth: number) => {
        if (depth > MAX_DEPTH) return
        let entries: fs.Dirent[]
        try {
          entries = fs.readdirSync(dir, { withFileTypes: true })
        } catch {
          return
        }
        for (const e of entries) {
          const p = path.join(dir, e.name)
          if (e.isDirectory()) {
            if (IGNORE_DIRS.has(e.name) || e.name.startsWith('.')) continue
            if (p !== mod.path && moduleDirs.includes(p)) continue
            walk(p, depth + 1)
          } else files.push(p)
        }
      }
      if (mod.kind === 'unknown' && mod.relPath === '.') files.push(...looseFiltered)
      else walk(mod.path, 0)

      for (const f of files) {
        if (seenFiles.has(f)) continue
        seenFiles.add(f)
        if (f.endsWith('.bwp')) {
          const def = this.parseCached(f, path.relative(root, f), mod.id, issues)
          if (!def) continue
          if (seenProc.has(def.id)) {
            issues.push({ file: f, severity: 'warning', message: `Duplicate process name ${def.id}` })
            continue
          }
          seenProc.set(def.id, def)
          processes.push(def)
          mod.processIds.push(def.id)
        } else if (isResourceFile(f)) {
          const r = parseResource(f, mod)
          r.relFile = path.relative(root, f)
          resources.push(r)
          mod.resourceIds.push(r.id)
        }
      }
    }

    // 4. cross references
    const procIds = new Set(processes.map((p) => p.id))
    const callMap = new Map<string, CallEdge>()
    for (const p of processes) {
      for (const c of p.calls) {
        const key = `${p.id}->${c.target}:${c.spawn}`
        const ex = callMap.get(key)
        if (ex) ex.count++
        else callMap.set(key, { source: p.id, target: c.target, spawn: c.spawn, count: 1, resolved: procIds.has(c.target) })
        if (!procIds.has(c.target))
          issues.push({ file: p.file, severity: 'warning', message: `${p.id}: activity "${c.fromName}" calls unknown process ${c.target}` })
      }
    }
    // service entry points from module.bwm
    for (const m of modules) {
      for (const s of m.services) {
        const p = s.processName ? seenProc.get(s.processName) : undefined
        if (!p) continue
        if (s.connector && !p.resourceRefs.includes(s.connector)) p.resourceRefs.push(s.connector)
        const ops = s.operations.map((o) => (o.httpMethod ? `${o.httpMethod}` : o.name)).join(', ')
        p.starter = {
          kind: 'service',
          label: s.kind === 'rest' ? `REST ${ops}` : s.kind === 'soap' ? `SOAP ${s.name}` : `Service ${s.name}`,
          detail: s.path ? s.path : s.name
        }
      }
    }

    return {
      root,
      loadedAt: Date.now(),
      modules,
      processes,
      resources,
      calls: [...callMap.values()],
      issues
    }
  }

  private parseCached(file: string, rel: string, moduleId: string, issues: ParseIssue[]): ProcessDef | undefined {
    let st: fs.Stats
    try {
      st = fs.statSync(file)
    } catch {
      return undefined
    }
    const c = this.cache.get(file)
    if (c && c.mtimeMs === st.mtimeMs && c.size === st.size) {
      if (c.error) issues.push({ file, severity: 'error', message: c.error })
      if (c.def) {
        c.def.moduleId = moduleId
        return structuredClone(c.def)
      }
      return undefined
    }
    try {
      const def = parseBwp(fs.readFileSync(file, 'utf8'), file, rel, moduleId)
      this.cache.set(file, { mtimeMs: st.mtimeMs, size: st.size, def })
      return structuredClone(def)
    } catch (e) {
      const msg = `Failed to parse: ${(e as Error).message}`
      this.cache.set(file, { mtimeMs: st.mtimeMs, size: st.size, error: msg })
      issues.push({ file, severity: 'error', message: msg })
      return undefined
    }
  }
}
