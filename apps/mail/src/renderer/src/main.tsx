import React from 'react'
import ReactDOM from 'react-dom/client'
import { htmlDir, htmlLang, type Lang } from '@genoffice/i18n'
import '@genoffice/ui/tokens.css'
import '@genoffice/ui/screentip.css'
import '@genoffice/ui/ai-model-picker.css'
import '@genoffice/ui/ai-queue-strip.css'
import '@genoffice/ui/ai-usage.css'
import '@genoffice/ui/ai-skills.css'
import '@genoffice/ui/dropdown.css'
import '@genoffice/ui/markdown.css'
import '@genoffice/ui/ai-panel-prefs.css'
import '@genoffice/ui/ai-scope-quote.css'
import { applyAiPanelPrefs, installScreenTips } from '@genoffice/ui'
import { App } from './App'
import { PopoutEmailWindow } from './components/detail/PopoutEmailWindow'

installScreenTips()

function applyTheme(theme: 'light' | 'dark' | 'system'): void {
  if (theme === 'system') document.documentElement.removeAttribute('data-theme')
  else document.documentElement.setAttribute('data-theme', theme)
}

function applyLanguage(lang: Lang): void {
  document.documentElement.lang = htmlLang(lang)
  document.documentElement.dir = htmlDir(lang)
}

class MailErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { error: Error | null }
> {
  state: { error: Error | null } = { error: null }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  render() {
    if (this.state.error) {
      return (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            height: '100vh',
            padding: '24px',
            gap: '12px',
            background: 'var(--surface)',
            color: 'var(--text-primary)',
            fontFamily: 'system-ui, -apple-system, sans-serif',
          }}
        >
          <div style={{ fontSize: '15px', fontWeight: 600 }}>
            VuaOffice Mail gặp lỗi hiển thị tạm thời
          </div>
          <div style={{ fontSize: '12px', color: 'var(--text-muted)', maxWidth: '480px', textAlign: 'center' }}>
            {this.state.error.message}
          </div>
          <button
            type="button"
            onClick={() => this.setState({ error: null })}
            style={{
              padding: '7px 14px',
              borderRadius: '6px',
              border: '1px solid var(--border)',
              background: 'var(--accent)',
              color: 'var(--surface)',
              fontSize: '12.5px',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Khôi phục giao diện
          </button>
        </div>
      )
    }
    return this.props.children
  }
}

void (async () => {
  const [lang, theme] = await Promise.all([
    window.vuaMail?.getLanguage?.().catch(() => 'vi' as Lang) ?? Promise.resolve('vi' as Lang),
    window.vuaMail?.getTheme?.().catch(() => 'system' as const) ??
      Promise.resolve('system' as const),
  ])
  applyLanguage(lang)
  applyTheme(theme)
  window.vuaMail?.onThemeChanged?.(applyTheme)
  window.vuaMail?.onLanguageChanged?.(applyLanguage)
  await window.vuaMail
    ?.getAiPanelPrefs?.()
    .then(applyAiPanelPrefs)
    .catch(() => {})
  window.vuaMail?.onAiPanelPrefsChanged?.(applyAiPanelPrefs)

  const popoutEmailId = new URLSearchParams(window.location.search).get('popoutEmailId')

  const root = ReactDOM.createRoot(document.getElementById('root') as HTMLElement)
  root.render(
    <React.StrictMode>
      <MailErrorBoundary>
        {popoutEmailId ? <PopoutEmailWindow emailId={popoutEmailId} /> : <App />}
      </MailErrorBoundary>
    </React.StrictMode>,
  )
})()
