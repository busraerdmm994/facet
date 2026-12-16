import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'

type JobChannel = 'job:progress' | 'job:done' | 'job:failed'

const api = {
  pickSource: (kind: 'folder' | 'video', title?: string): Promise<string | null> =>
    ipcRenderer.invoke('source:pick', kind, title),

  startSession: (meta: unknown): Promise<string> => ipcRenderer.invoke('session:start', meta),
  cancelJob: (jobId: string): Promise<void> => ipcRenderer.invoke('job:cancel', jobId),
  listSessions: (): Promise<unknown[]> => ipcRenderer.invoke('sessions:list'),
  getSession: (id: string): Promise<unknown | null> => ipcRenderer.invoke('session:get', id),
  updateSession: (id: string, patch: unknown): Promise<unknown | null> => ipcRenderer.invoke('session:update', id, patch),
  deleteSession: (id: string): Promise<void> => ipcRenderer.invoke('session:delete', id),
  exportSession: (id: string, mode: 'folders' | 'report'): Promise<{ dest: string; files: number } | null> =>
    ipcRenderer.invoke('session:export', id, mode),

  startLab: (input: unknown): Promise<string> => ipcRenderer.invoke('lab:start', input),
  getLab: (): Promise<unknown | null> => ipcRenderer.invoke('lab:get'),
  sampleDataset: (): Promise<string | null> => ipcRenderer.invoke('lab:sample'),

  /** İş olaylarını dinler; dinlemeyi bırakmak için dönen fonksiyon çağrılır. */
  onJob: (listener: (channel: JobChannel, payload: unknown) => void): (() => void) => {
    const handlers = (['job:progress', 'job:done', 'job:failed'] as JobChannel[]).map((ch) => {
      const h = (_e: IpcRendererEvent, payload: unknown) => listener(ch, payload)
      ipcRenderer.on(ch, h)
      return [ch, h] as const
    })
    return () => handlers.forEach(([ch, h]) => ipcRenderer.removeListener(ch, h))
  }
}

export type FacetApi = typeof api

contextBridge.exposeInMainWorld('facet', api)
