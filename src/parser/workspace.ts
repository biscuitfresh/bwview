import type { BwModule, CallEdge, ParseIssue, ProcessDef, SharedResource, Workspace } from '../shared/model'
import { parseBwp } from './bwp'
import { buildModuleInfo, isResourceFile, parseManifest, parseResourceText } from './module'

export const IGNORE_DIRS = new Set([
  'node_modules',
  '.git',
  '.svn',
  'target',
  'bin',
  '.metadata',
  '.settings',
  'out',
  'dist',
  '.WebResources'
])

export function isRelevantFile(relPath: string): boolean {
  const norm = relPath.replace(/\\/g, '/')
  const parts = norm.split('/')
  for (let i = 0; i < parts.length - 1; i++) {
    if (IGNORE_DIRS.has(parts[i]) || parts[i].startsWith('.')) return false
  }
  return norm.endsWith('.bwp') || norm.endsWith('/META-INF/MANIFEST.MF') || norm === 'META-INF/MANIFEST.MF' || norm.endsWith('.bwm') || isResourceFile(norm)
}

/**
 * Pure, platform-agnostic BW6 workspace parser.
 * Takes a map of relative POSIX paths -> UTF-8 file contents, so it runs identically
 * in the browser (File System Access API / drag-drop / bundled sample) and in Node tests.
 */
export function parseWorkspaceFiles(rootName: string, files: Map<string, string>): Workspace {
  const issues: ParseIssue[] = []
  const normFiles = new Map<string, string>()
  for (const [k, v] of files) {
    const clean = k.replace(/\\/g, '/').replace(/^\/+/, '')
    if (clean) normFiles.set(clean, v)
  }

  // 1. Discover module directories (folders containing META-INF/MANIFEST.MF)
  const allPaths = [...normFiles.keys()]
  const moduleDirsSet = new Set<string>()

  for (const p of allPaths) {
    if (p === 'META-INF/MANIFEST.MF' || p.endsWith('/META-INF/MANIFEST.MF')) {
      const dir = p === 'META-INF/MANIFEST.MF' ? '.' : p.slice(0, -'/META-INF/MANIFEST.MF'.length)
      const prefix = dir === '.' ? '' : dir + '/'
      const hasProcesses = allPaths.some((x) => x.startsWith(prefix + 'Processes/'))
      const mf = normFiles.get(p) ?? ''
      if (hasProcesses || /TIBCO-BW-(Application|Shared)Module/.test(mf)) {
        moduleDirsSet.add(dir)
      }
    }
  }

  // Sort shallowest first so top-level modules win over copies nested in .application projects
  const moduleDirs = [...moduleDirsSet].sort((a, b) => {
    const da = a === '.' ? 0 : a.split('/').length
    const db = b === '.' ? 0 : b.split('/').length
    return da - db || a.length - b.length
  })

  // Filter out modules nested inside another module
  const acceptedDirs: string[] = []
  const modules: BwModule[] = []
  const byId = new Map<string, BwModule>()

  for (const dir of moduleDirs) {
    const prefix = dir === '.' ? '' : dir + '/'
    const mfPath = prefix + 'META-INF/MANIFEST.MF'
    const mfText = normFiles.get(mfPath) ?? ''
    const mf = parseManifest(mfText)
    const bwmRel = mf['TIBCO-BW-ApplicationModule'] || mf['TIBCO-BW-SharedModule'] || 'META-INF/module.bwm'
    const bwmText = normFiles.get(prefix + bwmRel)
    const hasProcesses = allPaths.some((x) => x.startsWith(prefix + 'Processes/'))
    const mod = buildModuleInfo(dir, rootName, mfText, hasProcesses, bwmText)
    if (!mod) continue
    if (byId.has(mod.id)) {
      issues.push({
        file: dir,
        severity: 'warning',
        message: `Duplicate module "${mod.id}" ignored (already loaded from ${byId.get(mod.id)!.relPath})`
      })
      continue
    }
    acceptedDirs.push(dir)
    byId.set(mod.id, mod)
    modules.push(mod)
  }

  // Helper to find the owning module of a file (most specific matching module dir)
  const ownerOf = (p: string): BwModule | undefined => {
    let best: BwModule | undefined
    let bestLen = -1
    for (const m of modules) {
      if (m.relPath === '.') {
        if (0 > bestLen) {
          best = m
          bestLen = 0
        }
      } else if (p.startsWith(m.relPath + '/') && m.relPath.length > bestLen) {
        best = m
        bestLen = m.relPath.length
      }
    }
    return best
  }

  // Skip files that belong to an ignored duplicate module directory
  const ignoredDirs = moduleDirs.filter((d) => !acceptedDirs.includes(d))
  const inIgnoredDir = (p: string) =>
    ignoredDirs.some((d) => d !== '.' && p.startsWith(d + '/'))

  // Collect loose .bwp files outside any module
  const looseBwps = allPaths.filter((p) => p.endsWith('.bwp') && !inIgnoredDir(p) && !ownerOf(p))
  if (looseBwps.length) {
    const looseMod: BwModule = {
      id: rootName,
      name: rootName,
      kind: 'unknown',
      path: '.',
      relPath: '.',
      services: [],
      components: [],
      properties: [],
      processIds: [],
      resourceIds: [],
      requires: []
    }
    modules.push(looseMod)
    byId.set(looseMod.id, looseMod)
  }

  // 2. Parse processes & resources
  const processes: ProcessDef[] = []
  const resources: SharedResource[] = []
  const seenProc = new Map<string, ProcessDef>()

  for (const p of allPaths) {
    if (inIgnoredDir(p)) continue
    const mod = ownerOf(p)
    if (!mod) continue
    const content = normFiles.get(p)!
    if (p.endsWith('.bwp')) {
      try {
        const def = parseBwp(content, p, p, mod.id)
        if (seenProc.has(def.id)) {
          issues.push({ file: p, severity: 'warning', message: `Duplicate process name ${def.id}` })
          continue
        }
        seenProc.set(def.id, def)
        processes.push(def)
        mod.processIds.push(def.id)
      } catch (e) {
        issues.push({ file: p, severity: 'error', message: `Failed to parse: ${(e as Error).message}` })
      }
    } else if (isResourceFile(p)) {
      const r = parseResourceText(p, content, mod)
      resources.push(r)
      mod.resourceIds.push(r.id)
    }
  }

  // 3. Cross references & service entry points
  const procIds = new Set(processes.map((p) => p.id))
  const callMap = new Map<string, CallEdge>()
  for (const p of processes) {
    for (const c of p.calls) {
      const key = `${p.id}->${c.target}:${c.spawn}`
      const ex = callMap.get(key)
      if (ex) ex.count++
      else callMap.set(key, { source: p.id, target: c.target, spawn: c.spawn, count: 1, resolved: procIds.has(c.target) })
      if (!procIds.has(c.target)) {
        issues.push({
          file: p.file,
          severity: 'warning',
          message: `${p.id}: activity "${c.fromName}" calls unknown process ${c.target}`
        })
      }
    }
  }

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
    root: rootName,
    loadedAt: Date.now(),
    modules,
    processes,
    resources,
    calls: [...callMap.values()],
    issues
  }
}
