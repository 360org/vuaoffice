import * as tls from 'node:tls'
import * as net from 'node:net'
import { StringDecoder } from 'node:string_decoder'
import {
  parseEml,
  buildEml,
  buildSmtpResolver,
  sanitizeAddressList,
  sanitizeSingleAddress,
  type SmtpResolver,
} from '@genoffice/mail-engine'
import {
  parseDispositionNotificationTo,
  parseListUnsubscribeHeader,
} from '../utils/mail-intelligence'
import type { FolderKind, ListUnsubscribeInfo, MailSecurityMode } from '../../shared/types'

export interface RemoteImapFolder {
  remotePath: string
  name: string
  delimiter: string
  flags: string[]
  specialUse?: string
  kind: FolderKind
  noSelect: boolean
  subscribed: boolean
}

export interface ImapQuotaResponse {
  usedBytes: number
  limitBytes: number
  percent: number
}

export interface ImapIdleHandle {
  stop: () => void
  readonly active: boolean
}

export interface ImapAuthOptions {
  host: string
  port?: number
  tls?: boolean
  security?: MailSecurityMode
  allowSelfSignedCert?: boolean
  user: string
  pass?: string
  accessToken?: string
  authType: 'oauth2' | 'app_password' | 'password'
}

export interface SmtpAuthOptions {
  host: string
  port?: number
  tls?: boolean
  security?: MailSecurityMode
  allowSelfSignedCert?: boolean
  user: string
  pass?: string
  accessToken?: string
  authType: 'oauth2' | 'app_password' | 'password'
}

export interface Pop3AuthOptions {
  host: string
  port?: number
  tls?: boolean
  security?: MailSecurityMode
  allowSelfSignedCert?: boolean
  user: string
  pass?: string
  accessToken?: string
  authType: 'oauth2' | 'app_password' | 'password'
}

export interface TestConnectionResult {
  ok: boolean
  protocol: 'imap' | 'pop3' | 'smtp'
  message: string
}

export interface FetchedMailItem {
  uid: string
  imapUid?: number
  imapMailbox?: string
  from: string
  fromName?: string
  to: string
  recipientEmails?: string[]
  ccEmails?: string[]
  subject: string
  dateIso: string
  isRead?: boolean
  isFlagged?: boolean
  isAnswered?: boolean
  sizeBytes?: number
  snippet: string
  bodyHtml?: string
  plainText?: string
  hasAttachments?: boolean
  attachments?: Array<{
    id: string
    filename: string
    mimeType: string
    sizeBytes: number
    contentBase64?: string
    contentId?: string
  }>
  rawHeaders?: string
  /** Optional lossless RFC 5322 source kept for native Exchange → IMAP migration APPEND. */
  rawEml?: string
  messageId?: string
  listUnsubscribe?: ListUnsubscribeInfo
  readReceiptTo?: string
}

/**
 * Builds RFC 6161 / SASL XOAUTH2 token buffer string
 * Format: base64("user=" + userName + "^Aauth=Bearer " + accessToken + "^A^A")
 */
export function buildXOAuth2Token(user: string, accessToken: string): string {
  const authString = `user=${user}\x01auth=Bearer ${accessToken}\x01\x01`
  return Buffer.from(authString).toString('base64')
}

export function resolveMailSecurityMode(
  security: MailSecurityMode | undefined,
  tlsFlag: boolean | undefined,
  port: number | undefined,
  implicitTlsPort: number,
): MailSecurityMode {
  if (security === 'ssl_tls' || security === 'starttls' || security === 'none') {
    return security
  }
  if (tlsFlag === true) return 'ssl_tls'
  if (tlsFlag === false) return 'starttls'
  return (port ?? implicitTlsPort) === implicitTlsPort ? 'ssl_tls' : 'starttls'
}

export function createTlsConnectionOptions(
  host: string,
  port: number,
  allowSelfSignedCert = false,
): tls.ConnectionOptions {
  return { host, port, rejectUnauthorized: !allowSelfSignedCert }
}

function escapeImapString(val: string): string {
  return String(val ?? '').replace(/\\/g, '\\\\').replace(/"/g, '\\"')
}

/**
 * RFC 3501 §5.1.3 — Giải mã tên thư mục IMAP Modified UTF-7 sang UTF-8 (hỗ trợ tên thư mục tiếng Việt).
 */
export function decodeImapUtf7(input: string): string {
  return String(input || '').replace(/&([^-]*)-/g, (_match, encoded: string) => {
    if (!encoded) return '&'
    try {
      const b64 = encoded.replace(/,/g, '/')
      const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4)
      const buf = Buffer.from(padded, 'base64')
      // IMAP UTF-7 mã hoá UTF-16BE
      let out = ''
      for (let i = 0; i + 1 < buf.length; i += 2) {
        out += String.fromCharCode((buf[i] << 8) | buf[i + 1])
      }
      return out
    } catch {
      return `&${encoded}-`
    }
  })
}

/**
 * RFC 3501 §5.1.3 — Mã hoá tên thư mục UTF-8 sang IMAP Modified UTF-7 khi gửi lệnh CREATE/RENAME/SELECT.
 */
export function encodeImapUtf7(input: string): string {
  let out = ''
  let nonAscii = ''
  const flushNonAscii = () => {
    if (!nonAscii) return
    const buf = Buffer.alloc(nonAscii.length * 2)
    for (let i = 0; i < nonAscii.length; i++) {
      const code = nonAscii.charCodeAt(i)
      buf[i * 2] = (code >> 8) & 0xff
      buf[i * 2 + 1] = code & 0xff
    }
    const b64 = buf.toString('base64').replace(/=+$/, '').replace(/\//g, ',')
    out += `&${b64}-`
    nonAscii = ''
  }
  for (const ch of String(input || '')) {
    const code = ch.charCodeAt(0)
    if (code >= 0x20 && code <= 0x7e) {
      flushNonAscii()
      out += ch === '&' ? '&-' : ch
    } else {
      nonAscii += ch
    }
  }
  flushNonAscii()
  return out
}

export function inferFolderKindFromImap(remotePath: string, flags: string[]): {
  kind: FolderKind
  specialUse?: string
} {
  const lowerFlags = flags.map((f) => f.toLowerCase())
  const specialMap: Array<[string, FolderKind]> = [
    ['\\inbox', 'inbox'],
    ['\\sent', 'sent'],
    ['\\drafts', 'drafts'],
    ['\\trash', 'trash'],
    ['\\junk', 'junk'],
    ['\\archive', 'archive'],
  ]
  for (const [flag, kind] of specialMap) {
    if (lowerFlags.includes(flag)) {
      return { kind, specialUse: flags[lowerFlags.indexOf(flag)] }
    }
  }
  const decoded = decodeImapUtf7(remotePath).trim()
  const leaf = decoded.split(/[/.]/).pop()?.toLowerCase() || decoded.toLowerCase()
  if (decoded.toUpperCase() === 'INBOX' || leaf === 'inbox') return { kind: 'inbox' }
  if (/^(sent|sent items|sent mail|sent messages|đã gửi|thư đã gửi)$/.test(leaf)) return { kind: 'sent' }
  if (/^(drafts?|thư nháp)$/.test(leaf)) return { kind: 'drafts' }
  if (/^(trash|deleted|deleted items|deleted messages|bin|thùng rác)$/.test(leaf)) return { kind: 'trash' }
  if (/^(junk|junk e-?mail|spam|bulk mail|thư rác)$/.test(leaf)) return { kind: 'junk' }
  if (/^(archive|all mail|kho lưu trữ|lưu trữ)$/.test(leaf)) return { kind: 'archive' }
  return { kind: 'custom' }
}

/**
 * Phân tích 1 dòng phản hồi `* LIST (\HasNoChildren \Sent) "/" "[Gmail]/Sent Mail"` (RFC 3501 / RFC 6154).
 */
export function parseImapListLine(line: string): RemoteImapFolder | null {
  const m = /^\*\s+(?:LIST|LSUB|XLIST)\s+\(([^)]*)\)\s+(NIL|"(?:[^"\\]|\\.)*")\s+(.+)$/i.exec(
    line.trim(),
  )
  if (!m) return null
  const flags = m[1]
    .split(/\s+/)
    .map((f) => f.trim())
    .filter(Boolean)
  const rawDelim = m[2]
  const delimiter =
    rawDelim.toUpperCase() === 'NIL'
      ? '/'
      : rawDelim.slice(1, -1).replace(/\\(.)/g, '$1') || '/'
  let rawPath = m[3].trim()
  if (rawPath.startsWith('"') && rawPath.endsWith('"')) {
    rawPath = rawPath.slice(1, -1).replace(/\\(.)/g, '$1')
  }
  if (!rawPath) return null
  const decodedPath = decodeImapUtf7(rawPath)
  const parts = delimiter ? decodedPath.split(delimiter) : [decodedPath]
  const leafName = parts[parts.length - 1] || decodedPath
  const { kind, specialUse } = inferFolderKindFromImap(rawPath, flags)
  const noSelect = flags.some((f) => /^\\(noselect|nonexistent)$/i.test(f))
  return {
    remotePath: rawPath,
    name: leafName,
    delimiter,
    flags,
    specialUse,
    kind,
    noSelect,
    subscribed: true,
  }
}

/**
 * Phân tích dòng `* QUOTA "..." (STORAGE <usedKb> <limitKb>)` (RFC 2087).
 */
export function parseImapQuotaLines(lines: string[]): ImapQuotaResponse | null {
  for (const line of lines) {
    const m = /\bSTORAGE\s+(\d+)\s+(\d+)\b/i.exec(line)
    if (m) {
      const usedKb = Number(m[1])
      const limitKb = Number(m[2])
      if (Number.isFinite(usedKb) && Number.isFinite(limitKb) && limitKb > 0) {
        const usedBytes = usedKb * 1024
        const limitBytes = limitKb * 1024
        return {
          usedBytes,
          limitBytes,
          percent: Math.min(100, Math.round((usedBytes / limitBytes) * 100)),
        }
      }
    }
  }
  return null
}

/**
 * Phân tích dòng `* SEARCH 101 102 105` trả danh sách UID số nguyên tăng dần.
 */
export function parseImapSearchUids(lines: string[]): number[] {
  const uids: number[] = []
  for (const line of lines) {
    const m = /^\*\s+SEARCH\b(.*)$/i.exec(line.trim())
    if (!m) continue
    for (const part of m[1].trim().split(/\s+/)) {
      const n = Number(part)
      if (Number.isInteger(n) && n > 0) uids.push(n)
    }
  }
  return Array.from(new Set(uids)).sort((a, b) => a - b)
}

function sanitizeUidPart(val: string): string {
  return val.replace(/[^a-zA-Z0-9._-]/g, '_')
}

