import { app, BrowserWindow, dialog, ipcMain, shell, Menu } from 'electron'
import { join } from 'node:path'
import * as fs from 'node:fs'
import { watch, type FSWatcher } from 'chokidar'
import { WorkspaceLoader } from './parser/workspace'

const loader = new WorkspaceLoader()
let mainWindow: BrowserWindow | null = null
let watcher: FSWatcher | null = null
let currentRoot: string | null = null
let reloadTimer: NodeJS.Timeout | null = null

const settingsFile = () => join(app.getPath('userData'), 'settings.json')

interface Settings {
  recent: string[]
  bounds?: { width: number; height: number; x?: number; y?: number }
}

function readSettings(): Settings {
  try {
    return { recent: [], ...JSON.parse(fs.readFileSync(settingsFile(), 'utf8')) }
  } catch {
    return { recent: [] }
  }
}

function writeSettings(s: Settings) {
  try {
    fs.mkdirSync(app.getPath('userData'), { recursive: true })
    fs.writeFileSync(settingsFile(), JSON.stringify(s, null, 2))
  } catch {
    /* ignore */
  }
}

function addRecent(root: string) {
  const s = readSettings()
  s.recent = [root, ...s.recent.filter((r) => r !== root)].slice(0, 10)
  writeSettings(s)
}

function loadWorkspace(root: string) {
  const ws = loader.load(root)
  currentRoot = ws.root
  addRecent(ws.root)
  startWatching(ws.root)
  return ws
}

function startWatching(root: string) {
  watcher?.close()
  watcher = watch(root, {
    ignoreInitial: true,
    ignored: (p: string) => /[\\/](node_modules|\.git|target|bin|\.metadata)([\\/]|$)/.test(p),
    depth: 14,
    awaitWriteFinish: { stabilityThreshold: 250, pollInterval: 100 }
  })
  const trigger = (p: string) => {
    if (!/\.(bwp|bwm|MF|substvar)$|Resource$|Provider$/.test(p)) return
    if (reloadTimer) clearTimeout(reloadTimer)
    reloadTimer = setTimeout(() => {
      if (!currentRoot || !mainWindow) return
      try {
        const ws = loader.load(currentRoot)
        mainWindow.webContents.send('workspace:changed', ws)
      } catch (e) {
        console.error(e)
      }
    }, 400)
  }
  watcher.on('add', trigger).on('change', trigger).on('unlink', trigger)
}

function createWindow() {
  const s = readSettings()
  const isShot = !!process.env['BWVIEW_SCREENSHOT']
  mainWindow = new BrowserWindow({
    width: isShot ? 1500 : (s.bounds?.width ?? 1500),
    height: isShot ? 940 : (s.bounds?.height ?? 940),
    x: isShot ? undefined : s.bounds?.x,
    y: isShot ? undefined : s.bounds?.y,
    minWidth: 960,
    minHeight: 600,
    backgroundColor: '#080c14',
    title: 'BW View',
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true
    }
  })
  if (isShot) {
    mainWindow.setContentSize(1500, 940)
  } else {
    mainWindow.on('ready-to-show', () => mainWindow?.show())
  }
  mainWindow.on('close', () => {
    if (!mainWindow) return
    const b = mainWindow.getBounds()
    writeSettings({ ...readSettings(), bounds: b })
  })
  mainWindow.webContents.setWindowOpenHandler((d) => {
    shell.openExternal(d.url)
    return { action: 'deny' }
  })

  if (process.env['ELECTRON_RENDERER_URL']) mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  else mainWindow.loadFile(join(__dirname, '../renderer/index.html'))

  // Optional automation hook used for headless screenshots during development:
  // BWVIEW_SCREENSHOT=/path/out.png BWVIEW_OPEN=/path/to/workspace BWVIEW_ROUTE=process:foo.Bar
  const shot = process.env['BWVIEW_SCREENSHOT']
  if (shot) {
    mainWindow.webContents.on('did-finish-load', () => {
      setTimeout(async () => {
        const img = await mainWindow!.webContents.capturePage()
        fs.writeFileSync(shot, img.toPNG())
        if (!process.env['BWVIEW_KEEP_OPEN']) app.quit()
      }, Number(process.env['BWVIEW_DELAY'] ?? 3500))
    })
  }
}

ipcMain.handle('workspace:pick', async () => {
  const r = await dialog.showOpenDialog(mainWindow!, {
    title: 'Open BusinessWorks workspace or project folder',
    properties: ['openDirectory']
  })
  if (r.canceled || !r.filePaths[0]) return null
  return loadWorkspace(r.filePaths[0])
})
ipcMain.handle('workspace:open', (_e, root: string) => loadWorkspace(root))
ipcMain.handle('workspace:reload', () => (currentRoot ? loader.load(currentRoot) : null))
ipcMain.handle('settings:recent', () => readSettings().recent.filter((r) => fs.existsSync(r)))
ipcMain.handle('settings:removeRecent', (_e, root: string) => {
  const s = readSettings()
  s.recent = s.recent.filter((r) => r !== root)
  writeSettings(s)
})
ipcMain.handle('file:read', (_e, file: string) => {
  if (!currentRoot || !file.startsWith(currentRoot)) throw new Error('Outside workspace')
  return fs.readFileSync(file, 'utf8')
})
ipcMain.handle('file:reveal', (_e, file: string) => shell.showItemInFolder(file))
ipcMain.handle('file:openExternal', (_e, file: string) => shell.openPath(file))
ipcMain.handle('app:initialOpen', () => process.env['BWVIEW_OPEN'] ?? null)
ipcMain.handle('app:initialRoute', () => process.env['BWVIEW_ROUTE'] ?? null)
ipcMain.handle('app:samplePath', () => {
  const candidates = [
    join(process.resourcesPath, 'samples', 'workspace'),
    join(app.getAppPath(), 'samples', 'workspace'),
    join(process.cwd(), 'samples', 'workspace')
  ]
  return candidates.find((p) => fs.existsSync(p)) ?? null
})

app.whenReady().then(() => {
  Menu.setApplicationMenu(null)
  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  watcher?.close()
  if (process.platform !== 'darwin') app.quit()
})
