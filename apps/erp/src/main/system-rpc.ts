import type { SystemRpcRequest, SystemRpcResponse } from '../shared/types'

const MODEL_RE = /^[a-z0-9_]+(\.[a-z0-9_]+)+$/
const METHOD_RE = /^[a-zA-Z_][a-zA-Z0-9_]*$/
const BLOCKED_METHODS = new Set(['unlink', 'sudo', 'with_user', 'with_env', 'env'])

type RpcTransportMode = 'call_kw_path' | 'call_kw_root' | 'json2'

const preferredTransportByOrigin = new Map<string, RpcTransportMode>()

export interface SystemFetchLike {
  fetch(
    input: string,
    init?: {
      method?: string
      headers?: Record<string, string>
      body?: string
      credentials?: 'include' | 'omit' | 'same-origin'
      redirect?: 'follow' | 'manual' | 'error'
      signal?: AbortSignal
    },
  ): Promise<{
    ok: boolean
    status: number
    headers: { get(name: string): string | null }
    json(): Promise<any>
    text(): Promise<string>
  }>
}

export function clearRpcTransportCache(): void {
  preferredTransportByOrigin.clear()
}

export function validateRpcRequest(req: SystemRpcRequest): string | null {
  if (!req || typeof req.model !== 'string' || !MODEL_RE.test(req.model.trim())) {
    return `Tên model hệ thống không hợp lệ: "${String(req?.model ?? '')}"`
  }
  const method = typeof req.method === 'string' ? req.method.trim() : ''
  if (!METHOD_RE.test(method)) {
    return `Tên method hệ thống không hợp lệ: "${method}"`
  }
  if (BLOCKED_METHODS.has(method)) {
    return `Method "${method}" bị chặn vì lý do an toàn dữ liệu.`
  }
  return null
}

function extractSystemErrorMessage(payload: any): string {
  const err = payload?.error
  if (!err) {
    if (typeof payload?.message === 'string' && payload.message) return payload.message
    return 'Lỗi System RPC không xác định'
  }
  if (typeof err === 'string') return err
  return (
    err?.data?.message ||
    (Array.isArray(err?.data?.arguments) && err.data.arguments[0]) ||
    err?.message ||
    'Lỗi System RPC không xác định'
  )
}

function isSessionExpiredError(payload: any, status: number, contentType: string | null): boolean {
  if (status === 401 || status === 403 || status === 302 || status === 303) return true
  if (status === 404 || status === 405) return false
  if (contentType && !contentType.includes('application/json')) return true
  const errName = String(payload?.error?.data?.name || payload?.name || '')
  const errCode = payload?.error?.code
  return errCode === 100 || errName.includes('SessionExpiredException')
}

function buildTransportPayload(
  origin: string,
  mode: RpcTransportMode,
  model: string,
  method: string,
  args: unknown[],
  kwargs: Record<string, unknown>,
): { endpoint: string; body: string } {
  if (mode === 'json2') {
    // v19+/v20+ JSON-2 endpoint: POST /json/2/<model>/<method>
    const json2Body: Record<string, unknown> = { ...kwargs }
    if (args.length > 0) {
      if (Array.isArray(args[0]) && args[0].every((x) => typeof x === 'number')) {
        json2Body.ids = args[0]
        if (method === 'write' && args[1] && typeof args[1] === 'object') {
          json2Body.vals = args[1]
        }
      } else if (method === 'search_read' || method === 'search' || method === 'search_count') {
        json2Body.domain = args[0]
      } else if (method === 'create') {
        json2Body.vals_list = Array.isArray(args[0]) ? args[0] : [args[0]]
      } else if (method === 'fields_get') {
        json2Body.allfields = args[0]
      } else {
        json2Body.args = args
      }
    }
    return {
      endpoint: `${origin}/json/2/${encodeURIComponent(model)}/${encodeURIComponent(method)}`,
      body: JSON.stringify(json2Body),
    }
  }

  const endpoint =
    mode === 'call_kw_path'
      ? `${origin}/web/dataset/call_kw/${encodeURIComponent(model)}/${encodeURIComponent(method)}`
      : `${origin}/web/dataset/call_kw`

  return {
    endpoint,
    body: JSON.stringify({
      jsonrpc: '2.0',
      method: 'call',
      params: { model, method, args, kwargs },
    }),
  }
}

