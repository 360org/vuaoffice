import { describe, expect, it, afterEach } from 'vitest'
import * as fs from 'node:fs'
import * as net from 'node:net'
import * as os from 'node:os'
import * as path from 'node:path'
import { buildSmtpResolver } from '@genoffice/mail-engine'
import { buildReplyOrForwardDraft } from '../src/renderer/src/utils/mail-search-thread'
import { parseRecipientInput } from '../src/renderer/src/components/compose/RecipientChipsInput'
import { NativeSmtpClient, type FetchedMailItem, type RemoteImapFolder } from '../src/main/network/mail-protocol-client'
import { SQLiteMailStorage } from '../src/main/db/sqlite-storage'
import {
  ExchangeImapMigrator,
  resolveTargetMailboxPath,
  type ImapMigrationClientLike,
} from '../src/main/network/exchange-imap-migrator'
import type { ContactInfo, EmailBody, EmailMessage } from '../src/shared/types'

const tempDirs: string[] = []
function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!
    try {
      fs.rmSync(dir, { recursive: true, force: true })
    } catch {}
  }
})

/** Mock in-memory IMAP server adapter implementing ImapMigrationClientLike */
class InMemoryImapEndpoint implements ImapMigrationClientLike {
  folders: RemoteImapFolder[]
  messagesByMailbox = new Map<string, Array<{ uid: number; rawEml: string; flags: string[]; messageId?: string }>>()
  private nextUid = 1

  constructor(initialFolders: RemoteImapFolder[]) {
    this.folders = [...initialFolders]
    for (const f of initialFolders) {
      this.messagesByMailbox.set(f.remotePath, [])
    }
  }

  seedMessage(mailbox: string, rawEml: string, flags: string[] = ['\\Seen']): number {
    if (!this.messagesByMailbox.has(mailbox)) {
      this.messagesByMailbox.set(mailbox, [])
    }
    const uid = this.nextUid++
    const m = /^Message-ID:\s*(.+)$/im.exec(rawEml)
    this.messagesByMailbox.get(mailbox)!.push({
      uid,
      rawEml,
      flags,
      messageId: m?.[1]?.trim().toLowerCase(),
    })
    return uid
  }

  async testConnection() {
    return { ok: true, protocol: 'imap' as const, message: 'OK mock IMAP' }
  }

  async listFolders() {
    return [...this.folders]
  }

  async createMailbox(name: string) {
    if (!this.messagesByMailbox.has(name)) {
      this.messagesByMailbox.set(name, [])
      this.folders.push({ remotePath: name, name: name.split('/').pop() || name, kind: 'custom', delimiter: '/' })
    }
    return name
  }

  async listMailboxUids(mailbox: string) {
    return (this.messagesByMailbox.get(mailbox) || []).map((m) => m.uid)
  }

  async fetchMailboxMessageIds(mailbox: string) {
    const set = new Set<string>()
    for (const m of this.messagesByMailbox.get(mailbox) || []) {
      if (m.messageId) set.add(m.messageId)
    }
    return set
  }

  async fetchMailboxRawBatch(mailbox: string, uids: number[]): Promise<FetchedMailItem[]> {
    const want = new Set(uids)
    return (this.messagesByMailbox.get(mailbox) || [])
      .filter((m) => want.has(m.uid))
      .map((m) => ({
        uid: `imap-${mailbox}-${m.uid}`,
        imapUid: m.uid,
        imapMailbox: mailbox,
        from: 'sender@example.com',
        fromName: 'Sender',
        to: 'to@example.com',
        subject: 'Migrated',
        snippet: '',
        dateIso: new Date().toISOString(),
        isRead: m.flags.includes('\\Seen'),
        isFlagged: m.flags.includes('\\Flagged'),
        rawEml: m.rawEml,
        messageId: m.messageId,
      }))
  }

