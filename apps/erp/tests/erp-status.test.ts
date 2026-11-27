import { describe, expect, it } from 'vitest'
import type { ErpAccountStatus } from '../src/shared/types'
import { resolveOdooBackendUrl } from '../src/shared/url'

describe('ErpAccountStatus & Backend URL logic', () => {
  it('identifies active instance when instanceUrl is present', () => {
    const status: ErpAccountStatus = {
      hasInstance: true,
      instanceUrl: 'https://salemoptical.vn',
      backendUrl: resolveOdooBackendUrl('https://salemoptical.vn'),
      plan: 'erp_pro',
      isOnline: true,
      offlineCount: 0,
    }
    expect(status.hasInstance).toBe(true)
    expect(status.instanceUrl).toBe('https://salemoptical.vn')
    expect(status.backendUrl).toBe('https://salemoptical.vn/web')
  })

  it('marks inactive/disabled when hasInstance is false', () => {
    const status: ErpAccountStatus = {
      hasInstance: false,
      isOnline: true,
      offlineCount: 0,
    }
    expect(status.hasInstance).toBe(false)
    expect(status.instanceUrl).toBeUndefined()
  })

  it('appends /web to bare origin URL so website frontend is never loaded', () => {
    expect(resolveOdooBackendUrl('https://vuahethong.net')).toBe('https://vuahethong.net/web')
  })

  it('appends /web to origin URL with trailing slash', () => {
    expect(resolveOdooBackendUrl('https://vuahethong.net/')).toBe('https://vuahethong.net/web')
  })

  it('preserves explicit /web backend path', () => {
    expect(resolveOdooBackendUrl('https://vuahethong.net/web')).toBe('https://vuahethong.net/web')
  })

  it('preserves explicit /odoo backend path', () => {
    expect(resolveOdooBackendUrl('https://vuahethong.net/odoo')).toBe('https://vuahethong.net/odoo')
  })

  it('preserves backend path with query parameters or hash', () => {
    expect(resolveOdooBackendUrl('https://erp.company.vn/web?debug=1#home')).toBe(
      'https://erp.company.vn/web?debug=1#home',
    )
  })

  it('supports http localhost dev instances', () => {
    expect(resolveOdooBackendUrl('http://localhost:8069')).toBe('http://localhost:8069/web')
  })

  it('trims surrounding whitespace before resolving', () => {
    expect(resolveOdooBackendUrl('  https://vuahethong.net  ')).toBe('https://vuahethong.net/web')
  })

  it('returns undefined for empty or undefined input', () => {
    expect(resolveOdooBackendUrl(undefined)).toBeUndefined()
    expect(resolveOdooBackendUrl('')).toBeUndefined()
    expect(resolveOdooBackendUrl('   ')).toBeUndefined()
  })

  it('rejects invalid URLs or non-http(s) protocols', () => {
    expect(resolveOdooBackendUrl('not-a-url')).toBeUndefined()
    expect(resolveOdooBackendUrl('javascript:alert(1)')).toBeUndefined()
    expect(resolveOdooBackendUrl('file:///etc/passwd')).toBeUndefined()
  })
})
