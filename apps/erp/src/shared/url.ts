/**
 * Classification of link navigation inside the VuaHeThong Pro <webview>:
 * - `internal`: same origin as the configured ERP instance -> load inside the <webview>
 * - `external`: third-party http(s) origin or mailto: -> open in the OS default browser
 * - `ignore`: empty, about:blank, or disallowed scheme (javascript:, file:, data:, ...)
 */
export type ErpLinkDecision =
  | { kind: 'internal'; url: string; redirected: boolean }
  | { kind: 'external'; url: string }
  | { kind: 'ignore' }

function tryOrigin(rawUrl?: string): string {
  const trimmed = rawUrl?.trim()
  if (!trimmed) return ''
  try {
    return new URL(trimmed).origin
  } catch {
    return ''
  }
}

export function classifyErpNavigation(
  rawUrl: unknown,
  instanceUrl?: string,
  backendUrl?: string,
): ErpLinkDecision {
  if (typeof rawUrl !== 'string') return { kind: 'ignore' }
  const trimmed = rawUrl.trim()
  if (!trimmed || trimmed.toLowerCase() === 'about:blank') return { kind: 'ignore' }

  const instanceOrigin = tryOrigin(instanceUrl)
  const resolvedBackend = backendUrl?.trim() || resolveSystemBackendUrl(instanceUrl)

  let parsed: URL
  try {
    parsed = new URL(trimmed, instanceOrigin || undefined)
  } catch {
    return { kind: 'ignore' }
  }

  if (parsed.protocol === 'mailto:') {
    return { kind: 'external', url: parsed.toString() }
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { kind: 'ignore' }
  }

  if (instanceOrigin && parsed.origin === instanceOrigin) {
    if (resolvedBackend) {
      if (parsed.pathname === '/' || parsed.pathname === '') {
        return { kind: 'internal', url: resolvedBackend, redirected: true }
      }
      if (parsed.pathname === '/web/login') {
        const redir = parsed.searchParams.get('redirect')
        if (!redir || redir === '/') {
          parsed.searchParams.set('redirect', new URL(resolvedBackend).pathname)
          return { kind: 'internal', url: parsed.toString(), redirected: true }
        }
      }
    }
    return { kind: 'internal', url: parsed.toString(), redirected: false }
  }

  return { kind: 'external', url: parsed.toString() }
}

/**
 * Resolve a system instance base URL to its Backend entry URL (`/web`).
 * Preserves explicit backend paths (`/web`, `/odoo`, `/web/login`, etc.).
 * Works across hệ thống v14–v20+ without falling back to the public Website root `/`.
 */
export function resolveSystemBackendUrl(rawUrl?: string): string | undefined {
  const trimmed = rawUrl?.trim()
  if (!trimmed) return undefined

  try {
    const url = new URL(trimmed)
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return undefined
    if (url.pathname === '' || url.pathname === '/') {
      url.pathname = '/web'
    }
    return url.toString()
  } catch {
    return undefined
  }
}

/**
 * Build an external browser launch URL that exchanges the desktop SSO token
 * for an authenticated browser session cookie and opens the current backend route.
 */
export function buildAutoLoginBrowserUrl(
  instanceUrl?: string,
  token?: string,
  currentUrl?: string,
): string | undefined {
  const backendUrl = resolveSystemBackendUrl(instanceUrl)
  if (!backendUrl) return undefined

  const base = new URL(backendUrl)
  let redirectPath = `${base.pathname}${base.search}${base.hash}` || '/web'

  if (currentUrl) {
    try {
      const cur = new URL(currentUrl)
      if (
        cur.origin === base.origin &&
        !cur.pathname.startsWith('/web/login') &&
        (cur.pathname === '/web' ||
          cur.pathname.startsWith('/web/') ||
          cur.pathname === '/odoo' ||
          cur.pathname.startsWith('/odoo/'))
      ) {
        redirectPath = `${cur.pathname}${cur.search}${cur.hash}`
      }
    } catch {
      // ignore invalid currentUrl and keep default backend path
    }
  }

  const trimmedToken = token?.trim()
  if (!trimmedToken) {
    return `${base.origin}${redirectPath}`
  }

  const target = new URL('/sso/session-login', base.origin)
  target.searchParams.set('token', trimmedToken)
  target.searchParams.set('redirect', redirectPath)
  return target.toString()
}
