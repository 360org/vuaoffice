import { describe, expect, it, vi } from 'vitest'
import type { ErpAccountStatus } from '../src/shared/types'
import { resolveOdooBackendUrl } from '../src/shared/url'
import { createErpSkill } from '../src/renderer/src/ai/erp-skill'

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

describe('createErpSkill tools', () => {
  const makeSkill = () => {
    const reloadWebview = vi.fn()
    const skill = createErpSkill({
      getScreenContext: async () => ({
        url: 'https://vuahethong.net/web#model=sale.order&id=10',
        title: 'SO0010',
        hashParams: { model: 'sale.order', id: '10' },
        breadcrumbs: ['Đơn bán hàng', 'SO0010'],
        visibleText: 'Khách hàng: Công ty 360',
      }),
      navigateBackend: async (target) => `https://vuahethong.net${target.startsWith('#') ? `/web${target}` : target}`,
      reloadWebview,
      syncOffline: async () => ({ success: true, syncedCount: 2 }),
    })
    return { skill, reloadWebview }
  }

  it('reads current Odoo screen context via erp_get_screen_context', async () => {
    const { skill } = makeSkill()
    const res = await skill.executeTool({ id: '1', name: 'erp_get_screen_context', input: {} })
    expect(res.isError).toBeUndefined()
    expect(res.output).toContain('sale.order')
    expect(res.output).toContain('SO0010')
  })

  it('navigates backend cleanly and rejects empty target', async () => {
    const { skill } = makeSkill()
    const err = await skill.executeTool({ id: '2', name: 'erp_navigate', input: { target: '   ' } })
    expect(err.isError).toBe(true)

    const ok = await skill.executeTool({
      id: '3',
      name: 'erp_navigate',
      input: { target: '#model=purchase.order&view_type=list' },
    })
    expect(ok.isError).toBeUndefined()
    expect(ok.output).toContain('purchase.order')
  })

  it('reloads webview and runs offline sync tools', async () => {
    const { skill, reloadWebview } = makeSkill()
    const rel = await skill.executeTool({ id: '4', name: 'erp_reload', input: {} })
    expect(reloadWebview).toHaveBeenCalledTimes(1)
    expect(rel.isError).toBeUndefined()

    const sync = await skill.executeTool({ id: '5', name: 'erp_sync_offline', input: {} })
    expect(sync.output).toContain('"syncedCount":2')
  })
})
