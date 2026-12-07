import type { Workspace } from '@shared/model'
import { IGNORE_DIRS, isRelevantFile, parseWorkspaceFiles } from '@parser/workspace'

export interface BwApi {
  pickWorkspace: () => Promise<Workspace | null>
  openWorkspace: (root: string) => Promise<Workspace>
  reload: () => Promise<Workspace | null>
  recent: () => Promise<string[]>
  removeRecent: (root: string) => Promise<void>
  readFile: (file: string) => Promise<string>
  reveal: (file: string) => Promise<void>
  openExternal: (file: string) => Promise<string>
  initialOpen: () => Promise<string | null>
  initialRoute: () => Promise<string | null>
  samplePath: () => Promise<string | null>
  onWorkspaceChanged: (cb: (ws: Workspace) => void) => () => void
}

const SAMPLE_KEY = '__sample__'

// Bundle the realistic BW 6.11 sample workspace straight into the static web build
// so "Load Sample BW 6.11 Workspace" works offline with zero backend!
const sampleRaw = import.meta.glob('../../../samples/workspace/**/*', {
  query: '?raw',
  import: 'default',
  eager: true
}) as Record<string, string>

function loadSampleFiles(): Map<string, string> {
  const map = new Map<string, string>()
  const marker = '/samples/workspace/'
  for (const [k, content] of Object.entries(sampleRaw)) {
    const idx = k.indexOf(marker)
    const rel = idx >= 0 ? k.slice(idx + marker.length) : k
    if (isRelevantFile(rel)) map.set(rel, content)
  }
  return map
}

let currentHandle: FileSystemDirectoryHandle | null = null
let currentFiles = new Map<string, string>()
let currentRootName = ''

async function readDirectoryHandle(
  handle: FileSystemDirectoryHandle,
  prefix = '',
  out = new Map<string, string>()
): Promise<Map<string, string>> {
  for await (const entry of (handle as unknown as { values(): AsyncIterable<FileSystemHandle> }).values()) {
    const name = entry.name
    if (entry.kind === 'directory') {
      if (IGNORE_DIRS.has(name) || name.startsWith('.')) continue
      await readDirectoryHandle(
        entry as FileSystemDirectoryHandle,
        prefix ? `${prefix}/${name}` : name,
        out
      )
    } else if (entry.kind === 'file') {
      const rel = prefix ? `${prefix}/${name}` : name
      if (!isRelevantFile(rel)) continue
      try {
        const file = await (entry as FileSystemFileHandle).getFile()
        out.set(rel, await file.text())
      } catch {
        /* ignore unreadable file */
      }
    }
  }
  return out
}

function pickViaFileInput(): Promise<{ name: string; files: Map<string, string> } | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.multiple = true
    input.setAttribute('webkitdirectory', '')
    input.setAttribute('directory', '')
    input.style.display = 'none'
    document.body.appendChild(input)

    let settled = false
    const finish = (val: { name: string; files: Map<string, string> } | null) => {
      if (settled) return
      settled = true
      input.remove()
      resolve(val)
    }

    input.addEventListener('cancel', () => finish(null))
    input.addEventListener('change', async () => {
      const list = Array.from(input.files ?? [])
      if (!list.length) return finish(null)
      const firstRel = list[0].webkitRelativePath || list[0].name
      const rootName = firstRel.includes('/') ? firstRel.split('/')[0] : 'workspace'
      const map = new Map<string, string>()
      for (const f of list) {
        const rawRel = f.webkitRelativePath || f.name
        const rel = rawRel.startsWith(rootName + '/') ? rawRel.slice(rootName.length + 1) : rawRel
        if (!isRelevantFile(rel)) continue
        try {
          map.set(rel, await f.text())
        } catch {
          /* ignore */
        }
      }
      finish({ name: rootName, files: map })
    })
    input.click()
  })
}

interface WailsPayload {
  root: string
  files: Record<string, string>
}

