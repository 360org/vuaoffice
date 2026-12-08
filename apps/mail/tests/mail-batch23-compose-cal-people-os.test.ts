import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { deflateRawSync } from 'node:zlib'
import { PstContainerReader } from '@genoffice/mail-engine'
import {
  buildMbox,
  parseMbox,
  buildEmlTemplate,
  parseEmlTemplate,
  parseOlmArchive,
} from '@genoffice/mail-engine/mbox'
import {
  buildIcsMeetingPayload,
  parseIcsRsvpReply,
  parseRrule,
  expandCalendarEvents,
  getDueCalendarReminders,
  parseVcard,
  serializeVcards,
  parseContactsCsv,
  serializeContactsCsv,
  findDuplicateContactClusters,
  parseMailtoUrl,
} from '../src/shared/mail-batch23-utils'
import { SQLiteMailStorage } from '../src/main/db/sqlite-storage'
import type { CalendarEvent, ContactInfo } from '../src/shared/types'

/** Tạo tệp ZIP tối giản (DEFLATE) phục vụ test đọc .olm không cần thư viện ngoài */
function makeMinimalZip(entries: Array<{ name: string; content: string }>): Buffer {
  const localChunks: Buffer[] = []
  const centralChunks: Buffer[] = []
  let offset = 0

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf-8')
    const dataBuf = Buffer.from(entry.content, 'utf-8')
    const compressed = deflateRawSync(dataBuf)

    const localHeader = Buffer.alloc(30)
    localHeader.writeUInt32LE(0x04034b50, 0)
    localHeader.writeUInt16LE(20, 4)
    localHeader.writeUInt16LE(8, 8) // deflate
    localHeader.writeUInt32LE(compressed.length, 18)
    localHeader.writeUInt32LE(dataBuf.length, 22)
    localHeader.writeUInt16LE(nameBuf.length, 26)
    localHeader.writeUInt16LE(0, 28)

    localChunks.push(localHeader, nameBuf, compressed)

    const cdHeader = Buffer.alloc(46)
    cdHeader.writeUInt32LE(0x02014b50, 0)
    cdHeader.writeUInt16LE(20, 4)
    cdHeader.writeUInt16LE(20, 6)
    cdHeader.writeUInt16LE(8, 10)
    cdHeader.writeUInt32LE(compressed.length, 20)
    cdHeader.writeUInt32LE(dataBuf.length, 24)
    cdHeader.writeUInt16LE(nameBuf.length, 28)
    cdHeader.writeUInt32LE(offset, 42)
    centralChunks.push(cdHeader, nameBuf)

    offset += localHeader.length + nameBuf.length + compressed.length
  }

  const cdBuf = Buffer.concat(centralChunks)
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50, 0)
  eocd.writeUInt16LE(entries.length, 8)
  eocd.writeUInt16LE(entries.length, 10)
  eocd.writeUInt32LE(cdBuf.length, 12)
  eocd.writeUInt32LE(offset, 16)

  return Buffer.concat([...localChunks, cdBuf, eocd])
}

