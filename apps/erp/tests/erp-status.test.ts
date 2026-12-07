import { describe, expect, it, vi } from 'vitest'
import type { ErpAccountStatus, SystemRpcRequest, SystemRpcResponse } from '../src/shared/types'
import {
  buildAutoLoginBrowserUrl,
  classifyErpNavigation,
  resolveSystemBackendUrl,
} from '../src/shared/url'
import {
  callSystemKw,
  clearRpcTransportCache,
  validateRpcRequest,
  type SystemFetchLike,
} from '../src/main/system-rpc'
import { createErpSkill } from '../src/renderer/src/ai/erp-skill'

describe('ErpAccountStatus & Backend URL logic', () => {
  it('identifies active instance when instanceUrl is present', () => {
    const status: ErpAccountStatus = {
      hasInstance: true,
      instanceUrl: 'https://salemoptical.vn',
      backendUrl: resolveSystemBackendUrl('https://salemoptical.vn'),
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
    expect(resolveSystemBackendUrl('https://vuahethong.net')).toBe('https://vuahethong.net/web')
  })

  it('appends /web to origin URL with trailing slash', () => {
    expect(resolveSystemBackendUrl('https://vuahethong.net/')).toBe('https://vuahethong.net/web')
  })

  it('preserves explicit /web and /odoo backend paths', () => {
    expect(resolveSystemBackendUrl('https://vuahethong.net/web')).toBe('https://vuahethong.net/web')
    expect(resolveSystemBackendUrl('https://vuahethong.net/odoo')).toBe(
      'https://vuahethong.net/odoo',
    )
  })

  it('preserves backend path with query parameters or hash', () => {
    expect(resolveSystemBackendUrl('https://erp.company.vn/web?debug=1#home')).toBe(
      'https://erp.company.vn/web?debug=1#home',
    )
  })

  it('supports http localhost dev instances and trims whitespace', () => {
    expect(resolveSystemBackendUrl('http://localhost:8069')).toBe('http://localhost:8069/web')
    expect(resolveSystemBackendUrl('  https://vuahethong.net  ')).toBe('https://vuahethong.net/web')
  })

  it('returns undefined for empty or invalid URLs', () => {
    expect(resolveSystemBackendUrl(undefined)).toBeUndefined()
    expect(resolveSystemBackendUrl('')).toBeUndefined()
    expect(resolveSystemBackendUrl('not-a-url')).toBeUndefined()
    expect(resolveSystemBackendUrl('javascript:alert(1)')).toBeUndefined()
    expect(resolveSystemBackendUrl('file:///etc/passwd')).toBeUndefined()
  })

  it('builds auto-login browser URL via /sso/session-login preserving current backend path', () => {
    const url = buildAutoLoginBrowserUrl(
      'https://vuahethong.net',
      'tok.abc',
      'https://vuahethong.net/odoo/crm',
    )
    expect(url).toBe(
      'https://vuahethong.net/sso/session-login?token=tok.abc&redirect=%2Fodoo%2Fcrm',
    )

    const fallback = buildAutoLoginBrowserUrl(
      'https://vuahethong.net',
      'tok.abc',
      'https://evil.com/phish',
    )
    expect(fallback).toBe('https://vuahethong.net/sso/session-login?token=tok.abc&redirect=%2Fweb')

    const noToken = buildAutoLoginBrowserUrl('https://vuahethong.net', undefined)
    expect(noToken).toBe('https://vuahethong.net/web')
  })
})

describe('System JSON-RPC client (system-rpc.ts)', () => {
  it('falls back seamlessly from /web/dataset/call_kw to v19+/v20+ /json/2/ endpoint on 404', async () => {
    clearRpcTransportCache()
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 404,
        headers: { get: () => 'text/html' },
        json: async () => null,
        text: async () => '',
      })
      .mockResolvedValueOnce({
        ok: false,
        status: 404,
        headers: { get: () => 'text/html' },
        json: async () => null,
        text: async () => '',
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: { get: () => 'application/json' },
        json: async () => [{ id: 101, name: 'Khách System v20' }],
        text: async () => '',
      })

    const res = await callSystemKw({
      instanceUrl: 'https://future-sys20.example.com',
      httpClient: { fetch: fetchMock },
      req: {
        model: 'res.partner',
        method: 'search_read',
        args: [[['name', 'ilike', 'System']]],
        kwargs: { fields: ['id', 'name'], limit: 5 },
      },
      bearerToken: 'tok_test',
    })

    expect(res).toEqual({ ok: true, result: [{ id: 101, name: 'Khách System v20' }] })
    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(fetchMock.mock.calls[2]?.[0]).toBe(
      'https://future-sys20.example.com/json/2/res.partner/search_read',
    )
  })

  it('validates model names and blocks unsafe methods like unlink', () => {
    expect(validateRpcRequest({ model: 'crm.lead', method: 'create' })).toBeNull()
    expect(validateRpcRequest({ model: 'bad model!', method: 'create' })).toContain('model')
    expect(validateRpcRequest({ model: 'crm.lead', method: 'unlink' })).toContain('bị chặn')
    expect(validateRpcRequest({ model: 'crm.lead', method: 'sudo' })).toContain('bị chặn')
    expect(validateRpcRequest({ model: 'crm.lead', method: '123bad' })).toContain('method')
  })

  it('calls /web/dataset/call_kw and returns result on success', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: { get: () => 'application/json; charset=utf-8' },
      json: async () => ({ jsonrpc: '2.0', id: null, result: 3538 }),
      text: async () => '',
    })
    const httpClient: SystemFetchLike = { fetch: fetchMock }

    const res = await callSystemKw<number>({
      instanceUrl: 'https://vuahethong.net/web',
      httpClient,
      req: {
        model: 'crm.lead',
        method: 'create',
        args: [{ name: 'Domain mới', type: 'opportunity' }],
      },
    })

    expect(res).toEqual({ ok: true, result: 3538 })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'https://vuahethong.net/web/dataset/call_kw/crm.lead/create',
    )
  })

  it('extracts Odoo validation error message cleanly', async () => {
    const httpClient: SystemFetchLike = {
      fetch: vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        headers: { get: () => 'application/json' },
        json: async () => ({
          jsonrpc: '2.0',
          error: {
            code: 200,
            message: 'System Server Error',
            data: { name: 'odoo.exceptions.ValidationError', message: 'Thiếu tên khách hàng' },
          },
        }),
        text: async () => '',
      }),
    }

    const res = await callSystemKw({
      instanceUrl: 'https://vuahethong.net',
      httpClient,
      req: { model: 'crm.lead', method: 'create', args: [{}] },
    })

    expect(res.ok).toBe(false)
    expect(res.error).toBe('Thiếu tên khách hàng')
  })

  it('retries once after refreshing SSO session on SessionExpiredException', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: { get: () => 'application/json' },
        json: async () => ({
          jsonrpc: '2.0',
          error: {
            code: 100,
            data: { name: 'odoo.http.SessionExpiredException', message: 'Session expired' },
          },
        }),
        text: async () => '',
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: { get: () => 'application/json' },
        json: async () => ({ jsonrpc: '2.0', result: [{ id: 472, name: 'Vũng Tàu' }] }),
        text: async () => '',
      })

    const refreshSession = vi.fn().mockResolvedValue(true)
    const res = await callSystemKw({
      instanceUrl: 'https://vuahethong.net',
      httpClient: { fetch: fetchMock },
      req: { model: 'res.partner', method: 'search_read', args: [[['name', 'ilike', 'Vũng Tàu']]] },
      refreshSession,
    })

    expect(refreshSession).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(res).toEqual({ ok: true, result: [{ id: 472, name: 'Vũng Tàu' }] })
  })
})

