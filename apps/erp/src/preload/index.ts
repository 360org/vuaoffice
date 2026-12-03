import { contextBridge, ipcRenderer } from 'electron'
import { VUA_ERP_IPC } from '../shared/ipc-events'
import type { SystemRpcRequest, SystemRpcResponse, VuaErpApi } from '../shared/types'

const onString = (channel: string, handler: (v: string) => void) => {
  const listener = (_e: unknown, v: unknown) => typeof v === 'string' && handler(v)
  ipcRenderer.on(channel, listener)
  return () => ipcRenderer.removeListener(channel, listener)
}

const api: VuaErpApi = {
  getStatus: () => ipcRenderer.invoke(VUA_ERP_IPC.GET_STATUS),
  openInBrowser: (currentUrl?: string) => ipcRenderer.invoke(VUA_ERP_IPC.OPEN_BROWSER, currentUrl),
  reload: () => ipcRenderer.invoke(VUA_ERP_IPC.RELOAD_INSTANCE),
  syncOffline: () => ipcRenderer.invoke(VUA_ERP_IPC.SYNC_OFFLINE),
  loadMenus: () => ipcRenderer.invoke(VUA_ERP_IPC.LOAD_MENUS),
  cacheMenus: (apps) => ipcRenderer.invoke(VUA_ERP_IPC.CACHE_MENUS, apps),
  callSystemRpc: <T = unknown>(req: SystemRpcRequest) =>
    ipcRenderer.invoke(VUA_ERP_IPC.SYSTEM_RPC, req) as Promise<SystemRpcResponse<T>>,
  getAiSettings: () => ipcRenderer.invoke('ai:get-settings'),
  setAiSettings: (settings: unknown) => ipcRenderer.invoke('ai:set-settings', settings),
  onAiSettingsChanged: (handler) => {
    const listener = () => handler()
    ipcRenderer.on('ai:settings-changed', listener)
    return () => ipcRenderer.removeListener('ai:settings-changed', listener)
  },
  gskStatus: () => ipcRenderer.invoke('ai:gsk-status'),
  aiStream: (request: unknown) => ipcRenderer.invoke('ai:stream', request),
  aiStreamCancel: (requestId: string) => ipcRenderer.invoke('ai:stream-cancel', requestId),
  onAiStream: (handler) => {
    const listener = (_event: unknown, chunk: unknown) => handler(chunk)
    ipcRenderer.on('ai:stream-chunk', listener)
    return () => ipcRenderer.removeListener('ai:stream-chunk', listener)
  },
  openAiModelSettings: () => ipcRenderer.invoke('ai:open-model-settings'),
  getAiPanelPrefs: () => ipcRenderer.invoke('app:get-ai-panel-prefs'),
  setAiPanelPrefs: (prefs: unknown) => ipcRenderer.invoke('app:set-ai-panel-prefs', prefs),
  onAiPanelPrefsChanged: (handler) => {
    const listener = (_event: unknown, p: unknown) => handler(p)
    ipcRenderer.on('app:ai-panel-prefs-changed', listener)
    return () => ipcRenderer.removeListener('app:ai-panel-prefs-changed', listener)
  },
  skillsList: () => ipcRenderer.invoke('ai:skills-list'),
  skillText: (name: string) => ipcRenderer.invoke('ai:skill-text', name),
  openSkillsSettings: () => ipcRenderer.invoke('ai:open-skills-settings'),
  pickAttachments: () => ipcRenderer.invoke('files:pick'),
  addAttachmentPaths: (paths: string[]) => ipcRenderer.invoke('files:add', paths),
  readAttachmentImage: (path: string) => ipcRenderer.invoke('files:read-image', path),
  getLanguage: () => ipcRenderer.invoke('app:get-language'),
  getTheme: () => ipcRenderer.invoke('app:get-theme'),
  onLanguageChanged: (handler) => onString('app:language-changed', handler),
  onThemeChanged: (handler) => onString('app:theme-changed', handler),
}

contextBridge.exposeInMainWorld('vuaErpApi', api)
