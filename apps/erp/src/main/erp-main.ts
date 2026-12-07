import { rendererUrl, safeExternalUrl } from '@genoffice/electron-utils'
import * as electron from 'electron'
import { BrowserWindow, WebContentsView, app, ipcMain, net, shell } from 'electron'
import { join } from 'node:path'
import { VUA_ERP_IPC } from '../shared/ipc-events'
import type {
  ErpAccountStatus,
  ErpSyncResult,
  SystemRpcRequest,
  SystemRpcResponse,
} from '../shared/types'
import {
  buildAutoLoginBrowserUrl,
  classifyErpNavigation,
  resolveSystemBackendUrl,
} from '../shared/url'
import type { SystemMenuNode, SystemMenusResult } from '../shared/menus'
import { callSystemKw } from './system-rpc'
import { SystemStore } from './system-store'
import {
  extractQueryFromDomain,
  isNetworkErrorMessage,
  replayOutbox,
  syncHotCache,
} from './system-sync'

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
    accessToken?: string
    apiKey?: string
  } | null
}

let runtime: ErpRuntimeConfig = {
  preloadPath: join(__dirname, '../preload/index.js'),
  rendererUrl: process.env.ERP_RENDERER_URL,
  rendererFile: join(__dirname, '../renderer/index.html'),
}

let activeErpView: WebContentsView | null = null
let ipcRegistered = false
let systemStore: SystemStore | null = null
let backgroundSyncInFlight = false
let lastWarmSyncAt = 0

const ERP_PARTITION = 'persist:vua-erp'

function getErpSession(): Electron.Session | undefined {
  try {
    return electron.session?.fromPartition?.(ERP_PARTITION)
  } catch {
    return undefined
  }
}

function getSystemStore(): SystemStore | undefined {
  if (systemStore) return systemStore
  try {
    const userDataDir = typeof app?.getPath === 'function' ? app.getPath('userData') : '/tmp'
    systemStore = new SystemStore(join(userDataDir, 'vuahethong-cache.sqlite'))
    return systemStore
  } catch (err) {
    console.warn('[ErpStore] Could not initialize local SQLite cache:', err)
    return undefined
  }
}

const LOGIN_CHROME_CLEANUP_CSS = `
  header#top,
  footer#bottom,
  #website_cookies_bar,
  .o_frontend_to_backend_nav,
  .o_website_floating_btn,
  [id*="lucky"],
  [class*="lucky"],
  [class*="wheel"] {
    display: none !important;
  }
  main, #wrapwrap {
    padding-top: 0 !important;
  }
`

function resolveErpAuth() {
  const auth = runtime.getAccountAuth?.() ?? null
  const normEmail = (auth?.email || '').toLowerCase().trim()
  const isVuaHethongAdmin =
    normEmail === 'admin@vuahethong.net' ||
    normEmail.endsWith('@vuahethong.net') ||
    normEmail.endsWith('@360.org.vn')

  const instanceUrl =
    auth?.instanceUrl || (isVuaHethongAdmin ? 'https://vuahethong.net' : undefined)
  const backendUrl = resolveSystemBackendUrl(instanceUrl)
  const hasInstance = Boolean(auth?.hasInstance || instanceUrl || isVuaHethongAdmin)

  return {
    hasInstance,
    instanceUrl,
    backendUrl,
    plan: auth?.plan ?? (hasInstance ? 'erp_pro' : undefined),
    email: auth?.email,
    name: auth?.name,
    token: auth?.accessToken || auth?.apiKey,
  }
}

/** per instance + user: menus are filtered by the user's access rights */
function menusCacheKey(instanceUrl: string, email?: string): string {
  return `menus:${instanceUrl}:${email ?? ''}`
}

const ssoLastAttempt = new Map<string, number>()

async function tryExchangeSsoSession(
  instanceUrl?: string,
  token?: string,
  force = false,
): Promise<boolean> {
  if (!instanceUrl || !token) return false
  const key = `${instanceUrl}:${token}`
  const now = Date.now()
  const last = ssoLastAttempt.get(key) ?? 0
  if (!force && now - last < 60_000) return false
  if (force && now - last < 10_000) return false
  ssoLastAttempt.set(key, now)

  try {
    const origin = new URL(instanceUrl).origin
    const erpSession = getErpSession()
    if (!erpSession) return false

    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 3000)
    try {
      const res = await erpSession.fetch(`${origin}/sso/session-login?redirect=/web`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        credentials: 'include',
        redirect: 'manual',
        signal: controller.signal,
      })
      return res.status === 302 || res.status === 200 || res.type === 'opaqueredirect'
    } finally {
      clearTimeout(timer)
    }
  } catch {
    return false
  }
}