describe('createErpSkill direct-execution tools', () => {
  const makeSkill = (rpcImpl?: (req: SystemRpcRequest) => Promise<SystemRpcResponse<any>>) => {
    const reloadWebview = vi.fn()
    const navigateBackend = vi.fn(
      async (target: string) =>
        `https://vuahethong.net${target.startsWith('#') ? `/web${target}` : target}`,
    )
    const callSystemRpc = vi.fn(
      rpcImpl ??
        (async (req: SystemRpcRequest): Promise<SystemRpcResponse<any>> => {
          if (req.method === 'search_read')
            return { ok: true, result: [{ id: 472, name: 'CÔNG TY CP DL QUỐC TẾ VŨNG TÀU' }] }
          if (req.method === 'fields_get')
            return { ok: true, result: { name: { type: 'char', required: true } } }
          if (req.method === 'create') return { ok: true, result: 3538 }
          if (req.method === 'write') return { ok: true, result: true }
          if (req.method === 'message_post') return { ok: true, result: 9911 }
          return { ok: true, result: true }
        }),
    )
    const skill = createErpSkill({
      getScreenContext: async () => ({
        url: 'https://vuahethong.net/odoo/crm',
        title: 'CRM',
        hashParams: { path: '/odoo/crm' },
        breadcrumbs: ['Kênh bán hàng'],
        visibleText: 'Danh sách cơ hội',
      }),
      navigateBackend,
      reloadWebview,
      syncOffline: async () => ({ success: true, syncedCount: 2 }),
      callSystemRpc,
    })
    return { skill, reloadWebview, navigateBackend, callSystemRpc }
  }

  it('searches records via erp_search_records and clamps limit', async () => {
    const { skill, callSystemRpc } = makeSkill()
    const res = await skill.executeTool({
      id: 's1',
      name: 'erp_search_records',
      input: {
        model: 'res.partner',
        domain: [['name', 'ilike', 'Vũng Tàu']],
        fields: ['id', 'name'],
        limit: 200,
      },
    })
    expect(res.isError).toBeUndefined()
    expect(res.output).toContain('472')
    expect(callSystemRpc).toHaveBeenCalledWith({
      model: 'res.partner',
      method: 'search_read',
      args: [[['name', 'ilike', 'Vũng Tàu']]],
      kwargs: { fields: ['id', 'name'], limit: 50 },
    })
  })

  it('inspects schema via erp_get_model_fields', async () => {
    const { skill } = makeSkill()
    const res = await skill.executeTool({
      id: 'f1',
      name: 'erp_get_model_fields',
      input: { model: 'crm.lead', fields: ['name'] },
    })
    expect(res.isError).toBeUndefined()
    expect(res.output).toContain('"required": true')
  })

  it('creates record directly via erp_create_record and opens the created form', async () => {
    const { skill, navigateBackend, callSystemRpc } = makeSkill()
    const res = await skill.executeTool({
      id: 'c1',
      name: 'erp_create_record',
      input: {
        model: 'crm.lead',
        values: { name: 'Đăng ký domain mới', type: 'opportunity', partner_id: 472 },
      },
    })
    expect(res.isError).toBeUndefined()
    expect(res.summary).toContain('#3538')
    expect(callSystemRpc).toHaveBeenCalledWith({
      model: 'crm.lead',
      method: 'create',
      args: [{ name: 'Đăng ký domain mới', type: 'opportunity', partner_id: 472 }],
    })
    expect(navigateBackend).toHaveBeenCalledWith('#id=3538&model=crm.lead&view_type=form')
  })

  it('updates record directly via erp_update_record and refreshes form', async () => {
    const { skill, navigateBackend } = makeSkill()
    const res = await skill.executeTool({
      id: 'u1',
      name: 'erp_update_record',
      input: { model: 'crm.lead', ids: [3538], values: { expected_revenue: 1500000 } },
    })
    expect(res.isError).toBeUndefined()
    expect(navigateBackend).toHaveBeenCalledWith('#id=3538&model=crm.lead&view_type=form')
  })

  it('posts chatter note via erp_post_chatter and reloads view', async () => {
    const { skill, callSystemRpc, reloadWebview } = makeSkill()
    const res = await skill.executeTool({
      id: 'm1',
      name: 'erp_post_chatter',
      input: { model: 'crm.lead', resId: 3538, body: 'Khách cần tư vấn domain mới.' },
    })
    expect(res.isError).toBeUndefined()
    expect(callSystemRpc).toHaveBeenCalledWith({
      model: 'crm.lead',
      method: 'message_post',
      args: [[3538]],
      kwargs: {
        body: 'Khách cần tư vấn domain mới.',
        message_type: 'comment',
        subtype_xmlid: 'mail.mt_note',
      },
    })
    expect(reloadWebview).toHaveBeenCalledTimes(1)
  })

  it('calls safe workflow action and blocks unlink in erp_call_action', async () => {
    const { skill, reloadWebview } = makeSkill()
    const blocked = await skill.executeTool({
      id: 'a1',
      name: 'erp_call_action',
      input: { model: 'crm.lead', method: 'unlink', ids: [3538] },
    })
    expect(blocked.isError).toBe(true)

    const ok = await skill.executeTool({
      id: 'a2',
      name: 'erp_call_action',
      input: { model: 'crm.lead', method: 'action_set_won', ids: [3538] },
    })
    expect(ok.isError).toBeUndefined()
    expect(reloadWebview).toHaveBeenCalledTimes(1)
  })

  it('reads context, navigates, reloads, and syncs offline', async () => {
    const { skill, reloadWebview } = makeSkill()
    const ctx = await skill.executeTool({ id: '1', name: 'erp_get_screen_context', input: {} })
    expect(ctx.output).toContain('/odoo/crm')

    const navErr = await skill.executeTool({
      id: '2',
      name: 'erp_navigate',
      input: { target: '   ' },
    })
    expect(navErr.isError).toBe(true)

    const rel = await skill.executeTool({ id: '3', name: 'erp_reload', input: {} })
    expect(reloadWebview).toHaveBeenCalledTimes(1)
    expect(rel.isError).toBeUndefined()

    const sync = await skill.executeTool({ id: '4', name: 'erp_sync_offline', input: {} })
    expect(sync.output).toContain('"syncedCount":2')
  })
})

