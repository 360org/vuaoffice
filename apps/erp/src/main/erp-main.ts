import { rendererUrl } from '@genoffice/electron-utils'
import { BrowserWindow, WebContentsView, app, ipcMain, net, shell } from 'electron'
import { join } from 'node:path'
import { VUA_ERP_IPC } from '../shared/ipc-events'
import type { ErpAccountStatus } from '../shared/types'
import { resolveOdooBackendUrl } from '../shared/url'

export interface ErpRuntimeConfig {
  preloadPath: string
  rendererUrl?: string | undefined
  rendererFile: string
  getAccountAuth?: () => {
    email?: string
    name?: string
    instanceUrl?: string
    plan?: string
    hasInstance?: boolean
  } | null
}

let runtime: ErpRuntimeConfig = {
  preloadPath: join(__dirname, '../preload/index.js'),
  rendererUrl: process.env.ERP_RENDERER_URL,
  rendererFile: join(__dirname, '../renderer/index.html'),
}

let activeErpView: WebContentsView | null = null
let ipcRegistered = false

function resolveErpAuth() {
  const auth = runtime.getAccountAuth?.() ?? null
  const normEmail = (auth?.email || '').toLowerCase().trim()
  const isVuaHethongAdmin =
    normEmail === 'admin@vuahethong.net' ||
    normEmail.endsWith('@vuahethong.net') ||
    normEmail.endsWith('@360.org.vn')

  const instanceUrl = auth?.instanceUrl || (isVuaHethongAdmin ? 'https://vuahethong.net' : undefined)
  const backendUrl = resolveOdooBackendUrl(instanceUrl)
  const hasInstance = Boolean(auth?.hasInstance || instanceUrl || isVuaHethongAdmin)

  return {
    hasInstance,
    instanceUrl,
    backendUrl,
    plan: auth?.plan ?? (hasInstance ? 'erp_pro' : undefined),
    email: auth?.email,
    name: auth?.name,
  }
}

export function configureErpRuntime(config: ErpRuntimeConfig): void {
  runtime = config
}

export function initErpBackend(): void {
  if (ipcRegistered) return
  ipcRegistered = true

  ipcMain.handle(VUA_ERP_IPC.GET_STATUS, async (): Promise<ErpAccountStatus> => {
    const resolved = resolveErpAuth()
    return {
      ...resolved,
      isOnline: net.isOnline(),
      offlineCount: 0,
    }
  })

  ipcMain.handle(VUA_ERP_IPC.OPEN_BROWSER, async (): Promise<void> => {
    const { backendUrl, instanceUrl } = resolveErpAuth()
    const targetUrl = backendUrl || instanceUrl
    if (targetUrl) {
      await shell.openExternal(targetUrl)
    }
  })

  ipcMain.handle(VUA_ERP_IPC.RELOAD_INSTANCE, async (): Promise<void> => {
    if (activeErpView && !activeErpView.webContents.isDestroyed()) {
      activeErpView.webContents.reload()
    }
  })

  ipcMain.handle(VUA_ERP_IPC.SYNC_OFFLINE, async () => {
    return { success: true, syncedCount: 0 }
  })
}

export function createErpView(): WebContentsView {
  initErpBackend()

  const view = new WebContentsView({
    webPreferences: {
      preload: runtime.preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      webviewTag: true,
    },
  })

  activeErpView = view

  view.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url)
    return { action: 'deny' }
  })

  view.webContents.on('did-attach-webview', (_event, guestWebContents) => {
    const { backendUrl, instanceUrl } = resolveErpAuth()
    const instanceOrigin = instanceUrl ? new URL(instanceUrl).origin : ''

    const redirectToBackendIfFrontend = (targetUrl: string): string | null => {
      if (!backendUrl || !instanceOrigin) return null
      try {
        const parsed = new URL(targetUrl)
        if (parsed.origin !== instanceOrigin) return null
        if (parsed.pathname === '/' || parsed.pathname === '') {
          return backendUrl
        }
        if (parsed.pathname === '/web/login') {
          const redir = parsed.searchParams.get('redirect')
          if (!redir || redir === '/') {
            parsed.searchParams.set('redirect', new URL(backendUrl).pathname)
            return parsed.toString()
          }
        }
      } catch {
        return null
      }
      return null
    }

    guestWebContents.on('will-navigate', (navEvent, url) => {
      const forcedBackend = redirectToBackendIfFrontend(url)
      if (forcedBackend && forcedBackend !== url) {
        navEvent.preventDefault()
        void guestWebContents.loadURL(forcedBackend)
      }
    })

    guestWebContents.on('did-navigate', (_navEvent, url) => {
      const forcedBackend = redirectToBackendIfFrontend(url)
      if (forcedBackend && forcedBackend !== url) {
        void guestWebContents.loadURL(forcedBackend)
      }
    })

    guestWebContents.setWindowOpenHandler(({ url }) => {
      if (url.startsWith('http://') || url.startsWith('https://')) {
        void shell.openExternal(url)
      }
      return { action: 'deny' }
    })
  })

  view.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL) => {
    console.error(`[ErpView] Failed to load ${validatedURL}: ${errorDescription} (${errorCode})`)
  })

  void view.webContents.loadURL(rendererUrl(runtime.rendererUrl, 'erp'))

  return view
}

export function startErpStandalone(): void {
  void app.whenReady().then(() => {
    initErpBackend()
    const win = new BrowserWindow({
      width: 1280,
      height: 850,
      minWidth: 900,
      minHeight: 600,
      title: 'VuaHeThong Pro (Odoo Client Instance)',
      webPreferences: {
        preload: runtime.preloadPath,
        contextIsolation: true,
        nodeIntegration: false,
        webviewTag: true,
      },
    })
    void win.loadURL(rendererUrl(runtime.rendererUrl, 'erp'))
  })
}
