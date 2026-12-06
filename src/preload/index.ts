import { contextBridge, ipcRenderer } from 'electron'
import type { Workspace } from '../shared/model'

const api = {
  pickWorkspace: (): Promise<Workspace | null> => ipcRenderer.invoke('workspace:pick'),
  openWorkspace: (root: string): Promise<Workspace> => ipcRenderer.invoke('workspace:open', root),
  reload: (): Promise<Workspace | null> => ipcRenderer.invoke('workspace:reload'),
  recent: (): Promise<string[]> => ipcRenderer.invoke('settings:recent'),
  removeRecent: (root: string): Promise<void> => ipcRenderer.invoke('settings:removeRecent', root),
  readFile: (file: string): Promise<string> => ipcRenderer.invoke('file:read', file),
  reveal: (file: string): Promise<void> => ipcRenderer.invoke('file:reveal', file),
  openExternal: (file: string): Promise<string> => ipcRenderer.invoke('file:openExternal', file),
  initialOpen: (): Promise<string | null> => ipcRenderer.invoke('app:initialOpen'),
  initialRoute: (): Promise<string | null> => ipcRenderer.invoke('app:initialRoute'),
  samplePath: (): Promise<string | null> => ipcRenderer.invoke('app:samplePath'),
  onWorkspaceChanged: (cb: (ws: Workspace) => void) => {
    const fn = (_e: unknown, ws: Workspace) => cb(ws)
    ipcRenderer.on('workspace:changed', fn)
    return () => {
      ipcRenderer.removeListener('workspace:changed', fn)
    }
  }
}

export type BwApi = typeof api

contextBridge.exposeInMainWorld('bw', api)
