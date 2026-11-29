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