async function executeOnlineRpc<T = unknown>(req: SystemRpcRequest): Promise<SystemRpcResponse<T>> {
  const { hasInstance, instanceUrl, token } = resolveErpAuth()
  const erpSession = getErpSession()
  if (!hasInstance || !instanceUrl || !erpSession) {
    return { ok: false, error: 'Chưa kích hoạt Client Instance VuaHeThong Pro.' }
  }
  return callSystemKw<T>({
    instanceUrl,
    httpClient: erpSession,
    req,
    bearerToken: token,
    refreshSession: () => tryExchangeSsoSession(instanceUrl, token, true),
  })
}

function enqueueOfflineRpc(store: SystemStore, req: SystemRpcRequest): SystemRpcResponse {
  const method = req.method.trim()
  if (method === 'create') {
    const rawVals =
      req.args && typeof req.args[0] === 'object' && req.args[0] && !Array.isArray(req.args[0])
        ? (req.args[0] as Record<string, unknown>)
        : {}
    const tempName = typeof rawVals.name === 'string' && rawVals.name ? rawVals.name : undefined
    const entry = store.enqueueOutbox({
      model: req.model,
      operation: 'create',
      tempName,
      payload: rawVals,
    })
    return {
      ok: true,
      result: -entry.clientCreatedAt,
      queuedOffline: true,
      clientUuid: entry.clientUuid,
      tempName: tempName ? `${tempName} (Chờ gửi)` : `${entry.clientUuid} (Chờ gửi)`,
    }
  }

  if (method === 'write') {
    const ids = Array.isArray(req.args?.[0]) ? (req.args![0] as number[]) : []
    const vals =
      req.args && typeof req.args[1] === 'object' && req.args[1] && !Array.isArray(req.args[1])
        ? (req.args[1] as Record<string, unknown>)
        : {}
    const entry = store.enqueueOutbox({
      model: req.model,
      operation: 'write',
      resId: Number(ids[0]) || undefined,
      payload: vals,
    })
    return {
      ok: true,
      result: true,
      queuedOffline: true,
      clientUuid: entry.clientUuid,
    }
  }

  if (method === 'message_post') {
    const ids = Array.isArray(req.args?.[0]) ? (req.args![0] as number[]) : []
    const entry = store.enqueueOutbox({
      model: req.model,
      operation: 'message_post',
      resId: Number(ids[0]) || undefined,
      payload: req.kwargs ?? {},
    })
    return {
      ok: true,
      result: true,
      queuedOffline: true,
      clientUuid: entry.clientUuid,
    }
  }

  const ids = Array.isArray(req.args?.[0]) ? (req.args![0] as number[]) : []
  const entry = store.enqueueOutbox({
    model: req.model,
    operation: 'action',
    resId: Number(ids[0]) || undefined,
    method,
    payload: req.kwargs ?? {},
  })
  return {
    ok: true,
    result: true,
    queuedOffline: true,
    clientUuid: entry.clientUuid,
  }
}

async function runFullSync(): Promise<ErpSyncResult> {
  if (!net.isOnline()) {
    return { success: false, syncedCount: 0, cachedCount: 0, errors: ['Đang ngoại tuyến'] }
  }
  const store = getSystemStore()
  if (!store) {
    return {
      success: false,
      syncedCount: 0,
      cachedCount: 0,
      errors: ['Local SQLite chưa sẵn sàng'],
    }
  }
  const outcome = await replayOutbox(store, executeOnlineRpc)
  const cachedCount = await syncHotCache(store, executeOnlineRpc)
  if (outcome.syncedCount > 0 && activeErpView && !activeErpView.webContents.isDestroyed()) {
    activeErpView.webContents.reload()
  }
  return {
    ...outcome,
    cachedCount,
  }
}

export function configureErpRuntime(config: ErpRuntimeConfig): void {
  runtime = config
}

