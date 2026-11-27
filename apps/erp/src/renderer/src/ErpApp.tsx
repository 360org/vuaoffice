import React, { useEffect, useRef, useState } from 'react'
import type { ErpAccountStatus, VuaErpApi } from '../../shared/types'
import { resolveOdooBackendUrl } from '../../shared/url'
import './styles.css'

interface WebviewElement extends HTMLElement {
  src: string
  partition?: string
  allowpopups?: boolean
  reload(): void
}

declare global {
  interface Window {
    vuaErpApi?: VuaErpApi
  }
  namespace JSX {
    interface IntrinsicElements {
      webview: React.DetailedHTMLProps<
        React.HTMLAttributes<WebviewElement> & {
          src?: string
          partition?: string
          allowpopups?: string | boolean
        },
        WebviewElement
      >
    }
  }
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

    const handleOnline = () => setStatus((prev) => ({ ...prev, isOnline: true }))
    const handleOffline = () => setStatus((prev) => ({ ...prev, isOnline: false }))

    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)

    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }, [])

  const handleReload = () => {
    if (webviewRef.current && typeof webviewRef.current.reload === 'function') {
      webviewRef.current.reload()
      return
    }
    void window.vuaErpApi?.reload()
  }

  const handleOpenBrowser = () => {
    void window.vuaErpApi?.openInBrowser()
  }

  const handleSync = async () => {
    setSyncing(true)
    try {
      await window.vuaErpApi?.syncOffline()
      await loadStatus()
    } finally {
      setSyncing(false)
    }
  }

  const targetBackendUrl = status.backendUrl || resolveOdooBackendUrl(status.instanceUrl)
  const instanceHostname = status.instanceUrl ? new URL(status.instanceUrl).hostname : ''

  return (
    <div className="erp-container">
      <header className="erp-toolbar">
        <div className="erp-toolbar-left">
          <div className="erp-brand-title">
            <span>VuaHeThong Pro</span>
            <span className={`erp-badge ${status.hasInstance ? 'erp-badge-pro' : 'erp-badge-disabled'}`}>
              {status.hasInstance ? 'Enterprise' : 'Chưa kích hoạt'}
            </span>
          </div>

          {instanceHostname && (
            <span className="erp-instance-tag">
              🌐 {instanceHostname}
            </span>
          )}

          <div className="erp-status-indicator">
            <span className={`erp-dot ${status.isOnline ? 'erp-dot-online' : 'erp-dot-offline'}`} />
            <span>{status.isOnline ? 'Trực tuyến' : 'Ngoại tuyến (Offline)'}</span>
          </div>
        </div>

        <div className="erp-toolbar-right">
          {status.hasInstance && (
            <>
              <button
                type="button"
                className="erp-btn"
                onClick={handleSync}
                disabled={syncing || !status.isOnline}
              >
                {syncing ? 'Đang đồng bộ...' : '🔄 Đồng bộ vi sai'}
              </button>

              <button
                type="button"
                className="erp-btn"
                onClick={handleReload}
                title="Làm mới trang"
              >
                Tải lại
              </button>

              <button
                type="button"
                className="erp-btn erp-btn-primary"
                onClick={handleOpenBrowser}
                title="Mở trên trình duyệt web"
              >
                Mở web ↗
              </button>
            </>
          )}
        </div>
      </header>

      {!status.isOnline && status.hasInstance && (
        <div className="erp-offline-banner">
          <span>
            ⚠️ <strong>Chế độ Ngoại tuyến</strong>: Hệ thống đang lưu tạm các bản ghi và thay đổi vào bộ nhớ đệm SQLite cục bộ. Khi có mạng trở lại, dữ liệu sẽ tự động đồng bộ lên Client Instance mà không bị xung đột số thứ tự.
          </span>
          {status.offlineCount > 0 && (
            <span>Đang chờ đồng bộ: {status.offlineCount} bản ghi</span>
          )}
        </div>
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
              <div className="erp-empty-icon">🏢</div>
              <h2 className="erp-empty-title">Phân hệ VuaHeThong Pro</h2>
              <p className="erp-empty-desc">
                Tính năng kết nối Odoo Client Instance SaaS chỉ dành cho tài khoản đã kích hoạt gói VuaHeThong Pro.
                <br /><br />
                Vui lòng đăng nhập tài khoản khách hàng từ hệ sinh thái <strong>360 CORP / VuaHeThong.net</strong> để tự động kết nối và đồng bộ dữ liệu.
              </p>
              <button
                type="button"
                className="erp-btn erp-btn-primary"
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
  )
}
