import { DatabaseSync } from 'node:sqlite'
import { randomUUID } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'

export type OutboxOperation = 'create' | 'write' | 'message_post' | 'action'
export type OutboxStatus = 'pending' | 'synced' | 'error'

export interface OutboxEntry {
  clientUuid: string
  model: string
  operation: OutboxOperation
  resId?: number
  parentClientUuid?: string
  method?: string
  tempName?: string
  payload: Record<string, unknown>
  clientCreatedAt: number
  status: OutboxStatus
  lastError?: string
  serverId?: number
  serverName?: string
}

export interface CacheStats {
  totalCached: number
  pendingOutbox: number
  lastSyncedAt?: number
}

const SCHEMA = `
PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;

CREATE TABLE IF NOT EXISTS cached_records (
  model TEXT NOT NULL,
  res_id INTEGER NOT NULL,
  display_name TEXT NOT NULL,
  write_date TEXT,
  payload_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (model, res_id)
);

CREATE INDEX IF NOT EXISTS idx_cached_records_model_updated
  ON cached_records(model, updated_at DESC);

CREATE VIRTUAL TABLE IF NOT EXISTS records_fts USING fts5(
  model UNINDEXED,
  res_id UNINDEXED,
  search_text,
  tokenize = 'unicode61 remove_diacritics 2'
);

CREATE TABLE IF NOT EXISTS sync_meta (
  model TEXT PRIMARY KEY,
  last_write_date TEXT,
  last_synced_at INTEGER NOT NULL,
  record_count INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS kv_cache (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS outbox_staging (
  client_uuid TEXT PRIMARY KEY,
  model TEXT NOT NULL,
  operation TEXT NOT NULL,
  res_id INTEGER,
  parent_client_uuid TEXT,
  method TEXT,
  temp_name TEXT,
  payload_json TEXT NOT NULL,
  client_created_at INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  last_error TEXT,
  server_id INTEGER,
  server_name TEXT
);

CREATE INDEX IF NOT EXISTS idx_outbox_status_created
  ON outbox_staging(status, client_created_at ASC);
`

function flattenValue(v: unknown): string {
  if (v === null || v === undefined || v === false) return ''
  if (Array.isArray(v)) {
    if (v.length === 2 && typeof v[0] === 'number' && typeof v[1] === 'string') return v[1]
    return v.map(flattenValue).filter(Boolean).join(' ')
  }
  if (typeof v === 'object') return ''
  return String(v)
}

function buildSearchText(record: Record<string, unknown>): string {
  const parts: string[] = []
  for (const [k, v] of Object.entries(record)) {
    if (k === 'id' || k === 'write_date' || k === '__last_update') continue
    const txt = flattenValue(v).trim()
    if (txt) parts.push(txt)
  }
  return parts.join(' ').slice(0, 2000)
}

