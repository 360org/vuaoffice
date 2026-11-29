import type { SystemRpcRequest, SystemRpcResponse } from '../shared/types'
import type { OutboxEntry, SystemStore } from './system-store'

export type RpcExecutor = <T = unknown>(req: SystemRpcRequest) => Promise<SystemRpcResponse<T>>

export interface HotModelSpec {
  model: string
  fields: string[]
  limit: number
  order: string
}

export const HOT_SYNC_MODELS: readonly HotModelSpec[] = [
  {
    model: 'res.partner',
    fields: ['id', 'name', 'email', 'phone', 'mobile', 'is_company', 'street', 'city', 'write_date'],
    limit: 150,
    order: 'write_date desc',
  },
  {
    model: 'crm.lead',
    fields: ['id', 'name', 'type', 'partner_id', 'contact_name', 'email_from', 'phone', 'stage_id', 'expected_revenue', 'user_id', 'write_date'],
    limit: 120,
    order: 'write_date desc',
  },
  {
    model: 'sale.order',
    fields: ['id', 'name', 'partner_id', 'state', 'amount_total', 'date_order', 'user_id', 'write_date'],
    limit: 100,
    order: 'write_date desc',
  },
  {
    model: 'purchase.order',
    fields: ['id', 'name', 'partner_id', 'state', 'amount_total', 'date_order', 'user_id', 'write_date'],
    limit: 100,
    order: 'write_date desc',
  },
  {
    model: 'product.product',
    fields: ['id', 'name', 'default_code', 'list_price', 'standard_price', 'qty_available', 'uom_id', 'write_date'],
    limit: 150,
    order: 'write_date desc',
  },
  {
    model: 'project.task',
    fields: ['id', 'name', 'project_id', 'partner_id', 'stage_id', 'user_ids', 'date_deadline', 'write_date'],
    limit: 120,
    order: 'write_date desc',
  },
]

const SEQUENCE_NAME_RE = /^[A-Za-z]{1,8}[\/_-]?\d{2,}$/

export function extractQueryFromDomain(domain: unknown): string {
  if (!Array.isArray(domain)) return ''
  const terms: string[] = []
  for (const item of domain) {
    if (Array.isArray(item) && item.length >= 3 && typeof item[2] === 'string') {
      const op = String(item[1]).toLowerCase()
      if (op.includes('like') || op === '=') {
        terms.push(item[2])
      }
    }
  }
  return terms.join(' ').trim()
}

export function isNetworkErrorMessage(msg?: string): boolean {
  if (!msg) return false
  const lower = msg.toLowerCase()
  return (
    lower.includes('fetch') ||
    lower.includes('network') ||
    lower.includes('econn') ||
    lower.includes('enotfound') ||
    lower.includes('etimedout') ||
    lower.includes('abort') ||
    lower.includes('err_internet_disconnected') ||
    lower.includes('err_name_not_resolved') ||
    lower.includes('err_network')
  )
}

export async function resolveSequenceConflictValues(
  model: string,
  rawValues: Record<string, unknown>,
  rpc: RpcExecutor,
): Promise<{ values: Record<string, unknown>; resequencedFrom?: string }> {
  const values: Record<string, unknown> = { ...rawValues }
  const rawName = typeof values.name === 'string' ? values.name.trim() : ''
  if (!rawName || rawName === '/' || !SEQUENCE_NAME_RE.test(rawName)) {
    return { values }
  }

  const existing = await rpc<Array<{ id: number; name: string }>>({
    model,
    method: 'search_read',
    args: [[['name', '=', rawName]]],
    kwargs: { fields: ['id', 'name'], limit: 1 },
  })

  if (existing.ok && Array.isArray(existing.result) && existing.result.length > 0) {
    // Ponytail zero-core: let server's native ir.sequence assign the next free number
    values.name = '/'
    return { values, resequencedFrom: rawName }
  }

  return { values }
}

function resolveParentReference(
  store: SystemStore,
  entry: OutboxEntry,
  values: Record<string, unknown>,
): Record<string, unknown> {
  if (!entry.parentClientUuid) return values
  const parent = store.getOutboxItem(entry.parentClientUuid)
  if (!parent?.serverId) return values
  const next = { ...values }
  for (const key of ['order_id', 'lead_id', 'task_id', 'partner_id', 'res_id']) {
    if (next[key] === entry.parentClientUuid || (typeof next[key] === 'number' && next[key] < 0)) {
      next[key] = parent.serverId
    }
  }
  return next
}

export interface SyncOutcome {
  success: boolean
  syncedCount: number
  cachedCount: number
  failedCount: number
  resequenced: Array<{ model: string; from: string; to?: string; id?: number }>
  errors: string[]
}