function extractBareEmail(raw: string, resolver?: SmtpResolver): string {
  const sanitized = sanitizeSingleAddress(raw, resolver)
  if (sanitized.status === 'valid' && sanitized.address) {
    return sanitized.address.address
  }
  const trimmed = raw.trim()
  const m = /<([^<>]+)>/.exec(trimmed)
  return (m ? m[1] : trimmed).replace(/[\r\n<>'"]/g, '').trim()
}

function formatEhloDomain(user: string, host: string): string {
  if (user?.includes('@')) {
    return user.split('@')[1].trim() || 'localhost'
  }
  const cleanHost = (host || '').trim()
  if (!cleanHost) return 'localhost'
  return net.isIP(cleanHost) ? `[${cleanHost}]` : cleanHost
}

function toFetchedMailItem(
  uid: string,
  rawEmlInput: string | Buffer,
  fallbackTo: string,
): FetchedMailItem {
  const parsed = parseEml(rawEmlInput)
  const rawEml = typeof rawEmlInput === 'string' ? rawEmlInput : rawEmlInput.toString('utf8')
  const splitIdx = rawEml.search(/\r?\n\r?\n/)
  const rawHeaders = (splitIdx >= 0 ? rawEml.slice(0, splitIdx) : rawEml).slice(0, 16384)
  const listUnsubscribe = parseListUnsubscribeHeader(parsed.headers['list-unsubscribe'])
  const readReceiptTo = parseDispositionNotificationTo(parsed.headers['disposition-notification-to'])
  const formatAddr = (a: { name?: string; address: string }) =>
    a.name && a.name !== a.address ? `${a.name} <${a.address}>` : a.address
  const recipientEmails = parsed.to.length > 0 ? parsed.to.map(formatAddr) : [fallbackTo]
  const ccEmails = parsed.cc?.length ? parsed.cc.map(formatAddr) : undefined
  return {
    uid,
    from: parsed.from.address || parsed.from.name || 'unknown@domain',
    fromName:
      parsed.from.name && parsed.from.name !== parsed.from.address ? parsed.from.name : undefined,
    to: parsed.to.map((t) => t.address).join(', ') || fallbackTo,
    recipientEmails,
    ccEmails,
    subject: parsed.subject,
    dateIso: new Date(parsed.date).toISOString(),
    snippet: parsed.snippet,
    bodyHtml: parsed.bodyHtml,
    plainText: parsed.bodyText,
    hasAttachments: parsed.attachments.length > 0,
    attachments: parsed.attachments.map((a) => ({
      id: a.id,
      filename: a.filename,
      mimeType: a.mimeType,
      sizeBytes: a.sizeBytes,
      contentBase64: a.contentBase64,
      ...(a.contentId ? { contentId: a.contentId } : {}),
    })),
    rawHeaders: rawHeaders || undefined,
    rawEml,
    messageId: parsed.messageId || undefined,
    listUnsubscribe,
    readReceiptTo,
  }
}

/**
 * Native IMAP Client Engine using Node.js TLS/TCP sockets
 * Implements RFC3501, RFC2595 STARTTLS & RFC6161 XOAUTH2 with proper tagged state machine
 * and byte-exact literal ({bytes}) parsing.
 */
export class NativeImapClient {
  private tagCounter = 1

  constructor(private config: ImapAuthOptions) {}

  private nextTag(): string {
    return `A${this.tagCounter++}`
  }

  async testConnection(): Promise<TestConnectionResult> {
    try {
      await this.runSession('test', 'INBOX', 1)
      return {
        ok: true,
        protocol: 'imap',
        message: `Kết nối IMAP (${this.config.host}:${this.config.port || 993}) thành công`,
      }
    } catch (err: any) {
      return {
        ok: false,
        protocol: 'imap',
        message: err?.message || 'Kết nối IMAP thất bại',
      }
    }
  }

  async connectAndFetchRecent(
    folderOrLimit: string | number = 'INBOX',
    limit = 10,
    skipImapUids?: Set<number>,
  ): Promise<FetchedMailItem[]> {
    if (typeof folderOrLimit === 'number') {
      return this.runSession('fetch', 'INBOX', folderOrLimit, skipImapUids)
    }
    return this.runSession('fetch', folderOrLimit || 'INBOX', limit, skipImapUids)
  }

  private runSession(
    mode: 'fetch' | 'test',
    folderName: string,
    limit: number,
    skipImapUids?: Set<number>,
  ): Promise<FetchedMailItem[]> {
    return new Promise((resolve, reject) => {
      const hasOAuth = this.config.authType === 'oauth2' && Boolean(this.config.accessToken)
      if (!hasOAuth && !this.config.pass) {
        reject(new Error('Không có thông tin xác thực IMAP (Password hoặc Token)'))
        return
      }

      const securityMode = resolveMailSecurityMode(
        this.config.security,
        this.config.tls,
        this.config.port,
        993,
      )
      const useTls = securityMode === 'ssl_tls'
      const port = this.config.port || (useTls ? 993 : 143)
      let socket: tls.TLSSocket | net.Socket | null = null
      let settled = false
      let isSecure = useTls
      let stage: 'greet' | 'starttls' | 'auth' | 'select' | 'fetch_uids' | 'fetch' = 'greet'
      let pendingTag = ''
      let existsCount = 0
      let missingUids: number[] = []
      let rawBuf = Buffer.alloc(0)
      let fetchBuf = Buffer.alloc(0)

      let idleTimer: NodeJS.Timeout | null = null
      let tlsTimer: NodeJS.Timeout | null = null
      const resetIdleTimer = () => {
        if (idleTimer) clearTimeout(idleTimer)
        idleTimer = setTimeout(() => {
          finish(() => reject(new Error(`IMAP connection timeout tới ${this.config.host}:${port}`)))
        }, 25000)
      }
      resetIdleTimer()

      const hardTimer = setTimeout(() => {
        finish(() => reject(new Error(`IMAP session timeout tới ${this.config.host}:${port}`)))
      }, 120000)

      const finish = (fn: () => void) => {
        if (settled) return
        settled = true
        if (idleTimer) clearTimeout(idleTimer)
        if (tlsTimer) clearTimeout(tlsTimer)
        clearTimeout(hardTimer)
        try {
          socket?.destroy()
        } catch {}
        socket = null
        fn()
      }

      const sendCmd = (cmd: string) => {
        if (socket && !socket.destroyed) {
          socket.write(`${cmd}\r\n`)
        }
      }

      const sendAuth = () => {
        pendingTag = this.nextTag()
        stage = 'auth'
        if (this.config.authType === 'oauth2' && this.config.accessToken) {
          const xoauth2Str = buildXOAuth2Token(this.config.user, this.config.accessToken)
          sendCmd(`${pendingTag} AUTHENTICATE XOAUTH2 ${xoauth2Str}`)
        } else {
          sendCmd(
            `${pendingTag} LOGIN "${escapeImapString(this.config.user)}" "${escapeImapString(this.config.pass || '')}"`,
          )
        }
      }

      const upgradeToTls = () => {
        if (!socket) return
        try {
          const plainSocket = socket
          plainSocket.removeAllListeners('data')
          plainSocket.removeAllListeners('error')
          plainSocket.removeAllListeners('timeout')
          const secureSocket = tls.connect({
            ...createTlsConnectionOptions(
              this.config.host,
              port,
              Boolean(this.config.allowSelfSignedCert),
            ),
            socket: plainSocket,
            ...(net.isIP(this.config.host) ? {} : { servername: this.config.host }),
          })
          socket = secureSocket
          isSecure = true
          attachHandlers(secureSocket)
          tlsTimer = setTimeout(() => {
            finish(() =>
              reject(new Error(`IMAP TLS handshake timeout tới ${this.config.host}:${port}`)),
            )
          }, 10000)
          secureSocket.on('secureConnect', () => {
            if (tlsTimer) {
              clearTimeout(tlsTimer)
              tlsTimer = null
            }
            resetIdleTimer()
            sendAuth()
          })
        } catch (err) {
          finish(() => reject(err))
        }
      }

      const checkTaggedLine = (line: string): 'OK' | 'NO' | 'BAD' | null => {
        if (!pendingTag) return null
        const m = new RegExp(`^${pendingTag}\\s+(OK|NO|BAD)\\b`, 'i').exec(line)
        return m ? (m[1].toUpperCase() as 'OK' | 'NO' | 'BAD') : null
      }

      const processLine = (line: string) => {
        if (stage === 'greet') {
          if (/^\*\s+(OK|PREAUTH)\b/i.test(line)) {
            if (!isSecure && securityMode === 'starttls') {
              pendingTag = this.nextTag()
              stage = 'starttls'
              sendCmd(`${pendingTag} STARTTLS`)
            } else {
              sendAuth()
            }
          } else if (/^\*\s+(BYE|NO|BAD)\b/i.test(line)) {
            finish(() => reject(new Error(`IMAP greeting lỗi: ${line}`)))
          }
          return
        }

        if (stage === 'starttls') {
          const status = checkTaggedLine(line)
          if (status === 'OK') {
            upgradeToTls()
          } else if (status === 'NO' || status === 'BAD') {
            finish(() => reject(new Error(`IMAP server từ chối STARTTLS: ${line}`)))
          }
          return
        }

        if (stage === 'auth') {
          // RFC 6161: server có thể gửi challenge "+ <base64>" khi XOAUTH2 thất bại -> trả dòng trống để nhận NO/BAD
          if (line.startsWith('+ ')) {
            sendCmd('')
            return
          }
          const status = checkTaggedLine(line)
          if (status === 'OK') {
            pendingTag = this.nextTag()
            stage = 'select'
            existsCount = 0
            sendCmd(`${pendingTag} SELECT "${escapeImapString(folderName)}"`)
          } else if (status === 'NO' || status === 'BAD') {
            finish(() => reject(new Error(`IMAP xác thực thất bại: ${line}`)))
          }
          return
        }

        if (stage === 'select') {
          const existsMatch = /^\*\s+(\d+)\s+EXISTS\b/i.exec(line)
          if (existsMatch) {
            existsCount = Number(existsMatch[1])
          }
          const status = checkTaggedLine(line)
          if (status === 'OK') {
            if (mode === 'test' || existsCount <= 0) {
              const logoutTag = this.nextTag()
              sendCmd(`${logoutTag} LOGOUT`)
              finish(() => resolve([]))
              return
            }
            const startSeq = Math.max(1, existsCount - Math.max(1, limit) + 1)
            if (skipImapUids && skipImapUids.size > 0) {
              // Tải danh sách UID nhẹ (~1KB) trước để bỏ qua các thư đã có sẵn trong SQLite
              pendingTag = this.nextTag()
              stage = 'fetch_uids'
              missingUids = []
              sendCmd(`${pendingTag} FETCH ${startSeq}:${existsCount} (UID)`)
              return
            }
            pendingTag = this.nextTag()
            stage = 'fetch'
            fetchBuf = rawBuf
            rawBuf = Buffer.alloc(0)
            sendCmd(`${pendingTag} FETCH ${startSeq}:${existsCount} (UID FLAGS BODY.PEEK[])`)
          } else if (status === 'NO' || status === 'BAD') {
            finish(() => reject(new Error(`IMAP không mở được thư mục ${folderName}: ${line}`)))
          }
          return
        }

        if (stage === 'fetch_uids') {
          if (line.startsWith('* ')) {
            const uidMatch = /\bUID\s+(\d+)\b/i.exec(line)
            if (uidMatch) {
              const uidNum = Number(uidMatch[1])
              if (uidNum > 0 && !skipImapUids?.has(uidNum)) {
                missingUids.push(uidNum)
              }
            }
            return
          }
          const status = checkTaggedLine(line)
          if (status === 'OK') {
            if (missingUids.length === 0) {
              const logoutTag = this.nextTag()
              sendCmd(`${logoutTag} LOGOUT`)
              finish(() => resolve([]))
              return
            }
            pendingTag = this.nextTag()
            stage = 'fetch'
            fetchBuf = rawBuf
            rawBuf = Buffer.alloc(0)
            sendCmd(`${pendingTag} UID FETCH ${missingUids.join(',')} (UID FLAGS BODY.PEEK[])`)
          } else if (status === 'NO' || status === 'BAD') {
            // Fallback an toàn nếu server từ chối lệnh FETCH (UID)
            const startSeq = Math.max(1, existsCount - Math.max(1, limit) + 1)
            pendingTag = this.nextTag()
            stage = 'fetch'
            fetchBuf = rawBuf
            rawBuf = Buffer.alloc(0)
            sendCmd(`${pendingTag} FETCH ${startSeq}:${existsCount} (UID FLAGS BODY.PEEK[])`)
          }
        }
      }

      const tryFinishFetch = (chunkLen: number) => {
        const tailStart = Math.max(0, fetchBuf.length - chunkLen - 256)
        const tailText = fetchBuf.subarray(tailStart).toString('utf8')
        const tagRe = new RegExp(
          `(?:^|\\r\\n)${pendingTag}\\s+(OK|NO|BAD)[^\\r\\n]*(?:\\r\\n|$)`,
          'i',
        )
        if (!tagRe.test(tailText)) return

        // Xác minh vị trí kết thúc bằng byte-walker để không bắt nhầm chuỗi tag bên trong nội dung thư
        const parsedRes = this.tryParseCompletedFetch(fetchBuf, pendingTag)
        if (!parsedRes.complete) return

        if (parsedRes.status !== 'OK') {
          finish(() => reject(new Error(`IMAP FETCH lỗi: ${parsedRes.statusLine}`)))
          return
        }

        const logoutTag = this.nextTag()
        sendCmd(`${logoutTag} LOGOUT`)
        finish(() => resolve(parsedRes.items))
      }

      const handleData = (chunk: Buffer) => {
        if (settled) return
        try {
          resetIdleTimer()
          if (stage === 'fetch') {
            fetchBuf = Buffer.concat([fetchBuf, chunk])
            tryFinishFetch(chunk.length)
            return
          }

          rawBuf = Buffer.concat([rawBuf, chunk])
          while ((stage as string) !== 'fetch' && !settled) {
            const nlIdx = rawBuf.indexOf('\r\n')
            if (nlIdx < 0) break
            const line = rawBuf.subarray(0, nlIdx).toString('utf8')
            rawBuf = rawBuf.subarray(nlIdx + 2)
            processLine(line)
          }
        } catch (err) {
          finish(() => reject(err))
        }
      }

      const attachHandlers = (s: tls.TLSSocket | net.Socket) => {
        s.on('data', handleData)
        s.on('error', (err) => finish(() => reject(err)))
        s.on('timeout', () =>
          finish(() => reject(new Error(`IMAP Socket timeout kết nối tới ${this.config.host}`))),
        )
      }

      try {
        const tlsOpts: tls.ConnectionOptions = {
          ...createTlsConnectionOptions(
            this.config.host,
            port,
            Boolean(this.config.allowSelfSignedCert),
          ),
          timeout: 15000,
          ...(net.isIP(this.config.host) ? {} : { servername: this.config.host }),
        }
        if (useTls) {
          socket = tls.connect(tlsOpts, () => {})
        } else {
          socket = net.connect({ host: this.config.host, port }, () => {})
        }
        attachHandlers(socket)
      } catch (err) {
        finish(() => reject(err))
      }
    })
  }

  /**
   * Byte-accurate IMAP FETCH response parser supporting literal sizes ({N}\r\n<N bytes>),
   * LITERAL+ ({N+}) and UID either before or after the message literal.
   */
  private tryParseCompletedFetch(
    buf: Buffer,
    fetchTag: string,
  ): {
    complete: boolean
    status?: 'OK' | 'NO' | 'BAD'
    statusLine?: string
    items: FetchedMailItem[]
  } {
    const items: FetchedMailItem[] = []
    let pos = 0
    let currentUid = ''
    let currentSeen = false
    let inFetchItem = false
    let pendingItem: {
      rawEmlBuf: Buffer
      uid: string
      isRead: boolean
      isFlagged: boolean
      isAnswered: boolean
    } | null = null

    const hasSeenFlag = (line: string): boolean => {
      const flagsMatch = /\bFLAGS\s*\(([^)]*)\)/i.exec(line)
      return Boolean(flagsMatch && /\\Seen\b/i.test(flagsMatch[1]))
    }
    const hasFlaggedFlag = (line: string): boolean => {
      const flagsMatch = /\bFLAGS\s*\(([^)]*)\)/i.exec(line)
      return Boolean(flagsMatch && /\\Flagged\b/i.test(flagsMatch[1]))
    }
    const hasAnsweredFlag = (line: string): boolean => {
      const flagsMatch = /\bFLAGS\s*\(([^)]*)\)/i.exec(line)
      return Boolean(flagsMatch && /\\Answered\b/i.test(flagsMatch[1]))
    }

    let currentFlagged = false
    let currentAnswered = false

    const flushPendingItem = () => {
      if (!pendingItem) return
      const { rawEmlBuf, uid, isRead, isFlagged, isAnswered } = pendingItem
      pendingItem = null
      try {
        const numericUid = uid && /^\d+$/.test(uid) ? Number(uid) : undefined
        const parsedUid = uid ? `imap_${sanitizeUidPart(this.config.host)}_${uid}` : ''
        const item = toFetchedMailItem(parsedUid, rawEmlBuf, this.config.user)
        if (!item.uid) {
          const parsed = parseEml(rawEmlBuf)
          item.uid = `imap_${sanitizeUidPart(this.config.host)}_${sanitizeUidPart(parsed.messageId)}`
        }
        item.imapUid = numericUid
        item.isRead = isRead
        item.isFlagged = isFlagged
        item.isAnswered = isAnswered
        item.sizeBytes = rawEmlBuf.length
        items.push(item)
      } catch {
        // Bỏ qua thư lỗi định dạng để không chặn cả hộp thư
      }
    }

    while (pos < buf.length) {
      const crlf = buf.indexOf('\r\n', pos)
      if (crlf < 0) {
        return { complete: false, items: [] }
      }

      const line = buf.subarray(pos, crlf).toString('utf8')
      pos = crlf + 2

      // Kiểm tra thẻ kết thúc FETCH: "<tag> OK/NO/BAD ..."
      const tagged = new RegExp(`^${fetchTag}\\s+(OK|NO|BAD)\\b(.*)$`, 'i').exec(line)
      if (tagged) {
        flushPendingItem()
        return {
          complete: true,
          status: tagged[1].toUpperCase() as 'OK' | 'NO' | 'BAD',
          statusLine: line,
          // Đảo ngược để thư mới nhất nằm đầu
          items: items.reverse(),
        }
      }

      if (/^\*\s+\d+\s+FETCH\b/i.test(line)) {
        flushPendingItem()
        inFetchItem = true
        const uidMatch = /\bUID\s+(\d+)/i.exec(line)
        currentUid = uidMatch?.[1] || ''
        currentSeen = hasSeenFlag(line)
        currentFlagged = hasFlaggedFlag(line)
        currentAnswered = hasAnsweredFlag(line)
      } else if (pendingItem) {
        // Nhiều máy chủ IMAP (Dovecot/Cyrus) đặt UID/FLAGS sau phần literal BODY[]
        if (!pendingItem.uid) {
          const uidMatch = /\bUID\s+(\d+)/i.exec(line)
          if (uidMatch) pendingItem.uid = uidMatch[1]
        }
        if (!pendingItem.isRead && hasSeenFlag(line)) pendingItem.isRead = true
        if (!pendingItem.isFlagged && hasFlaggedFlag(line)) pendingItem.isFlagged = true
        if (!pendingItem.isAnswered && hasAnsweredFlag(line)) pendingItem.isAnswered = true
      } else if (inFetchItem) {
        if (!currentUid) {
          const uidMatch = /\bUID\s+(\d+)/i.exec(line)
          if (uidMatch) currentUid = uidMatch[1]
        }
        if (!currentSeen && hasSeenFlag(line)) currentSeen = true
        if (!currentFlagged && hasFlaggedFlag(line)) currentFlagged = true
        if (!currentAnswered && hasAnsweredFlag(line)) currentAnswered = true
      }

      // Literal độ dài byte ở cuối dòng: "{1234}" hoặc "{1234+}" (LITERAL+)
      const litMatch = /\{(\d+)\+?\}\s*$/.exec(line)
      if (litMatch) {
        const litBytes = Number(litMatch[1])
        if (pos + litBytes > buf.length) {
          return { complete: false, items: [] }
        }
        const rawEmlBuf = Buffer.from(buf.subarray(pos, pos + litBytes))
        pos += litBytes
        pendingItem = {
          rawEmlBuf,
          uid: currentUid,
          isRead: currentSeen,
          isFlagged: currentFlagged,
          isAnswered: currentAnswered,
        }
        inFetchItem = false
        currentUid = ''
        currentSeen = false
        currentFlagged = false
        currentAnswered = false
      }
    }

    return { complete: false, items: [] }
  }

  /**
   * Mở phiên IMAP đã xác thực (TLS/STARTTLS + XOAUTH2/LOGIN) dùng chung cho mọi thao tác 2 chiều
   * (LIST, UID STORE, UID MOVE/COPY, EXPUNGE, APPEND, CREATE/RENAME/DELETE, GETQUOTAROOT, UID SEARCH/FETCH).
   */
  private async withAuthenticatedSession<T>(
    run: (ctx: {
      sendCommand: (commandBody: string) => Promise<{
        status: 'OK' | 'NO' | 'BAD'
        statusLine: string
        lines: string[]
      }>
      sendFetchRaw: (commandBody: string) => Promise<{
        status: 'OK' | 'NO' | 'BAD'
        statusLine: string
        items: FetchedMailItem[]
      }>
      sendAppendLiteral: (
        mailbox: string,
        flags: string[],
        rawEml: string,
      ) => Promise<{ status: 'OK' | 'NO' | 'BAD'; statusLine: string }>
    }) => Promise<T>,
  ): Promise<T> {
    const hasOAuth = this.config.authType === 'oauth2' && Boolean(this.config.accessToken)
    if (!hasOAuth && !this.config.pass) {
      throw new Error('Không có thông tin xác thực IMAP (Password hoặc Token)')
    }
    const securityMode = resolveMailSecurityMode(
      this.config.security,
      this.config.tls,
      this.config.port,
      993,
    )
    const useTls = securityMode === 'ssl_tls'
    const port = this.config.port || (useTls ? 993 : 143)

    return new Promise<T>((resolve, reject) => {
      let socket: tls.TLSSocket | net.Socket | null = null
      let closed = false
      let rawBuf = Buffer.alloc(0)
      let currentWaiter:
        | {
            kind: 'tagged'
            tag: string
            lines: string[]
            resolve: (v: { status: 'OK' | 'NO' | 'BAD'; statusLine: string; lines: string[] }) => void
            reject: (err: Error) => void
          }
        | {
            kind: 'greeting'
            resolve: () => void
            reject: (err: Error) => void
          }
        | {
            kind: 'continuation'
            tag: string
            resolve: (v: { ready: boolean; status?: 'OK' | 'NO' | 'BAD'; statusLine?: string }) => void
            reject: (err: Error) => void
          }
        | {
            kind: 'fetch'
            tag: string
            fetchBuf: Buffer
            resolve: (v: {
              status: 'OK' | 'NO' | 'BAD'
              statusLine: string
              items: FetchedMailItem[]
            }) => void
            reject: (err: Error) => void
          }
        | null = null

      const hardTimer = setTimeout(() => {
        cleanup(new Error(`IMAP command timeout tới ${this.config.host}:${port}`))
      }, 90000)

      const cleanup = (err?: Error) => {
        if (closed) return
        closed = true
        clearTimeout(hardTimer)
        if (err && currentWaiter) {
          const w = currentWaiter
          currentWaiter = null
          w.reject(err)
        }
        try {
          socket?.destroy()
        } catch {}
        socket = null
        if (err) reject(err)
      }

      const writeLine = (line: string) => {
        if (!socket || socket.destroyed) {
          throw new Error('IMAP socket đã đóng')
        }
        socket.write(`${line}\r\n`)
      }

      const pumpBuffer = () => {
        while (!closed && currentWaiter) {
          if (currentWaiter.kind === 'fetch') {
            if (rawBuf.length > 0) {
              currentWaiter.fetchBuf = Buffer.concat([currentWaiter.fetchBuf, rawBuf])
              rawBuf = Buffer.alloc(0)
            }
            const parsed = this.tryParseCompletedFetch(currentWaiter.fetchBuf, currentWaiter.tag)
            if (!parsed.complete) return
            const w = currentWaiter
            currentWaiter = null
            w.resolve({
              status: parsed.status || 'BAD',
              statusLine: parsed.statusLine || '',
              items: parsed.items,
            })
            return
          }

          const nl = rawBuf.indexOf('\r\n')
          if (nl < 0) return
          const line = rawBuf.subarray(0, nl).toString('utf8')
          rawBuf = rawBuf.subarray(nl + 2)

          if (currentWaiter.kind === 'greeting') {
            if (/^\*\s+(OK|PREAUTH)\b/i.test(line)) {
              const w = currentWaiter
              currentWaiter = null
              w.resolve()
            } else if (/^\*\s+(BYE|NO|BAD)\b/i.test(line)) {
              const w = currentWaiter
              currentWaiter = null
              w.reject(new Error(`IMAP greeting lỗi: ${line}`))
            }
            continue
          }

          if (currentWaiter.kind === 'continuation') {
            if (line.startsWith('+')) {
              const w = currentWaiter
              currentWaiter = null
              w.resolve({ ready: true })
              continue
            }
            const m = new RegExp(`^${currentWaiter.tag}\\s+(OK|NO|BAD)\\b`, 'i').exec(line)
            if (m) {
              const w = currentWaiter
              currentWaiter = null
              w.resolve({
                ready: false,
                status: m[1].toUpperCase() as 'OK' | 'NO' | 'BAD',
                statusLine: line,
              })
            }
            continue
          }

          if (currentWaiter.kind === 'tagged') {
            if (line.startsWith('+ ')) {
              // Challenge XOAUTH2 lỗi → gửi dòng trống để nhận phản hồi NO/BAD
              writeLine('')
              continue
            }
            const m = new RegExp(`^${currentWaiter.tag}\\s+(OK|NO|BAD)\\b`, 'i').exec(line)
            if (m) {
              const w = currentWaiter
              currentWaiter = null
              w.resolve({
                status: m[1].toUpperCase() as 'OK' | 'NO' | 'BAD',
                statusLine: line,
                lines: w.lines,
              })
            } else {
              currentWaiter.lines.push(line)
            }
          }
        }
      }

      const sendCommand = (commandBody: string) =>
        new Promise<{ status: 'OK' | 'NO' | 'BAD'; statusLine: string; lines: string[] }>(
          (res, rej) => {
            const tag = this.nextTag()
            currentWaiter = { kind: 'tagged', tag, lines: [], resolve: res, reject: rej }
            try {
              writeLine(`${tag} ${commandBody}`)
              pumpBuffer()
            } catch (e: any) {
              currentWaiter = null
              rej(e instanceof Error ? e : new Error(String(e)))
            }
          },
        )

      const sendFetchRaw = (commandBody: string) =>
        new Promise<{ status: 'OK' | 'NO' | 'BAD'; statusLine: string; items: FetchedMailItem[] }>(
          (res, rej) => {
            const tag = this.nextTag()
            currentWaiter = {
              kind: 'fetch',
              tag,
              fetchBuf: Buffer.alloc(0),
              resolve: res,
              reject: rej,
            }
            try {
              writeLine(`${tag} ${commandBody}`)
              pumpBuffer()
            } catch (e: any) {
              currentWaiter = null
              rej(e instanceof Error ? e : new Error(String(e)))
            }
          },
        )

      const sendAppendLiteral = async (
        mailbox: string,
        flags: string[],
        rawEml: string,
      ): Promise<{ status: 'OK' | 'NO' | 'BAD'; statusLine: string }> => {
        const tag = this.nextTag()
        const payloadBuf = Buffer.from(rawEml, 'utf8')
        const flagStr = flags.length > 0 ? ` (${flags.join(' ')})` : ''
        const cont = await new Promise<{
          ready: boolean
          status?: 'OK' | 'NO' | 'BAD'
          statusLine?: string
        }>((res, rej) => {
          currentWaiter = { kind: 'continuation', tag, resolve: res, reject: rej }
          try {
            writeLine(`${tag} APPEND "${escapeImapString(mailbox)}"${flagStr} {${payloadBuf.length}}`)
            pumpBuffer()
          } catch (e: any) {
            currentWaiter = null
            rej(e instanceof Error ? e : new Error(String(e)))
          }
        })
        if (!cont.ready) {
          return { status: cont.status || 'NO', statusLine: cont.statusLine || 'APPEND refused' }
        }
        return new Promise((res, rej) => {
          currentWaiter = {
            kind: 'tagged',
            tag,
            lines: [],
            resolve: (v) => res({ status: v.status, statusLine: v.statusLine }),
            reject: rej,
          }
          try {
            if (!socket || socket.destroyed) throw new Error('IMAP socket đã đóng')
            socket.write(Buffer.concat([payloadBuf, Buffer.from('\r\n')]))
            pumpBuffer()
          } catch (e: any) {
            currentWaiter = null
            rej(e instanceof Error ? e : new Error(String(e)))
          }
        })
      }

      const attachSocket = (s: tls.TLSSocket | net.Socket) => {
        s.on('data', (chunk: Buffer) => {
          if (closed) return
          rawBuf = Buffer.concat([rawBuf, chunk])
          pumpBuffer()
        })
        s.on('error', (err) => cleanup(err))
        s.on('close', () => {
          if (!closed && currentWaiter) {
            cleanup(new Error('IMAP kết nối bị đóng đột ngột'))
          }
        })
      }

      const startFlow = async () => {
        try {
          await new Promise<void>((res, rej) => {
            currentWaiter = { kind: 'greeting', resolve: res, reject: rej }
            pumpBuffer()
          })

          if (!useTls && securityMode === 'starttls') {
            const st = await sendCommand('STARTTLS')
            if (st.status !== 'OK' || !socket) {
              throw new Error(`IMAP server từ chối STARTTLS: ${st.statusLine}`)
            }
            const plain = socket
            plain.removeAllListeners('data')
            plain.removeAllListeners('error')
            plain.removeAllListeners('close')
            const secure = await new Promise<tls.TLSSocket>((res, rej) => {
              const sec = tls.connect({
                ...createTlsConnectionOptions(
                  this.config.host,
                  port,
                  Boolean(this.config.allowSelfSignedCert),
                ),
                socket: plain,
                ...(net.isIP(this.config.host) ? {} : { servername: this.config.host }),
              })
              sec.once('secureConnect', () => res(sec))
              sec.once('error', rej)
            })
            socket = secure
            attachSocket(secure)
          }

          const authRes =
            this.config.authType === 'oauth2' && this.config.accessToken
              ? await sendCommand(
                  `AUTHENTICATE XOAUTH2 ${buildXOAuth2Token(this.config.user, this.config.accessToken)}`,
                )
              : await sendCommand(
                  `LOGIN "${escapeImapString(this.config.user)}" "${escapeImapString(this.config.pass || '')}"`,
                )
          if (authRes.status !== 'OK') {
            throw new Error(`IMAP xác thực thất bại: ${authRes.statusLine}`)
          }

          const result = await run({ sendCommand, sendFetchRaw, sendAppendLiteral })
          try {
            await sendCommand('LOGOUT')
          } catch {}
          if (!closed) {
            closed = true
            clearTimeout(hardTimer)
            try {
              socket?.destroy()
            } catch {}
            socket = null
            resolve(result)
          }
        } catch (err: any) {
          cleanup(err instanceof Error ? err : new Error(String(err)))
        }
      }

      try {
        if (useTls) {
          socket = tls.connect({
            ...createTlsConnectionOptions(
              this.config.host,
              port,
              Boolean(this.config.allowSelfSignedCert),
            ),
            timeout: 15000,
            ...(net.isIP(this.config.host) ? {} : { servername: this.config.host }),
          })
        } else {
          socket = net.connect({ host: this.config.host, port })
        }
        attachSocket(socket)
        void startFlow()
      } catch (err: any) {
        cleanup(err instanceof Error ? err : new Error(String(err)))
      }
    })
  }

  /**
   * A2: Đồng bộ danh sách cây thư mục thật trên máy chủ IMAP (LIST + LSUB + RFC 6154 SPECIAL-USE).
   */
  async listFolders(): Promise<RemoteImapFolder[]> {
    return this.withAuthenticatedSession(async ({ sendCommand }) => {
      const listRes = await sendCommand('LIST "" "*"')
      if (listRes.status !== 'OK') {
        throw new Error(`IMAP LIST lỗi: ${listRes.statusLine}`)
      }
      const subscribedSet = new Set<string>()
      try {
        const lsubRes = await sendCommand('LSUB "" "*"')
        if (lsubRes.status === 'OK') {
          for (const line of lsubRes.lines) {
            const parsed = parseImapListLine(line)
            if (parsed) subscribedSet.add(parsed.remotePath)
          }
        }
      } catch {}

      const result: RemoteImapFolder[] = []
      const seen = new Set<string>()
      for (const line of listRes.lines) {
        const parsed = parseImapListLine(line)
        if (!parsed || parsed.noSelect || seen.has(parsed.remotePath)) continue
        seen.add(parsed.remotePath)
        parsed.subscribed = subscribedSet.size === 0 || subscribedSet.has(parsed.remotePath)
        result.push(parsed)
      }
      return result
    })
  }

  /** A2: Tạo thư mục mới trên máy chủ IMAP (tự mã hoá Modified UTF-7 + SUBSCRIBE). */
  async createMailbox(name: string): Promise<string> {
    const encoded = encodeImapUtf7(name.trim())
    await this.withAuthenticatedSession(async ({ sendCommand }) => {
      const res = await sendCommand(`CREATE "${escapeImapString(encoded)}"`)
      if (res.status !== 'OK') throw new Error(`IMAP CREATE lỗi: ${res.statusLine}`)
      await sendCommand(`SUBSCRIBE "${escapeImapString(encoded)}"`).catch(() => {})
    })
    return encoded
  }

  /** A2: Đổi tên thư mục trên máy chủ IMAP. */
  async renameMailbox(oldPath: string, newName: string): Promise<string> {
    const encodedNew = encodeImapUtf7(newName.trim())
    await this.withAuthenticatedSession(async ({ sendCommand }) => {
      const res = await sendCommand(
        `RENAME "${escapeImapString(oldPath)}" "${escapeImapString(encodedNew)}"`,
      )
      if (res.status !== 'OK') throw new Error(`IMAP RENAME lỗi: ${res.statusLine}`)
    })
    return encodedNew
  }

  /** A2: Xoá thư mục trên máy chủ IMAP. */
  async deleteMailbox(remotePath: string): Promise<void> {
    await this.withAuthenticatedSession(async ({ sendCommand }) => {
      await sendCommand(`UNSUBSCRIBE "${escapeImapString(remotePath)}"`).catch(() => {})
      const res = await sendCommand(`DELETE "${escapeImapString(remotePath)}"`)
      if (res.status !== 'OK') throw new Error(`IMAP DELETE lỗi: ${res.statusLine}`)
    })
  }

  /** A2: Bật/tắt theo dõi thư mục (SUBSCRIBE / UNSUBSCRIBE). */
  async subscribeMailbox(remotePath: string, subscribe: boolean): Promise<void> {
    await this.withAuthenticatedSession(async ({ sendCommand }) => {
      const verb = subscribe ? 'SUBSCRIBE' : 'UNSUBSCRIBE'
      const res = await sendCommand(`${verb} "${escapeImapString(remotePath)}"`)
      if (res.status !== 'OK') throw new Error(`IMAP ${verb} lỗi: ${res.statusLine}`)
    })
  }

  /** A1: Đồng bộ cờ thư 2 chiều (`\\Seen`, `\\Flagged`, `\\Answered`, `\\Deleted`). */
  async uidStoreFlags(
    mailbox: string,
    uid: number,
    flags: string[],
    mode: '+' | '-',
  ): Promise<void> {
    await this.withAuthenticatedSession(async ({ sendCommand }) => {
      const sel = await sendCommand(`SELECT "${escapeImapString(mailbox)}"`)
      if (sel.status !== 'OK') throw new Error(`IMAP SELECT lỗi: ${sel.statusLine}`)
      const res = await sendCommand(
        `UID STORE ${uid} ${mode}FLAGS.SILENT (${flags.join(' ')})`,
      )
      if (res.status !== 'OK') throw new Error(`IMAP UID STORE lỗi: ${res.statusLine}`)
    })
  }

  /** A1: Chuyển thư trên máy chủ IMAP (RFC 6851 UID MOVE, tự fallback COPY + DELETE + EXPUNGE). */
  async uidMoveMessage(mailbox: string, uid: number, targetMailbox: string): Promise<void> {
    await this.withAuthenticatedSession(async ({ sendCommand }) => {
      const sel = await sendCommand(`SELECT "${escapeImapString(mailbox)}"`)
      if (sel.status !== 'OK') throw new Error(`IMAP SELECT lỗi: ${sel.statusLine}`)
      const moveRes = await sendCommand(
        `UID MOVE ${uid} "${escapeImapString(targetMailbox)}"`,
      )
      if (moveRes.status === 'OK') return
      const copyRes = await sendCommand(
        `UID COPY ${uid} "${escapeImapString(targetMailbox)}"`,
      )
      if (copyRes.status !== 'OK') throw new Error(`IMAP UID COPY lỗi: ${copyRes.statusLine}`)
      await sendCommand(`UID STORE ${uid} +FLAGS.SILENT (\\Deleted)`)
      await sendCommand('EXPUNGE')
    })
  }

  /** A1: Xoá vĩnh viễn 1 thư trên máy chủ IMAP (UID STORE \\Deleted + EXPUNGE). */
  async uidExpungeMessage(mailbox: string, uid: number): Promise<void> {
    await this.withAuthenticatedSession(async ({ sendCommand }) => {
      const sel = await sendCommand(`SELECT "${escapeImapString(mailbox)}"`)
      if (sel.status !== 'OK') throw new Error(`IMAP SELECT lỗi: ${sel.statusLine}`)
      const st = await sendCommand(`UID STORE ${uid} +FLAGS.SILENT (\\Deleted)`)
      if (st.status !== 'OK') throw new Error(`IMAP UID STORE \\Deleted lỗi: ${st.statusLine}`)
      await sendCommand('EXPUNGE')
    })
  }

  /** A1: Đẩy bản sao thư đã gửi / thư nháp lên hộp thư `Sent` / `Drafts` của máy chủ qua APPEND. */
  async appendMessage(
    mailbox: string,
    rawEml: string,
    flags: string[] = ['\\Seen'],
  ): Promise<void> {
    await this.withAuthenticatedSession(async ({ sendAppendLiteral }) => {
      const res = await sendAppendLiteral(mailbox, flags, rawEml)
      if (res.status !== 'OK') throw new Error(`IMAP APPEND lỗi: ${res.statusLine}`)
    })
  }

  /** Đẩy nhiều thư liên tiếp trong cùng 1 phiên IMAP (dùng cho Exchange → IMAP Migration). */
  async appendMessagesBatch(
    mailbox: string,
    messages: ReadonlyArray<{ rawEml: string; flags?: string[] }>,
    onAppended?: (index: number) => void,
    shouldAbort?: () => boolean,
  ): Promise<{ appended: number; errors: Array<{ index: number; error: string }> }> {
    let appended = 0
    const errors: Array<{ index: number; error: string }> = []
    if (messages.length === 0) return { appended, errors }

    await this.withAuthenticatedSession(async ({ sendAppendLiteral }) => {
      for (let i = 0; i < messages.length; i++) {
        if (shouldAbort?.()) break
        try {
          const msg = messages[i]
          const res = await sendAppendLiteral(mailbox, msg.flags || ['\\Seen'], msg.rawEml)
          if (res.status !== 'OK') {
            errors.push({ index: i, error: res.statusLine || 'IMAP APPEND failed' })
          } else {
            appended++
            onAppended?.(i)
          }
        } catch (err: any) {
          errors.push({ index: i, error: err?.message || String(err) })
        }
      }
    })
    return { appended, errors }
  }

  /** Liệt kê toàn bộ UID hiện có trong một thư mục IMAP. */
  async listMailboxUids(mailbox: string): Promise<number[]> {
    return this.withAuthenticatedSession(async ({ sendCommand }) => {
      const sel = await sendCommand(`SELECT "${escapeImapString(mailbox)}"`)
      if (sel.status !== 'OK') throw new Error(`IMAP SELECT lỗi: ${sel.statusLine}`)
      const searchRes = await sendCommand('UID SEARCH ALL')
      if (searchRes.status !== 'OK') throw new Error(`IMAP UID SEARCH lỗi: ${searchRes.statusLine}`)
      return parseImapSearchUids(searchRes.lines)
    })
  }

  /** Tải nhanh tập Message-ID trong thư mục đích để chống trùng lặp khi chạy Migration nhiều lần. */
  async fetchMailboxMessageIds(mailbox: string): Promise<Set<string>> {
    const ids = new Set<string>()
    try {
      await this.withAuthenticatedSession(async ({ sendCommand }) => {
        const sel = await sendCommand(`EXAMINE "${escapeImapString(mailbox)}"`)
        if (sel.status !== 'OK') return
        const searchRes = await sendCommand('UID SEARCH ALL')
        if (searchRes.status !== 'OK') return
        const uids = parseImapSearchUids(searchRes.lines)
        // Fetch Message-ID header in chunks of 200 UIDs
        for (let i = 0; i < uids.length; i += 200) {
          const slice = uids.slice(i, i + 200)
          const res = await sendCommand(
            `UID FETCH ${slice.join(',')} (BODY.PEEK[HEADER.FIELDS (MESSAGE-ID)])`,
          )
          for (const line of res.lines) {
            const m = /^Message-ID:\s*(.+)$/i.exec(line.trim())
            if (m && m[1]) {
              ids.add(m[1].trim().toLowerCase())
            }
          }
        }
      })
    } catch {
      // Non-fatal: dedupe falls back to empty set if folder doesn't exist yet
    }
    return ids
  }

  /** Tải một lô thư raw (kèm FLAGS + BODY.PEEK[]) theo danh sách UID để migrate sang IMAP. */
  async fetchMailboxRawBatch(mailbox: string, uids: number[]): Promise<FetchedMailItem[]> {
    if (uids.length === 0) return []
    return this.withAuthenticatedSession(async ({ sendCommand, sendFetchRaw }) => {
      const sel = await sendCommand(`EXAMINE "${escapeImapString(mailbox)}"`)
      if (sel.status !== 'OK') throw new Error(`IMAP EXAMINE lỗi: ${sel.statusLine}`)
      const fetchRes = await sendFetchRaw(
        `UID FETCH ${uids.join(',')} (UID FLAGS BODY.PEEK[])`,
      )
      if (fetchRes.status !== 'OK') throw new Error(`IMAP UID FETCH lỗi: ${fetchRes.statusLine}`)
      return fetchRes.items.map((it) => ({ ...it, imapMailbox: mailbox }))
    })
  }

  /** A3: Phân trang tải thư cũ hơn (`beforeUid`) trong bất kỳ thư mục IMAP nào. */
  async fetchOlderMessages(
    mailbox: string,
    beforeUid?: number,
    limit = 25,
  ): Promise<{ items: FetchedMailItem[]; hasMore: boolean; oldestUid?: number }> {
    return this.withAuthenticatedSession(async ({ sendCommand, sendFetchRaw }) => {
      const sel = await sendCommand(`SELECT "${escapeImapString(mailbox)}"`)
      if (sel.status !== 'OK') throw new Error(`IMAP SELECT lỗi: ${sel.statusLine}`)
      const range =
        beforeUid && beforeUid > 1 ? `UID 1:${beforeUid - 1}` : 'ALL'
      const searchRes = await sendCommand(`UID SEARCH ${range}`)
      if (searchRes.status !== 'OK') {
        throw new Error(`IMAP UID SEARCH lỗi: ${searchRes.statusLine}`)
      }
      const allUids = parseImapSearchUids(searchRes.lines).filter((u) =>
        beforeUid ? u < beforeUid : true,
      )
      if (allUids.length === 0) {
        return { items: [], hasMore: false, oldestUid: beforeUid }
      }
      const safeLimit = Math.max(1, limit)
      const batchUids = allUids.slice(-safeLimit)
      const hasMore = allUids.length > batchUids.length
      const fetchRes = await sendFetchRaw(
        `UID FETCH ${batchUids.join(',')} (UID FLAGS BODY.PEEK[])`,
      )
      if (fetchRes.status !== 'OK') {
        throw new Error(`IMAP UID FETCH lỗi: ${fetchRes.statusLine}`)
      }
      const items = fetchRes.items.map((it) => ({ ...it, imapMailbox: mailbox }))
      return {
        items,
        hasMore,
        oldestUid: batchUids[0],
      }
    })
  }

  /** A5: Đọc hạn mức dung lượng hộp thư trên máy chủ (RFC 2087 GETQUOTAROOT). */
  async getQuotaRoot(mailbox = 'INBOX'): Promise<ImapQuotaResponse | null> {
    return this.withAuthenticatedSession(async ({ sendCommand }) => {
      const res = await sendCommand(`GETQUOTAROOT "${escapeImapString(mailbox)}"`)
      if (res.status !== 'OK') return null
      return parseImapQuotaLines(res.lines)
    })
  }

  /**
   * A3: Kết nối IMAP IDLE Push Realtime (RFC 2177) lắng nghe thay đổi hộp thư tức thì.
   * Tự làm mới phiên IDLE mỗi 14 phút để không bị máy chủ ngắt theo chuẩn RFC.
   */
  startIdle(
    mailbox: string,
    onMailboxChanged: () => void,
    onError?: (err: Error) => void,
  ): ImapIdleHandle {
    let stopped = false
    let socket: tls.TLSSocket | net.Socket | null = null
    let renewTimer: NodeJS.Timeout | null = null
    let stage: 'greet' | 'auth' | 'select' | 'idle' = 'greet'
    let pendingTag = ''
    let rawBuf = Buffer.alloc(0)
    let inIdle = false

    const securityMode = resolveMailSecurityMode(
      this.config.security,
      this.config.tls,
      this.config.port,
      993,
    )
    const useTls = securityMode === 'ssl_tls'
    const port = this.config.port || (useTls ? 993 : 143)

    const write = (cmd: string) => {
      if (socket && !socket.destroyed) socket.write(`${cmd}\r\n`)
    }

    const stop = () => {
      if (stopped) return
      stopped = true
      if (renewTimer) clearInterval(renewTimer)
      renewTimer = null
      try {
        if (inIdle) write('DONE')
        write(`${this.nextTag()} LOGOUT`)
      } catch {}
      try {
        socket?.destroy()
      } catch {}
      socket = null
    }

    const enterIdle = () => {
      if (stopped) return
      pendingTag = this.nextTag()
      stage = 'idle'
      inIdle = false
      write(`${pendingTag} IDLE`)
    }

    const handleLine = (line: string) => {
      if (stopped) return
      if (stage === 'greet') {
        if (/^\*\s+(OK|PREAUTH)\b/i.test(line)) {
          pendingTag = this.nextTag()
          stage = 'auth'
          if (this.config.authType === 'oauth2' && this.config.accessToken) {
            write(
              `${pendingTag} AUTHENTICATE XOAUTH2 ${buildXOAuth2Token(this.config.user, this.config.accessToken)}`,
            )
          } else {
            write(
              `${pendingTag} LOGIN "${escapeImapString(this.config.user)}" "${escapeImapString(this.config.pass || '')}"`,
            )
          }
        }
        return
      }
      if (stage === 'auth') {
        if (new RegExp(`^${pendingTag}\\s+OK\\b`, 'i').test(line)) {
          pendingTag = this.nextTag()
          stage = 'select'
          write(`${pendingTag} SELECT "${escapeImapString(mailbox)}"`)
        } else if (new RegExp(`^${pendingTag}\\s+(NO|BAD)\\b`, 'i').test(line)) {
          stop()
          onError?.(new Error(`IMAP IDLE xác thực thất bại: ${line}`))
        }
        return
      }
      if (stage === 'select') {
        if (new RegExp(`^${pendingTag}\\s+OK\\b`, 'i').test(line)) {
          enterIdle()
          renewTimer = setInterval(() => {
            if (!stopped && inIdle) {
              inIdle = false
              write('DONE')
            }
          }, 14 * 60 * 1000)
        } else if (new RegExp(`^${pendingTag}\\s+(NO|BAD)\\b`, 'i').test(line)) {
          stop()
          onError?.(new Error(`IMAP IDLE không mở được ${mailbox}: ${line}`))
        }
        return
      }
      if (stage === 'idle') {
        if (line.startsWith('+')) {
          inIdle = true
          return
        }
        if (/^\*\s+\d+\s+(EXISTS|EXPUNGE|RECENT)\b/i.test(line)) {
          try {
            onMailboxChanged()
          } catch {}
          return
        }
        if (new RegExp(`^${pendingTag}\\s+OK\\b`, 'i').test(line)) {
          // Hoàn tất chu kỳ làm mới DONE → mở lại IDLE
          enterIdle()
        }
      }
    }

    try {
      socket = useTls
        ? tls.connect({
            ...createTlsConnectionOptions(
              this.config.host,
              port,
              Boolean(this.config.allowSelfSignedCert),
            ),
            ...(net.isIP(this.config.host) ? {} : { servername: this.config.host }),
          })
        : net.connect({ host: this.config.host, port })

      socket.on('data', (chunk: Buffer) => {
        if (stopped) return
        rawBuf = Buffer.concat([rawBuf, chunk])
        let nl = rawBuf.indexOf('\r\n')
        while (nl >= 0 && !stopped) {
          const line = rawBuf.subarray(0, nl).toString('utf8')
          rawBuf = rawBuf.subarray(nl + 2)
          handleLine(line)
          nl = rawBuf.indexOf('\r\n')
        }
      })
      socket.on('error', (err) => {
        if (!stopped) {
          stop()
          onError?.(err)
        }
      })
    } catch (err: any) {
      stop()
      onError?.(err instanceof Error ? err : new Error(String(err)))
    }

    return {
      stop,
      get active() {
        return !stopped
      },
    }
  }
}

