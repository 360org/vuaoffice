import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { applyAiPanelPrefs, DEFAULT_AI_PANEL_PREFS, type AiPanelPrefs } from '@genoffice/ui'
import type { ErpAccountStatus, ErpSyncResult } from '../../shared/types'
import { resolveSystemBackendUrl } from '../../shared/url'
import { ErpAiPanel, VuaAiMark } from './ai/ErpAiPanel'
import { SystemMenuBar } from './SystemMenuBar'
import {
  buildMenuTreeFromWebclient,
  menuTargetHash,
  type SystemMenuNode,
  type WebclientMenuNode,
} from '../../shared/menus'
import type { ErpAiDeps, ErpScreenContext } from './ai/erp-skill'

interface WebviewElement extends HTMLElement {
  src: string
  partition?: string
  allowpopups?: boolean
  reload(): void
  getURL(): string
  loadURL?(url: string): Promise<void>
  executeJavaScript(code: string): Promise<any>
  insertCSS?(css: string): Promise<string>
  removeInsertedCSS?(key: string): Promise<void>
}

const RIBBON_H = 66

/** VuaOffice line glyphs replacing the instance's own systray icons (same 24px / 1.5 stroke grid) */
const SYSTRAY_GLYPHS: Array<[selector: string, svg: string]> = [
  [
    'i.fa-circle.text-danger',
    '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.5" fill="black"/>',
  ],
  ['i.oi-search', '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>'],
  [
    'img.ai-systray-icon',
    '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M18.5 15.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z"/>',
  ],
  ['i.fa-comments', '<path d="M4 5h16v11H9l-4 3.5V16H4z"/><path d="M8 9.5h8M8 12.5h5"/>'],
  ['i.fa-clock-o', '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>'],
  [
    'i.oi-apps',
    '<circle cx="5" cy="5" r="1.6" fill="black"/><circle cx="12" cy="5" r="1.6" fill="black"/><circle cx="19" cy="5" r="1.6" fill="black"/><circle cx="5" cy="12" r="1.6" fill="black"/><circle cx="12" cy="12" r="1.6" fill="black"/><circle cx="19" cy="12" r="1.6" fill="black"/><circle cx="5" cy="19" r="1.6" fill="black"/><circle cx="12" cy="19" r="1.6" fill="black"/><circle cx="19" cy="19" r="1.6" fill="black"/>',
  ],
  [
    'i.fa-building',
    '<path d="M5 21V4h10v17M15 9h4v12M3 21h18"/><path d="M8.5 7.5h3M8.5 11h3M8.5 14.5h3"/>',
  ],
]

const glyphMask = (svg: string) =>
  `url("data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="black" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${svg}</svg>`,
  )}")`

/**
 * Menus move to the header; the instance's own systray (chat, activities, avatar…) stays live: its bar
 * is resized to the header row and slid under it, so the icons sit at the header's right end — redrawn
 * with VuaOffice line glyphs, hover and badge metrics. Colors come from the current theme tokens.
 */
function systrayStripCss(): string {
  const css = getComputedStyle(document.documentElement)
  const tok = (name: string) => css.getPropertyValue(name).trim()
  const glyphs = SYSTRAY_GLYPHS.map(([sel, svg]) => {
    const color = sel.includes('text-danger') ? tok('--color-error') : tok('--text-primary')
    return `.o_menu_systray ${sel} { width: 22px !important; height: 22px !important; font-size: 0 !important;
  display: inline-block !important; object-position: -9999px 0 !important; background-color: ${color} !important;
  -webkit-mask: ${glyphMask(svg)} center / contain no-repeat !important; }
.o_menu_systray ${sel}::before { content: none !important; }`
  }).join('\n')
  return `.o_main_navbar { height: ${RIBBON_H}px !important; background: ${tok('--chrome-bg')} !important;
  border-bottom: none !important; padding-right: 12px !important; }
.o_main_navbar > :not(.o_menu_systray) { display: none !important; }
.o_main_navbar { display: flex !important; align-items: center !important; }
.o_menu_systray { height: 100% !important; align-items: center !important; gap: 2px !important; }
.o_menu_systray > *, .o_menu_systray > * > .dropdown-toggle, .o_menu_systray .o_nav_entry {
  align-self: center !important; height: 36px !important; display: flex !important; align-items: center !important; }
.o_menu_systray > * > .dropdown-toggle, .o_menu_systray .o_nav_entry, .o_menu_systray > button {
  min-width: 36px !important; justify-content: center !important; padding: 0 7px !important;
  border-radius: 6px !important; background: transparent !important; position: relative !important;
  box-shadow: none !important; border-color: transparent !important; }
.o_menu_systray > * > .dropdown-toggle:hover, .o_menu_systray .o_nav_entry:hover, .o_menu_systray > button:hover,
.o_menu_systray .show > .dropdown-toggle { background: ${tok('--hover')} !important; }
.o_menu_systray .badge { font-size: 10px !important; line-height: 14px !important; min-width: 16px !important;
  padding: 1px 4px !important; position: absolute !important; top: 0 !important; right: -2px !important;
  margin: 0 !important; transform: none !important; }
.o_menu_systray .o_mobile_menu_toggle { display: none !important; }
.o_menu_systray .o_user_avatar { width: 28px !important; height: 28px !important; }
.o_action_manager { margin-left: var(--vua-inset-l, 0px) !important; margin-right: var(--vua-inset-r, 0px) !important; }
.o_notification_manager, .o-mail-ChatHub-bubbles, .o-mail-ChatWindow {
  translate: calc(-1 * var(--vua-inset-r, 0px)) 0 !important; }
${glyphs}`
}