export function initErpBackend(): void {
  if (ipcRegistered) return
  ipcRegistered = true

  const erpSession = getErpSession()
  erpSession?.setPermissionRequestHandler?.((_wc, permission, callback) => {
    callback(permission !== 'notifications')
  })
  erpSession?.setPermissionCheckHandler?.((_wc, permission) => permission !== 'notifications')

  ipcMain.handle(VUA_ERP_IPC.GET_STATUS, async (): Promise<ErpAccountStatus> => {
    const { token, ...resolved } = resolveErpAuth()
    const online = net.isOnline()
    if (online) {
      await tryExchangeSsoSession(resolved.instanceUrl, token)
    }

    const store = getSystemStore()
    if (online && resolved.hasInstance && store && !backgroundSyncInFlight) {
      const now = Date.now()
      const stats = store.getStats()
      if (stats.pendingOutbox > 0 || now - lastWarmSyncAt > 5 * 60_000) {
        backgroundSyncInFlight = true
        lastWarmSyncAt = now
        void runFullSync().finally(() => {
          backgroundSyncInFlight = false
        })
      }
    }

    const stats = store?.getStats()
    return {
      ...resolved,
      isOnline: online,
      offlineCount: stats?.pendingOutbox ?? 0,
      cachedCount: stats?.totalCached ?? 0,
      lastSyncedAt: stats?.lastSyncedAt,
    }
  })

  ipcMain.handle(VUA_ERP_IPC.OPEN_BROWSER, async (_event, currentUrl?: string): Promise<void> => {
    const { instanceUrl, token } = resolveErpAuth()
    const safeCurrent = typeof currentUrl === 'string' ? currentUrl : undefined
    const targetUrl = buildAutoLoginBrowserUrl(instanceUrl, token, safeCurrent)
    if (targetUrl) {
      await shell.openExternal(targetUrl)
    }
  })

  ipcMain.handle(VUA_ERP_IPC.RELOAD_INSTANCE, async (): Promise<void> => {
    if (activeErpView && !activeErpView.webContents.isDestroyed()) {
      activeErpView.webContents.reload()
    }
  })

  ipcMain.handle(VUA_ERP_IPC.SYNC_OFFLINE, async (): Promise<ErpSyncResult> => {
    return runFullSync()
  })

  ipcMain.handle(VUA_ERP_IPC.CACHE_MENUS, async (_event, apps: unknown): Promise<void> => {
    const { hasInstance, instanceUrl, email } = resolveErpAuth()
    if (!hasInstance || !instanceUrl || !Array.isArray(apps) || apps.length === 0) return
    getSystemStore()?.setJson(menusCacheKey(instanceUrl, email), apps)
  })

  // Cache only: the live tree comes from the webview's own menu service (translated, access-filtered)
  ipcMain.handle(VUA_ERP_IPC.LOAD_MENUS, async (): Promise<SystemMenusResult> => {
    const { hasInstance, instanceUrl, email } = resolveErpAuth()
    if (!hasInstance || !instanceUrl) return { ok: false, apps: [] }
    const cached = getSystemStore()?.getJson<SystemMenuNode[]>(menusCacheKey(instanceUrl, email))
    return cached?.length ? { ok: true, apps: cached, fromCache: true } : { ok: false, apps: [] }
  })

  ipcMain.handle(
    VUA_ERP_IPC.SYSTEM_RPC,
    async (_event, req: SystemRpcRequest): Promise<SystemRpcResponse> => {
      const { hasInstance, instanceUrl } = resolveErpAuth()
      if (!hasInstance || !instanceUrl) {
        return { ok: false, error: 'Chưa kích hoạt Client Instance VuaHeThong Pro.' }
      }
      const store = getSystemStore()
      const method = req.method?.trim()
      const online = net.isOnline()

      if (method === 'search_read') {
        const limitRaw = Number((req.kwargs as any)?.limit)
        const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? limitRaw : 20
        const query = extractQueryFromDomain(req.args?.[0])

        if (online) {
          const res = await executeOnlineRpc<Array<Record<string, unknown>>>(req)
          if (res.ok && Array.isArray(res.result)) {
            store?.upsertRecords(req.model, res.result)
            return res
          }
          if (store && isNetworkErrorMessage(res.error)) {
            return {
              ok: true,
              result: store.searchCached(req.model, query, limit),
              fromCache: true,
            }
          }
          return res
        }

        if (store) {
          return {
            ok: true,
            result: store.searchCached(req.model, query, limit),
            fromCache: true,
          }
        }
        return { ok: false, error: 'Đang ngoại tuyến và chưa có cache cục bộ.' }
      }

      if (method === 'fields_get') {
        if (!online) {
          return {
            ok: true,
            result: {},
            fromCache: true,
          }
        }
        return executeOnlineRpc(req)
      }

      // Write / action operations: execute live when online, fallback to SQLite outbox when offline
      if (online) {
        const res = await executeOnlineRpc(req)
        if (!res.ok && store && isNetworkErrorMessage(res.error)) {
          return enqueueOfflineRpc(store, req)
        }
        return res
      }

      if (store) {
        return enqueueOfflineRpc(store, req)
      }
      return { ok: false, error: 'Đang ngoại tuyến và không thể lưu vào hàng đợi cục bộ.' }
    },
  )
}