/**
 * Native SMTP Client Engine using Node.js Sockets
 * Implements RFC5321, RFC3207 STARTTLS, AUTH LOGIN/PLAIN & RFC6161 SASL XOAUTH2
 * with multi-line reply buffering, multi-recipient (To/Cc/Bcc) and DATA dot-stuffing.
 */
export class NativeSmtpClient {
  constructor(private config: SmtpAuthOptions) {}

  async testConnection(): Promise<TestConnectionResult> {
    try {
      await this.runSession('test')
      return {
        ok: true,
        protocol: 'smtp',
        message: `Kết nối SMTP (${this.config.host}:${this.config.port || 587}) thành công`,
      }
    } catch (err: any) {
      return {
        ok: false,
        protocol: 'smtp',
        message: err?.message || 'Kết nối SMTP thất bại',
      }
    }
  }

  async sendMail(mail: {
    from: string
    to: string[]
    cc?: string[]
    bcc?: string[]
    subject: string
    bodyHtml: string
    bodyText?: string
    attachments?: Array<{ filename: string; contentBase64?: string; mimeType?: string }>
    priority?: 'high' | 'normal' | 'low'
    sensitivity?: 'normal' | 'personal' | 'private' | 'confidential'
    replyTo?: string
    requestReadReceipt?: boolean
    requestDeliveryReceipt?: boolean
    extraHeaders?: Record<string, string>
    resolver?: SmtpResolver
  }): Promise<{ success: boolean; messageId: string; response?: string }> {
    return this.runSession('send', mail)
  }