/** Reads the webclient's menu service (v16+), waiting for the client to mount. */
const READ_MENUS_JS = `(async () => {
  for (let i = 0; i < 60; i++) {
    const menu = window.odoo && window.odoo.__WOWL_DEBUG__ && window.odoo.__WOWL_DEBUG__.root
      && window.odoo.__WOWL_DEBUG__.root.env && window.odoo.__WOWL_DEBUG__.root.env.services.menu
    if (menu && menu.getMenuAsTree) {
      const pick = (n, depth) => ({
        id: n.id, name: n.name, actionID: n.actionID, actionModel: n.actionModel, actionPath: n.actionPath,
        webIconData: depth === 0 ? n.webIconData : false, webIconDataMimetype: n.webIconDataMimetype,
        childrenTree: (n.childrenTree || []).map((c) => pick(c, depth + 1)),
      })
      const root = menu.getMenuAsTree('root')
      const app = menu.getCurrentApp && menu.getCurrentApp()
      return { root: { id: 'root', childrenTree: root.childrenTree.map((a) => pick(a, 0)) }, appId: app ? app.id : null }
    }
    await new Promise((r) => setTimeout(r, 150))
  }
  return null
})()`

/**
 * Strip mode: the backend spans the full width (so its systray reaches the header's right end) and the
 * AI panel overlays it below the header. Its content is inset by the panel width instead, and any popup
 * that would open under the panel is nudged back into the visible area.
 */
const insetJs = (l: number, r: number) => `(() => {
  const root = document.documentElement
  root.style.setProperty('--vua-inset-l', '${l}px')
  root.style.setProperty('--vua-inset-r', '${r}px')
  window.__vuaInset = { l: ${l}, r: ${r} }
  if (!window.__vuaFit) {
    // runs from the observer callback (a microtask), not rAF: rAF pauses while the window is in background
    window.__vuaFit = () => {
      const { l, r } = window.__vuaInset
      document.querySelectorAll('.o-dropdown--menu, .o_popover, .dropdown-menu.show').forEach((el) => {
        const cur = Number(el.dataset.vuaDx || 0)
        const w = el.offsetWidth
        const left = parseFloat(el.style.left)
        if (!w || Number.isNaN(left)) return
        const right = left + w
        const dx = right > innerWidth - r ? innerWidth - r - right : left < l ? l - left : 0
        if (dx !== cur) { el.dataset.vuaDx = String(dx); el.style.translate = dx ? dx + 'px 0' : '' }
      })
    }
    // popups are placed by a style write after mount, so watch style too; the dx guard ends the loop
    new MutationObserver(window.__vuaFit).observe(document.body, {
      childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class'],
    })
  }
  window.__vuaFit()
})()`

const TRAY_LEFT_JS = `(() => {
  const t = document.querySelector('.o_menu_systray')
  return t ? t.getBoundingClientRect().left : null
})()`

const READ_CURRENT_APP_JS = `(() => {
  const menu = window.odoo && window.odoo.__WOWL_DEBUG__ && window.odoo.__WOWL_DEBUG__.root
    && window.odoo.__WOWL_DEBUG__.root.env.services.menu
  const app = menu && menu.getCurrentApp && menu.getCurrentApp()
  return app ? app.id : null
})()`

