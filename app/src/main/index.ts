import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron'
import { join } from 'node:path'
import { existsSync } from 'node:fs'
import { Engine, engineDir } from './engine'
import { deleteSession, getLab, getSession, listSessions, saveLab, saveSession } from './store'

const TABLE = '#E9EDF2'
const INK = '#18202E'

const engine = new Engine()
let win: BrowserWindow | null = null

function createWindow(): void {
  win = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 1080,
    minHeight: 700,
    show: false,
    backgroundColor: TABLE,
    title: 'Facet',
    icon: join(app.getAppPath(), 'build', 'icon.ico'),
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: TABLE, symbolColor: INK, height: 44 },
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true
    }
  })

  win.once('ready-to-show', () => win?.show())
  win.on('closed', () => (win = null))

  // Dış bağlantılar uygulama içinde değil, varsayılan tarayıcıda açılır.
  win.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url)
    return { action: 'deny' }
  })

  if (process.env['ELECTRON_RENDERER_URL']) {
    void win.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

const toRenderer = (channel: string, payload: unknown) => win?.webContents.send(channel, payload)

ipcMain.handle('source:pick', async (_event, kind: 'folder' | 'video', title?: string) => {
  const options: Electron.OpenDialogOptions =
    kind === 'folder'
      ? { title: title ?? 'Fotoğraf klasörünü seç', properties: ['openDirectory'] }
      : {
          title: title ?? 'Video dosyasını seç',
          properties: ['openFile'],
          filters: [{ name: 'Video', extensions: ['mp4', 'mov', 'avi', 'mkv', 'webm', 'm4v'] }]
        }
  const result = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options)
  return result.canceled ? null : result.filePaths[0]
})

// ---------- Oturumlar

interface SessionMeta {
  id: string
  name: string
  purpose: 'archive' | 'count' | 'video'
  source: string
  createdAt: string
  settings: Record<string, unknown>
}

ipcMain.handle('session:start', (_event, meta: SessionMeta) => {
  const { id: jobId, done } = engine.request<Record<string, unknown>>(
    { cmd: 'run', source: meta.source, kind: meta.purpose === 'video' ? 'video' : 'folder', settings: meta.settings },
    (ev) => toRenderer('job:progress', { jobId, ...ev })
  )
  done
    .then(async (result) => {
      const session = { ...meta, ...result }
      await saveSession(session)
      toRenderer('job:done', { jobId, session })
    })
    .catch((err: Error) => toRenderer('job:failed', { jobId, message: err.message }))
  return jobId
})

ipcMain.handle('job:cancel', (_event, jobId: string) => engine.cancel(jobId))
ipcMain.handle('sessions:list', () => listSessions())
ipcMain.handle('session:get', (_event, id: string) => getSession(id))
ipcMain.handle('session:delete', (_event, id: string) => deleteSession(id))

/** Arayüzde yapılan isimlendirme ve birleştirmeleri kalıcı hale getirir. */
ipcMain.handle('session:update', async (_event, id: string, patch: Record<string, unknown>) => {
  const current = (await getSession(id)) as Record<string, unknown> | null
  if (!current) return null
  const next = { ...current, ...patch, id }
  await saveSession(next)
  return next
})

ipcMain.handle('session:export', async (_event, id: string, mode: 'folders' | 'report') => {
  const session = await getSession(id)
  if (!session) throw new Error('Oturum bulunamadı.')
  const pick = await dialog.showOpenDialog(win!, {
    title: mode === 'folders' ? 'Kişi klasörlerinin oluşturulacağı yeri seç' : 'Raporun kaydedileceği klasörü seç',
    properties: ['openDirectory', 'createDirectory']
  })
  if (pick.canceled) return null
  const { done } = engine.request<{ dest: string; files: number; folders?: number }>({
    cmd: 'export',
    mode,
    dest: pick.filePaths[0],
    session
  })
  const result = await done
  void shell.openPath(result.dest)
  return result
})

// ---------- Laboratuvar

ipcMain.handle('lab:start', (_event, input: { root: string; detectors: string[]; embedders: string[]; reducers: string[] }) => {
  const { id: jobId, done } = engine.request<Record<string, unknown>>({ cmd: 'lab', ...input }, (ev) =>
    toRenderer('job:progress', { jobId, ...ev })
  )
  done
    .then(async (result) => {
      const lab = { ...result, createdAt: new Date().toISOString() }
      await saveLab(lab)
      toRenderer('job:done', { jobId, lab })
    })
    .catch((err: Error) => toRenderer('job:failed', { jobId, message: err.message }))
  return jobId
})

ipcMain.handle('lab:get', () => getLab())

/** scripts/make_lfw_subset.py ile hazırlanan örnek veri seti varsa yolunu döner. */
ipcMain.handle('lab:sample', () => {
  const path = join(engineDir(), 'datasets', 'lfw_subset')
  return existsSync(path) ? path : null
})

app.whenReady().then(() => {
  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  engine.stop()
  if (process.platform !== 'darwin') app.quit()
})
