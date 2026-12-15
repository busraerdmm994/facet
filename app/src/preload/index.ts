import { contextBridge, ipcRenderer } from 'electron'

const api = {
  pickSource: (kind: 'folder' | 'video'): Promise<string | null> =>
    ipcRenderer.invoke('source:pick', kind)
}

export type FacetApi = typeof api

contextBridge.exposeInMainWorld('facet', api)