const selectMenuJs = (id: number) => `(() => {
  const menu = window.odoo && window.odoo.__WOWL_DEBUG__ && window.odoo.__WOWL_DEBUG__.root
    && window.odoo.__WOWL_DEBUG__.root.env.services.menu
  if (!menu || !menu.selectMenu) return false
  menu.selectMenu(${id})
  return true
})()`

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace JSX {
    interface IntrinsicElements {
      webview: React.DetailedHTMLProps<
        React.HTMLAttributes<WebviewElement> & {
          src?: string
          partition?: string
          allowpopups?: boolean
        },
        WebviewElement
      >
    }
  }
}

function applyThemeAttr(theme: string): void {
  const root = document.documentElement
  if (theme === 'dark' || theme === 'light') {
    root.setAttribute('data-theme', theme)
  } else {
    root.removeAttribute('data-theme')
  }
}

function IconBackendHome() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <rect x="3" y="3" width="7" height="7" rx="1.5" />
      <rect x="14" y="3" width="7" height="7" rx="1.5" />
      <rect x="3" y="14" width="7" height="7" rx="1.5" />
      <rect x="14" y="14" width="7" height="7" rx="1.5" />
    </svg>
  )
}

function IconSync() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M20 7h-5V2" />
      <path d="M20 7a9 9 0 0 0-15.5-2.5" />
      <path d="M4 17h5v5" />
      <path d="M4 17a9 9 0 0 0 15.5 2.5" />
    </svg>
  )
}

function IconExternal() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
      <path d="M15 3h6v6" />
      <path d="M10 14L21 3" />
    </svg>
  )
}