  async appendMessagesBatch(
    mailbox: string,
    messages: ReadonlyArray<{ rawEml: string; flags?: string[] }>,
    onAppended?: (index: number) => void,
    shouldAbort?: () => boolean,
  ) {
    let appended = 0
    for (let i = 0; i < messages.length; i++) {
      if (shouldAbort?.()) break
      this.seedMessage(mailbox, messages[i].rawEml, messages[i].flags || [])
      appended++
      onAppended?.(i)
    }
    return { appended, errors: [] }
  }
}

describe('Exchange → IMAP Zero-Touch Reply & Native Mailbox Migration', () => {
  it('Case 8: Zero-touch Reply All on legacy Exchange email outputs 100% clean SMTP recipients', () => {
    const contacts: ContactInfo[] = [
      { id: 'c1', name: 'Hue Nguyen', email: 'huentn@pvtrans.com', source: 'local' },
      { id: 'c2', name: 'Duc Nguyen', email: 'ducnv@vnh.com.vn', source: 'local' },
    ]
    const legacyEmail: EmailMessage = {
      id: 'em_ex_1',
      accountId: 'acc_1',
      folderId: 'f_inbox',
      senderName: 'Hue Nguyen',
      senderEmail: 'EX:/o=ExchangeLabs/ou=Exchange Administrative Group/cn=Recipients/cn=huentn',
      recipientEmails: [
        "'yennts@vnh.com.vn' <yennts@vnh.com.vn>",
        'Thang Long Marine Agency <shipping.agency@tlmarine.vn>',
        'shipping.agency@tlmarine.vn',
        'me@vnh.com.vn',
      ],
      ccEmails: [
        "'sontc@vnh.com.vn' <sontc@vnh.com.vn>",
        'IMCEAEX-_o=ExchangeLabs_ou=First_cn=Recipients_cn=ducnv@vnh.com.vn',
      ],
      subject: 'MV Hai An — Port Disbursement',
      snippet: 'Please review the attached PDA.',
      dateIso: '2026-12-07T02:00:00.000Z',
      isRead: true,
      isStarred: false,
      category: 'focused',
    }
    const body: EmailBody = {
      emailId: 'em_ex_1',
      plainText: 'Please review the attached PDA.',
      html: '<p>Please review the attached PDA.</p>',
    }

    const draft = buildReplyOrForwardDraft(
      legacyEmail,
      body,
      'replyAll',
      'me@vnh.com.vn',
      undefined,
      contacts,
    )

    expect(draft.to).toBe('huentn@pvtrans.com')
    const ccList = (draft.cc || '').split(',').map((s) => s.trim()).filter(Boolean)
    expect(ccList).toEqual([
      'yennts@vnh.com.vn',
      'shipping.agency@tlmarine.vn',
      'sontc@vnh.com.vn',
      'ducnv@vnh.com.vn',
    ])
    expect(draft.cc).not.toContain("'")
    expect(draft.cc).not.toContain('EX:')
    expect(draft.cc).not.toContain('IMCEAEX')
    expect(draft.cc).not.toContain('me@vnh.com.vn')
    expect(draft.unresolvedExchange).toBeUndefined()
  })

  it('Case 9: parseRecipientInput sanitizes pasted Outlook single-quoted & EX: recipients', () => {
    const contacts: ContactInfo[] = [
      { id: 'c1', name: 'Hue Nguyen', email: 'huentn@pvtrans.com', source: 'local' },
    ]
    const pasted =
      "'yennts@vnh.com.vn' <yennts@vnh.com.vn>; EX:/o=ExchangeLabs/ou=First/cn=Recipients/cn=huentn; broken-token"
    const parsed = parseRecipientInput(pasted, contacts)
    expect(parsed).toEqual(['yennts@vnh.com.vn', 'huentn@pvtrans.com', 'broken-token'])
  })

  it('Case 10: NativeSmtpClient sends clean RCPT TO over TCP SMTP and rejects unresolved EX-only recipients', async () => {
    const rcptTos: string[] = []
    let receivedData = ''

    const server = net.createServer((socket) => {
      socket.on('error', () => {})
      let inData = false
      let authStep: 'none' | 'user' | 'pass' = 'none'
      let buf = ''
      socket.write('220 stalwart.local ESMTP ready\r\n')
      socket.on('data', (chunk) => {
        buf += chunk.toString('utf8')
        if (inData) {
          const endIdx = buf.indexOf('\r\n.\r\n')
          if (endIdx >= 0) {
            receivedData = buf.slice(0, endIdx)
            inData = false
            buf = buf.slice(endIdx + 5)
            socket.write('250 2.0.0 Queued\r\n')
          }
          return
        }
        let nl = buf.indexOf('\r\n')
        while (nl >= 0) {
          const line = buf.slice(0, nl)
          buf = buf.slice(nl + 2)
          const upper = line.toUpperCase()
          if (authStep === 'user') {
            authStep = 'pass'
            socket.write('334 UGFzc3dvcmQ6\r\n')
          } else if (authStep === 'pass') {
            authStep = 'none'
            socket.write('235 2.7.0 Authentication successful\r\n')
          } else if (upper.startsWith('EHLO')) {
            socket.write('250-stalwart.local\r\n250 AUTH LOGIN PLAIN\r\n')
          } else if (upper.startsWith('AUTH LOGIN')) {
            authStep = 'user'
            socket.write('334 VXNlcm5hbWU6\r\n')
          } else if (upper.startsWith('AUTH PLAIN')) {
            socket.write('235 2.7.0 Authentication successful\r\n')
          } else if (upper.startsWith('MAIL FROM:')) {
            socket.write('250 2.1.0 OK\r\n')
          } else if (upper.startsWith('RCPT TO:')) {
            rcptTos.push(line.slice(8).trim())
            socket.write('250 2.1.5 OK\r\n')
          } else if (upper === 'DATA') {
            inData = true
            socket.write('354 End data with <CR><LF>.<CR><LF>\r\n')
            break
          } else if (upper === 'QUIT') {
            socket.write('221 Bye\r\n')
            socket.end()
          }
          nl = buf.indexOf('\r\n')
        }
      })
    })

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    const addr = server.address() as net.AddressInfo

    try {
      const smtp = new NativeSmtpClient({
        host: '127.0.0.1',
        port: addr.port,
        tls: false,
        security: 'none',
        user: 'me@vnh.com.vn',
        pass: 'secret',
        authType: 'password',
      })
      const resolver = buildSmtpResolver({
        contacts: [{ name: 'Hue Nguyen', email: 'huentn@pvtrans.com' }],
      })

      await smtp.sendMail({
        from: 'me@vnh.com.vn',
        to: [
          'EX:/o=ExchangeLabs/ou=First/cn=Recipients/cn=huentn',
          "'yennts@vnh.com.vn' <yennts@vnh.com.vn>",
        ],
        cc: ["'sontc@vnh.com.vn' <sontc@vnh.com.vn>", "'sontc@vnh.com.vn'"],
        subject: 'Re: Old Exchange Thread',
        bodyHtml: '<p>Confirmed via IMAP/SMTP.</p>',
        resolver,
      })

      expect(rcptTos).toEqual([
        '<huentn@pvtrans.com>',
        '<yennts@vnh.com.vn>',
        '<sontc@vnh.com.vn>',
      ])
      expect(receivedData).not.toContain('EX:/o=ExchangeLabs')
      expect(receivedData).not.toContain("'yennts@vnh.com.vn'")

      // Khi toàn bộ người nhận là EX: không phân giải được → từ chối rõ ràng trước khi gửi
      await expect(
        smtp.sendMail({
          from: 'me@vnh.com.vn',
          to: ['EX:/o=ExchangeLabs/ou=First/cn=Recipients/cn=unknown_person_999'],
          subject: 'Should fail cleanly',
          bodyHtml: '<p>Test</p>',
        }),
      ).rejects.toThrow(/Exchange|SMTP/i)
    } finally {
      server.close()
    }
  })

  it('Case 11: SQLiteMailStorage.sanitizeMailboxExchangeData cleans emails and Auto-Complete contacts in place', () => {
    const dir = makeTempDir('vua-mail-sanitize-')
    const db = new SQLiteMailStorage(dir)
    const acc = db.addAccount({
      email: 'me@vnh.com.vn',
      name: 'Me',
      provider: 'custom_imap',
      imapHost: 'mail.vnh.com.vn',
      smtpHost: 'mail.vnh.com.vn',
    })
    const inboxId = db.resolveFolderId(acc.id, 'inbox')

    // Seed contact chuẩn + contact legacy EX:/quoted tồn đọng từ bản cũ trong Auto-Complete
    db.upsertContact({ id: 'c_good', accountId: acc.id, name: 'Hue Nguyen', email: 'huentn@pvtrans.com', source: 'local' })
    const rawContacts = (db as unknown as { data: { contacts: ContactInfo[] } }).data.contacts
    rawContacts.push(
      {
        id: 'c_bad_ex',
        accountId: acc.id,
        name: 'Ghost User',
        email: 'EX:/o=ExchangeLabs/ou=First/cn=Recipients/cn=ghost999',
        source: 'local',
      },
      {
        id: 'c_quoted',
        accountId: acc.id,
        name: "'yennts@vnh.com.vn'",
        email: "'yennts@vnh.com.vn'",
        source: 'local',
      },
    )

    db.insertEmailDirectly({
      id: 'em_dirty_1',
      accountId: acc.id,
      folderId: inboxId,
      senderName: 'Hue Nguyen',
      senderEmail: 'EX:/o=ExchangeLabs/ou=First/cn=Recipients/cn=huentn',
      recipientEmails: ["'yennts@vnh.com.vn' <yennts@vnh.com.vn>", 'yennts@vnh.com.vn'],
      ccEmails: ["'sontc@vnh.com.vn' <sontc@vnh.com.vn>"],
      subject: 'Dirty Exchange Mail',
      snippet: 'Test',
      dateIso: '2026-12-07T03:00:00.000Z',
      isRead: false,
      isStarred: false,
      category: 'focused',
      bodyHtml: '<p>Hi</p>',
      plainText: 'Hi',
    })

    const report = db.sanitizeMailboxExchangeData(acc.id)
    expect(report.scannedEmails).toBeGreaterThanOrEqual(1)
    expect(report.cleanedEmails).toBe(1)
    expect(report.resolvedExchangeAddresses).toBeGreaterThanOrEqual(1)
    expect(report.cleanedQuotedAddresses).toBeGreaterThanOrEqual(1)
    expect(report.removedInvalidContacts).toBe(1)

    const cleaned = db.getEmailById('em_dirty_1')!
    expect(cleaned.senderEmail).toBe('huentn@pvtrans.com')
    expect(cleaned.recipientEmails).toEqual(['yennts@vnh.com.vn'])
    expect(cleaned.ccEmails).toEqual(['sontc@vnh.com.vn'])

    const contactsAfter = db.getContacts(acc.id)
    expect(contactsAfter.some((c) => c.email.includes('EX:/o='))).toBe(false)
    expect(contactsAfter.some((c) => c.email === 'yennts@vnh.com.vn')).toBe(true)
  })

  it('Case 12: resolveTargetMailboxPath maps Exchange special-use folders to target IMAP folders', () => {
    const targetFolders: RemoteImapFolder[] = [
      { remotePath: 'INBOX', name: 'INBOX', kind: 'inbox', delimiter: '/' },
      { remotePath: 'Sent', name: 'Sent', kind: 'sent', delimiter: '/' },
      { remotePath: 'Trash', name: 'Trash', kind: 'trash', delimiter: '/' },
      { remotePath: 'Junk', name: 'Junk', kind: 'junk', delimiter: '/' },
    ]
    expect(
      resolveTargetMailboxPath({ remotePath: 'Sent Items', name: 'Sent Items', kind: 'sent' }, targetFolders, '/'),
    ).toEqual({ remotePath: 'Sent', needsCreate: false })
    expect(
      resolveTargetMailboxPath({ remotePath: 'Deleted Items', name: 'Deleted Items', kind: 'trash' }, targetFolders, '/'),
    ).toEqual({ remotePath: 'Trash', needsCreate: false })
    expect(
      resolveTargetMailboxPath({ remotePath: 'Projects\\2026', name: '2026', kind: 'custom' }, targetFolders, '/'),
    ).toEqual({ remotePath: 'Projects/2026', needsCreate: true })
  })

  it('Case 13: ExchangeImapMigrator (exchange_server_to_imap) sanitizes headers, creates folders, and deduplicates on re-run', async () => {
    const sourceClient = new InMemoryImapEndpoint([
      { remotePath: 'INBOX', name: 'INBOX', kind: 'inbox', delimiter: '/' },
      { remotePath: 'Sent Items', name: 'Sent Items', kind: 'sent', delimiter: '/' },
      { remotePath: 'Customers', name: 'Customers', kind: 'custom', delimiter: '/' },
    ])
    const targetClient = new InMemoryImapEndpoint([
      { remotePath: 'INBOX', name: 'INBOX', kind: 'inbox', delimiter: '/' },
      { remotePath: 'Sent', name: 'Sent', kind: 'sent', delimiter: '/' },
    ])

    sourceClient.seedMessage(
      'INBOX',
      [
        'From: "Hue Nguyen" <EX:/o=ExchangeLabs/ou=First/cn=Recipients/cn=huentn>',
        "To: 'yennts@vnh.com.vn' <yennts@vnh.com.vn>",
        'Subject: Vessel ETA',
        'Message-ID: <m1@exchange.local>',
        '',
        'Body 1',
      ].join('\r\n'),
      ['\\Seen', '\\Flagged'],
    )
    sourceClient.seedMessage(
      'Customers',
      [
        'From: sontc@vnh.com.vn',
        "To: 'ducnv@vnh.com.vn' <ducnv@vnh.com.vn>",
        'Subject: Customer Contract',
        'Message-ID: <m2@exchange.local>',
        '',
        'Body 2',
      ].join('\r\n'),
      ['\\Seen'],
    )

    const migrator = new ExchangeImapMigrator(
      {
        getContacts: async () => [{ id: 'c1', name: 'Hue Nguyen', email: 'huentn@pvtrans.com', source: 'local' }],
        getAccountEmailsWithBodies: async () => [],
        sanitizeMailboxExchangeData: async () => ({}),
      },
      { resolveAccountImapConfig: async () => null },
      {
        createClient: (opts) => (opts.host === 'exchange.old' ? sourceClient : targetClient),
      },
    )

    const cfg = {
      mode: 'exchange_server_to_imap' as const,
      sourceServer: { host: 'exchange.old', port: 993, tls: true, user: 'u', pass: 'p' },
      targetServer: { host: 'stalwart.new', port: 993, tls: true, user: 'u', pass: 'p' },
      skipDuplicates: true,
      sanitizeExchangeHeaders: true,
    }

    const run1 = await migrator.migrate(cfg)
    expect(run1.ok).toBe(true)
    expect(run1.migratedMessages).toBe(2)
    expect(run1.foldersCreated).toBe(1) // Customers
    expect(run1.resolvedExchangeCount).toBe(1)

    const inboxMsg = targetClient.messagesByMailbox.get('INBOX')![0]
    expect(inboxMsg.rawEml).toContain('huentn@pvtrans.com')
    expect(inboxMsg.rawEml).not.toContain('EX:/o=ExchangeLabs')
    expect(inboxMsg.flags).toContain('\\Flagged')

    // Chạy lại lần 2 → 0 duplicate nhờ Message-ID dedupe
    const run2 = await migrator.migrate(cfg)
    expect(run2.ok).toBe(true)
    expect(run2.migratedMessages).toBe(0)
    expect(run2.skippedDuplicates).toBe(2)
  })

  it('Case 14: ExchangeImapMigrator (local_mailbox_to_imap) uploads cleaned SQLite mailbox to target IMAP', async () => {
    const dir = makeTempDir('vua-mail-local-mig-')
    const db = new SQLiteMailStorage(dir)
    const acc = db.addAccount({ email: 'me@vnh.com.vn', name: 'Me', provider: 'custom_imap' })
    const inboxId = db.resolveFolderId(acc.id, 'inbox')
    db.upsertContact({ id: 'c1', accountId: acc.id, name: 'Hue Nguyen', email: 'huentn@pvtrans.com', source: 'local' })
    db.insertEmailDirectly({
      id: 'local_ex_1',
      accountId: acc.id,
      folderId: inboxId,
      senderName: 'Hue Nguyen',
      senderEmail: 'EX:/o=ExchangeLabs/ou=First/cn=Recipients/cn=huentn',
      recipientEmails: ["'me@vnh.com.vn' <me@vnh.com.vn>"],
      subject: 'Local Exchange Mail',
      snippet: 'Local body',
      dateIso: '2026-12-07T04:00:00.000Z',
      isRead: true,
      isStarred: true,
      category: 'focused',
      bodyHtml: '<p>Local body</p>',
      plainText: 'Local body',
    })

    const targetClient = new InMemoryImapEndpoint([
      { remotePath: 'INBOX', name: 'INBOX', kind: 'inbox', delimiter: '/' },
    ])

    const migrator = new ExchangeImapMigrator(
      {
        getContacts: async (a) => db.getContacts(a),
        getAccountEmailsWithBodies: async (a) => db.getAccountEmailsWithBodies(a),
        sanitizeMailboxExchangeData: async (a) => db.sanitizeMailboxExchangeData(a),
      },
      { resolveAccountImapConfig: async () => null },
      { createClient: () => targetClient },
    )

    const res = await migrator.migrate({
      mode: 'local_mailbox_to_imap',
      sourceAccountId: acc.id,
      targetServer: { host: 'stalwart.new', port: 993, tls: true, user: 'me@vnh.com.vn', pass: 'p' },
      sanitizeExchangeHeaders: true,
    })

    expect(res.ok).toBe(true)
    expect(res.migratedMessages).toBeGreaterThanOrEqual(1)
    const uploaded = (targetClient.messagesByMailbox.get('INBOX') || []).find((m) =>
      m.rawEml.includes('Local Exchange Mail'),
    )
    expect(uploaded).toBeDefined()
    expect(uploaded!.rawEml).toContain('huentn@pvtrans.com')
    expect(uploaded!.rawEml).not.toContain('EX:/o=ExchangeLabs')
    expect(uploaded!.flags).toContain('\\Seen')
    expect(uploaded!.flags).toContain('\\Flagged')
  })

  it('Case 15: ExchangeImapMigrator (files_to_imap) imports both .eml and multi-message .mbox with header sanitization', async () => {
    const dir = makeTempDir('vua-mail-files-mig-')
    const emlPath = path.join(dir, 'one.eml')
    const mboxPath = path.join(dir, 'archive.mbox')

    fs.writeFileSync(
      emlPath,
      [
        "From: 'sontc@vnh.com.vn' <sontc@vnh.com.vn>",
        "To: 'yennts@vnh.com.vn' <yennts@vnh.com.vn>",
        'Subject: Single EML',
        'Message-ID: <file-eml-1@vnh.com.vn>',
        '',
        'EML body',
      ].join('\r\n'),
    )
    fs.writeFileSync(
      mboxPath,
      [
        'From a@vnh.com.vn Mon Dec 7 08:00:00 2026',
        'From: "Hue Nguyen" <EX:/o=ExchangeLabs/ou=First/cn=Recipients/cn=huentn>',
        'To: ducnv@vnh.com.vn',
        'Subject: Mbox 1',
        'Message-ID: <mbox-1@vnh.com.vn>',
        '',
        'First mbox body',
        '',
        'From b@vnh.com.vn Mon Dec 7 08:10:00 2026',
        'From: ducnv@vnh.com.vn',
        'To: huentn@pvtrans.com',
        'Subject: Mbox 2',
        'Message-ID: <mbox-2@vnh.com.vn>',
        '',
        'Second mbox body',
      ].join('\n'),
    )

    const targetClient = new InMemoryImapEndpoint([
      { remotePath: 'INBOX', name: 'INBOX', kind: 'inbox', delimiter: '/' },
    ])

    const migrator = new ExchangeImapMigrator(
      {
        getContacts: async () => [{ id: 'c1', name: 'Hue Nguyen', email: 'huentn@pvtrans.com', source: 'local' }],
        getAccountEmailsWithBodies: async () => [],
        sanitizeMailboxExchangeData: async () => ({}),
      },
      { resolveAccountImapConfig: async () => null },
      { createClient: () => targetClient },
    )

    const res = await migrator.migrate({
      mode: 'files_to_imap',
      sourceFilePaths: [emlPath, mboxPath],
      targetServer: { host: 'stalwart.new', port: 993, tls: true, user: 'me@vnh.com.vn', pass: 'p' },
      targetFolderForFiles: 'ImportedExchange',
      sanitizeExchangeHeaders: true,
    })

    expect(res.ok).toBe(true)
    expect(res.migratedMessages).toBe(3)
    expect(res.foldersCreated).toBe(1)
    const stored = targetClient.messagesByMailbox.get('ImportedExchange')!
    expect(stored).toHaveLength(3)
    expect(stored.some((m) => m.rawEml.includes('huentn@pvtrans.com') && !m.rawEml.includes('EX:/o='))).toBe(true)
  })

  it('Case 16: ExchangeImapMigrator.cancel stops an in-flight migration cleanly', async () => {
    const sourceClient = new InMemoryImapEndpoint([
      { remotePath: 'INBOX', name: 'INBOX', kind: 'inbox', delimiter: '/' },
    ])
    for (let i = 1; i <= 5; i++) {
      sourceClient.seedMessage(
        'INBOX',
        `From: a@vnh.com.vn\r\nTo: b@vnh.com.vn\r\nSubject: Msg ${i}\r\nMessage-ID: <c-${i}@vnh.com.vn>\r\n\r\nHi ${i}`,
      )
    }
    const targetClient = new InMemoryImapEndpoint([
      { remotePath: 'INBOX', name: 'INBOX', kind: 'inbox', delimiter: '/' },
    ])

    const migrator = new ExchangeImapMigrator(
      {
        getContacts: async () => [],
        getAccountEmailsWithBodies: async () => [],
        sanitizeMailboxExchangeData: async () => ({}),
      },
      { resolveAccountImapConfig: async () => null },
      {
        createClient: (opts) => (opts.host === 'exchange.old' ? sourceClient : targetClient),
      },
    )

    let cancelledTriggered = false
    const res = await migrator.migrate(
      {
        mode: 'exchange_server_to_imap',
        sourceServer: { host: 'exchange.old', port: 993, tls: true, user: 'u', pass: 'p' },
        targetServer: { host: 'stalwart.new', port: 993, tls: true, user: 'u', pass: 'p' },
      },
      (progress) => {
        if (!cancelledTriggered && progress.migratedMessages >= 1) {
          cancelledTriggered = true
          migrator.cancel(progress.jobId)
        }
      },
    )

    expect(res.cancelled).toBe(true)
    expect(res.migratedMessages).toBeLessThan(5)
  })
})