import { SystemStore } from '../src/main/system-store'
import {
  extractQueryFromDomain,
  replayOutbox,
  resolveSequenceConflictValues,
  syncHotCache,
  type RpcExecutor,
} from '../src/main/system-sync'

describe('SystemStore SQLite FTS5 cache & Outbox', () => {
  it('caches records and performs Vietnamese diacritic-insensitive FTS5 search in 0ms', () => {
    const store = new SystemStore(':memory:')
    try {
      const count = store.upsertRecords('res.partner', [
        {
          id: 472,
          name: 'CÔNG TY CP DL QUỐC TẾ VŨNG TÀU',
          email: 'vungtau@example.com',
          write_date: '2026-11-28 10:00:00',
        },
        { id: 3707, name: 'Hữu Cường', phone: '0793723469', write_date: '2026-11-29 08:00:00' },
      ])
      expect(count).toBe(2)
      expect(store.getLastWriteDate('res.partner')).toBe('2026-11-29 08:00:00')

      // Search without Vietnamese accents
      const vt = store.searchCached('res.partner', 'vung tau', 10)
      expect(vt.length).toBe(1)
      expect(vt[0]?.id).toBe(472)

      const hc = store.searchCached('res.partner', 'huu cuong', 10)
      expect(hc.length).toBe(1)
      expect(hc[0]?.id).toBe(3707)
    } finally {
      store.close()
    }
  })

  it('queues offline writes, resolves SO0010 -> SO0011 collision, and links child records', async () => {
    const store = new SystemStore(':memory:')
    try {
      // Simulate offline creation of SO0010 (first client) and SO0010 (second offline order), plus a child chatter note
      const order1 = store.enqueueOutbox({
        model: 'sale.order',
        operation: 'create',
        tempName: 'SO0010',
        payload: { name: 'SO0010', partner_id: 472 },
        clientCreatedAt: 1000,
      })
      store.enqueueOutbox({
        model: 'sale.order.line',
        operation: 'create',
        parentClientUuid: order1.clientUuid,
        payload: { order_id: order1.clientUuid, product_id: 9, product_uom_qty: 2 },
        clientCreatedAt: 1500,
      })
      store.enqueueOutbox({
        model: 'sale.order',
        operation: 'create',
        tempName: 'SO0010',
        payload: { name: 'SO0010', partner_id: 3707 },
        clientCreatedAt: 2000,
      })

      expect(store.getStats().pendingOutbox).toBe(3)

      const existingOrders = new Set<string>(['SO0010']) // Already taken by an online user!
      let nextSeq = 11
      const createdPayloads: Array<{ model: string; vals: Record<string, unknown> }> = []

      const mockRpc: RpcExecutor = async (req) => {
        if (req.method === 'search_read') {
          const domain = req.args?.[0] as Array<[string, string, unknown]>
          const nameCond = domain?.find((d) => d[0] === 'name')
          if (nameCond && typeof nameCond[2] === 'string') {
            return {
              ok: true,
              result: existingOrders.has(nameCond[2]) ? [{ id: 10, name: nameCond[2] }] : [],
            } as any
          }
          const idCond = domain?.find((d) => d[0] === 'id')
          if (idCond) {
            return {
              ok: true,
              result: [
                { id: idCond[2], name: `SO00${nextSeq - 1}`, write_date: '2026-11-29 12:00:00' },
              ],
            } as any
          }
          return { ok: true, result: [] } as any
        }
        if (req.method === 'create') {
          const vals = { ...(req.args?.[0] as Record<string, unknown>) }
          createdPayloads.push({ model: req.model, vals })
          if (req.model === 'sale.order') {
            const assigned = vals.name === '/' ? `SO00${nextSeq++}` : String(vals.name)
            existingOrders.add(assigned)
            return { ok: true, result: 500 + nextSeq } as any
          }
          return { ok: true, result: 901 } as any
        }
        return { ok: true, result: true } as any
      }

      const outcome = await replayOutbox(store, mockRpc)
      expect(outcome.success).toBe(true)
      expect(outcome.syncedCount).toBe(3)
      expect(outcome.resequenced.length).toBe(2)
      // Both SO0010 creations switched to name='/' because SO0010 was already taken online!
      expect(createdPayloads[0]?.vals.name).toBe('/')
      expect(createdPayloads[1]?.model).toBe('sale.order.line')
      expect(createdPayloads[1]?.vals.order_id).toBe(512)
      expect(createdPayloads[2]?.vals.name).toBe('/')
      expect(outcome.resequenced[0]?.from).toBe('SO0010')
      expect(outcome.resequenced[0]?.to).toBe('SO0011')
      expect(outcome.resequenced[1]?.to).toBe('SO0012')
      expect(store.getStats().pendingOutbox).toBe(0)
    } finally {
      store.close()
    }
  })

  it('keeps non-conflicting sequence intact and syncs hot cache delta', async () => {
    const store = new SystemStore(':memory:')
    try {
      const rpc: RpcExecutor = async (req) => {
        if (req.method === 'search_read') {
          const domain = req.args?.[0] as Array<[string, string, unknown]>
          if (domain?.some((d) => d[0] === 'name')) {
            return { ok: true, result: [] } as any
          }
          return {
            ok: true,
            result: [{ id: 88, name: 'Khách Delta', write_date: '2026-11-29 14:00:00' }],
          } as any
        }
        return { ok: true, result: true } as any
      }

      const resolved = await resolveSequenceConflictValues('sale.order', { name: 'SO0099' }, rpc)
      expect(resolved.values.name).toBe('SO0099')
      expect(resolved.resequencedFrom).toBeUndefined()

      const cached = await syncHotCache(store, rpc)
      expect(cached).toBeGreaterThan(0)
      expect(extractQueryFromDomain([['name', 'ilike', 'Delta']])).toBe('Delta')
    } finally {
      store.close()
    }
  })

  it('handles offline cached search and queued offline create cleanly in erp-skill', async () => {
    const offlineSkill = createErpSkill({
      getScreenContext: async () => ({
        url: 'https://vuahethong.net/web',
        title: 'Backend',
        hashParams: {},
        breadcrumbs: [],
        visibleText: '',
      }),
      navigateBackend: async (t) => t,
      reloadWebview: () => {},
      syncOffline: async () => ({ success: true, syncedCount: 1, cachedCount: 5 }),
      callSystemRpc: async (req) => {
        if (req.method === 'search_read') {
          return { ok: true, result: [{ id: 472, name: 'Vũng Tàu' }], fromCache: true } as any
        }
        if (req.method === 'create') {
          return {
            ok: true,
            result: -1700000,
            queuedOffline: true,
            clientUuid: 'c-crm-lead-1234',
            tempName: 'Domain mới (Chờ gửi)',
          } as any
        }
        return { ok: true, result: true } as any
      },
    })

    const searchRes = await offlineSkill.executeTool({
      id: 'off1',
      name: 'erp_search_records',
      input: { model: 'res.partner', domain: [['name', 'ilike', 'Vũng Tàu']] },
    })
    expect(searchRes.summary).toContain('bộ nhớ đệm offline')
    expect(searchRes.output).toContain('472')

    const createRes = await offlineSkill.executeTool({
      id: 'off2',
      name: 'erp_create_record',
      input: { model: 'crm.lead', values: { name: 'Domain mới', type: 'opportunity' } },
    })
    expect(createRes.summary).toContain('ngoại tuyến')
    expect(createRes.output).toContain('c-crm-lead-1234')
  })
})