  private runSession(
    mode: 'send' | 'test',
    mail?: {
      from: string
      to: string[]
      cc?: string[]
      bcc?: string[]
      subject: string
      bodyHtml: string
      bodyText?: string
      attachments?: Array<{ filename: string; contentBase64?: string; mimeType?: string }>
      priority?: 'high' | 'normal' | 'low'
      sensitivity?: 'normal' | 'personal' | 'private' | 'confidential'
      replyTo?: string
      requestReadReceipt?: boolean
      requestDeliveryReceipt?: boolean
      extraHeaders?: Record<string, string>
      resolver?: SmtpResolver
    },
  ): Promise<{ success: boolean; messageId: string; response?: string }> {
    return new Promise((resolve, reject) => {
      const messageId = `<vua-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@${this.config.host || '360.org.vn'}>`
      const securityMode = resolveMailSecurityMode(
        this.config.security,
        this.config.tls,
        this.config.port,
        465,
      )
      const useTls = securityMode === 'ssl_tls'
      const port = this.config.port || (useTls ? 465 : 587)
      const ehloDomain = formatEhloDomain(this.config.user, this.config.host)

      // Zero-touch Exchange sanitizer guard right before building RFC 5322 & SMTP RCPT TO
      const effectiveResolver =
        mode === 'send' && mail
          ? mail.resolver ||
            buildSmtpResolver({
              knownAddresses: [mail.from, ...mail.to, ...(mail.cc || []), ...(mail.bcc || [])],
              bodyTexts: [mail.bodyText || '', mail.bodyHtml || ''].filter(Boolean),
            })
          : undefined

      const cleanFrom = mail ? sanitizeSingleAddress(mail.from, effectiveResolver) : null
      const fromAddr =
        cleanFrom?.status === 'valid' && cleanFrom.address
          ? cleanFrom.address.address
          : mail
            ? extractBareEmail(mail.from, effectiveResolver)
            : ''
      const fromName =
        (cleanFrom?.status === 'valid' && cleanFrom.address?.name) ||
        fromAddr.split('@')[0] ||
        'user'

      const cleanTo =
        mode === 'send' && mail ? sanitizeAddressList(mail.to, effectiveResolver) : null
      const cleanCc =
        mode === 'send' && mail?.cc ? sanitizeAddressList(mail.cc, effectiveResolver) : null
      const cleanBcc =
        mode === 'send' && mail?.bcc ? sanitizeAddressList(mail.bcc, effectiveResolver) : null

      const recipients =
        mode === 'send' && mail
          ? Array.from(
              new Set([
                ...(cleanTo?.bareEmails || []),
                ...(cleanCc?.bareEmails || []),
                ...(cleanBcc?.bareEmails || []),
              ]),
            )
          : []

      if (mode === 'send' && mail && recipients.length === 0) {
        const unresolvedNames = [
          ...(cleanTo?.unresolvedExchange || []),
          ...(cleanCc?.unresolvedExchange || []),
          ...(cleanBcc?.unresolvedExchange || []),
        ]
          .map((u) => u.displayName || u.raw)
          .slice(0, 3)
          .join(', ')
        reject(
          new Error(
            unresolvedNames
              ? `Không thể gửi do người nhận đang ở định dạng nội bộ Exchange chưa có địa chỉ SMTP (${unresolvedNames}). Vui lòng cập nhật địa chỉ email SMTP trong Danh bạ hoặc chạy Trình chuyển đổi Exchange → IMAP.`
              : 'Danh sách người nhận không chứa địa chỉ email SMTP hợp lệ.',
          ),
        )
        return
      }

      const rawEml =
        mode === 'send' && mail
          ? buildEml({
              from: { address: fromAddr, name: fromName },
              to: (cleanTo?.addresses || []).map((a) => ({
                address: a.address,
                name: a.name || a.address.split('@')[0],
              })),
              cc:
                cleanCc && cleanCc.addresses.length > 0
                  ? cleanCc.addresses.map((a) => ({
                      address: a.address,
                      name: a.name || a.address.split('@')[0],
                    }))
                  : undefined,
              subject: mail.subject,
              bodyText: mail.bodyText || mail.bodyHtml.replace(/<[^>]*>/g, ' '),
              bodyHtml: mail.bodyHtml,
              attachments: mail.attachments?.map((a, idx) => ({
                id: `att_${idx}`,
                filename: a.filename,
                mimeType: a.mimeType || 'application/octet-stream',
                sizeBytes: a.contentBase64 ? Buffer.from(a.contentBase64, 'base64').length : 0,
                contentBase64: a.contentBase64,
              })),
              priority: mail.priority,
              sensitivity: mail.sensitivity,
              replyTo: mail.replyTo,
              readReceiptTo: mail.requestReadReceipt ? fromAddr : undefined,
              deliveryReceiptTo: mail.requestDeliveryReceipt ? fromAddr : undefined,
              extraHeaders: mail.extraHeaders,
            })
          : ''

      let socket: tls.TLSSocket | net.Socket
      let settled = false
      let isSecure = useTls
      let stage:
        | 'greet'
        | 'ehlo'
        | 'starttls'
        | 'auth_user'
        | 'auth_pass'
        | 'auth_done'
        | 'mail_from'
        | 'rcpt_to'
        | 'data_cmd'
        | 'data_done' = 'greet'
      let rcptIdx = 0
      let lineBuf = ''
      let decoder = new StringDecoder('utf8')
      let pendingReplyLines: string[] = []
      let ehloCapabilities: string[] = []

      let idleTimer: NodeJS.Timeout | null = null
      let tlsTimer: NodeJS.Timeout | null = null
      const resetIdleTimer = () => {
        if (idleTimer) clearTimeout(idleTimer)
        idleTimer = setTimeout(() => {
          finish(() => reject(new Error(`SMTP Connection Timeout tới ${this.config.host}:${port}`)))
        }, 25000)
      }
      resetIdleTimer()

      const hardTimer = setTimeout(() => {
        finish(() => reject(new Error(`SMTP Session Timeout tới ${this.config.host}:${port}`)))
      }, 90000)

      const finish = (fn: () => void) => {
        if (settled) return
        settled = true
        if (idleTimer) clearTimeout(idleTimer)
        if (tlsTimer) clearTimeout(tlsTimer)
        clearTimeout(hardTimer)
        try {
          socket?.destroy()
        } catch {}
        fn()
      }

      const writeRaw = (data: string) => {
        if (socket && !socket.destroyed) socket.write(data)
      }

      const startAuthOrMail = () => {
        if (this.config.authType === 'oauth2' && this.config.accessToken) {
          stage = 'auth_done'
          const xoauth2Str = buildXOAuth2Token(this.config.user, this.config.accessToken)
          writeRaw(`AUTH XOAUTH2 ${xoauth2Str}\r\n`)
          return
        }
        if (this.config.pass) {
          const authCap = ehloCapabilities.find((l) => /^AUTH(?:=|\s+)/i.test(l)) || ''
          const supportsPlain = /\bPLAIN\b/i.test(authCap)
          const supportsLogin = /\bLOGIN\b/i.test(authCap)
          if (supportsPlain && !supportsLogin) {
            stage = 'auth_done'
            const plain = Buffer.from(`\x00${this.config.user}\x00${this.config.pass}`).toString(
              'base64',
            )
            writeRaw(`AUTH PLAIN ${plain}\r\n`)
          } else {
            stage = 'auth_user'
            writeRaw('AUTH LOGIN\r\n')
          }
          return
        }
        if (mode === 'test') {
          writeRaw('QUIT\r\n')
          finish(() => resolve({ success: true, messageId, response: '250 OK' }))
          return
        }
        stage = 'mail_from'
        writeRaw(`MAIL FROM:<${fromAddr}>\r\n`)
      }

      const upgradeToTls = () => {
        try {
          const plainSocket = socket
          plainSocket.removeAllListeners('data')
          plainSocket.removeAllListeners('error')
          plainSocket.removeAllListeners('timeout')
          const secureSocket = tls.connect({
            ...createTlsConnectionOptions(
              this.config.host,
              port,
              Boolean(this.config.allowSelfSignedCert),
            ),
            socket: plainSocket,
            ...(net.isIP(this.config.host) ? {} : { servername: this.config.host }),
          })
          socket = secureSocket
          isSecure = true
          lineBuf = ''
          decoder = new StringDecoder('utf8')
          pendingReplyLines = []
          attachHandlers(secureSocket)
          tlsTimer = setTimeout(() => {
            finish(() =>
              reject(new Error(`SMTP TLS handshake timeout tới ${this.config.host}:${port}`)),
            )
          }, 10000)
          secureSocket.on('secureConnect', () => {
            if (tlsTimer) {
              clearTimeout(tlsTimer)
              tlsTimer = null
            }
            resetIdleTimer()
            stage = 'ehlo'
            ehloCapabilities = []
            writeRaw(`EHLO ${ehloDomain}\r\n`)
          })
        } catch (err) {
          finish(() => reject(err))
        }
      }

      const handleReply = (code: number, lines: string[]) => {
        const fullText = lines.join(' | ')
        if (code >= 400) {
          finish(() => reject(new Error(`SMTP Protocol Error (${code}): ${fullText}`)))
          return
        }

        if (stage === 'greet') {
          if (code !== 220) {
            finish(() => reject(new Error(`SMTP Greeting không hợp lệ: ${fullText}`)))
            return
          }
          stage = 'ehlo'
          ehloCapabilities = []
          writeRaw(`EHLO ${ehloDomain}\r\n`)
          return
        }

        if (stage === 'ehlo') {
          if (code !== 250) {
            finish(() => reject(new Error(`SMTP EHLO thất bại: ${fullText}`)))
            return
          }
          ehloCapabilities = lines.map((l) => l.slice(4).trim())
          if (!isSecure && securityMode === 'starttls') {
            stage = 'starttls'
            writeRaw('STARTTLS\r\n')
            return
          }
          startAuthOrMail()
          return
        }

        if (stage === 'starttls') {
          if (code !== 220) {
            finish(() => reject(new Error(`SMTP server từ chối STARTTLS: ${fullText}`)))
            return
          }
          upgradeToTls()
          return
        }

        if (stage === 'auth_user') {
          if (code !== 334) {
            finish(() => reject(new Error(`SMTP AUTH LOGIN lỗi: ${fullText}`)))
            return
          }
          stage = 'auth_pass'
          writeRaw(`${Buffer.from(this.config.user).toString('base64')}\r\n`)
          return
        }

        if (stage === 'auth_pass') {
          if (code !== 334) {
            finish(() => reject(new Error(`SMTP AUTH username bị từ chối: ${fullText}`)))
            return
          }
          stage = 'auth_done'
          writeRaw(`${Buffer.from(this.config.pass || '').toString('base64')}\r\n`)
          return
        }

        if (stage === 'auth_done') {
          if (code !== 235) {
            finish(() => reject(new Error(`SMTP xác thực thất bại: ${fullText}`)))
            return
          }
          if (mode === 'test') {
            writeRaw('QUIT\r\n')
            finish(() => resolve({ success: true, messageId, response: fullText }))
            return
          }
          stage = 'mail_from'
          writeRaw(`MAIL FROM:<${fromAddr}>\r\n`)
          return
        }

        if (stage === 'mail_from') {
          if (code !== 250) {
            finish(() => reject(new Error(`SMTP MAIL FROM bị từ chối: ${fullText}`)))
            return
          }
          if (recipients.length === 0) {
            finish(() => reject(new Error('Không có địa chỉ người nhận')))
            return
          }
          rcptIdx = 0
          stage = 'rcpt_to'
          writeRaw(`RCPT TO:<${recipients[0]}>\r\n`)
          return
        }

        if (stage === 'rcpt_to') {
          if (code !== 250 && code !== 251) {
            finish(() => reject(new Error(`SMTP RCPT TO bị từ chối: ${fullText}`)))
            return
          }
          rcptIdx++
          if (rcptIdx < recipients.length) {
            writeRaw(`RCPT TO:<${recipients[rcptIdx]}>\r\n`)
          } else {
            stage = 'data_cmd'
            writeRaw('DATA\r\n')
          }
          return
        }

        if (stage === 'data_cmd') {
          if (code !== 354) {
            finish(() => reject(new Error(`SMTP DATA bị từ chối: ${fullText}`)))
            return
          }
          stage = 'data_done'
          // RFC 5321 §4.5.2 dot-stuffing & chuẩn hoá CRLF
          const crlfEml = rawEml.replace(/\r?\n/g, '\r\n').replace(/(^|\r\n)\./g, '$1..')
          writeRaw(`${crlfEml}\r\n.\r\n`)
          return
        }

        if (stage === 'data_done') {
          if (code !== 250) {
            finish(() => reject(new Error(`SMTP gửi nội dung thất bại: ${fullText}`)))
            return
          }
          writeRaw('QUIT\r\n')
          finish(() =>
            resolve({
              success: true,
              messageId,
              response: fullText || '250 2.0.0 OK Sent via Live SMTP Socket',
            }),
          )
        }
      }

      const handleData = (chunk: Buffer) => {
        if (settled) return
        try {
          resetIdleTimer()
          lineBuf += decoder.write(chunk)
          while (!settled) {
            const nl = lineBuf.indexOf('\r\n')
            if (nl < 0) break
            const line = lineBuf.slice(0, nl)
            lineBuf = lineBuf.slice(nl + 2)
            if (!line) continue

            pendingReplyLines.push(line)
            // Dòng cuối của phản hồi SMTP có dấu cách sau mã 3 chữ số (VD "250 OK"); dòng nối tiếp dùng "-" ("250-...")
            const finalMatch = /^(\d{3})(?: (.*))?$/.exec(line)
            if (finalMatch) {
              const code = Number(finalMatch[1])
              const lines = pendingReplyLines
              pendingReplyLines = []
              handleReply(code, lines)
            }
          }
        } catch (err) {
          finish(() => reject(err))
        }
      }

      const attachHandlers = (s: tls.TLSSocket | net.Socket) => {
        // Không gọi setEncoding('utf8') trực tiếp trên socket để giữ stream nhị phân nguyên vẹn trước STARTTLS.
        s.on('data', handleData)
        s.on('error', (err) => finish(() => reject(err)))
        s.on('timeout', () =>
          finish(() => reject(new Error(`SMTP Socket timeout kết nối tới ${this.config.host}`))),
        )
      }

      try {
        const tlsOpts: tls.ConnectionOptions = {
          ...createTlsConnectionOptions(
            this.config.host,
            port,
            Boolean(this.config.allowSelfSignedCert),
          ),
          ...(net.isIP(this.config.host) ? {} : { servername: this.config.host }),
        }
        if (useTls) {
          socket = tls.connect(tlsOpts, () => {})
        } else {
          socket = net.connect({ host: this.config.host, port }, () => {})
        }
        attachHandlers(socket)
      } catch (err) {
        finish(() => reject(err))
      }
    })
  }
}

