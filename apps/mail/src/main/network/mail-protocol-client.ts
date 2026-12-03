import * as tls from 'node:tls'
import * as net from 'node:net'
import { parseEml, buildEml } from '@genoffice/mail-engine'

export interface ImapAuthOptions {
  host: string
  port?: number
  tls?: boolean
  user: string
  pass?: string
  accessToken?: string
  authType: 'oauth2' | 'app_password' | 'password'
}

export interface SmtpAuthOptions {
  host: string
  port?: number
  tls?: boolean
  user: string
  pass?: string
  accessToken?: string
  authType: 'oauth2' | 'app_password' | 'password'
}

export interface Pop3AuthOptions {
  host: string
  port?: number
  tls?: boolean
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
  from: string
  fromName?: string
  to: string
  subject: string
  dateIso: string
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
  }>
}

/**
 * Builds RFC 6161 / SASL XOAUTH2 token buffer string
 * Format: base64("user=" + userName + "^Aauth=Bearer " + accessToken + "^A^A")
 */
export function buildXOAuth2Token(user: string, accessToken: string): string {
  const authString = `user=${user}\x01auth=Bearer ${accessToken}\x01\x01`
  return Buffer.from(authString).toString('base64')
}

export function createTlsConnectionOptions(host: string, port: number): tls.ConnectionOptions {
  return { host, port, rejectUnauthorized: true }
}

function escapeImapString(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/"/g, '\\"')
}

function sanitizeUidPart(val: string): string {
  return val.replace(/[^a-zA-Z0-9._-]/g, '_')
}