const ERP_EXTERNAL_PROTOCOLS: readonly string[] = ['http:', 'https:', 'mailto:']

function openErpExternalUrl(url: unknown): void {
  const safe = safeExternalUrl(url, { allowedProtocols: ERP_EXTERNAL_PROTOCOLS })
  if (safe) {
    void shell.openExternal(safe)
  }
}

function attachErpHostNavigation(hostWebContents: Electron.WebContents): void {
  hostWebContents.setWindowOpenHandler(({ url }) => {
    openErpExternalUrl(url)
    return { action: 'deny' }
  })

  hostWebContents.on('did-attach-webview', (_event, guestWebContents) => {
    const applyLoginPagePolish = (url: string) => {
      const { backendUrl, instanceUrl, email, token } = resolveErpAuth()
      const instanceOrigin = instanceUrl ? new URL(instanceUrl).origin : ''
      try {
        const parsed = new URL(url)
        if (parsed.origin === instanceOrigin && parsed.pathname.startsWith('/web/login')) {
          if (token && backendUrl) {
            void tryExchangeSsoSession(instanceUrl, token, true).then((ok) => {
              if (ok && !guestWebContents.isDestroyed()) {
                void guestWebContents.loadURL(backendUrl)
              }
            })
          }
          void guestWebContents.insertCSS(LOGIN_CHROME_CLEANUP_CSS).catch(() => {})
          if (email) {
            const safeEmail = JSON.stringify(email)
            void guestWebContents
              .executeJavaScript(
                `(() => {
                  const el = document.querySelector('input[name="login"], input#login');
                  if (el && !el.value) el.value = ${safeEmail};
                })();`,
              )
              .catch(() => {})
          }
        }
      } catch {}
    }

    guestWebContents.on('will-navigate', (navEvent, url) => {
      const { backendUrl, instanceUrl } = resolveErpAuth()
      const decision = classifyErpNavigation(url, instanceUrl, backendUrl)
      if (decision.kind === 'internal') {
        if (decision.redirected && decision.url !== url) {
          navEvent.preventDefault()
          void guestWebContents.loadURL(decision.url)
        }
        return
      }
      navEvent.preventDefault()
      if (decision.kind === 'external') {
        openErpExternalUrl(decision.url)
      }
    })

    guestWebContents.on('did-navigate', (_navEvent, url) => {
      const { backendUrl, instanceUrl } = resolveErpAuth()
      const decision = classifyErpNavigation(url, instanceUrl, backendUrl)
      if (decision.kind === 'internal' && decision.redirected && decision.url !== url) {
        void guestWebContents.loadURL(decision.url)
        return
      }
      applyLoginPagePolish(url)
    })

    guestWebContents.on('dom-ready', () => {
      applyLoginPagePolish(guestWebContents.getURL())
    })

    // Type 1 (same origin, e.g. Sales Order preview /my/orders/...) loads inside
    // the <webview>; Type 2 (external origin or mailto:) opens in the OS browser.
    guestWebContents.setWindowOpenHandler(({ url }) => {
      const { backendUrl, instanceUrl } = resolveErpAuth()
      const decision = classifyErpNavigation(url, instanceUrl, backendUrl)
      if (decision.kind === 'internal') {
        if (!guestWebContents.isDestroyed()) {
          void guestWebContents.loadURL(decision.url)
        }
        return { action: 'deny' }
      }
      if (decision.kind === 'external') {
        openErpExternalUrl(decision.url)
      }
      return { action: 'deny' }
    })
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
  attachErpHostNavigation(view.webContents)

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
      title: 'VuaHeThong Pro (VuaHeThong Client Instance)',
      webPreferences: {
        preload: runtime.preloadPath,
        contextIsolation: true,
        nodeIntegration: false,
        webviewTag: true,
      },
    })
    attachErpHostNavigation(win.webContents)
    void win.loadURL(rendererUrl(runtime.rendererUrl, 'erp'))
  })
}