import {
  buildMenuTreeFromWebclient,
  firstActionable,
  menuIconKey,
  menuTargetHash,
  type SystemMenuNode,
} from '../src/shared/menus'

describe('Dynamic system menus from the webclient menu service', () => {
  const tree = {
    id: 'root',
    childrenTree: [
      {
        id: 286,
        name: 'CRM',
        actionID: 441,
        actionModel: 'ir.actions.server',
        actionPath: 'crm',
        webIconData: 'AAAA',
        webIconDataMimetype: 'image/png',
        childrenTree: [
          {
            id: 295,
            name: 'Bán hàng',
            actionID: false,
            childrenTree: [
              {
                id: 301,
                name: 'Chu trình',
                actionID: 500,
                actionPath: 'pipeline',
                childrenTree: [],
              },
            ],
          },
          { id: 298, name: 'Lead', actionID: 502, childrenTree: [] },
        ],
      },
      {
        id: 99,
        name: 'Danh bạ',
        actionID: false,
        webIconData: 'data:image/svg+xml;base64,BBBB',
        childrenTree: [{ id: 100, name: 'Danh bạ', actionID: 600, childrenTree: [] }],
      },
      { id: 'bad', name: 'x', childrenTree: [] },
    ],
  }

  it('normalises the translated, access-filtered tree with icons and actions', () => {
    const apps = buildMenuTreeFromWebclient(tree)
    expect(apps.map((a) => a.name)).toEqual(['CRM', 'Danh bạ'])
    expect(apps[0]?.iconUrl).toBe('data:image/png;base64,AAAA')
    expect(apps[1]?.iconUrl).toBe('data:image/svg+xml;base64,BBBB')
    expect(apps[0]?.children.map((c) => c.name)).toEqual(['Bán hàng', 'Lead'])
    expect(apps[0]?.children[0]?.children[0]).toMatchObject({ id: 301, appId: 286, actionId: 500 })
    expect(apps[0]?.children[0]?.actionId).toBeUndefined()
  })

  it('opens an app or section at its first actionable menu (fallback route)', () => {
    const apps = buildMenuTreeFromWebclient(tree)
    expect(firstActionable(apps[0]!.children[0]!)?.id).toBe(301)
    expect(menuTargetHash(apps[0]!)).toBe('#menu_id=286&action=441')
    expect(menuTargetHash(apps[1]!)).toBe('#menu_id=99&action=600')
    expect(menuTargetHash({ id: 1, name: 'x', appId: 1, children: [] })).toBeUndefined()
  })

  it('returns nothing for a missing or malformed tree', () => {
    expect(buildMenuTreeFromWebclient(undefined)).toEqual([])
    expect(buildMenuTreeFromWebclient({ id: 'root' } as any)).toEqual([])
  })

  it('caches the menu tree per user in the local store', () => {
    const store = new SystemStore(':memory:')
    try {
      const apps = buildMenuTreeFromWebclient(tree)
      store.setJson('menus:https://x.net:a@b.c', apps)
      expect(store.getJson<typeof apps>('menus:https://x.net:a@b.c')?.[0]?.name).toBe('CRM')
      expect(store.getJson('menus:https://x.net:other')).toBeUndefined()
    } finally {
      store.close()
    }
  })
})