export interface CallSystemKwOptions {
  instanceUrl: string
  httpClient: SystemFetchLike
  req: SystemRpcRequest
  refreshSession?: () => Promise<boolean>
  bearerToken?: string
  timeoutMs?: number
}

export async function callSystemKw<T = unknown>({
  instanceUrl,
  httpClient,
  req,
  refreshSession,
  bearerToken,
  timeoutMs = 15_000,
}: CallSystemKwOptions): Promise<SystemRpcResponse<T>> {
  const validationError = validateRpcRequest(req)
  if (validationError) {
    return { ok: false, error: validationError }
  }

  let origin: string
  try {
    origin = new URL(instanceUrl).origin
  } catch {
    return { ok: false, error: 'instanceUrl không hợp lệ' }
  }

  const model = req.model.trim()
  const method = req.method.trim()
  const args = Array.isArray(req.args) ? req.args : []
  const kwargs = req.kwargs && typeof req.kwargs === 'object' ? req.kwargs : {}

  const cachedMode = preferredTransportByOrigin.get(origin)
  const modes: RpcTransportMode[] = cachedMode
    ? [cachedMode, ...(['call_kw_path', 'call_kw_root', 'json2'] as RpcTransportMode[]).filter((m) => m !== cachedMode)]
    : ['call_kw_path', 'call_kw_root', 'json2']

  const runFetch = async (mode: RpcTransportMode) => {
    const { endpoint, body } = buildTransportPayload(origin, mode, model, method, args, kwargs)
    const headers: Record<string, string> = { 'Content-Type': 'application/json' }
    if (mode === 'json2' && bearerToken) {
      headers.Authorization = `Bearer ${bearerToken}`
    }
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    try {
      return await httpClient.fetch(endpoint, {
        method: 'POST',
        headers,
        body,
        credentials: 'include',
        redirect: 'manual',
        signal: controller.signal,
      })
    } finally {
      clearTimeout(timer)
    }
  }

  try {
    for (const mode of modes) {
      let res = await runFetch(mode)
      if (res.status === 404 || res.status === 405) {
        continue
      }

      let contentType = res.headers.get('content-type')
      let payload: any =
        contentType && contentType.includes('application/json')
          ? await res.json().catch(() => null)
          : null

      if (isSessionExpiredError(payload, res.status, contentType) && refreshSession) {
        const refreshed = await refreshSession()
        if (refreshed) {
          res = await runFetch(mode)
          contentType = res.headers.get('content-type')
          payload =
            contentType && contentType.includes('application/json')
              ? await res.json().catch(() => null)
              : null
        }
      }

      if (!payload) {
        return {
          ok: false,
          error: `Máy chủ hệ thống trả về HTTP ${res.status} (chưa có phiên đăng nhập JSON-RPC hợp lệ).`,
        }
      }

      if (mode === 'json2') {
        if (!res.ok || payload?.error) {
          return { ok: false, error: extractSystemErrorMessage(payload) }
        }
        preferredTransportByOrigin.set(origin, mode)
        return { ok: true, result: payload as T }
      }

      if (payload.error) {
        return { ok: false, error: extractSystemErrorMessage(payload) }
      }

      preferredTransportByOrigin.set(origin, mode)
      return { ok: true, result: payload.result as T }
    }

    return {
      ok: false,
      error: 'Không tìm thấy endpoint JSON-RPC/JSON-2 tương thích trên máy chủ hệ thống.',
    }
  } catch (err: any) {
    return { ok: false, error: err?.message || String(err) }
  }
}