export async function replayOutbox(store: SystemStore, rpc: RpcExecutor): Promise<SyncOutcome> {
  const queue = [
    ...store.listOutbox('pending'),
    ...store.listOutbox('error'),
  ].sort((a, b) => a.clientCreatedAt - b.clientCreatedAt)

  let syncedCount = 0
  let failedCount = 0
  const resequenced: SyncOutcome['resequenced'] = []
  const errors: string[] = []

  for (const entry of queue) {
    try {
      if (entry.operation === 'create') {
        const rawVals = resolveParentReference(store, entry, entry.payload)
        const { values, resequencedFrom } = await resolveSequenceConflictValues(entry.model, rawVals, rpc)
        const res = await rpc<number | number[]>({
          model: entry.model,
          method: 'create',
          args: [values],
        })
        if (!res.ok) {
          const msg = res.error || 'Create sync failed'
          store.markOutboxError(entry.clientUuid, msg)
          failedCount++
          errors.push(`${entry.model}: ${msg}`)
          continue
        }
        const serverId = Array.isArray(res.result) ? Number(res.result[0]) : Number(res.result)
        let serverName = typeof values.name === 'string' ? values.name : undefined
        if (Number.isFinite(serverId) && serverId > 0) {
          const readBack = await rpc<Array<Record<string, unknown>>>({
            model: entry.model,
            method: 'search_read',
            args: [[['id', '=', serverId]]],
            kwargs: { limit: 1 },
          })
          if (readBack.ok && Array.isArray(readBack.result) && readBack.result[0]) {
            const rec = readBack.result[0]
            if (typeof rec.name === 'string') serverName = rec.name
            store.upsertRecords(entry.model, [rec])
          }
        }
        if (resequencedFrom) {
          resequenced.push({ model: entry.model, from: resequencedFrom, to: serverName, id: serverId })
        }
        store.markOutboxSynced(entry.clientUuid, serverId, serverName)
        syncedCount++
      } else if (entry.operation === 'write') {
        const targetId =
          entry.parentClientUuid
            ? store.getOutboxItem(entry.parentClientUuid)?.serverId ?? entry.resId
            : entry.resId
        if (!targetId || targetId <= 0) {
          store.markOutboxError(entry.clientUuid, 'Thiếu ID bản ghi đích trên máy chủ')
          failedCount++
          continue
        }
        const res = await rpc<boolean>({
          model: entry.model,
          method: 'write',
          args: [[targetId], entry.payload],
        })
        if (!res.ok) {
          store.markOutboxError(entry.clientUuid, res.error || 'Write sync failed')
          failedCount++
          errors.push(`${entry.model}#${targetId}: ${res.error}`)
          continue
        }
        store.markOutboxSynced(entry.clientUuid, targetId)
        syncedCount++
      } else if (entry.operation === 'message_post') {
        const targetId =
          entry.parentClientUuid
            ? store.getOutboxItem(entry.parentClientUuid)?.serverId ?? entry.resId
            : entry.resId
        if (!targetId || targetId <= 0) {
          store.markOutboxError(entry.clientUuid, 'Thiếu ID bản ghi đích để ghi chú')
          failedCount++
          continue
        }
        const res = await rpc<number>({
          model: entry.model,
          method: 'message_post',
          args: [[targetId]],
          kwargs: entry.payload,
        })
        if (!res.ok) {
          store.markOutboxError(entry.clientUuid, res.error || 'Chatter sync failed')
          failedCount++
          errors.push(`${entry.model}#${targetId}: ${res.error}`)
          continue
        }
        store.markOutboxSynced(entry.clientUuid, targetId)
        syncedCount++
      } else if (entry.operation === 'action') {
        const targetId =
          entry.parentClientUuid
            ? store.getOutboxItem(entry.parentClientUuid)?.serverId ?? entry.resId
            : entry.resId
        const method = entry.method || ''
        if (!targetId || targetId <= 0 || !method) {
          store.markOutboxError(entry.clientUuid, 'Thiếu thông tin action đồng bộ')
          failedCount++
          continue
        }
        const res = await rpc({
          model: entry.model,
          method,
          args: [[targetId]],
          kwargs: entry.payload,
        })
        if (!res.ok) {
          store.markOutboxError(entry.clientUuid, res.error || 'Action sync failed')
          failedCount++
          errors.push(`${entry.model}.${method}: ${res.error}`)
          continue
        }
        store.markOutboxSynced(entry.clientUuid, targetId)
        syncedCount++
      }
    } catch (err: any) {
      const msg = err?.message || String(err)
      store.markOutboxError(entry.clientUuid, msg)
      failedCount++
      errors.push(`${entry.model}: ${msg}`)
    }
  }

  store.clearSyncedOutbox()
  return {
    success: failedCount === 0,
    syncedCount,
    cachedCount: 0,
    failedCount,
    resequenced,
    errors,
  }
}

export async function syncHotCache(store: SystemStore, rpc: RpcExecutor): Promise<number> {
  let cachedCount = 0
  for (const spec of HOT_SYNC_MODELS) {
    const lastWriteDate = store.getLastWriteDate(spec.model)
    const domain = lastWriteDate ? [['write_date', '>', lastWriteDate]] : []
    const res = await rpc<Array<Record<string, unknown>>>({
      model: spec.model,
      method: 'search_read',
      args: [domain],
      kwargs: { fields: spec.fields, limit: spec.limit, order: spec.order },
    })
    if (res.ok && Array.isArray(res.result) && res.result.length > 0) {
      cachedCount += store.upsertRecords(spec.model, res.result)
    }
  }
  return cachedCount
}