describe('menuIconKey', () => {
  const node = (name: string, actionModel?: string) =>
    ({
      id: 1,
      name,
      appId: 1,
      ...(actionModel ? { actionModel } : {}),
      children: [],
    }) as SystemMenuNode
  it('maps menu names to icons by meaning, any language/accent', () => {
    expect(menuIconKey(node('Tổng quan'))).toBe('dashboard')
    expect(menuIconKey(node('Phiếu hỗ trợ'))).toBe('ticket')
    expect(menuIconKey(node('Báo cáo'))).toBe('chart')
    expect(menuIconKey(node('Báo cáo bán hàng'))).toBe('chart')
    expect(menuIconKey(node('Cấu hình'))).toBe('gear')
    expect(menuIconKey(node('Thảo luận'))).toBe('chat')
    expect(menuIconKey(node('Kênh'))).toBe('chat')
    expect(menuIconKey(node('Lịch sử'))).toBe('history')
    expect(menuIconKey(node('Lịch'))).toBe('calendar')
    expect(menuIconKey(node('Bảng chấm công'))).toBe('clock')
    expect(menuIconKey(node('Đơn hàng'))).toBe('cart')
    expect(menuIconKey(node('Inventory'))).toBe('truck')
    expect(menuIconKey(node('Quản Trị Người Dùng & Thiết Bị'))).toBe('user')
    expect(menuIconKey(node('Định Tuyến & Kết Nối'))).toBe('route')
    expect(menuIconKey(node('Báo Cáo Mức Dùng'))).toBe('chart')
  })
  it('derives a parent icon from what most of its submenus mean', () => {
    const parent = {
      ...node('Khác'),
      children: [node('Khách hàng'), node('Liên hệ'), node('Đơn hàng')],
    }
    expect(menuIconKey(parent)).toBe('users')
  })
  it('falls back to the action model, then a neutral list icon', () => {
    expect(menuIconKey(node('Xyz', 'crm.lead'))).toBe('funnel')
    expect(menuIconKey(node('Xyz'))).toBe('list')
  })
})