describe('Batch 2.3 — C2, E1, E2, F1, F2, H1, H2', () => {
  let tmpDir: string
  let storage: SQLiteMailStorage

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vuamail-b23-'))
    storage = new SQLiteMailStorage(path.join(tmpDir, 'mail.json'))
  })

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  })

  // --- E1: iTIP Meeting Invite / Update / Cancel & RSVP Tracking ---
  it('E1.1: tạo payload iTIP METHOD:REQUEST và METHOD:CANCEL có SEQUENCE + REQ/OPT-PARTICIPANT', () => {
    const ev: CalendarEvent = {
      id: 'ev_1',
      uid: 'uid-e1@360.org.vn',
      title: 'Họp chốt kế hoạch Q4',
      startIso: '2026-12-10T02:00:00.000Z',
      endIso: '2026-12-10T03:00:00.000Z',
      organizer: 'boss@360.org.vn',
      attendees: ['dev@360.org.vn'],
      optionalAttendees: ['qa@360.org.vn'],
      sequence: 2,
      recurrenceRule: 'FREQ=WEEKLY;COUNT=4',
    }
    const reqIcs = buildIcsMeetingPayload(ev, 'REQUEST')
    expect(reqIcs).toContain('METHOD:REQUEST')
    expect(reqIcs).toContain('SEQUENCE:2')
    expect(reqIcs).toContain('ROLE=REQ-PARTICIPANT')
    expect(reqIcs).toContain('ROLE=OPT-PARTICIPANT')
    expect(reqIcs).toContain('RRULE:FREQ=WEEKLY;COUNT=4')

    const cancelIcs = buildIcsMeetingPayload(ev, 'CANCEL', 'Hoãn sang tuần sau')
    expect(cancelIcs).toContain('METHOD:CANCEL')
    expect(cancelIcs).toContain('STATUS:CANCELLED')
    expect(cancelIcs).toContain('COMMENT:Hoãn sang tuần sau')
  })

  it('E1.2: parseIcsRsvpReply giải mã METHOD:REPLY và cập nhật attendeeStatuses trong SQLiteMailStorage', () => {
    const saved = storage.upsertCalendarEvent({
      uid: 'uid-rsvp-99@360.org.vn',
      title: 'Review Release',
      startIso: '2026-12-12T03:00:00.000Z',
      endIso: '2026-12-12T04:00:00.000Z',
      attendees: ['an@360.org.vn', 'binh@360.org.vn'],
    })

    const replyAccepted = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'METHOD:REPLY',
      'BEGIN:VEVENT',
      'UID:uid-rsvp-99@360.org.vn',
      'ATTENDEE;PARTSTAT=ACCEPTED:mailto:an@360.org.vn',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n')

    const replyDeclined = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'METHOD:REPLY',
      'BEGIN:VEVENT',
      'UID:uid-rsvp-99@360.org.vn',
      'ATTENDEE;PARTSTAT=DECLINED:mailto:binh@360.org.vn',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n')

    const parsedA = parseIcsRsvpReply(replyAccepted)
    const parsedB = parseIcsRsvpReply(replyDeclined)
    expect(parsedA).toEqual({
      uid: 'uid-rsvp-99@360.org.vn',
      attendeeEmail: 'an@360.org.vn',
      status: 'accepted',
    })
    expect(parsedB).toEqual({
      uid: 'uid-rsvp-99@360.org.vn',
      attendeeEmail: 'binh@360.org.vn',
      status: 'declined',
    })

    storage.updateCalendarEventAttendeeStatus(parsedA!.uid, parsedA!.attendeeEmail, parsedA!.status)
    storage.updateCalendarEventAttendeeStatus(parsedB!.uid, parsedB!.attendeeEmail, parsedB!.status)
    const reloaded = storage.getCalendarEventById(saved.id)
    expect(reloaded?.attendeeStatuses?.['an@360.org.vn']).toBe('accepted')
    expect(reloaded?.attendeeStatuses?.['binh@360.org.vn']).toBe('declined')
  })

  // --- E2: RRULE Recurrence Expansion & Reminders (Snooze / Dismiss) ---
  it('E2.1: expandCalendarEvents bung đúng chuỗi FREQ=WEEKLY;INTERVAL=1;COUNT=4 và loại trừ exceptionDates', () => {
    const rule = parseRrule('FREQ=WEEKLY;INTERVAL=1;COUNT=4')
    expect(rule).toEqual({ freq: 'WEEKLY', interval: 1, count: 4 })

    const base: CalendarEvent = {
      id: 'ev_rec',
      title: 'Daily Standup Tuần',
      startIso: '2026-12-01T02:00:00.000Z',
      endIso: '2026-12-01T02:30:00.000Z',
      recurrenceRule: 'FREQ=WEEKLY;COUNT=4',
      exceptionDates: ['2026-12-08T02:00:00.000Z'],
    }
    const expanded = expandCalendarEvents(
      [base],
      new Date('2026-12-01T00:00:00.000Z'),
      new Date('2026-12-31T23:59:59.000Z'),
    )
    // 4 phiên - 1 ngày ngoại lệ = 3 phiên
    expect(expanded.length).toBe(3)
    expect(expanded.map((e) => e.startIso.slice(0, 10))).toEqual([
      '2026-12-01',
      '2026-12-15',
      '2026-12-22',
    ])
  })

  it('E2.2: getDueCalendarReminders phát hiện lịch sắp tới, tôn trọng Snooze và Dismiss', () => {
    const now = new Date('2026-12-10T08:50:00.000Z').getTime()
    const ev = storage.upsertCalendarEvent({
      title: 'Họp khách hàng',
      startIso: '2026-12-10T09:00:00.000Z',
      endIso: '2026-12-10T10:00:00.000Z',
      reminderMinutes: 15,
    })

    // 08:50 nằm trong cửa sổ 15 phút trước 09:00 -> due
    expect(getDueCalendarReminders(storage.getCalendarEvents(), now).map((e) => e.id)).toContain(ev.id)

    // Snooze 30 phút (lùi tới 09:20) -> chưa due tại 08:50
    const snoozed = storage.snoozeOrDismissReminder(ev.id, 'snooze', 30)
    expect(snoozed?.snoozeUntilIso).toBeTruthy()
    const evSnoozedFar: CalendarEvent = {
      ...ev,
      snoozeUntilIso: new Date(now + 10 * 60_000).toISOString(),
    }
    expect(getDueCalendarReminders([evSnoozedFar], now)).toHaveLength(0)

    // Dismiss -> không nhắc lại
    storage.snoozeOrDismissReminder(ev.id, 'dismiss')
    expect(getDueCalendarReminders(storage.getCalendarEvents(), now)).toHaveLength(0)
  })

  // --- F1: Contact Groups CRUD ---
  it('F1: tạo, cập nhật, liệt kê và xoá Contact Group bền vững trong storage', () => {
    const created = storage.upsertContactGroup({
      name: 'Ban Giám Đốc',
      description: 'Nhóm lãnh đạo 360',
      members: [
        { email: 'ceo@360.org.vn', name: 'CEO' },
        { email: 'cto@360.org.vn', name: 'CTO' },
        { email: 'CEO@360.org.vn' },
      ],
    })
    expect(created.members.map((m) => m.email)).toEqual(['ceo@360.org.vn', 'cto@360.org.vn'])
    expect(storage.getContactGroups()).toHaveLength(1)

    const updated = storage.upsertContactGroup({
      id: created.id,
      name: 'Ban Giám Đốc 360',
      members: [{ email: 'ceo@360.org.vn' }, { email: 'cfo@360.org.vn' }],
    })
    expect(updated.name).toBe('Ban Giám Đốc 360')
    expect(storage.getContactGroups()[0].members.map((m) => m.email)).toContain('cfo@360.org.vn')

    expect(storage.deleteContactGroup(created.id)).toBe(true)
    expect(storage.getContactGroups()).toHaveLength(0)
  })

  // --- F2: vCard/CSV Import-Export, Duplicate Merge & Contact History ---
  it('F2.1: round-trip vCard (.vcf) và CSV chuẩn RFC 4180 có dấu phẩy/ngoặc kép', () => {
    const sample: ContactInfo[] = [
      {
        id: 'c1',
        name: 'Nguyễn Văn An',
        email: 'an@360.org.vn',
        phone: '+84 901 234 567',
        company: '360 CORP, JSC',
        jobTitle: 'Kỹ sư trưởng',
        notes: 'Khách VIP',
      },
    ]
    const vcf = serializeVcards(sample)
    expect(vcf).toContain('BEGIN:VCARD')
    const parsedVcf = parseVcard(vcf)
    expect(parsedVcf).toHaveLength(1)
    expect(parsedVcf[0].email).toBe('an@360.org.vn')
    expect(parsedVcf[0].company).toBe('360 CORP, JSC')

    const csv = serializeContactsCsv(sample)
    const parsedCsv = parseContactsCsv(csv)
    expect(parsedCsv).toHaveLength(1)
    expect(parsedCsv[0].name).toBe('Nguyễn Văn An')
    expect(parsedCsv[0].company).toBe('360 CORP, JSC')
  })

  it('F2.2: phát hiện cụm liên hệ trùng và gộp bảo toàn thông tin không làm mất dữ liệu', () => {
    const initialCount = storage.getContacts().length
    const primary = storage.upsertContact({
      name: 'Trần Minh',
      email: 'minh@360.org.vn',
      company: '360 CORP',
    })
    const dup = storage.upsertContact({
      name: 'Trần Minh',
      email: 'minh.alt@360.org.vn',
      phone: '0988777666',
      jobTitle: 'Product Manager',
      notes: 'Số cá nhân',
      isFavorite: true,
    })

    const clusters = findDuplicateContactClusters(storage.getContacts())
    const minhCluster = clusters.find((c) => c.contacts.some((x) => x.id === primary.id))
    expect(minhCluster).toBeDefined()
    expect(minhCluster?.reason).toBe('same_name')

    const merged = storage.mergeDuplicateContacts(primary.id, [dup.id])
    expect(merged).not.toBeNull()
    expect(merged?.phone).toBe('0988777666')
    expect(merged?.jobTitle).toBe('Product Manager')
    expect(merged?.isFavorite).toBe(true)
    expect(storage.getContacts()).toHaveLength(initialCount + 1)
    expect(storage.getContacts().some((c) => c.id === dup.id)).toBe(false)
  })

  it('F2.3: getContactHistory tổng hợp email trao đổi và cuộc họp liên quan', () => {
    storage.insertEmailDirectly({
      id: 'em_h1',
      accountId: 'acc1',
      folderId: 'inbox',
      subject: 'Báo giá hệ thống VuaOffice',
      senderName: 'Khách Hàng A',
      senderEmail: 'client@partner.vn',
      recipientEmails: ['sales@360.org.vn'],
      snippet: 'Gửi anh báo giá...',
      dateIso: '2026-12-07T09:00:00.000Z',
      isRead: true,
      isStarred: false,
      category: 'focused',
      bodyHtml: '<p>Gửi anh báo giá...</p>',
      plainText: 'Gửi anh báo giá...',
    })
    storage.upsertCalendarEvent({
      title: 'Demo VuaOffice cho Partner',
      startIso: '2026-12-09T03:00:00.000Z',
      endIso: '2026-12-09T04:00:00.000Z',
      attendees: ['client@partner.vn'],
    })

    const hist = storage.getContactHistory('client@partner.vn')
    expect(hist.emails).toHaveLength(1)
    expect(hist.emails[0].subject).toContain('Báo giá')
    expect(hist.meetings).toHaveLength(1)
    expect(hist.meetings[0].title).toContain('Demo VuaOffice')
  })

  // --- H1: MBOX, OLM, PST, EMLTPL Readers/Writers ---
  it('H1.1: buildMbox + parseMbox tách đa thư chuẩn RFC 4155 và unescape dòng >From ', () => {
    const mboxText = buildMbox([
      {
        from: 'a@360.org.vn',
        to: ['b@360.org.vn'],
        subject: 'Thu 1',
        bodyText: 'From here we start.',
      },
      {
        from: 'c@360.org.vn',
        to: ['b@360.org.vn'],
        subject: 'Thu 2',
        bodyText: 'Xin chào!',
      },
    ])
    const parsed = parseMbox(mboxText)
    expect(parsed.messages).toHaveLength(2)
    expect(parsed.messages[0].subject).toBe('Thu 1')
    expect(parsed.messages[0].bodyText).toContain('From here we start.')
    expect(parsed.messages[1].subject).toBe('Thu 2')

    // Kiểm tra thêm unescape mboxo/mboxrd đối với dòng >From trong văn bản thô
    const rawMbox =
      'From a@360.org.vn Tue, 08 Dec 2026 05:00:00 GMT\nFrom: a@360.org.vn\nTo: b@360.org.vn\nSubject: Raw\n\n>From line unescaped\n'
    const parsedRaw = parseMbox(rawMbox)
    expect(parsedRaw.messages).toHaveLength(1)
    expect(parsedRaw.messages[0].bodyText).toContain('From line unescaped')
  })

  it('H1.2: parseOlmArchive giải nén tệp ZIP .olm chứa XML Outlook for Mac và EML', () => {
    const olmXml = `<?xml version="1.0" encoding="UTF-8"?>
<emails>
  <email>
    <OPFMessageCopySubject>Biên bản họp OLM</OPFMessageCopySubject>
    <OPFMessageCopySenderAddress><emailAddress OPFContactEmailAddressAddress="mac@360.org.vn" OPFContactEmailAddressName="Mac User"/></OPFMessageCopySenderAddress>
    <OPFMessageCopyToAddresses><emailAddress OPFContactEmailAddressAddress="team@360.org.vn"/></OPFMessageCopyToAddresses>
    <OPFMessageCopyBody>Nội dung từ Outlook for Mac</OPFMessageCopyBody>
  </email>
</emails>`
    const zipBuf = makeMinimalZip([
      { name: 'Accounts/acc1/Inbox/message_0001.xml', content: olmXml },
    ])
    const res = parseOlmArchive(zipBuf)
    expect(res.messages).toHaveLength(1)
    expect(res.messages[0].subject).toBe('Biên bản họp OLM')
    expect(res.messages[0].from.address).toBe('mac@360.org.vn')
  })

  it('H1.3: PstContainerReader nhận diện header !BDN (ANSI/Unicode) và trích xuất thư RFC822', () => {
    const header = Buffer.alloc(64)
    header.write('!BDN', 0, 'ascii')
    header.writeUInt16LE(23, 10) // Unicode PST
    const embedded = Buffer.from(
      '\r\nFrom: boss@360.org.vn\r\nTo: staff@360.org.vn\r\nSubject: PST Test Mail\r\n\r\nXin chào từ PST!\0\0',
      'utf-8',
    )
    const pstBuf = Buffer.concat([header, embedded])
    const reader = new PstContainerReader(pstBuf)
    expect(reader.isPstFile()).toBe(true)
    expect(reader.getHeaderInfo().format).toBe('Unicode')
    const msgs = reader.extractMessages()
    expect(msgs.length).toBeGreaterThanOrEqual(1)
    expect(msgs[0].subject).toBe('PST Test Mail')
  })

  it('H1.4: buildEmlTemplate + parseEmlTemplate lưu & mở lại mẫu thư .emltpl', () => {
    const tpl = buildEmlTemplate({
      name: 'Chào mừng nhân sự mới',
      subject: 'Chào mừng gia nhập 360 CORP',
      to: ['hr@360.org.vn'],
      bodyHtml: '<p>Chào mừng bạn!</p>',
    })
    const parsed = parseEmlTemplate(tpl)
    expect(parsed.name).toBe('Chào mừng nhân sự mới')
    expect(parsed.subject).toBe('Chào mừng gia nhập 360 CORP')
    expect(parsed.bodyHtml).toContain('Chào mừng bạn!')
  })

  // --- H2: mailto: URL parser & Total Unread Badge Count ---
  it('H2.1: parseMailtoUrl giải mã đầy đủ to, cc, bcc, subject, body có dấu tiếng Việt', () => {
    const parsed = parseMailtoUrl(
      'mailto:a@360.org.vn,b@360.org.vn?cc=c@360.org.vn&bcc=d@360.org.vn&subject=B%C3%A1o%20c%C3%A1o&body=Xin%20ch%C3%A0o%20S%E1%BA%BFp',
    )
    expect(parsed).toEqual({
      to: ['a@360.org.vn', 'b@360.org.vn'],
      cc: ['c@360.org.vn'],
      bcc: ['d@360.org.vn'],
      subject: 'Báo cáo',
      body: 'Xin chào Sếp',
    })
    expect(parseMailtoUrl('https://example.com')).toBeNull()
  })

  it('H2.2: getTotalUnreadCount đếm đúng số thư chưa đọc trong Inbox (loại trừ trash/spam/drafts)', () => {
    const acc = storage.addAccount({
      name: 'Tester',
      email: 'me@x.com',
      provider: 'imap',
    })
    const unreadBefore = storage.getTotalUnreadCount()
    const folders = storage.getFolders(acc.id)
    const inboxId = folders.find((f) => f.kind === 'inbox')!.id
    const trashId = folders.find((f) => f.kind === 'trash')!.id

    storage.insertEmailDirectly({
      id: 'u1',
      accountId: acc.id,
      folderId: inboxId,
      subject: 'Unread 1',
      senderName: 'A',
      senderEmail: 'a@x.com',
      recipientEmails: ['me@x.com'],
      snippet: '',
      dateIso: '2026-12-08T01:00:00Z',
      isRead: false,
      isStarred: false,
      category: 'focused',
      bodyHtml: '<p>Hi</p>',
      plainText: 'Hi',
    })
    storage.insertEmailDirectly({
      id: 'u2',
      accountId: acc.id,
      folderId: trashId,
      subject: 'Unread in Trash',
      senderName: 'B',
      senderEmail: 'b@x.com',
      recipientEmails: ['me@x.com'],
      snippet: '',
      dateIso: '2026-12-08T02:00:00Z',
      isRead: false,
      isStarred: false,
      category: 'focused',
      bodyHtml: '<p>Trash</p>',
      plainText: 'Trash',
    })
    expect(storage.getTotalUnreadCount()).toBe(unreadBefore + 1)
  })
})
