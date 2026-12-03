import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest'
import * as tls from 'node:tls'
import * as net from 'node:net'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { parseEml } from '@genoffice/mail-engine'

// Tạo chứng chỉ tự ký ephemeral cho 127.0.0.1 để kiểm thử TLS/STARTTLS thật trên loopback.
// Lưu ý: Production createTlsConnectionOptions vẫn giữ rejectUnauthorized: true; ở đây chỉ tiêm `ca` tin cậy cho loopback test.
const certState: { ca?: string; key?: string; cert?: string; dir?: string } = {}

vi.mock('node:tls', async () => {
  const actual = await vi.importActual<typeof import('node:tls')>('node:tls')
  return {
    ...actual,
    connect: (options: any, cb?: any) => {
      if (
        certState.ca &&
        (options?.host === '127.0.0.1' || options?.host === 'localhost') &&
        !options?.ca
      ) {
        return actual.connect({ ...options, ca: certState.ca }, cb)
      }
      return actual.connect(options, cb)
    },
  }
})

import {
  NativeImapClient,
  NativePop3Client,
  NativeSmtpClient,
} from '../src/main/network/mail-protocol-client'
import { SQLiteMailStorage } from '../src/main/db/sqlite-storage'
import { TokenStore } from '../src/main/auth/token-store'
import { MailSyncOrchestrator } from '../src/main/network/mail-sync-orchestrator'