describe('classifyErpNavigation (Type 1 internal vs Type 2 external links)', () => {
  const instanceUrl = 'https://vuahethong.net'
  const backendUrl = 'https://vuahethong.net/web'

  it('routes Type 1 same-origin portal/preview URLs internally without external popup', () => {
    expect(
      classifyErpNavigation(
        'https://vuahethong.net/my/orders/1534?access_token=abc-123&report_type=html',
        instanceUrl,
        backendUrl,
      ),
    ).toEqual({
      kind: 'internal',
      url: 'https://vuahethong.net/my/orders/1534?access_token=abc-123&report_type=html',
      redirected: false,
    })
  })

  it('resolves relative internal paths against the instance origin', () => {
    expect(
      classifyErpNavigation('/my/orders/1534?access_token=xyz', instanceUrl, backendUrl),
    ).toEqual({
      kind: 'internal',
      url: 'https://vuahethong.net/my/orders/1534?access_token=xyz',
      redirected: false,
    })
  })

  it('normalizes redundant default HTTPS port :443 on same-origin URLs', () => {
    expect(
      classifyErpNavigation('https://vuahethong.net:443/odoo/sales/1534', instanceUrl, backendUrl),
    ).toEqual({
      kind: 'internal',
      url: 'https://vuahethong.net/odoo/sales/1534',
      redirected: false,
    })
  })

  it('redirects instance root / and /web/login?redirect=/ to backendUrl', () => {
    expect(classifyErpNavigation('https://vuahethong.net/', instanceUrl, backendUrl)).toEqual({
      kind: 'internal',
      url: 'https://vuahethong.net/web',
      redirected: true,
    })
    expect(
      classifyErpNavigation(
        'https://vuahethong.net/web/login?redirect=%2F',
        instanceUrl,
        backendUrl,
      ),
    ).toEqual({
      kind: 'internal',
      url: 'https://vuahethong.net/web/login?redirect=%2Fweb',
      redirected: true,
    })
  })

  it('routes Type 2 third-party Discuss links and protocol-relative external URLs to OS browser', () => {
    expect(
      classifyErpNavigation(
        'https://check.spamhaus.org/results?query=15.235.229.7',
        instanceUrl,
        backendUrl,
      ),
    ).toEqual({
      kind: 'external',
      url: 'https://check.spamhaus.org/results?query=15.235.229.7',
    })
    expect(classifyErpNavigation('//check.spamhaus.org/results', instanceUrl, backendUrl)).toEqual({
      kind: 'external',
      url: 'https://check.spamhaus.org/results',
    })
  })

  it('routes mailto: links externally and blocks unsafe/blank/malformed inputs', () => {
    expect(
      classifyErpNavigation('mailto:support@360.org.vn?subject=Order', instanceUrl, backendUrl),
    ).toEqual({
      kind: 'external',
      url: 'mailto:support@360.org.vn?subject=Order',
    })
    expect(classifyErpNavigation('about:blank', instanceUrl, backendUrl)).toEqual({
      kind: 'ignore',
    })
    expect(classifyErpNavigation('', instanceUrl, backendUrl)).toEqual({ kind: 'ignore' })
    expect(classifyErpNavigation('javascript:alert(1)', instanceUrl, backendUrl)).toEqual({
      kind: 'ignore',
    })
    expect(classifyErpNavigation('file:///etc/passwd', instanceUrl, backendUrl)).toEqual({
      kind: 'ignore',
    })
    expect(
      classifyErpNavigation('data:text/html,<script>alert(1)</script>', instanceUrl, backendUrl),
    ).toEqual({
      kind: 'ignore',
    })
  })

  it('falls back to external for http(s) URLs when instanceUrl is absent', () => {
    expect(
      classifyErpNavigation('https://vuahethong.net/my/orders/1', undefined, undefined),
    ).toEqual({
      kind: 'external',
      url: 'https://vuahethong.net/my/orders/1',
    })
  })
})