function toFetchedMailItem(uid: string, rawEml: string, fallbackTo: string): FetchedMailItem {
  const parsed = parseEml(rawEml)
  return {
    uid,
    from: parsed.from.address || parsed.from.name || 'unknown@domain',
    fromName:
      parsed.from.name && parsed.from.name !== parsed.from.address ? parsed.from.name : undefined,
    to: parsed.to.map((t) => t.address).join(', ') || fallbackTo,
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
    })),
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

  async connectAndFetchRecent(folderName = 'INBOX', limit = 10): Promise<FetchedMailItem[]> {
    return this.runSession('fetch', folderName, limit)
  }

  private runSession(
    mode: 'fetch' | 'test',
    folderName: string,
    limit: number,
  ): Promise<FetchedMailItem[]> {
    return new Promise((resolve, reject) => {
      const hasOAuth = this.config.authType === 'oauth2' && Boolean(this.config.accessToken)
      if (!hasOAuth && !this.config.pass) {
        reject(new Error('Không có thông tin xác thực IMAP (Password hoặc Token)'))
        return
      }

      const port = this.config.port || (this.config.tls !== false ? 993 : 143)
      const useTls = this.config.tls !== false
      let socket: tls.TLSSocket | net.Socket | null = null
      let settled = false
      let isSecure = useTls
      let stage: 'greet' | 'starttls' | 'auth' | 'select' | 'fetch' = 'greet'
      let pendingTag = ''
      let existsCount = 0
      let rawBuf = Buffer.alloc(0)
      let fetchBuf = Buffer.alloc(0)

      const timeoutTimer = setTimeout(() => {
        finish(() => reject(new Error(`IMAP connection timeout tới ${this.config.host}:${port}`)))
      }, 15000)

      const finish = (fn: () => void) => {
        if (settled) return
        settled = true
        clearTimeout(timeoutTimer)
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
            ...createTlsConnectionOptions(this.config.host, port),
            socket: plainSocket,
            ...(net.isIP(this.config.host) ? {} : { servername: this.config.host }),
          })
          socket = secureSocket
          isSecure = true
          attachHandlers(secureSocket)
          secureSocket.on('secureConnect', () => {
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
            if (!isSecure) {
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
            pendingTag = this.nextTag()
            stage = 'fetch'
            fetchBuf = rawBuf
            rawBuf = Buffer.alloc(0)
            sendCmd(`${pendingTag} FETCH ${startSeq}:${existsCount} (UID BODY.PEEK[])`)
          } else if (status === 'NO' || status === 'BAD') {
            finish(() => reject(new Error(`IMAP không mở được thư mục ${folderName}: ${line}`)))
          }
        }
      }

      const tryFinishFetch = () => {
        const tagRe = new RegExp(
          `(?:^|\\r\\n)${pendingTag}\\s+(OK|NO|BAD)[^\\r\\n]*(?:\\r\\n|$)`,
          'i',
        )
        const rawText = fetchBuf.toString('utf8')
        const tagMatch = tagRe.exec(rawText)
        if (!tagMatch) return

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
        if (stage === 'fetch') {
          fetchBuf = Buffer.concat([fetchBuf, chunk])
          tryFinishFetch()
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
          ...createTlsConnectionOptions(this.config.host, port),
          timeout: 12000,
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
   * Byte-accurate IMAP FETCH response parser supporting literal sizes ({N}\r\n<N bytes>)
   * and fallback when server omits literal braces.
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
    let inFetchItem = false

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
        return {
          complete: true,
          status: tagged[1].toUpperCase() as 'OK' | 'NO' | 'BAD',
          statusLine: line,
          // Đảo ngược để thư mới nhất nằm đầu
          items: items.reverse(),
        }
      }

      if (/^\*\s+\d+\s+FETCH\b/i.test(line)) {
        inFetchItem = true
        const uidMatch = /\bUID\s+(\d+)/i.exec(line)
        currentUid = uidMatch?.[1] || ''
      } else if (inFetchItem && !currentUid) {
        const uidMatch = /\bUID\s+(\d+)/i.exec(line)
        if (uidMatch) currentUid = uidMatch[1]
      }

      // Literal độ dài byte ở cuối dòng: "{1234}"
      const litMatch = /\{(\d+)\}$/.exec(line)
      if (litMatch) {
        const litBytes = Number(litMatch[1])
        if (pos + litBytes > buf.length) {
          return { complete: false, items: [] }
        }
        const rawEml = buf.subarray(pos, pos + litBytes).toString('utf8')
        pos += litBytes

        try {
          const parsedUid = currentUid
            ? `imap_${sanitizeUidPart(this.config.host)}_${currentUid}`
            : ''
          const item = toFetchedMailItem(parsedUid, rawEml, this.config.user)
          if (!item.uid) {
            const parsed = parseEml(rawEml)
            item.uid = `imap_${sanitizeUidPart(this.config.host)}_${sanitizeUidPart(parsed.messageId)}`
          }
          items.push(item)
        } catch {
          // Bỏ qua thư lỗi định dạng để không chặn cả hộp thư
        }
        inFetchItem = false
        currentUid = ''
      }
    }

    return { complete: false, items: [] }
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
    },
  ): Promise<{ success: boolean; messageId: string; response?: string }> {
    return new Promise((resolve, reject) => {
      const messageId = `<vua-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@${this.config.host || '360.org.vn'}>`
      const port = this.config.port || (this.config.tls !== false ? 465 : 587)
      const useTls = this.config.tls !== false
      const ehloDomain = this.config.user?.includes('@')
        ? this.config.user.split('@')[1]
        : this.config.host || 'localhost'

      const rawEml =
        mode === 'send' && mail
          ? buildEml({
              from: { address: mail.from, name: mail.from.split('@')[0] },
              to: mail.to.map((addr) => ({ address: addr, name: addr.split('@')[0] })),
              cc: mail.cc?.map((addr) => ({ address: addr, name: addr.split('@')[0] })),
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
            })
          : ''

      const recipients =
        mode === 'send' && mail
          ? [...mail.to, ...(mail.cc || []), ...(mail.bcc || [])]
              .map((r) => r.trim())
              .filter(Boolean)
          : []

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
      let pendingReplyLines: string[] = []
      let ehloCapabilities: string[] = []

      const timeoutTimer = setTimeout(() => {
        finish(() => reject(new Error(`SMTP Connection Timeout tới ${this.config.host}:${port}`)))
      }, 15000)

      const finish = (fn: () => void) => {
        if (settled) return
        settled = true
        clearTimeout(timeoutTimer)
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
          const authCap = ehloCapabilities.find((l) => /^AUTH\b/i.test(l)) || ''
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
        writeRaw(`MAIL FROM:<${mail!.from}>\r\n`)
      }

      const upgradeToTls = () => {
        try {
          const plainSocket = socket
          plainSocket.removeAllListeners('data')
          plainSocket.removeAllListeners('error')
          const secureSocket = tls.connect({
            ...createTlsConnectionOptions(this.config.host, port),
            socket: plainSocket,
            ...(net.isIP(this.config.host) ? {} : { servername: this.config.host }),
          })
          socket = secureSocket
          isSecure = true
          lineBuf = ''
          pendingReplyLines = []
          attachHandlers(secureSocket)
          secureSocket.on('secureConnect', () => {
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
          if (!isSecure) {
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
          writeRaw(`MAIL FROM:<${mail!.from}>\r\n`)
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

      const handleData = (chunk: string) => {
        if (settled) return
        lineBuf += chunk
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
      }

      const attachHandlers = (s: tls.TLSSocket | net.Socket) => {
        s.setEncoding('utf8')
        s.on('data', handleData)
        s.on('error', (err) => finish(() => reject(err)))
      }

      try {
        const tlsOpts: tls.ConnectionOptions = {
          ...createTlsConnectionOptions(this.config.host, port),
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

      const port = this.config.port || (this.config.tls !== false ? 995 : 110)
      const useTls = this.config.tls !== false

      let socket: tls.TLSSocket | net.Socket
      let settled = false
      let buffer = ''
      let stage: 'greet' | 'auth' | 'pass' | 'uidl' | 'list' | 'retr' = 'greet'
      let isSecure = useTls
      const messageIds: number[] = []
      const uidlMap = new Map<number, string>()
      const items: FetchedMailItem[] = []
      let retrIndex = 0

      const timeoutTimer = setTimeout(() => {
        finish(() => reject(new Error(`POP3 connection timeout tới ${this.config.host}:${port}`)))
      }, 15000)

      const finish = (fn: () => void) => {
        if (settled) return
        settled = true
        clearTimeout(timeoutTimer)
        try {
          socket?.destroy()
        } catch {}
        fn()
      }

      const send = (cmd: string) => {
        if (socket && !socket.destroyed) socket.write(`${cmd}\r\n`)
      }

      const takeLine = (): string | null => {
        const nl = buffer.indexOf('\r\n')
        if (nl < 0) return null
        const line = buffer.slice(0, nl)
        buffer = buffer.slice(nl + 2)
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
          const secureSocket = tls.connect({
            ...createTlsConnectionOptions(this.config.host, port),
            socket: plainSocket,
            ...(net.isIP(this.config.host) ? {} : { servername: this.config.host }),
          })
          socket = secureSocket
          isSecure = true
          attachHandlers(secureSocket)
          secureSocket.on('secureConnect', () => startAuth())
        } catch (err) {
          finish(() => reject(err))
        }
      }

      // Thân thư kết thúc bằng dòng "." riêng lẻ (RFC 1939 §3).
      const takeFullResponse = (): string | null => {
        // Trường hợp danh sách rỗng: "+OK 0 messages\r\n.\r\n"
        const end = buffer.indexOf('\r\n.\r\n')
        if (end < 0) return null
        const body = buffer.slice(0, end)
        buffer = buffer.slice(end + 5)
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

      const handleData = (chunk: string) => {
        if (settled) return
        buffer += chunk

        while (!settled) {
          if (stage === 'greet') {
            const line = takeLine()
            if (line === null) return
            if (!line.startsWith('+OK')) {
              finish(() => reject(new Error(`POP3 greeting không hợp lệ: ${line}`)))
              return
            }
            // Cổng 110 chưa mã hoá: phải STLS trước khi gửi mật khẩu, giống STARTTLS bên SMTP.
            if (!isSecure) {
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
            if (!isSecure) {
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
            if (buffer.startsWith('-ERR')) {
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
            if (buffer.startsWith('-ERR')) {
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
            if (buffer.startsWith('-ERR')) {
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
              const parsed = parseEml(eml)
              const stableId = serverUid || sanitizeUidPart(parsed.messageId || `msg_${msgNum}`)
              items.push(
                toFetchedMailItem(
                  `pop3_${sanitizeUidPart(this.config.host)}_${stableId}`,
                  eml,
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
      }

      const attachHandlers = (s: tls.TLSSocket | net.Socket) => {
        s.setEncoding('utf8')
        s.on('data', handleData)
        s.on('error', (err) => finish(() => reject(err)))
      }

      try {
        const tlsOpts: tls.ConnectionOptions = {
          ...createTlsConnectionOptions(this.config.host, port),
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