/**
 * Native POP3 Client (RFC 1939 + RFC 2595 STLS + RFC 5034 SASL XOAUTH2).
 * State machine: greeting -> STLS (nếu !tls) -> USER/PASS hoặc AUTH XOAUTH2 -> UIDL/LIST -> RETR x N -> QUIT
 *
 * ponytail: chỉ tải thư, không xoá trên máy chủ (không gửi DELE) — POP3 ở đây
 * đóng vai trò đọc một chiều. Muốn đồng bộ hai chiều thì dùng IMAP.
 */
export class NativePop3Client {
  constructor(private config: Pop3AuthOptions) {}

  async testConnection(): Promise<TestConnectionResult> {
    try {
      await this.runSession('test', 1)
      return {
        ok: true,
        protocol: 'pop3',
        message: `Kết nối POP3 (${this.config.host}:${this.config.port || 995}) thành công`,
      }
    } catch (err: any) {
      return {
        ok: false,
        protocol: 'pop3',
        message: err?.message || 'Kết nối POP3 thất bại',
      }
    }
  }

  async connectAndFetchRecent(limit = 10): Promise<FetchedMailItem[]> {
    return this.runSession('fetch', limit)
  }

  private runSession(mode: 'fetch' | 'test', limit: number): Promise<FetchedMailItem[]> {
    return new Promise((resolve, reject) => {
      // Thiếu thông tin xác thực thì dừng ngay, không mở kết nối vô ích.
      const hasOAuth = this.config.authType === 'oauth2' && this.config.accessToken
      if (!hasOAuth && !this.config.pass) {
        reject(new Error('Không có thông tin xác thực POP3 (Password hoặc Token)'))
        return
      }

      const securityMode = resolveMailSecurityMode(
        this.config.security,
        this.config.tls,
        this.config.port,
        995,
      )
      const useTls = securityMode === 'ssl_tls'
      const port = this.config.port || (useTls ? 995 : 110)

      let socket: tls.TLSSocket | net.Socket
      let settled = false
      let rawBuf = Buffer.alloc(0)
      let stage: 'greet' | 'auth' | 'pass' | 'uidl' | 'list' | 'retr' = 'greet'
      let isSecure = useTls
      const messageIds: number[] = []
      const uidlMap = new Map<number, string>()
      const items: FetchedMailItem[] = []
      let retrIndex = 0

      let idleTimer: NodeJS.Timeout | null = null
      let tlsTimer: NodeJS.Timeout | null = null
      const resetIdleTimer = () => {
        if (idleTimer) clearTimeout(idleTimer)
        idleTimer = setTimeout(() => {
          finish(() => reject(new Error(`POP3 connection timeout tới ${this.config.host}:${port}`)))
        }, 25000)
      }
      resetIdleTimer()

      const hardTimer = setTimeout(() => {
        finish(() => reject(new Error(`POP3 session timeout tới ${this.config.host}:${port}`)))
      }, 120000)

      const finish = (fn: () => void) => {
        if (settled) return
        settled = true
        if (idleTimer) clearTimeout(idleTimer)
        if (tlsTimer) clearTimeout(tlsTimer)
        clearTimeout(hardTimer)
        try {
          socket?.destroy()
        } catch {}
        fn()
      }

      const send = (cmd: string) => {
        if (socket && !socket.destroyed) socket.write(`${cmd}\r\n`)
      }

      const takeLine = (): string | null => {
        const nl = rawBuf.indexOf('\r\n')
        if (nl < 0) return null
        const line = rawBuf.subarray(0, nl).toString('utf8')
        rawBuf = rawBuf.subarray(nl + 2)
        return line
      }

      const startAuth = () => {
        if (this.config.authType === 'oauth2' && this.config.accessToken) {
          stage = 'auth'
          // RFC 5034: AUTH XOAUTH2 <base64>, một lượt là xong.
          send(`AUTH XOAUTH2 ${buildXOAuth2Token(this.config.user, this.config.accessToken)}`)
        } else if (this.config.pass) {
          stage = 'auth'
          send(`USER ${this.config.user}`)
        } else {
          finish(() => reject(new Error('Không có thông tin xác thực POP3 (Password hoặc Token)')))
        }
      }

      const upgradeToTls = () => {
        try {
          const plainSocket = socket
          plainSocket.removeAllListeners('data')
          plainSocket.removeAllListeners('error')
          plainSocket.removeAllListeners('timeout')
          const secureSocket = tls.connect({
            ...createTlsConnectionOptions(
              this.config.host,
              port,
              Boolean(this.config.allowSelfSignedCert),
            ),
            socket: plainSocket,
            ...(net.isIP(this.config.host) ? {} : { servername: this.config.host }),
          })
          socket = secureSocket
          isSecure = true
          rawBuf = Buffer.alloc(0)
          attachHandlers(secureSocket)
          tlsTimer = setTimeout(() => {
            finish(() =>
              reject(new Error(`POP3 TLS handshake timeout tới ${this.config.host}:${port}`)),
            )
          }, 10000)
          secureSocket.on('secureConnect', () => {
            if (tlsTimer) {
              clearTimeout(tlsTimer)
              tlsTimer = null
            }
            resetIdleTimer()
            startAuth()
          })
        } catch (err) {
          finish(() => reject(err))
        }
      }

      // Thân thư kết thúc bằng dòng "." riêng lẻ (RFC 1939 §3).
      // Giữ nguyên từng byte qua latin1 để parseEml tự giải mã đúng charset từng part (tránh U+FFFD).
      const takeFullResponse = (): string | null => {
        // Trường hợp danh sách rỗng: "+OK 0 messages\r\n.\r\n"
        const end = rawBuf.indexOf('\r\n.\r\n')
        if (end < 0) return null
        const body = rawBuf.subarray(0, end).toString('latin1')
        rawBuf = rawBuf.subarray(end + 5)
        return body
      }

      const requestNext = () => {
        if (retrIndex >= messageIds.length) {
          send('QUIT')
          // Đảo ngược để thư mới nhất lên trước
          finish(() => resolve(items.reverse()))
          return
        }
        stage = 'retr'
        send(`RETR ${messageIds[retrIndex]}`)
      }

      const handleData = (chunk: Buffer) => {
        if (settled) return
        try {
          resetIdleTimer()
          rawBuf = Buffer.concat([rawBuf, chunk])

          while (!settled) {
            if (stage === 'greet') {
              const line = takeLine()
              if (line === null) return
              if (!line.startsWith('+OK')) {
                finish(() => reject(new Error(`POP3 greeting không hợp lệ: ${line}`)))
                return
              }
              // Cổng 110 STARTTLS: chạy STLS trước khi gửi mật khẩu; chế độ 'none' cho phép đăng nhập không mã hoá khi người dùng chủ động chọn.
              if (!isSecure && securityMode === 'starttls') {
                stage = 'auth'
                send('STLS')
                return
              }
              startAuth()
              continue
            }

          if (stage === 'auth') {
            const line = takeLine()
            if (line === null) return
            if (!line.startsWith('+OK')) {
              finish(() => reject(new Error(`POP3 xác thực thất bại: ${line}`)))
              return
            }
            if (!isSecure && securityMode === 'starttls') {
              upgradeToTls()
              return
            }
            if (this.config.authType !== 'oauth2' && this.config.pass) {
              stage = 'pass'
              send(`PASS ${this.config.pass}`)
              return
            }
            if (mode === 'test') {
              send('QUIT')
              finish(() => resolve([]))
              return
            }
            stage = 'uidl'
            send('UIDL')
            return
          }

          if (stage === 'pass') {
            const line = takeLine()
            if (line === null) return
            if (!line.startsWith('+OK')) {
              finish(() => reject(new Error(`POP3 sai tài khoản hoặc mật khẩu: ${line}`)))
              return
            }
            if (mode === 'test') {
              send('QUIT')
              finish(() => resolve([]))
              return
            }
            stage = 'uidl'
            send('UIDL')
            return
          }

          if (stage === 'uidl') {
            // Nếu server không hỗ trợ UIDL sẽ trả -ERR 1 dòng -> fallback sang LIST
            if (rawBuf.subarray(0, 4).toString('ascii') === '-ERR') {
              takeLine()
              stage = 'list'
              send('LIST')
              return
            }
            const body = takeFullResponse()
            if (body === null) return
            for (const line of body.split('\r\n').slice(1)) {
              const parts = line.trim().split(/\s+/)
              const id = Number(parts[0])
              if (Number.isFinite(id) && id > 0) {
                messageIds.push(id)
                if (parts[1]) uidlMap.set(id, parts[1])
              }
            }
            messageIds.splice(0, Math.max(0, messageIds.length - Math.max(1, limit)))
            requestNext()
            return
          }

          if (stage === 'list') {
            if (rawBuf.subarray(0, 4).toString('ascii') === '-ERR') {
              const msg = takeLine()
              finish(() => reject(new Error(`POP3 LIST lỗi: ${msg}`)))
              return
            }
            const body = takeFullResponse()
            if (body === null) return
            for (const line of body.split('\r\n').slice(1)) {
              const id = Number(line.trim().split(/\s+/)[0])
              if (Number.isFinite(id) && id > 0) messageIds.push(id)
            }
            // Thư mới nhất nằm cuối danh sách.
            messageIds.splice(0, Math.max(0, messageIds.length - Math.max(1, limit)))
            requestNext()
            return
          }

          if (stage === 'retr') {
            if (rawBuf.subarray(0, 4).toString('ascii') === '-ERR') {
              const msg = takeLine()
              finish(() => reject(new Error(`POP3 RETR lỗi: ${msg}`)))
              return
            }
            const body = takeFullResponse()
            if (body === null) return
            const emlStart = body.indexOf('\r\n')
            const rawBody = emlStart >= 0 ? body.slice(emlStart + 2) : body
            // RFC 1939 §3 dot-unstuffing
            const eml = rawBody.replace(/\r\n\.\./g, '\r\n.').replace(/^\.\./, '.')
            const msgNum = messageIds[retrIndex]
            const serverUid = uidlMap.get(msgNum)
            try {
              const emlBuf = Buffer.from(eml, 'latin1')
              const parsed = parseEml(emlBuf)
              const stableId = serverUid || sanitizeUidPart(parsed.messageId || `msg_${msgNum}`)
              items.push(
                toFetchedMailItem(
                  `pop3_${sanitizeUidPart(this.config.host)}_${stableId}`,
                  emlBuf,
                  this.config.user,
                ),
              )
            } catch {
              // Thư hỏng định dạng thì bỏ qua, vẫn tải tiếp các thư còn lại.
            }
            retrIndex++
            requestNext()
            return
          }

            break
          }
        } catch (err) {
          finish(() => reject(err))
        }
      }

      const attachHandlers = (s: tls.TLSSocket | net.Socket) => {
        // Giữ stream dạng Buffer để không làm hỏng bước nâng cấp TLS (STLS).
        s.on('data', handleData)
        s.on('error', (err) => finish(() => reject(err)))
        s.on('timeout', () =>
          finish(() => reject(new Error(`POP3 Socket timeout kết nối tới ${this.config.host}`))),
        )
      }

      try {
        const tlsOpts: tls.ConnectionOptions = {
          ...createTlsConnectionOptions(
            this.config.host,
            port,
            Boolean(this.config.allowSelfSignedCert),
          ),
          ...(net.isIP(this.config.host) ? {} : { servername: this.config.host }),
        }
        if (useTls) {
          socket = tls.connect(tlsOpts, () => {})
        } else {
          socket = net.connect({ host: this.config.host, port }, () => {})
        }
        attachHandlers(socket)
      } catch (err) {
        finish(() => reject(err))
      }
    })
  }
}
