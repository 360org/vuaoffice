import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { applyAiPanelPrefs, DEFAULT_AI_PANEL_PREFS, type AiPanelPrefs } from '@genoffice/ui'
import type { ErpAccountStatus, ErpSyncResult } from '../../shared/types'
import { resolveSystemBackendUrl } from '../../shared/url'
import { ErpAiPanel, VuaAiMark } from './ai/ErpAiPanel'
import type { ErpAiDeps, ErpScreenContext } from './ai/erp-skill'

interface WebviewElement extends HTMLElement {
  src: string
  partition?: string
  allowpopups?: boolean
  reload(): void
  goBack(): void
  goForward(): void
  canGoBack(): boolean
  canGoForward(): boolean
  getURL(): string
  loadURL?(url: string): Promise<void>
  executeJavaScript(code: string): Promise<any>
}

declare global {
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

function IconBack() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M15 18l-6-6 6-6" />
    </svg>
  )
}

function IconForward() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M9 18l6-6-6-6" />
    </svg>
  )
}

function IconBackendHome() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="3" y="3" width="7" height="7" rx="1.5" />
      <rect x="14" y="3" width="7" height="7" rx="1.5" />
      <rect x="3" y="14" width="7" height="7" rx="1.5" />
      <rect x="14" y="14" width="7" height="7" rx="1.5" />
    </svg>
  )
}

function IconReload() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M21 12a9 9 0 1 1-2.64-6.36" />
      <path d="M21 3v6h-6" />
    </svg>
  )
}

function IconSync() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M20 7h-5V2" />
      <path d="M20 7a9 9 0 0 0-15.5-2.5" />
      <path d="M4 17h5v5" />
      <path d="M4 17a9 9 0 0 0 15.5 2.5" />
    </svg>
  )
}

function IconExternal() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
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
  const [canBack, setCanBack] = useState(false)
  const [canForward, setCanForward] = useState(false)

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

    void window.vuaErpApi?.getTheme?.().then(applyThemeAttr)
    const offTheme = window.vuaErpApi?.onThemeChanged?.(applyThemeAttr)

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
    const offPrefs = window.vuaErpApi?.onAiPanelPrefsChanged?.((p) =>
      applyPrefs(p as AiPanelPrefs),
    )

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
    const syncNav = () => {
      try {
        setCanBack(typeof wv.canGoBack === 'function' ? wv.canGoBack() : false)
        setCanForward(typeof wv.canGoForward === 'function' ? wv.canGoForward() : false)
      } catch {}
    }
    wv.addEventListener('did-navigate', syncNav)
    wv.addEventListener('did-navigate-in-page', syncNav)
    wv.addEventListener('dom-ready', syncNav)
    return () => {
      wv.removeEventListener('did-navigate', syncNav)
      wv.removeEventListener('did-navigate-in-page', syncNav)
      wv.removeEventListener('dom-ready', syncNav)
    }
  }, [status.hasInstance, status.backendUrl, status.instanceUrl])

  const targetBackendUrl = status.backendUrl || resolveSystemBackendUrl(status.instanceUrl)
  const instanceHostname = status.instanceUrl ? new URL(status.instanceUrl).hostname : ''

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
          if (u.origin === origin && (u.pathname.startsWith('/web') || u.pathname.startsWith('/odoo'))) {
            nextUrl = u.toString()
          }
        }
        const currentUrl = typeof wv.getURL === 'function' ? wv.getURL() : ''
        if (currentUrl === nextUrl && typeof wv.reload === 'function') {
          wv.reload()
        } else if (typeof wv.executeJavaScript === 'function') {
          await wv.executeJavaScript(`window.location.href = ${JSON.stringify(nextUrl)}`).catch(() => {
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
    <div className="erp-root">
      <header className="erp-ribbon" role="toolbar" aria-label="Thanh công cụ VuaHeThong Pro">
        <div className="erp-ribbon-left">
          <button
            type="button"
            className={`rb-big ai-entry${aiOpen ? ' active' : ''}`}
            disabled={!status.hasInstance}
            onClick={() => setAiOpen((v) => !v)}
            data-tip="Mở / ẩn trợ lý VuaAI Pro"
            aria-label="VuaAI Pro"
          >
            <span className="rb-big-icon">
              <VuaAiMark size={26} />
            </span>
            <span>VuaAI Pro</span>
          </button>

          {status.hasInstance && (
            <>
              <div className="rb-sep" />
              <div className="erp-ribbon-group">
                <button
                  type="button"
                  className="rb-btn"
                  disabled={!canBack}
                  onClick={() => webviewRef.current?.goBack()}
                  data-tip="Quay lại"
                  aria-label="Quay lại"
                >
                  <IconBack />
                </button>
                <button
                  type="button"
                  className="rb-btn"
                  disabled={!canForward}
                  onClick={() => webviewRef.current?.goForward()}
                  data-tip="Tiến tới"
                  aria-label="Tiến tới"
                >
                  <IconForward />
                </button>
                <button
                  type="button"
                  className="rb-btn"
                  onClick={handleReload}
                  data-tip="Tải lại Backend"
                  aria-label="Tải lại"
                >
                  <IconReload />
                </button>
              </div>

              <div className="rb-sep" />
              <div className="erp-ribbon-group">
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
                  onClick={() => void handleSync()}
                  data-tip="Đồng bộ vi sai ngoại tuyến"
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
                  onClick={() => void window.vuaErpApi?.openInBrowser()}
                  data-tip="Mở Backend trên trình duyệt"
                >
                  <span className="rb-big-icon">
                    <IconExternal />
                  </span>
                  <span>Mở web</span>
                </button>
              </div>
            </>
          )}
        </div>

        <div className="erp-ribbon-right">
          {instanceHostname && (
            <span className="erp-status-chip" title={targetBackendUrl}>
              <span className={`erp-dot ${status.isOnline ? 'online' : 'offline'}`} />
              <span>{instanceHostname}</span>
            </span>
          )}
        </div>
      </header>

      {!status.isOnline && status.hasInstance && (
        <div className="erp-offline-banner">
          <span>
            <strong>Chế độ Ngoại tuyến</strong>: Đang phục vụ từ bộ nhớ đệm cục bộ ({status.cachedCount ?? 0} bản ghi) và lưu tạm thao tác mới vào hàng đợi.
          </span>
          {status.offlineCount > 0 && <span>Chờ đồng bộ: {status.offlineCount} thao tác</span>}
        </div>
      )}

      <div className="erp-workspace">
        {status.hasInstance && (
          <ErpAiPanel
            isOpen={aiOpen}
            onClose={() => setAiOpen(false)}
            deps={aiDeps}
            lang={lang}
          />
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
                  Tính năng kết nối VuaHeThong Client Instance SaaS chỉ dành cho tài khoản đã kích hoạt gói VuaHeThong Pro.
                  <br />
                  <br />
                  Vui lòng đăng nhập tài khoản khách hàng từ hệ sinh thái <strong>360 CORP / VuaHeThong.net</strong> để tự động kết nối và đồng bộ dữ liệu.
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