interface WailsApp {
  PickWorkspace: () => Promise<WailsPayload | null>
  OpenWorkspace: (root: string) => Promise<WailsPayload>
  Reload: () => Promise<WailsPayload | null>
  Recent: () => Promise<string[]>
  RemoveRecent: (root: string) => Promise<void>
  ReadFile: (rel: string) => Promise<string>
  RevealInFolder: (rel: string) => Promise<void>
}

function getWailsApp(): WailsApp | undefined {
  return (window as unknown as { go?: { main?: { App?: WailsApp } } }).go?.main?.App
}

function payloadToWorkspace(p: WailsPayload): Workspace {
  const map = new Map<string, string>(Object.entries(p.files ?? {}))
  currentHandle = null
  currentFiles = map
  currentRootName = p.root
  return parseWorkspaceFiles(p.root, map)
}

export function installWebApi(): void {
  const api: BwApi = {
    async pickWorkspace() {
      const wails = getWailsApp()
      if (wails) {
        const res = await wails.PickWorkspace()
        return res ? payloadToWorkspace(res) : null
      }
      const showPicker = (window as unknown as { showDirectoryPicker?: () => Promise<FileSystemDirectoryHandle> })
        .showDirectoryPicker
      if (typeof showPicker === 'function') {
        try {
          const handle = await showPicker()
          const files = await readDirectoryHandle(handle)
          currentHandle = handle
          currentFiles = files
          currentRootName = handle.name
          return parseWorkspaceFiles(handle.name, files)
        } catch (err) {
          if ((err as DOMException)?.name === 'AbortError') return null
          // Fall back to <input webkitdirectory> if showDirectoryPicker is blocked
        }
      }
      const picked = await pickViaFileInput()
      if (!picked) return null
      currentHandle = null
      currentFiles = picked.files
      currentRootName = picked.name
      return parseWorkspaceFiles(picked.name, picked.files)
    },

    async openWorkspace(root: string) {
      if (root === SAMPLE_KEY) {
        currentHandle = null
        currentFiles = loadSampleFiles()
        currentRootName = 'BW 6.11 Sample Workspace'
        return parseWorkspaceFiles(currentRootName, currentFiles)
      }
      const wails = getWailsApp()
      if (wails) {
        const res = await wails.OpenWorkspace(root)
        return payloadToWorkspace(res)
      }
      throw new Error('Select a workspace folder using Open Workspace Folder')
    },

    async reload() {
      const wails = getWailsApp()
      if (wails && currentRootName && currentRootName !== 'BW 6.11 Sample Workspace') {
        const res = await wails.Reload()
        return res ? payloadToWorkspace(res) : null
      }
      if (currentHandle) {
        const files = await readDirectoryHandle(currentHandle)
        currentFiles = files
        return parseWorkspaceFiles(currentHandle.name, files)
      }
      if (currentFiles.size > 0) {
        return parseWorkspaceFiles(currentRootName, currentFiles)
      }
      return null
    },

    async recent() {
      const wails = getWailsApp()
      return wails ? (await wails.Recent()) ?? [] : []
    },

    async removeRecent(root: string) {
      const wails = getWailsApp()
      if (wails) await wails.RemoveRecent(root)
    },

    async readFile(file: string) {
      const text = currentFiles.get(file)
      if (text != null) return text
      const wails = getWailsApp()
      if (wails) return wails.ReadFile(file)
      throw new Error(`File not loaded: ${file}`)
    },

    async reveal(file: string) {
      const wails = getWailsApp()
      if (wails) await wails.RevealInFolder(file)
    },

    async openExternal() {
      return ''
    },

    async initialOpen() {
      const params = new URLSearchParams(window.location.search)
      return params.get('sample') ? SAMPLE_KEY : null
    },

    async initialRoute() {
      const params = new URLSearchParams(window.location.search)
      return params.get('route')
    },

    async samplePath() {
      return Object.keys(sampleRaw).length > 0 ? SAMPLE_KEY : null
    },

    onWorkspaceChanged() {
      return () => {}
    }
  }

  ;(window as unknown as { bw: BwApi }).bw = api
}