function sanitizeFtsQuery(raw: string): string {
  const tokens = raw
    .trim()
    .split(/\s+/)
    .map((t) => t.replace(/["*^():]/g, '').trim())
    .filter(Boolean)
  if (tokens.length === 0) return ''
  return tokens.map((t) => `"${t}"*`).join(' AND ')
}

export class SystemStore {
  private readonly db: DatabaseSync

  constructor(dbPath: string) {
    if (dbPath !== ':memory:') {
      mkdirSync(dirname(dbPath), { recursive: true })
    }
    this.db = new DatabaseSync(dbPath)
    this.db.exec(SCHEMA)
  }

  close(): void {
    this.db.close()
  }

  setJson(key: string, value: unknown): void {
    this.db
      .prepare(
        'INSERT INTO kv_cache (key, value_json, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at',
      )
      .run(key, JSON.stringify(value), Date.now())
  }

  getJson<T>(key: string): T | undefined {
    const row = this.db.prepare('SELECT value_json FROM kv_cache WHERE key = ?').get(key) as
      | { value_json: string }
      | undefined
    return row ? (JSON.parse(row.value_json) as T) : undefined
  }

  upsertRecords(model: string, records: readonly Record<string, unknown>[]): number {
    if (!records.length) return 0
    const now = Date.now()
    const upsertRow = this.db.prepare(`
      INSERT INTO cached_records (model, res_id, display_name, write_date, payload_json, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(model, res_id) DO UPDATE SET
        display_name = excluded.display_name,
        write_date = excluded.write_date,
        payload_json = excluded.payload_json,
        updated_at = excluded.updated_at
    `)
    const delFts = this.db.prepare('DELETE FROM records_fts WHERE model = ? AND res_id = ?')
    const insFts = this.db.prepare(
      'INSERT INTO records_fts (model, res_id, search_text) VALUES (?, ?, ?)',
    )

    let maxWriteDate: string | null = null
    let count = 0
    this.db.exec('BEGIN')
    try {
      for (const rec of records) {
        const resId = Number(rec.id)
        if (!Number.isFinite(resId) || resId <= 0) continue
        const displayName = String(rec.name ?? rec.display_name ?? `#${resId}`)
        const writeDate = typeof rec.write_date === 'string' ? rec.write_date : null
        if (writeDate && (!maxWriteDate || writeDate > maxWriteDate)) {
          maxWriteDate = writeDate
        }
        upsertRow.run(model, resId, displayName, writeDate, JSON.stringify(rec), now)
        delFts.run(model, resId)
        insFts.run(model, resId, buildSearchText(rec))
        count++
      }

      const prevMeta = this.db
        .prepare('SELECT last_write_date FROM sync_meta WHERE model = ?')
        .get(model) as { last_write_date?: string | null } | undefined
      const effectiveWriteDate =
        maxWriteDate && (!prevMeta?.last_write_date || maxWriteDate > prevMeta.last_write_date)
          ? maxWriteDate
          : (prevMeta?.last_write_date ?? null)
      const totalRow = this.db
        .prepare('SELECT COUNT(*) AS cnt FROM cached_records WHERE model = ?')
        .get(model) as { cnt: number }
      this.db
        .prepare(`
          INSERT INTO sync_meta (model, last_write_date, last_synced_at, record_count)
          VALUES (?, ?, ?, ?)
          ON CONFLICT(model) DO UPDATE SET
            last_write_date = excluded.last_write_date,
            last_synced_at = excluded.last_synced_at,
            record_count = excluded.record_count
        `)
        .run(model, effectiveWriteDate, now, totalRow.cnt)
      this.db.exec('COMMIT')
    } catch (err) {
      this.db.exec('ROLLBACK')
      throw err
    }
    return count
  }

  getLastWriteDate(model: string): string | undefined {
    const row = this.db
      .prepare('SELECT last_write_date FROM sync_meta WHERE model = ?')
      .get(model) as { last_write_date?: string | null } | undefined
    return row?.last_write_date || undefined
  }

  searchCached(model: string, query?: string, limit = 20): Record<string, unknown>[] {
    const safeLimit = Math.max(1, Math.min(100, Math.floor(limit)))
    const ftsQuery = query ? sanitizeFtsQuery(query) : ''
    if (ftsQuery) {
      try {
        const rows = this.db
          .prepare(`
            SELECT c.payload_json
            FROM records_fts f
            JOIN cached_records c ON c.model = f.model AND c.res_id = f.res_id
            WHERE f.model = ? AND records_fts MATCH ?
            ORDER BY bm25(records_fts), c.updated_at DESC
            LIMIT ?
          `)
          .all(model, ftsQuery, safeLimit) as Array<{ payload_json: string }>
        if (rows.length > 0) {
          return rows.map((r) => JSON.parse(r.payload_json) as Record<string, unknown>)
        }
      } catch {
        // Fallback to LIKE below when query contains unsupported tokens
      }
      const like = `%${query!.trim()}%`
      const fallback = this.db
        .prepare(`
          SELECT payload_json
          FROM cached_records
          WHERE model = ? AND (display_name LIKE ? OR payload_json LIKE ?)
          ORDER BY updated_at DESC
          LIMIT ?
        `)
        .all(model, like, like, safeLimit) as Array<{ payload_json: string }>
      return fallback.map((r) => JSON.parse(r.payload_json) as Record<string, unknown>)
    }

    const rows = this.db
      .prepare(`
        SELECT payload_json
        FROM cached_records
        WHERE model = ?
        ORDER BY updated_at DESC, res_id DESC
        LIMIT ?
      `)
      .all(model, safeLimit) as Array<{ payload_json: string }>
    return rows.map((r) => JSON.parse(r.payload_json) as Record<string, unknown>)
  }

  enqueueOutbox(input: {
    model: string
    operation: OutboxOperation
    resId?: number
    parentClientUuid?: string
    method?: string
    tempName?: string
    payload: Record<string, unknown>
    clientCreatedAt?: number
  }): OutboxEntry {
    const clientUuid = `c-${input.model.replace(/\./g, '-')}-${randomUUID().slice(0, 8)}`
    const clientCreatedAt = input.clientCreatedAt ?? Date.now()
    this.db
      .prepare(`
        INSERT INTO outbox_staging (
          client_uuid, model, operation, res_id, parent_client_uuid,
          method, temp_name, payload_json, client_created_at, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')
      `)
      .run(
        clientUuid,
        input.model,
        input.operation,
        input.resId ?? null,
        input.parentClientUuid ?? null,
        input.method ?? null,
        input.tempName ?? null,
        JSON.stringify(input.payload),
        clientCreatedAt,
      )

    return {
      clientUuid,
      model: input.model,
      operation: input.operation,
      resId: input.resId,
      parentClientUuid: input.parentClientUuid,
      method: input.method,
      tempName: input.tempName,
      payload: input.payload,
      clientCreatedAt,
      status: 'pending',
    }
  }

  listOutbox(status?: OutboxStatus): OutboxEntry[] {
    const rows = (
      status
        ? this.db
            .prepare('SELECT * FROM outbox_staging WHERE status = ? ORDER BY client_created_at ASC')
            .all(status)
        : this.db
            .prepare('SELECT * FROM outbox_staging ORDER BY client_created_at ASC')
            .all()
    ) as Array<Record<string, any>>

    return rows.map((r) => ({
      clientUuid: r.client_uuid,
      model: r.model,
      operation: r.operation as OutboxOperation,
      resId: typeof r.res_id === 'number' ? r.res_id : undefined,
      parentClientUuid: r.parent_client_uuid || undefined,
      method: r.method || undefined,
      tempName: r.temp_name || undefined,
      payload: JSON.parse(r.payload_json) as Record<string, unknown>,
      clientCreatedAt: Number(r.client_created_at),
      status: r.status as OutboxStatus,
      lastError: r.last_error || undefined,
      serverId: typeof r.server_id === 'number' ? r.server_id : undefined,
      serverName: r.server_name || undefined,
    }))
  }

  getOutboxItem(clientUuid: string): OutboxEntry | undefined {
    const row = this.db
      .prepare('SELECT * FROM outbox_staging WHERE client_uuid = ?')
      .get(clientUuid) as Record<string, any> | undefined
    if (!row) return undefined
    return {
      clientUuid: row.client_uuid,
      model: row.model,
      operation: row.operation as OutboxOperation,
      resId: typeof row.res_id === 'number' ? row.res_id : undefined,
      parentClientUuid: row.parent_client_uuid || undefined,
      method: row.method || undefined,
      tempName: row.temp_name || undefined,
      payload: JSON.parse(row.payload_json) as Record<string, unknown>,
      clientCreatedAt: Number(row.client_created_at),
      status: row.status as OutboxStatus,
      lastError: row.last_error || undefined,
      serverId: typeof row.server_id === 'number' ? row.server_id : undefined,
      serverName: row.server_name || undefined,
    }
  }

  markOutboxSynced(clientUuid: string, serverId?: number, serverName?: string): void {
    this.db
      .prepare(`
        UPDATE outbox_staging
        SET status = 'synced', server_id = ?, server_name = ?, last_error = NULL
        WHERE client_uuid = ?
      `)
      .run(serverId ?? null, serverName ?? null, clientUuid)
  }

  markOutboxError(clientUuid: string, message: string): void {
    this.db
      .prepare(`
        UPDATE outbox_staging
        SET status = 'error', last_error = ?
        WHERE client_uuid = ?
      `)
      .run(message, clientUuid)
  }

  clearSyncedOutbox(): number {
    const res = this.db.prepare("DELETE FROM outbox_staging WHERE status = 'synced'").run()
    return Number(res.changes || 0)
  }

  getStats(): CacheStats {
    const cached = this.db.prepare('SELECT COUNT(*) AS cnt FROM cached_records').get() as { cnt: number }
    const pending = this.db
      .prepare("SELECT COUNT(*) AS cnt FROM outbox_staging WHERE status IN ('pending', 'error')")
      .get() as { cnt: number }
    const synced = this.db
      .prepare('SELECT MAX(last_synced_at) AS ts FROM sync_meta')
      .get() as { ts?: number | null }
    return {
      totalCached: Number(cached.cnt || 0),
      pendingOutbox: Number(pending.cnt || 0),
      lastSyncedAt: typeof synced?.ts === 'number' ? synced.ts : undefined,
    }
  }
}
