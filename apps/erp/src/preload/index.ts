import { contextBridge, ipcRenderer } from 'electron'
import { VUA_ERP_IPC } from '../shared/ipc-events'
import type { VuaErpApi } from '../shared/types'

const api: VuaErpApi = {
  getStatus: () => ipcRenderer.invoke(VUA_ERP_IPC.GET_STATUS),
  openInBrowser: () => ipcRenderer.invoke(VUA_ERP_IPC.OPEN_BROWSER),
  reload: () => ipcRenderer.invoke(VUA_ERP_IPC.RELOAD_INSTANCE),
  syncOffline: () => ipcRenderer.invoke(VUA_ERP_IPC.SYNC_OFFLINE),
}

contextBridge.exposeInMainWorld('vuaErpApi', api)
