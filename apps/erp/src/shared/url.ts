/**
 * Resolve an Odoo instance base URL to its Backend entry URL (`/web`).
 * Preserves explicit backend paths (`/web`, `/odoo`, `/web/login`, etc.).
 * Works across Odoo v14–v19 without falling back to the public Website root `/`.
 */
export function resolveOdooBackendUrl(rawUrl?: string): string | undefined {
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
