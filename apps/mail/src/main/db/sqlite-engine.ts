import * as crypto from 'node:crypto'
import * as fs from 'node:fs'
import * as path from 'node:path'
import type { EmailAttachment, EmailBody, EmailMessage } from '../../shared/types'

const DISK_ATTACHMENT_THRESHOLD_CHARS = 8192

interface SqliteStatementLike {
  run: (...params: any[]) => any
  get: (...params: any[]) => any
  all: (...params: any[]) => any[]
}

interface SqliteDatabaseLike {
  exec: (sql: string) => void
  prepare: (sql: string) => SqliteStatementLike
  close: () => void
}

function loadNodeSqlite(): { DatabaseSync: new (file: string) => SqliteDatabaseLike } | null {
  try {
    // ponytail: dùng node:sqlite tích hợp sẵn trong Electron 43 (Node 24+) và Node 22+, không cần native C++ addon
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('node:sqlite')
    if (mod && typeof mod.DatabaseSync === 'function') {
      return mod
    }
  } catch {
    // Môi trường cũ chưa hỗ trợ node:sqlite sẽ fallback sang lưu JSON
  }
  return null
}

function stripTagsQuick(html: string): string {
  return String(html || '')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function buildSafeFtsQuery(rawQuery: string): string {
  const tokens = String(rawQuery || '')
    .replace(/["'()*:^~\\]/g, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 1)
    .slice(0, 12)
  if (tokens.length === 0) return ''
  return tokens.map((t) => `"${t}"*`).join(' AND ')
}

/**
 * Động cơ SQLite thực (WAL + FTS5) kết hợp tách tệp đính kèm lớn ra đĩa
 * cho VuaOffice Mail (hạng mục A4 — Outlook Parity).
 */
export class NativeMailSqliteEngine {
  readonly dbPath: string
  readonly attachmentsDir: string
  private db: SqliteDatabaseLike | null = null
  readonly engine: 'sqlite_wal_fts5' | 'json_fallback'

  constructor(dbDir: string) {
    if (!fs.existsSync(dbDir)) {
      fs.mkdirSync(dbDir, { recursive: true })
    }
    this.dbPath = path.join(dbDir, 'vuamail-local.sqlite')
    this.attachmentsDir = path.join(dbDir, 'mail-attachments')
    if (!fs.existsSync(this.attachmentsDir)) {
      fs.mkdirSync(this.attachmentsDir, { recursive: true })
    }

    const sqliteMod = loadNodeSqlite()
    if (sqliteMod) {
      try {
        const db = new sqliteMod.DatabaseSync(this.dbPath)
        db.exec(`
          PRAGMA journal_mode = WAL;
          PRAGMA synchronous = NORMAL;
          CREATE TABLE IF NOT EXISTS mail_kv (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL,
            updated_at INTEGER NOT NULL
          );
          CREATE VIRTUAL TABLE IF NOT EXISTS emails_fts USING fts5(
            email_id UNINDEXED,
            account_id UNINDEXED,
            folder_id UNINDEXED,
            subject,
            sender,
            recipients,
            body_text,
            tokenize='unicode61 remove_diacritics 2'
          );
        `)
        this.db = db
        this.engine = 'sqlite_wal_fts5'
        return
      } catch {
        // Fallback an toàn sang JSON nếu file sqlite bị khoá hoặc không khả dụng
      }
    }
    this.engine = 'json_fallback'
  }

  close(): void {
    try {
      this.db?.exec('PRAGMA wal_checkpoint(TRUNCATE);')
    } catch {}
    try {
      this.db?.close()
    } catch {}
    this.db = null
  }

  readSnapshot(): string | null {
    if (!this.db) return null
    try {
      const row = this.db.prepare('SELECT value FROM mail_kv WHERE key = ?').get('mail_store_v1')
      return typeof row?.value === 'string' ? row.value : null
    } catch {
      return null
    }
  }

  writeSnapshot(jsonText: string): boolean {
    if (!this.db) return false
    try {
      this.db
        .prepare(
          'INSERT INTO mail_kv (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at',
        )
        .run('mail_store_v1', jsonText, Date.now())
      return true
    } catch {
      return false
    }
  }

  /**
   * Tách tệp đính kèm lớn (> 8 KB) ra thư mục mail-attachments/<sha256>.bin
   * để tránh phình RAM/DB khi hộp thư có hàng trăm tệp đính kèm.
   */
  offloadAttachmentToDisk(att: EmailAttachment): EmailAttachment {
    if (!att || !att.contentBase64) return att
    const clean = att.contentBase64.replace(/\s+/g, '')
    if (clean.length <= DISK_ATTACHMENT_THRESHOLD_CHARS) return att
    try {
      const buf = Buffer.from(clean, 'base64')
      if (buf.length === 0) return att
      const hash = crypto.createHash('sha256').update(buf).digest('hex')
      const diskPath = path.join(this.attachmentsDir, `${hash}.bin`)
      if (!fs.existsSync(diskPath)) {
        fs.writeFileSync(diskPath, buf)
      }
      const next: EmailAttachment = {
        ...att,
        sizeBytes: att.sizeBytes || buf.length,
        diskPath,
      }
      delete next.contentBase64
      return next
    } catch {
      return att
    }
  }

  offloadAttachments(attachments?: EmailAttachment[]): EmailAttachment[] | undefined {
    if (!Array.isArray(attachments) || attachments.length === 0) return attachments
    return attachments.map((a) => this.offloadAttachmentToDisk(a))
  }

  hydrateAttachment(att: EmailAttachment): EmailAttachment {
    if (!att || att.contentBase64 || !att.diskPath) return att
    try {
      if (fs.existsSync(att.diskPath)) {
        const buf = fs.readFileSync(att.diskPath)
        return {
          ...att,
          contentBase64: buf.toString('base64'),
          sizeBytes: att.sizeBytes || buf.length,
        }
      }
    } catch {}
    return att
  }

  upsertFtsEmail(email: EmailMessage, body?: EmailBody | null): void {
    if (!this.db) return
    try {
      this.db.prepare('DELETE FROM emails_fts WHERE email_id = ?').run(email.id)
      const sender = `${email.senderName || ''} ${email.senderEmail || ''}`.trim()
      const recipients = [
        ...(email.recipientEmails || []),
        ...(email.ccEmails || []),
        ...(email.bccEmails || []),
      ]
        .join(' ')
        .trim()
      const bodyText = (
        body?.plainText ||
        (body?.html ? stripTagsQuick(body.html) : '') ||
        email.snippet ||
        ''
      ).slice(0, 65536)
      this.db
        .prepare(
          'INSERT INTO emails_fts (email_id, account_id, folder_id, subject, sender, recipients, body_text) VALUES (?, ?, ?, ?, ?, ?, ?)',
        )
        .run(
          email.id,
          email.accountId,
          email.folderId,
          email.subject || '',
          sender,
          recipients,
          bodyText,
        )
    } catch {
      // Không để lỗi FTS làm gián đoạn luồng lưu thư chính
    }
  }

  deleteFtsEmail(emailId: string): void {
    if (!this.db) return
    try {
      this.db.prepare('DELETE FROM emails_fts WHERE email_id = ?').run(emailId)
    } catch {}
  }

  rebuildFtsIndex(emails: EmailMessage[], bodies: Record<string, EmailBody>): number {
    if (!this.db) return 0
    try {
      this.db.exec('BEGIN IMMEDIATE')
      this.db.exec('DELETE FROM emails_fts')
      const insertStmt = this.db.prepare(
        'INSERT INTO emails_fts (email_id, account_id, folder_id, subject, sender, recipients, body_text) VALUES (?, ?, ?, ?, ?, ?, ?)',
      )
      for (const email of emails) {
        const body = bodies[email.id]
        const sender = `${email.senderName || ''} ${email.senderEmail || ''}`.trim()
        const recipients = [
          ...(email.recipientEmails || []),
          ...(email.ccEmails || []),
          ...(email.bccEmails || []),
        ]
          .join(' ')
          .trim()
        const bodyText = (
          body?.plainText ||
          (body?.html ? stripTagsQuick(body.html) : '') ||
          email.snippet ||
          ''
        ).slice(0, 65536)
        insertStmt.run(
          email.id,
          email.accountId,
          email.folderId,
          email.subject || '',
          sender,
          recipients,
          bodyText,
        )
      }
      this.db.exec('COMMIT')
      return emails.length
    } catch {
      try {
        this.db.exec('ROLLBACK')
      } catch {}
      return 0
    }
  }

  searchFts(rawQuery: string, accountId?: string, limit = 200): string[] | null {
    if (!this.db) return null
    const ftsQuery = buildSafeFtsQuery(rawQuery)
    if (!ftsQuery) return []
    try {
      const rows =
        accountId && accountId !== 'all_accounts'
          ? this.db
              .prepare(
                'SELECT email_id FROM emails_fts WHERE emails_fts MATCH ? AND account_id = ? ORDER BY bm25(emails_fts) LIMIT ?',
              )
              .all(ftsQuery, accountId, limit)
          : this.db
              .prepare(
                'SELECT email_id FROM emails_fts WHERE emails_fts MATCH ? ORDER BY bm25(emails_fts) LIMIT ?',
              )
              .all(ftsQuery, limit)
      return rows.map((r) => String(r.email_id))
    } catch {
      return null
    }
  }

  getFtsIndexedCount(): number {
    if (!this.db) return 0
    try {
      const row = this.db.prepare('SELECT count(*) AS cnt FROM emails_fts').get()
      return Number(row?.cnt || 0)
    } catch {
      return 0
    }
  }

  getDbSizeBytes(): number {
    let total = 0
    for (const p of [this.dbPath, `${this.dbPath}-wal`, `${this.dbPath}-shm`]) {
      try {
        if (fs.existsSync(p)) total += fs.statSync(p).size
      } catch {}
    }
    return total
  }

  getDiskAttachmentsStats(): { count: number; sizeBytes: number } {
    let count = 0
    let sizeBytes = 0
    try {
      if (!fs.existsSync(this.attachmentsDir)) return { count: 0, sizeBytes: 0 }
      for (const name of fs.readdirSync(this.attachmentsDir)) {
        const full = path.join(this.attachmentsDir, name)
        try {
          const st = fs.statSync(full)
          if (st.isFile()) {
            count++
            sizeBytes += st.size
          }
        } catch {}
      }
    } catch {}
    return { count, sizeBytes }
  }

  cleanOrphanAttachments(referencedPaths: Set<string>): number {
    let removed = 0
    try {
      if (!fs.existsSync(this.attachmentsDir)) return 0
      for (const name of fs.readdirSync(this.attachmentsDir)) {
        const full = path.join(this.attachmentsDir, name)
        if (!referencedPaths.has(full)) {
          try {
            fs.unlinkSync(full)
            removed++
          } catch {}
        }
      }
    } catch {}
    return removed
  }

  repairAndCompact(
    emails: EmailMessage[],
    bodies: Record<string, EmailBody>,
  ): {
    ok: boolean
    integrity: string
    reindexedCount: number
    removedOrphanAttachments: number
    sizeBeforeBytes: number
    sizeAfterBytes: number
    error?: string
  } {
    const sizeBeforeBytes = this.getDbSizeBytes() + this.getDiskAttachmentsStats().sizeBytes
    const referenced = new Set<string>()
    for (const e of emails) {
      for (const att of e.attachments || []) {
        if (att.diskPath) referenced.add(att.diskPath)
      }
    }
    const removedOrphanAttachments = this.cleanOrphanAttachments(referenced)

    if (!this.db) {
      const sizeAfterBytes = this.getDbSizeBytes() + this.getDiskAttachmentsStats().sizeBytes
      return {
        ok: true,
        integrity: 'json_fallback_ok',
        reindexedCount: emails.length,
        removedOrphanAttachments,
        sizeBeforeBytes,
        sizeAfterBytes,
      }
    }

    try {
      const checkRow = this.db.prepare('PRAGMA integrity_check').get()
      const integrity = String(checkRow?.integrity_check || 'ok')
      const reindexedCount = this.rebuildFtsIndex(emails, bodies)
      this.db.exec('PRAGMA wal_checkpoint(TRUNCATE);')
      this.db.exec('VACUUM;')
      const sizeAfterBytes = this.getDbSizeBytes() + this.getDiskAttachmentsStats().sizeBytes
      return {
        ok: integrity.toLowerCase() === 'ok',
        integrity,
        reindexedCount,
        removedOrphanAttachments,
        sizeBeforeBytes,
        sizeAfterBytes,
      }
    } catch (err: any) {
      const sizeAfterBytes = this.getDbSizeBytes() + this.getDiskAttachmentsStats().sizeBytes
      return {
        ok: false,
        integrity: 'error',
        reindexedCount: 0,
        removedOrphanAttachments,
        sizeBeforeBytes,
        sizeAfterBytes,
        error: err?.message || 'Không thể nén/sửa CSDL SQLite',
      }
    }
  }
}