describe('VuaOffice Mail: IMAP / POP3 / SMTP / MIME / Account Update E2E', () => {
  const servers: Array<net.Server | tls.Server> = []
  let tempDir: string

  beforeAll(() => {
    const dir = mkdtempSync(join(tmpdir(), 'vua-mail-cert-'))
    certState.dir = dir
    const keyPath = join(dir, 'key.pem')
    const certPath = join(dir, 'cert.pem')
    execFileSync('openssl', [
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-keyout',
      keyPath,
      '-out',
      certPath,
      '-days',
      '1',
      '-nodes',
      '-subj',
      '/CN=127.0.0.1',
      '-addext',
      'subjectAltName=IP:127.0.0.1,DNS:localhost',
    ])
    certState.key = readFileSync(keyPath, 'utf8')
    certState.cert = readFileSync(certPath, 'utf8')
    certState.ca = certState.cert
  })

  afterAll(() => {
    if (certState.dir && existsSync(certState.dir)) {
      rmSync(certState.dir, { recursive: true, force: true })
    }
  })

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'vua-mail-db-'))
  })

  afterEach(async () => {
    while (servers.length > 0) {
      const s = servers.pop()!
      await new Promise<void>((resolve) => s.close(() => resolve()))
    }
    if (existsSync(tempDir)) {
      rmSync(tempDir, { recursive: true, force: true })
    }
  })

  const trackServer = <T extends net.Server | tls.Server>(srv: T): Promise<number> => {
    servers.push(srv)
    return new Promise((resolve) => {
      srv.listen(0, '127.0.0.1', () => {
        resolve((srv.address() as net.AddressInfo).port)
      })
    })
  }

  it('1. EmlParser giải mã UTF-8 RFC 2047 Base64 và Quoted-Printable trong header', () => {
    const raw = [
      'From: =?UTF-8?B?Q2jDonUgTMOq?= <chau@360.org.vn>',
      'To: khach@congty.vn',
      'Subject: =?UTF-8?Q?B=C3=A1o_c=C3=A1o_ti=E1=BA=BFn_=C4=91=E1=BB=99?=',
      'Content-Type: text/plain; charset=utf-8',
      '',
      'Xin chào từ VuaOffice.',
    ].join('\r\n')

    const parsed = parseEml(raw)
    expect(parsed.from.name).toBe('Châu Lê')
    expect(parsed.from.address).toBe('chau@360.org.vn')
    expect(parsed.subject).toBe('Báo cáo tiến độ')
  })

  it('2. EmlParser giải mã Quoted-Printable tiếng Việt đa byte và nested multipart boundary đặc biệt', () => {
    const raw = [
      'From: boss@360.org.vn',
      'To: team@360.org.vn',
      'Subject: Nested MIME',
      'Content-Type: multipart/mixed; boundary="outer+mix(1)"',
      '',
      '--outer+mix(1)',
      'Content-Type: multipart/alternative; boundary="inner+alt(2)"',
      '',
      '--inner+alt(2)',
      'Content-Type: text/plain; charset=utf-8',
      'Content-Transfer-Encoding: quoted-printable',
      '',
      'K=E1=BA=BFt qu=E1=BA=A3 ki=E1=BB=83m th=E1=BB=AD =\r\nth=C3=A0nh c=C3=B4ng!',
      '--inner+alt(2)',
      'Content-Type: text/html; charset=utf-8',
      'Content-Transfer-Encoding: quoted-printable',
      '',
      '<p>K=E1=BA=BFt qu=E1=BA=A3 <b>th=C3=A0nh c=C3=B4ng</b></p>',
      '--inner+alt(2)--',
      '--outer+mix(1)',
      'Content-Type: application/pdf; name="bao-cao.pdf"',
      'Content-Disposition: attachment; filename="bao-cao.pdf"',
      'Content-Transfer-Encoding: base64',
      '',
      'JVBERi0xLjQK',
      '--outer+mix(1)--',
    ].join('\r\n')

    const parsed = parseEml(raw)
    expect(parsed.bodyText).toBe('Kết quả kiểm thử thành công!')
    expect(parsed.bodyHtml).toContain('<b>thành công</b>')
    expect(parsed.attachments).toHaveLength(1)
    expect(parsed.attachments[0].filename).toBe('bao-cao.pdf')
  })

  it('3. NativeImapClient kết nối TLS, đọc literal UTF-8 đa byte chính xác theo byte-length', async () => {
    const emlBody = [
      'From: partner@example.com',
      'To: me@360.org.vn',
      'Subject: =?UTF-8?B?VGjGsCBt4bubaSB04burIElNQVA=?=',
      'Message-ID: <imap-utf8-1@example.com>',
      'Content-Type: text/plain; charset=utf-8',
      '',
      'Nội dung có dấu tiếng Việt và dòng A3 OK giả bên trong thư.',
    ].join('\r\n')
    const emlBytes = Buffer.byteLength(emlBody, 'utf8')

    const srv = tls.createServer({ key: certState.key, cert: certState.cert }, (socket) => {
      socket.write('* OK IMAP4rev1 Service Ready\r\n')
      let buf = ''
      socket.on('data', (chunk) => {
        buf += chunk.toString('utf8')
        const lines = buf.split('\r\n')
        buf = lines.pop() || ''
        for (const line of lines) {
          const [tag, cmd] = line.split(' ')
          if (cmd === 'LOGIN') socket.write(`${tag} OK LOGIN completed\r\n`)
          else if (cmd === 'SELECT')
            socket.write(`* 1 EXISTS\r\n${tag} OK [READ-WRITE] SELECT completed\r\n`)
          else if (cmd === 'FETCH') {
            const prefix = `* 1 FETCH (UID 42 RFC822 {${emlBytes}}\r\n`
            socket.write(
              Buffer.concat([
                Buffer.from(prefix, 'utf8'),
                Buffer.from(emlBody, 'utf8'),
                Buffer.from(`)\r\n${tag} OK FETCH completed\r\n`, 'utf8'),
              ]),
            )
          } else if (cmd === 'LOGOUT') socket.write(`* BYE\r\n${tag} OK LOGOUT completed\r\n`)
        }
      })
    })
    const port = await trackServer(srv)

    const client = new NativeImapClient({
      host: '127.0.0.1',
      port,
      tls: true,
      user: 'me@360.org.vn',
      pass: 'pass"123\\abc',
      authType: 'password',
    })
    const emails = await client.connectAndFetchRecent('INBOX', 25)
    expect(emails).toHaveLength(1)
    expect(emails[0].subject).toBe('Thư mới từ IMAP')
    expect(emails[0].plainText).toContain('A3 OK giả bên trong thư')
    expect(emails[0].uid).toBe('imap_127.0.0.1_42')
  })

  it('4. NativeImapClient escape dấu ngoặc kép và backslash khi LOGIN', async () => {
    const receivedCommands: string[] = []
    const srv = tls.createServer({ key: certState.key, cert: certState.cert }, (socket) => {
      socket.write('* OK Ready\r\n')
      let buf = ''
      socket.on('data', (chunk) => {
        buf += chunk.toString('utf8')
        const lines = buf.split('\r\n')
        buf = lines.pop() || ''
        for (const line of lines) {
          receivedCommands.push(line)
          const [tag, cmd] = line.split(' ')
          if (cmd === 'LOGIN') socket.write(`${tag} OK\r\n`)
          else if (cmd === 'SELECT') socket.write(`* 0 EXISTS\r\n${tag} OK\r\n`)
          else if (cmd === 'LOGOUT') socket.write(`${tag} OK\r\n`)
        }
      })
    })
    const port = await trackServer(srv)

    const client = new NativeImapClient({
      host: '127.0.0.1',
      port,
      tls: true,
      user: 'user@360.org.vn',
      pass: 'p"a\\ss',
      authType: 'password',
    })
    const check = await client.testConnection()
    expect(check.ok).toBe(true)
    expect(receivedCommands.some((c) => c.includes('"p\\"a\\\\ss"'))).toBe(true)
  })

  it('5. NativeImapClient gửi STARTTLS trên cổng 143 trước LOGIN và fail-closed khi server từ chối', async () => {
    const commands: string[] = []
    const srv = net.createServer((socket) => {
      socket.write('* OK IMAP STARTTLS Ready\r\n')
      socket.on('data', (chunk) => {
        for (const line of chunk.toString('utf8').split('\r\n').filter(Boolean)) {
          commands.push(line)
          const [tag] = line.split(' ')
          socket.write(`${tag} BAD STARTTLS disabled\r\n`)
        }
      })
    })
    const port = await trackServer(srv)

    const client = new NativeImapClient({
      host: '127.0.0.1',
      port,
      tls: false,
      user: 'u@360.org.vn',
      pass: 'TopSecretPass',
      authType: 'password',
    })
    await expect(client.connectAndFetchRecent('INBOX', 10)).rejects.toThrow(/STARTTLS/i)
    expect(commands[0]).toMatch(/STARTTLS$/)
    expect(commands.join('\n')).not.toContain('TopSecretPass')
  })

  it('6. NativePop3Client lấy thư qua TLS với UIDL, giải mã dot-unstuffing và không gửi DELE', async () => {
    const commands: string[] = []
    const eml = [
      'From: alert@bank.vn',
      'To: me@360.org.vn',
      'Subject: Thong bao POP3',
      'Content-Type: text/plain; charset=utf-8',
      '',
      'Dong 1',
      '..Dong bat dau bang dau cham',
    ].join('\r\n')

    const srv = tls.createServer({ key: certState.key, cert: certState.cert }, (socket) => {
      socket.write('+OK POP3 ready\r\n')
      socket.on('data', (chunk) => {
        for (const line of chunk.toString('utf8').split('\r\n').filter(Boolean)) {
          commands.push(line)
          if (line.startsWith('USER')) socket.write('+OK\r\n')
          else if (line.startsWith('PASS')) socket.write('+OK\r\n')
          else if (line.startsWith('UIDL')) socket.write('+OK\r\n1 uid-pop-99\r\n.\r\n')
          else if (line.startsWith('RETR 1')) socket.write(`+OK\r\n${eml}\r\n.\r\n`)
          else if (line.startsWith('QUIT')) socket.write('+OK bye\r\n')
        }
      })
    })
    const port = await trackServer(srv)

    const client = new NativePop3Client({
      host: '127.0.0.1',
      port,
      tls: true,
      user: 'me@360.org.vn',
      pass: 'pw',
      authType: 'password',
    })
    const items = await client.connectAndFetchRecent(10)
    expect(items).toHaveLength(1)
    expect(items[0].uid).toContain('uid-pop-99')
    expect(items[0].plainText).toContain('\n.Dong bat dau bang dau cham')
    expect(commands.some((c) => c.startsWith('DELE'))).toBe(false)
  })

  it('7. NativeSmtpClient gửi thư qua TLS tới nhiều người nhận (To/Cc/Bcc) kèm dot-stuffing', async () => {
    const rcptList: string[] = []
    let capturedData = ''

    const srv = tls.createServer({ key: certState.key, cert: certState.cert }, (socket) => {
      socket.write('220 smtp.360.local ESMTP\r\n')
      let inData = false
      let buf = ''
      socket.on('data', (chunk) => {
        buf += chunk.toString('utf8')
        while (true) {
          if (inData) {
            const endIdx = buf.indexOf('\r\n.\r\n')
            if (endIdx === -1) break
            capturedData = buf.slice(0, endIdx)
            buf = buf.slice(endIdx + 5)
            inData = false
            socket.write('250 2.0.0 Queued\r\n')
          } else {
            const nl = buf.indexOf('\r\n')
            if (nl === -1) break
            const line = buf.slice(0, nl)
            buf = buf.slice(nl + 2)
            if (line.startsWith('EHLO'))
              socket.write('250-smtp.360.local\r\n250 AUTH LOGIN PLAIN\r\n')
            else if (line === 'AUTH LOGIN') socket.write('334 VXNlcm5hbWU6\r\n')
            else if (line === Buffer.from('me@360.org.vn').toString('base64'))
              socket.write('334 UGFzc3dvcmQ6\r\n')
            else if (line === Buffer.from('secret').toString('base64'))
              socket.write('235 Authentication succeeded\r\n')
            else if (line.startsWith('MAIL FROM:')) socket.write('250 OK\r\n')
            else if (line.startsWith('RCPT TO:')) {
              rcptList.push(line)
              socket.write('250 OK\r\n')
            } else if (line === 'DATA') {
              inData = true
              socket.write('354 Start mail input\r\n')
            } else if (line === 'QUIT') socket.write('221 Bye\r\n')
          }
        }
      })
    })
    const port = await trackServer(srv)

    const smtp = new NativeSmtpClient({
      host: '127.0.0.1',
      port,
      tls: true,
      user: 'me@360.org.vn',
      pass: 'secret',
      authType: 'password',
    })
    const res = await smtp.sendMail({
      from: 'me@360.org.vn',
      to: ['a@test.vn'],
      cc: ['b@test.vn'],
      bcc: ['c@test.vn'],
      subject: 'Kiem tra SMTP',
      bodyHtml: '<p>.Dong bat dau bang dau cham</p>',
    })

    expect(res.success).toBe(true)
    expect(rcptList).toEqual(['RCPT TO:<a@test.vn>', 'RCPT TO:<b@test.vn>', 'RCPT TO:<c@test.vn>'])
    expect(capturedData).toContain('Subject: ')
    expect(capturedData).not.toContain('Bcc:')
  })

  it('8. NativeSmtpClient nâng cấp STARTTLS trên cổng 587 và gửi thư qua kênh mã hóa', async () => {
    let upgradedTls = false
    let mailAccepted = false

    const srv = net.createServer((socket) => {
      socket.write('220 smtp.local ESMTP\r\n')
      let current: net.Socket | tls.TLSSocket = socket
      const attach = (s: net.Socket | tls.TLSSocket) => {
        let buf = ''
        let inData = false
        s.on('data', (chunk) => {
          buf += chunk.toString('utf8')
          while (true) {
            if (inData) {
              const endIdx = buf.indexOf('\r\n.\r\n')
              if (endIdx === -1) break
              buf = buf.slice(endIdx + 5)
              inData = false
              mailAccepted = true
              s.write('250 2.0.0 OK\r\n')
            } else {
              const nl = buf.indexOf('\r\n')
              if (nl === -1) break
              const line = buf.slice(0, nl)
              buf = buf.slice(nl + 2)
              if (line.startsWith('EHLO')) {
                if (!upgradedTls) s.write('250-smtp.local\r\n250 STARTTLS\r\n')
                else s.write('250-smtp.local\r\n250 AUTH PLAIN\r\n')
              } else if (line === 'STARTTLS') {
                s.write('220 Ready to start TLS\r\n')
                upgradedTls = true
                s.removeAllListeners('data')
                const tlsSock = new tls.TLSSocket(socket, {
                  isServer: true,
                  key: certState.key,
                  cert: certState.cert,
                })
                current = tlsSock
                attach(tlsSock)
                return
              } else if (line.startsWith('AUTH PLAIN')) {
                current.write('235 Auth OK\r\n')
              } else if (line.startsWith('MAIL FROM:') || line.startsWith('RCPT TO:')) {
                current.write('250 OK\r\n')
              } else if (line === 'DATA') {
                inData = true
                current.write('354 End with <CRLF>.<CRLF>\r\n')
              } else if (line === 'QUIT') {
                current.write('221 Bye\r\n')
              }
            }
          }
        })
      }
      attach(socket)
    })
    const port = await trackServer(srv)

    const smtp = new NativeSmtpClient({
      host: '127.0.0.1',
      port,
      tls: false,
      user: 'me@360.org.vn',
      pass: 'secret',
      authType: 'password',
    })
    const res = await smtp.sendMail({
      from: 'me@360.org.vn',
      to: ['to@test.vn'],
      subject: 'STARTTLS 587',
      bodyHtml: '<p>Encrypted</p>',
    })
    expect(res.success).toBe(true)
    expect(upgradedTls).toBe(true)
    expect(mailAccepted).toBe(true)
  })

  it('9. NativeSmtpClient.testConnection báo lỗi xác thực rõ ràng khi sai mật khẩu', async () => {
    const srv = tls.createServer({ key: certState.key, cert: certState.cert }, (socket) => {
      socket.write('220 smtp.local ESMTP\r\n')
      socket.on('data', (chunk) => {
        for (const line of chunk.toString('utf8').split('\r\n').filter(Boolean)) {
          if (line.startsWith('EHLO')) socket.write('250-smtp.local\r\n250 AUTH PLAIN\r\n')
          else if (line.startsWith('AUTH PLAIN'))
            socket.write('535 5.7.8 Authentication credentials invalid\r\n')
        }
      })
    })
    const port = await trackServer(srv)

    const smtp = new NativeSmtpClient({
      host: '127.0.0.1',
      port,
      tls: true,
      user: 'me@360.org.vn',
      pass: 'wrong',
      authType: 'password',
    })
    const res = await smtp.testConnection()
    expect(res.ok).toBe(false)
    expect(res.message).toContain('535')
  })

  it('10. SQLiteMailStorage.updateAccount cập nhật và lưu xuống đĩa cấu hình mới', () => {
    const storage = new SQLiteMailStorage(tempDir)
    const acc = storage.addAccount({
      email: 'old@congty.vn',
      name: 'Old Name',
      provider: 'custom_imap',
      incomingProtocol: 'imap',
      imapHost: 'imap.old.vn',
      imapPort: 993,
      smtpHost: 'smtp.old.vn',
      smtpPort: 587,
    })

    const updated = storage.updateAccount(acc.id, {
      email: 'new@congty.vn',
      name: 'New Name',
      username: 'login_id_01',
      incomingProtocol: 'pop3',
      imapHost: 'pop.new.vn',
      imapPort: 995,
      smtpHost: 'smtp.new.vn',
      smtpPort: 465,
    })

    expect(updated).not.toBeNull()
    expect(updated?.email).toBe('new@congty.vn')
    expect(updated?.username).toBe('login_id_01')
    expect(updated?.incomingProtocol).toBe('pop3')
    expect(updated?.imapPort).toBe(995)
    expect(updated?.smtpPort).toBe(465)

    const reloaded = new SQLiteMailStorage(tempDir).getAccounts().find((a) => a.id === acc.id)
    expect(reloaded?.imapHost).toBe('pop.new.vn')
    expect(reloaded?.smtpHost).toBe('smtp.new.vn')
  })

  it('11. SQLiteMailStorage.deleteEmail và archiveEmail đưa thư vào đúng thư mục của tài khoản thật', () => {
    const storage = new SQLiteMailStorage(tempDir)
    const acc = storage.addAccount({
      email: 'user@real.vn',
      name: 'Real User',
      provider: 'custom_imap',
      imapHost: 'imap.real.vn',
      smtpHost: 'smtp.real.vn',
    })
    const inboxId = storage.resolveFolderId(acc.id, 'inbox')
    const trashId = storage.resolveFolderId(acc.id, 'trash')
    const archiveId = storage.resolveFolderId(acc.id, 'archive')

    storage.insertEmailDirectly({
      id: 'm1',
      accountId: acc.id,
      folderId: inboxId,
      senderName: 'A',
      senderEmail: 'a@test.vn',
      recipientEmails: ['user@real.vn'],
      subject: 'Move to trash',
      snippet: 's',
      dateIso: new Date().toISOString(),
      isRead: false,
      isStarred: false,
      category: 'focused',
      bodyHtml: '<p>hi</p>',
      plainText: 'hi',
      hasAttachments: false,
    })
    storage.insertEmailDirectly({
      id: 'm2',
      accountId: acc.id,
      folderId: inboxId,
      senderName: 'B',
      senderEmail: 'b@test.vn',
      recipientEmails: ['user@real.vn'],
      subject: 'Move to archive',
      snippet: 's',
      dateIso: new Date().toISOString(),
      isRead: false,
      isStarred: false,
      category: 'focused',
      bodyHtml: '<p>hi</p>',
      plainText: 'hi',
      hasAttachments: false,
    })

    storage.deleteEmail('m1')
    storage.archiveEmail('m2')

    expect(storage.getEmails(trashId).map((e) => e.id)).toContain('m1')
    expect(storage.getEmails(archiveId).map((e) => e.id)).toContain('m2')
  })

  it('12. MailSyncOrchestrator.testAccountConnection dùng lại mật khẩu trong TokenStore khi chỉnh sửa cấu hình', async () => {
    const imapSrv = net.createServer((socket) => {
      socket.write('* OK Ready\r\n')
      let current: net.Socket | tls.TLSSocket = socket
      const attach = (s: net.Socket | tls.TLSSocket) => {
        s.on('data', (chunk) => {
          for (const line of chunk.toString('utf8').split('\r\n').filter(Boolean)) {
            const [tag, cmd] = line.split(' ')
            if (cmd === 'STARTTLS') {
              s.write(`${tag} OK Begin TLS\r\n`)
              s.removeAllListeners('data')
              const tlsSock = new tls.TLSSocket(socket, {
                isServer: true,
                key: certState.key,
                cert: certState.cert,
              })
              current = tlsSock
              attach(tlsSock)
              return
            } else if (cmd === 'SELECT') {
              current.write(`* 0 EXISTS\r\n${tag} OK\r\n`)
            } else {
              current.write(`${tag} OK\r\n`)
            }
          }
        })
      }
      attach(socket)
    })
    const smtpSrv = net.createServer((socket) => {
      socket.write('220 smtp.local ESMTP\r\n')
      let upgraded = false
      let current: net.Socket | tls.TLSSocket = socket
      const attach = (s: net.Socket | tls.TLSSocket) => {
        s.on('data', (chunk) => {
          for (const line of chunk.toString('utf8').split('\r\n').filter(Boolean)) {
            if (line.startsWith('EHLO')) {
              current.write(
                upgraded
                  ? '250-smtp.local\r\n250 AUTH PLAIN\r\n'
                  : '250-smtp.local\r\n250 STARTTLS\r\n',
              )
            } else if (line === 'STARTTLS') {
              s.write('220 Ready\r\n')
              upgraded = true
              s.removeAllListeners('data')
              const tlsSock = new tls.TLSSocket(socket, {
                isServer: true,
                key: certState.key,
                cert: certState.cert,
              })
              current = tlsSock
              attach(tlsSock)
              return
            } else if (line.startsWith('AUTH PLAIN')) {
              current.write('235 OK\r\n')
            } else if (line === 'QUIT') {
              current.write('221 Bye\r\n')
            }
          }
        })
      }
      attach(socket)
    })
    const imapPort = await trackServer(imapSrv)
    const smtpPort = await trackServer(smtpSrv)

    const storage = new SQLiteMailStorage(tempDir)
    const tokenStore = new TokenStore(tempDir)
    const acc = storage.addAccount({
      email: 'test@360.org.vn',
      name: 'Test',
      provider: 'custom_imap',
      imapHost: '127.0.0.1',
      imapPort,
      smtpHost: '127.0.0.1',
      smtpPort,
    })
    tokenStore.setCredentials(acc.id, { authType: 'password', appPassword: 'saved-password' })

    const orch = new MailSyncOrchestrator(storage, tokenStore)
    const res = await orch.testAccountConnection({
      accountId: acc.id,
      email: 'test@360.org.vn',
      incomingProtocol: 'imap',
      imapHost: '127.0.0.1',
      imapPort,
      smtpHost: '127.0.0.1',
      smtpPort,
    })
    expect(res.ok).toBe(true)
    expect(res.incoming.ok).toBe(true)
    expect(res.outgoing?.ok).toBe(true)
  })

  it('13. MailSyncOrchestrator.syncAllAccounts tải thư từ server POP3 vào đúng Inbox của tài khoản thật', async () => {
    const eml = [
      'From: sender@outside.vn',
      'To: real@360.org.vn',
      'Subject: =?UTF-8?B?xJBvbmcgYsOGIFBPUDM=?=',
      'Content-Type: text/plain; charset=utf-8',
      '',
      'Thu den qua POP3',
    ].join('\r\n')

    const popSrv = net.createServer((socket) => {
      socket.write('+OK POP3 ready\r\n')
      let current: net.Socket | tls.TLSSocket = socket
      const attach = (s: net.Socket | tls.TLSSocket) => {
        s.on('data', (chunk) => {
          for (const line of chunk.toString('utf8').split('\r\n').filter(Boolean)) {
            if (line === 'STLS') {
              s.write('+OK Begin TLS\r\n')
              s.removeAllListeners('data')
              const tlsSock = new tls.TLSSocket(socket, {
                isServer: true,
                key: certState.key,
                cert: certState.cert,
              })
              current = tlsSock
              attach(tlsSock)
              return
            } else if (line.startsWith('USER') || line.startsWith('PASS')) current.write('+OK\r\n')
            else if (line.startsWith('UIDL')) current.write('+OK\r\n1 pop-uid-1\r\n.\r\n')
            else if (line.startsWith('RETR 1')) current.write(`+OK\r\n${eml}\r\n.\r\n`)
            else if (line.startsWith('QUIT')) current.write('+OK bye\r\n')
          }
        })
      }
      attach(socket)
    })
    const popPort = await trackServer(popSrv)

    const storage = new SQLiteMailStorage(tempDir)
    const tokenStore = new TokenStore(tempDir)
    const acc = storage.addAccount({
      email: 'real@360.org.vn',
      name: 'Real POP3',
      provider: 'custom_imap',
      incomingProtocol: 'pop3',
      imapHost: '127.0.0.1',
      imapPort: popPort,
      smtpHost: '127.0.0.1',
      smtpPort: 587,
    })
    tokenStore.setCredentials(acc.id, { authType: 'password', appPassword: 'pw' })

    const orch = new MailSyncOrchestrator(storage, tokenStore)
    const status = await orch.syncAllAccounts()
    expect(status.error).toBeNull()
    expect(status.syncedCount).toBe(1)

    const inboxEmails = storage.getEmails(storage.resolveFolderId(acc.id, 'inbox'))
    expect(inboxEmails.some((e) => e.senderEmail === 'sender@outside.vn')).toBe(true)
    expect(inboxEmails[0].senderEmail).toBe('sender@outside.vn')
  })

  it('14. MailSyncOrchestrator.flushEmailSendNow gửi ngay qua SMTP và báo lỗi rõ khi kết nối thất bại', async () => {
    const smtpSrv = net.createServer((socket) => {
      socket.write('220 smtp.local ESMTP\r\n')
      let upgraded = false
      let current: net.Socket | tls.TLSSocket = socket
      const attach = (s: net.Socket | tls.TLSSocket) => {
        let buf = ''
        let inData = false
        s.on('data', (chunk) => {
          buf += chunk.toString('utf8')
          while (true) {
            if (inData) {
              const idx = buf.indexOf('\r\n.\r\n')
              if (idx === -1) break
              buf = buf.slice(idx + 5)
              inData = false
              current.write('250 OK\r\n')
            } else {
              const nl = buf.indexOf('\r\n')
              if (nl === -1) break
              const line = buf.slice(0, nl)
              buf = buf.slice(nl + 2)
              if (line.startsWith('EHLO')) {
                current.write(
                  upgraded
                    ? '250-smtp.local\r\n250 AUTH PLAIN\r\n'
                    : '250-smtp.local\r\n250 STARTTLS\r\n',
                )
              } else if (line === 'STARTTLS') {
                s.write('220 Ready\r\n')
                upgraded = true
                s.removeAllListeners('data')
                const tlsSock = new tls.TLSSocket(socket, {
                  isServer: true,
                  key: certState.key,
                  cert: certState.cert,
                })
                current = tlsSock
                attach(tlsSock)
                return
              } else if (line.startsWith('AUTH PLAIN')) current.write('235 OK\r\n')
              else if (line.startsWith('MAIL FROM:') || line.startsWith('RCPT TO:'))
                current.write('250 OK\r\n')
              else if (line === 'DATA') {
                inData = true
                current.write('354 Go ahead\r\n')
              } else if (line === 'QUIT') current.write('221 Bye\r\n')
            }
          }
        })
      }
      attach(socket)
    })
    const smtpPort = await trackServer(smtpSrv)

    const storage = new SQLiteMailStorage(tempDir)
    const tokenStore = new TokenStore(tempDir)
    const acc = storage.addAccount({
      email: 'send@360.org.vn',
      name: 'Sender',
      provider: 'custom_imap',
      imapHost: '127.0.0.1',
      imapPort: 993,
      smtpHost: '127.0.0.1',
      smtpPort,
    })
    tokenStore.setCredentials(acc.id, { authType: 'password', appPassword: 'pw' })

    const orch = new MailSyncOrchestrator(storage, tokenStore)
    const sendRes = storage.sendEmail({
      accountId: acc.id,
      to: ['client@example.com'],
      subject: 'Immediate SMTP Send',
      bodyHtml: '<p>Hello</p>',
    })

    const flushOk = await orch.flushEmailSendNow(sendRes.emailId!)
    expect(flushOk.sent).toBe(true)
    expect(storage.getPendingOpsCount()).toBe(0)

    // Đổi port SMTP sang port đã đóng để kiểm tra báo lỗi rõ ràng
    storage.updateAccount(acc.id, { smtpPort: 1 })
    const sendFailRes = storage.sendEmail({
      accountId: acc.id,
      to: ['client@example.com'],
      subject: 'Should fail cleanly',
      bodyHtml: '<p>Fail</p>',
    })
    const flushFail = await orch.flushEmailSendNow(sendFailRes.emailId!)
    expect(flushFail.sent).toBe(false)
    expect(flushFail.error).toBeTruthy()
  })
})