export function ErpApp(): React.ReactElement {
  const webviewRef = useRef<WebviewElement | null>(null)
  const [status, setStatus] = useState<ErpAccountStatus>({
    hasInstance: false,
    isOnline: navigator.onLine,
    offlineCount: 0,
  })
  const [loading, setLoading] = useState(true)
  const [syncing, setSyncing] = useState(false)
  const [aiOpen, setAiOpen] = useState(true)
  const [lang, setLang] = useState('vi')
  const [menus, setMenus] = useState<SystemMenuNode[]>([])
  const [activeAppId, setActiveAppId] = useState<number>()
  const [menuDismiss, setMenuDismiss] = useState(0)
  const [stripReady, setStripReady] = useState(false)
  const [themeTick, setThemeTick] = useState(0)
  const stripCssKey = useRef<string | undefined>(undefined)
  const [trayReserve, setTrayReserve] = useState(0)

  const loadStatus = async () => {
    try {
      if (window.vuaErpApi) {
        const res = await window.vuaErpApi.getStatus()
        setStatus(res)
      }
    } catch (e) {
      console.error('[ErpApp] Failed to get status:', e)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadStatus()

    const handleOnline = () => {
      setStatus((prev) => ({ ...prev, isOnline: true }))
      void window.vuaErpApi?.syncOffline().then(() => void loadStatus())
    }
    const handleOffline = () => setStatus((prev) => ({ ...prev, isOnline: false }))
    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)

    const onTheme = (t: string) => {
      applyThemeAttr(t)
      setThemeTick((n) => n + 1)
    }
    void window.vuaErpApi?.getTheme?.().then(onTheme)
    const offTheme = window.vuaErpApi?.onThemeChanged?.(onTheme)

    void window.vuaErpApi?.getLanguage?.().then((l) => {
      if (l) setLang(l)
    })
    const offLang = window.vuaErpApi?.onLanguageChanged?.((l) => {
      if (l) setLang(l)
    })

    const applyPrefs = (p: AiPanelPrefs | null | undefined) => {
      applyAiPanelPrefs(p ?? { ...DEFAULT_AI_PANEL_PREFS, side: 'left' })
    }
    void window.vuaErpApi?.getAiPanelPrefs?.().then((p) => {
      applyPrefs(p ? { ...p, side: p.side || 'left' } : undefined)
    })
    const offPrefs = window.vuaErpApi?.onAiPanelPrefsChanged?.((p) => applyPrefs(p as AiPanelPrefs))

    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
      offTheme?.()
      offLang?.()
      offPrefs?.()
    }
  }, [])

  useEffect(() => {
    const wv = webviewRef.current
    if (!wv) return
    const onNavigate = () => {
      void wv
        .executeJavaScript(READ_CURRENT_APP_JS)
        .then((id) => setActiveAppId(typeof id === 'number' ? id : undefined))
        .catch(() => {})
    }
    const onFocus = () => setMenuDismiss((n) => n + 1)
    // a full load starts a new document without the strip CSS
    const onFullNavigate = () => {
      stripCssKey.current = undefined
      setStripReady(false)
    }
    wv.addEventListener('did-navigate', onFullNavigate)
    wv.addEventListener('did-navigate', onNavigate)
    wv.addEventListener('did-navigate-in-page', onNavigate)
    wv.addEventListener('focus', onFocus)
    return () => {
      wv.removeEventListener('did-navigate', onFullNavigate)
      wv.removeEventListener('did-navigate', onNavigate)
      wv.removeEventListener('did-navigate-in-page', onNavigate)
      wv.removeEventListener('focus', onFocus)
    }
  }, [status.hasInstance, status.backendUrl, status.instanceUrl])

  // Cached menu first (instant, works offline) — replaced by the live tree once the webview loads
  useEffect(() => {
    if (!status.hasInstance || !window.vuaErpApi?.loadMenus) return
    let alive = true
    void window.vuaErpApi.loadMenus().then((cached) => {
      if (alive && cached.ok && cached.apps.length)
        setMenus((cur) => (cur.length ? cur : cached.apps))
    })
    return () => {
      alive = false
    }
  }, [status.hasInstance, status.instanceUrl, status.email])

  // Live menu from the instance's own menu service on every page load; hide its top bar once read
  useEffect(() => {
    const wv = webviewRef.current
    if (!wv) return
    const onReady = () => {
      void wv
        .executeJavaScript(READ_MENUS_JS)
        .then((res: { root: WebclientMenuNode; appId: number | null } | null) => {
          const apps = buildMenuTreeFromWebclient(res?.root)
          if (apps.length === 0) return
          setMenus(apps)
          setActiveAppId(typeof res?.appId === 'number' ? res.appId : undefined)
          void wv
            .insertCSS?.(systrayStripCss())
            .then((key) => {
              stripCssKey.current = key
              setStripReady(true)
            })
            .catch(() => {})
          void window.vuaErpApi?.cacheMenus?.(apps)
        })
        .catch(() => {})
    }
    wv.addEventListener('dom-ready', onReady)
    return () => wv.removeEventListener('dom-ready', onReady)
  }, [status.hasInstance, status.backendUrl, status.instanceUrl])

  useEffect(() => {
    const wv = webviewRef.current
    if (!wv || !stripReady) return
    const panel = document.querySelector('.copilot')
    const push = () => {
      const w = panel ? Math.round(panel.getBoundingClientRect().width) : 0
      const right = document.documentElement.dataset.aiPanelSide === 'right'
      void wv.executeJavaScript(insetJs(right ? 0 : w, right ? w : 0)).catch(() => {})
    }
    push()
    const ro = new ResizeObserver(push)
    if (panel) ro.observe(panel)
    const mo = new MutationObserver(push)
    mo.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-ai-panel-side'],
    })
    return () => {
      ro.disconnect()
      mo.disconnect()
    }
  }, [stripReady, aiOpen])

  // keep header items clear of the systray that shows through on the right
  useEffect(() => {
    const wv = webviewRef.current
    if (!wv || !stripReady) return setTrayReserve(0)
    let timer: ReturnType<typeof setTimeout> | undefined
    const measureNow = () => {
      void wv
        .executeJavaScript(TRAY_LEFT_JS)
        .then((left: number | null) => {
          if (typeof left !== 'number') return
          const r = wv.getBoundingClientRect()
          setTrayReserve(Math.max(0, Math.round(window.innerWidth - (r.left + left)) + 8))
        })
        .catch(() => {})
    }
    // the guest re-lays out its bar after the host resize lands, so measure once it has settled
    const measure = () => {
      clearTimeout(timer)
      timer = setTimeout(measureNow, 250)
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(wv)
    wv.addEventListener('did-navigate-in-page', measure)
    return () => {
      clearTimeout(timer)
      ro.disconnect()
      wv.removeEventListener('did-navigate-in-page', measure)
    }
  }, [stripReady])

  // theme switch: repaint the systray strip with the new token values
  useEffect(() => {
    const wv = webviewRef.current
    const old = stripCssKey.current
    if (!wv || !old || !wv.insertCSS) return
    void wv.removeInsertedCSS?.(old)
    void wv.insertCSS(systrayStripCss()).then((key) => {
      stripCssKey.current = key
    })
  }, [themeTick])

  const targetBackendUrl = status.backendUrl || resolveSystemBackendUrl(status.instanceUrl)

  const handleReload = useCallback(() => {
    if (webviewRef.current && typeof webviewRef.current.reload === 'function') {
      webviewRef.current.reload()
      return
    }
    void window.vuaErpApi?.reload()
  }, [])

  const handleBackendHome = useCallback(() => {
    if (webviewRef.current && targetBackendUrl) {
      webviewRef.current.src = targetBackendUrl
    }
  }, [targetBackendUrl])

  const handleSync = useCallback(async (): Promise<ErpSyncResult> => {
    setSyncing(true)
    try {
      const res = await window.vuaErpApi?.syncOffline()
      await loadStatus()
      return res ?? { success: true, syncedCount: 0 }
    } finally {
      setSyncing(false)
    }
  }, [])

  const aiDeps: ErpAiDeps = useMemo(
    () => ({
      getScreenContext: async (): Promise<ErpScreenContext> => {
        const wv = webviewRef.current
        if (!wv || typeof wv.executeJavaScript !== 'function') {
          return {
            url: targetBackendUrl || '',
            title: '',
            hashParams: {},
            breadcrumbs: [],
            visibleText: 'WebView chưa sẵn sàng.',
          }
        }
        return wv.executeJavaScript(`(() => {
          const hash = window.location.hash.replace(/^#/, '');
          const hashParams = {};
          for (const [k, v] of new URLSearchParams(hash)) hashParams[k] = v;
          if (!hashParams.path && window.location.pathname) {
            hashParams.path = window.location.pathname;
          }
          const breadcrumbs = Array.from(document.querySelectorAll('.o_breadcrumb li, .breadcrumb-item'))
            .map(el => (el.textContent || '').trim()).filter(Boolean);
          const root = document.querySelector('.o_action_manager, .o_content, main') || document.body;
          const visibleText = ((root && root.innerText) || '').trim().slice(0, 6000);
          return {
            url: window.location.href,
            title: document.title,
            hashParams,
            breadcrumbs,
            visibleText
          };
        })()`)
      },
      navigateBackend: async (pathOrHash: string): Promise<string> => {
        const wv = webviewRef.current
        if (!status.instanceUrl || !wv) return targetBackendUrl || ''
        const origin = new URL(status.instanceUrl).origin
        let nextUrl = targetBackendUrl || `${origin}/web`
        const clean = pathOrHash.trim()
        if (clean.startsWith('#')) {
          nextUrl = `${origin}/web${clean}`
        } else if (clean.startsWith('/web') || clean.startsWith('/odoo')) {
          nextUrl = `${origin}${clean}`
        } else if (clean.startsWith('http://') || clean.startsWith('https://')) {
          const u = new URL(clean)
          if (
            u.origin === origin &&
            (u.pathname.startsWith('/web') || u.pathname.startsWith('/odoo'))
          ) {
            nextUrl = u.toString()
          }
        }
        const currentUrl = typeof wv.getURL === 'function' ? wv.getURL() : ''
        if (currentUrl === nextUrl && typeof wv.reload === 'function') {
          wv.reload()
        } else if (typeof wv.executeJavaScript === 'function') {
          await wv
            .executeJavaScript(`window.location.href = ${JSON.stringify(nextUrl)}`)
            .catch(() => {
              wv.src = nextUrl
            })
        } else {
          wv.src = nextUrl
        }
        return nextUrl
      },
      reloadWebview: handleReload,
      syncOffline: handleSync,
      callSystemRpc: async (req) => {
        if (!window.vuaErpApi?.callSystemRpc) {
          return { ok: false, error: 'Bridge System RPC chưa được khởi tạo.' }
        }
        return window.vuaErpApi.callSystemRpc(req)
      },
    }),
    [handleReload, handleSync, status.instanceUrl, targetBackendUrl],
  )

  return (
    <div
      className={`erp-root${stripReady && status.isOnline ? ' strip' : ''}`}
      style={{ '--erp-ribbon-h': `${RIBBON_H}px` } as React.CSSProperties}
    >
      <header
        className="erp-ribbon"
        role="toolbar"
        aria-label="Thanh công cụ VuaHeThong Pro"
        style={{ paddingRight: Math.max(12, trayReserve) }}
      >
        <button
          type="button"
          className={`rb-big ai-entry${aiOpen ? ' active' : ''}`}
          disabled={!status.hasInstance}
          onClick={() => setAiOpen((v) => !v)}
          data-tip="Mở / ẩn trợ lý Genspark AI"
          aria-label="Genspark AI"
        >
          <span className="rb-big-icon">
            <VuaAiMark size={26} />
          </span>
          <span>Genspark AI</span>
        </button>

        {status.hasInstance && (
          <>
            <div className="rb-sep" />
            <SystemMenuBar
              apps={menus}
              activeAppId={activeAppId}
              dismissSignal={menuDismiss}
              onOpen={(node) => {
                const wv = webviewRef.current
                const fallback = () => {
                  const hash = menuTargetHash(node)
                  if (hash) void aiDeps.navigateBackend(hash)
                }
                if (!wv) return fallback()
                // the instance's own menu service: same routing as clicking its navbar, every version
                void wv
                  .executeJavaScript(selectMenuJs(node.id))
                  .then((ok) => {
                    if (!ok) return fallback()
                    setActiveAppId(node.appId)
                  })
                  .catch(fallback)
              }}
            />
            <div className="rb-sep erp-tools-sep" />
            <div
              className="erp-ribbon-group erp-tools"
              role="group"
              aria-label="Công cụ VuaHeThong Pro"
            >
              <button
                type="button"
                className="rb-big"
                onClick={handleBackendHome}
                data-tip="Trang chính VuaHeThong Backend (/web)"
              >
                <span className="rb-big-icon">
                  <IconBackendHome />
                </span>
                <span>Backend</span>
              </button>
              <button
                type="button"
                className="rb-big"
                disabled={syncing || !status.isOnline}
                onClick={() => {
                  // header button: push the offline queue, refresh the local cache, then show the fresh server state
                  void handleSync().finally(handleReload)
                }}
                data-tip="Đồng bộ dữ liệu mới nhất và tải lại"
              >
                <span className="rb-big-icon">
                  <IconSync />
                </span>
                <span>
                  {syncing
                    ? 'Đang đồng bộ'
                    : status.offlineCount > 0
                      ? `Đồng bộ (${status.offlineCount})`
                      : 'Đồng bộ'}
                </span>
              </button>
              <button
                type="button"
                className="rb-big"
                onClick={() => void window.vuaErpApi?.openInBrowser(webviewRef.current?.getURL())}
                data-tip="Mở trang hiện tại trên trình duyệt (tự đăng nhập)"
              >
                <span className="rb-big-icon">
                  <IconExternal />
                </span>
                <span>Mở trình duyệt</span>
              </button>
            </div>
          </>
        )}
      </header>

      {!status.isOnline && status.hasInstance && (
        <div className="erp-offline-banner">
          <span>
            <strong>Chế độ Ngoại tuyến</strong>: Đang phục vụ từ bộ nhớ đệm cục bộ (
            {status.cachedCount ?? 0} bản ghi) và lưu tạm thao tác mới vào hàng đợi.
          </span>
          {status.offlineCount > 0 && <span>Chờ đồng bộ: {status.offlineCount} thao tác</span>}
        </div>
      )}

      <div className="erp-workspace">
        {status.hasInstance && (
          <ErpAiPanel isOpen={aiOpen} onClose={() => setAiOpen(false)} deps={aiDeps} lang={lang} />
        )}

        <main className="erp-content">
          {loading ? (
            <div className="erp-empty-state">
              <p>Đang tải cấu hình VuaHeThong Pro...</p>
            </div>
          ) : status.hasInstance && targetBackendUrl ? (
            <webview
              ref={webviewRef}
              className="erp-webview"
              src={targetBackendUrl}
              partition="persist:vua-erp"
              allowpopups={true}
            />
          ) : (
            <div className="erp-empty-state">
              <div className="erp-empty-card">
                <h2 className="erp-empty-title">Phân hệ VuaHeThong Pro</h2>
                <p className="erp-empty-desc">
                  Tính năng kết nối VuaHeThong Client Instance SaaS chỉ dành cho tài khoản đã kích
                  hoạt gói VuaHeThong Pro.
                  <br />
                  <br />
                  Vui lòng đăng nhập tài khoản khách hàng từ hệ sinh thái{' '}
                  <strong>360 CORP / VuaHeThong.net</strong> để tự động kết nối và đồng bộ dữ liệu.
                </p>
                <button
                  type="button"
                  className="erp-primary-btn"
                  onClick={() => {
                    window.open('https://vuahethong.net', '_blank')
                  }}
                >
                  Tìm hiểu thêm tại VuaHeThong.net
                </button>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  )
}
