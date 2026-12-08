import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { inflateRawSync } from 'node:zlib'
import { parseEml } from '@genoffice/mail-engine'
import { createZipBuffer, crc32 } from '../src/main/utils/zip-archive'
import {
  buildIcsReply,
  findCalendarConflicts,
  parseDispositionNotificationTo,
} from '../src/main/utils/mail-intelligence'
import { SQLiteMailStorage } from '../src/main/db/sqlite-storage'
import {
  extractIcsInvitesFromEmail,
  findLocalCalendarConflicts,
  groupItemsByDateBucket,
  resolveDateBucketKey,
  sortEmailsByCriteria,
} from '../src/renderer/src/utils/mail-search-thread'
import type { CalendarEvent, EmailMessage } from '../src/shared/types'

function makeEmail(partial: Partial<EmailMessage> & { id: string }): EmailMessage {
  return {
    accountId: 'acc_1',
    folderId: 'f_inbox',
    subject: 'Thử nghiệm',
    senderName: 'Nguyễn Văn A',
    senderEmail: 'a@example.com',
    recipientEmails: ['me@example.com'],
    dateIso: '2026-12-08T09:00:00.000Z',
    snippet: 'Nội dung mẫu',
    isRead: false,
    isStarred: false,
    isImportant: false,
    hasAttachments: false,
    category: 'focused',
    ...partial,
  }
}

describe('Batch 2.2 — D1/D2/D3 + B1/B2/B3/B4 (VuaOffice Mail)', () => {
  let tempDir: string
  let storage: SQLiteMailStorage

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'vua-mail-b22-'))
    storage = new SQLiteMailStorage(join(tempDir, 'mail.db'))
  })

  afterEach(() => {
    storage.close()
    rmSync(tempDir, { recursive: true, force: true })
  })

  // ── D2: Multi-criteria Arrange By Sorting & 6-tier Date Buckets ──
  it('D2-1: sắp xếp đa tiêu chí theo Ngày (giữ ghim), Người gửi, Tiêu đề, Dung lượng, Cờ, Danh mục màu, Đính kèm', () => {
    const pinned = makeEmail({
      id: 'm_pin',
      isPinned: true,
      senderName: 'Zed',
      subject: 'ZZZ',
      dateIso: '2026-11-01T00:00:00.000Z',
      sizeBytes: 100,
    })
    const small = makeEmail({
      id: 'm_small',
      senderName: 'An',
      subject: 'Alpha',
      dateIso: '2026-12-08T08:00:00.000Z',
      sizeBytes: 500,
      flagStatus: 'flagged',
      categories: ['blue'],
      hasAttachments: true,
    })
    const big = makeEmail({
      id: 'm_big',
      senderName: 'Bình',
      subject: 'Beta',
      dateIso: '2026-12-07T08:00:00.000Z',
      sizeBytes: 50_000,
      flagStatus: 'none',
      categories: ['red'],
      hasAttachments: false,
    })

    const byDateDesc = sortEmailsByCriteria([big, small, pinned], 'date', 'desc')
    expect(byDateDesc.map((e) => e.id)).toEqual(['m_pin', 'm_small', 'm_big'])

    const bySenderAsc = sortEmailsByCriteria([big, small, pinned], 'sender', 'asc')
    expect(bySenderAsc.map((e) => e.id)).toEqual(['m_small', 'm_big', 'm_pin'])

    const bySizeDesc = sortEmailsByCriteria([small, big, pinned], 'size', 'desc')
    expect(bySizeDesc.map((e) => e.id)).toEqual(['m_big', 'm_small', 'm_pin'])

    const byFlagDesc = sortEmailsByCriteria([big, small], 'flag', 'desc')
    expect(byFlagDesc.map((e) => e.id)).toEqual(['m_small', 'm_big'])

    const byAttachDesc = sortEmailsByCriteria([big, small], 'attachments', 'desc')
    expect(byAttachDesc.map((e) => e.id)).toEqual(['m_small', 'm_big'])

    const byCatAsc = sortEmailsByCriteria([big, small], 'category', 'asc')
    expect(byCatAsc.map((e) => e.id)).toEqual(['m_small', 'm_big'])
  })

  it('D2-2: phân nhóm 6 tầng Date Buckets (Hôm nay / Hôm qua / Tuần này / Tuần trước / Tháng này / Cũ hơn)', () => {
    const now = new Date(2026, 11, 17, 12, 0, 0)
    const today = new Date(2026, 11, 17, 9, 0, 0).toISOString()
    const yesterday = new Date(2026, 11, 16, 15, 0, 0).toISOString()
    const thisWeek = new Date(2026, 11, 14, 10, 0, 0).toISOString()
    const lastWeek = new Date(2026, 11, 10, 10, 0, 0).toISOString()
    const thisMonth = new Date(2026, 11, 2, 10, 0, 0).toISOString()
    const older = new Date(2026, 9, 15, 10, 0, 0).toISOString()

    expect(resolveDateBucketKey(today, now)).toBe('today')
    expect(resolveDateBucketKey(yesterday, now)).toBe('yesterday')
    expect(resolveDateBucketKey(thisWeek, now)).toBe('this_week')
    expect(resolveDateBucketKey(lastWeek, now)).toBe('last_week')
    expect(resolveDateBucketKey(thisMonth, now)).toBe('this_month')
    expect(resolveDateBucketKey(older, now)).toBe('older')

    const grouped = groupItemsByDateBucket(
      [
        { id: '1', dateIso: today },
        { id: '2', dateIso: yesterday },
        { id: '3', dateIso: thisWeek },
        { id: '4', dateIso: lastWeek },
        { id: '5', dateIso: thisMonth },
        { id: '6', dateIso: older },
      ],
      (x) => x.dateIso,
      now,
    )
    expect(grouped.map((g) => g.label)).toEqual([
      'Hôm nay',
      'Hôm qua',
      'Tuần này',
      'Tuần trước',
      'Tháng này',
      'Cũ hơn',
    ])
  })

  // ── B2: Pure Node ZIP Archive (Save All .zip) & Attachment Removal ──
  it('B2-1: createZipBuffer nén chuẩn ZIP PK0304/PK0506 (DEFLATE & STORE), chống path-traversal và tự đánh số tên trùng', () => {
    const payload1 = Buffer.from('Báo cáo tài chính Q4 2026 — VuaOffice '.repeat(40), 'utf-8')
    const payload2 = Buffer.from('Dữ liệu thứ 2 trùng tên', 'utf-8')
    const zip = createZipBuffer([
      { name: '../../etc/report.txt', data: payload1 },
      { name: 'report.txt', data: payload2 },
    ])

    expect(zip.readUInt32LE(0)).toBe(0x04034b50)
    const eocdOffset = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]))
    expect(eocdOffset).toBeGreaterThan(0)
    expect(zip.readUInt16LE(eocdOffset + 8)).toBe(2)

    const method1 = zip.readUInt16LE(8)
    const compSize1 = zip.readUInt32LE(18)
    const nameLen1 = zip.readUInt16LE(26)
    const entryName1 = zip.subarray(30, 30 + nameLen1).toString('utf-8')
    expect(entryName1).toBe('report.txt')
    expect(method1).toBe(8) // DEFLATE vì payload lặp nén nhỏ hơn rõ rệt
    const compressed1 = zip.subarray(30 + nameLen1, 30 + nameLen1 + compSize1)
    const inflated1 = inflateRawSync(compressed1)
    expect(inflated1.toString('utf-8')).toBe(payload1.toString('utf-8'))
    expect(crc32(inflated1)).toBe(zip.readUInt32LE(14))

    const entry2Start = 30 + nameLen1 + compSize1
    const method2 = zip.readUInt16LE(entry2Start + 8)
    const compSize2 = zip.readUInt32LE(entry2Start + 18)
    const nameLen2 = zip.readUInt16LE(entry2Start + 26)
    const entryName2 = zip.subarray(entry2Start + 30, entry2Start + 30 + nameLen2).toString('utf-8')
    expect(entryName2).toBe('report (2).txt')
    const raw2 = zip.subarray(entry2Start + 30 + nameLen2, entry2Start + 30 + nameLen2 + compSize2)
    const decoded2 = method2 === 8 ? inflateRawSync(raw2) : raw2
    expect(decoded2.toString('utf-8')).toBe(payload2.toString('utf-8'))
  })

  it('B2-2: removeEmailAttachment xoá tệp khỏi SQLite và cập nhật hasAttachments khi hết tệp', () => {
    const acc = storage.addAccount({
      name: 'Work',
      email: 'work@vuaoffice.vn',
      provider: 'custom',
      status: 'connected',
    })
    const inbox = storage.getFolders(acc.id).find((f) => f.kind === 'inbox')!
    storage.insertEmailDirectly({
      id: 'm_att_rm',
      accountId: acc.id,
      folderId: inbox.id,
      subject: 'Có 2 tệp đính kèm',
      senderName: 'Partner',
      senderEmail: 'p@partner.vn',
      recipientEmails: ['work@vuaoffice.vn'],
      dateIso: new Date().toISOString(),
      snippet: 'Test',
      isRead: false,
      isStarred: false,
      hasAttachments: true,
      attachments: [
        { id: 'att_1', filename: 'a.pdf', mimeType: 'application/pdf', sizeBytes: 100 },
        {
          id: 'att_2',
          filename: 'b.docx',
          mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          sizeBytes: 200,
        },
      ],
      category: 'focused',
      bodyHtml: '<p>Hi</p>',
      plainText: 'Hi',
    })

    const afterOne = storage.removeEmailAttachment('m_att_rm', 'att_1')
    expect(afterOne?.attachments?.map((a) => a.id)).toEqual(['att_2'])
    expect(afterOne?.hasAttachments).toBe(true)

    const afterAll = storage.removeEmailAttachment('m_att_rm', 'att_2')
    expect(afterAll?.attachments).toEqual([])
    expect(afterAll?.hasAttachments).toBe(false)
  })

  // ── D3: Folder Favorite Pinning & Reading Pane Settings Persistence ──
  it('D3-1: setFolderFavorite ghim/bỏ ghim thư mục và lưu đọc readingPanePosition trong settings', () => {
    const acc = storage.addAccount({
      name: 'Personal',
      email: 'me@vuaoffice.vn',
      provider: 'custom',
      status: 'connected',
    })
    const custom = storage.createFolder(acc.id, 'Dự án VIP')
    expect(custom.isFavorite).toBeFalsy()

    const pinned = storage.setFolderFavorite(custom.id, true)
    expect(pinned?.isFavorite).toBe(true)

    const unpinned = storage.setFolderFavorite(custom.id, false)
    expect(unpinned?.isFavorite).toBe(false)

    const updatedSettings = storage.updateMailSettings({ readingPanePosition: 'bottom' })
    expect(updatedSettings.readingPanePosition).toBe('bottom')
    expect(storage.getMailSettings().readingPanePosition).toBe('bottom')
  })

  // ── B1: Inline text/calendar MIME parsing + ICS RSVP + Conflict Detection ──
  it('B1-1: parseEml tự động trích xuất inline text/calendar (không có filename) thành invite.ics', () => {
    const rawEml = [
      'From: Boss <boss@360.org.vn>',
      'To: Dev <dev@360.org.vn>',
      'Subject: Invitation: Hop Sprint 12',
      'MIME-Version: 1.0',
      'Content-Type: multipart/alternative; boundary="bnd_cal"',
      '',
      '--bnd_cal',
      'Content-Type: text/plain; charset=utf-8',
      '',
      'Moi hop Sprint 12',
      '--bnd_cal',
      'Content-Type: text/calendar; charset=utf-8; method=REQUEST',
      '',
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'METHOD:REQUEST',
      'BEGIN:VEVENT',
      'UID:sprint-12@360.org.vn',
      'DTSTART:20261210T020000Z',
      'DTEND:20261210T030000Z',
      'SUMMARY:Hop Sprint 12',
      'LOCATION:Phong Hop 360',
      'ORGANIZER:mailto:boss@360.org.vn',
      'END:VEVENT',
      'END:VCALENDAR',
      '--bnd_cal--',
    ].join('\r\n')

    const parsed = parseEml(rawEml)
    const icsAtt = parsed.attachments.find((a) => (a.mimeType || '').includes('text/calendar'))
    expect(icsAtt).toBeDefined()
    expect(icsAtt?.filename).toBe('invite.ics')
    expect(Buffer.from(icsAtt!.contentBase64 || '', 'base64').toString('utf-8')).toContain(
      'UID:sprint-12@360.org.vn',
    )
  })

  it('B1-2: extractIcsInvitesFromEmail + findLocalCalendarConflicts + findCalendarConflicts phát hiện xung đột lịch chính xác', () => {
    const icsText = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'BEGIN:VEVENT',
      'UID:meeting-abc@360.org.vn',
      'DTSTART:20261210T090000Z',
      'DTEND:20261210T100000Z',
      'SUMMARY:Review sản phẩm VuaOffice',
      'LOCATION:Zoom Room A',
      'ORGANIZER:mailto:lead@360.org.vn',
      'ATTENDEE:mailto:dev@360.org.vn',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n')

    const email = makeEmail({
      id: 'm_ics',
      hasAttachments: true,
      attachments: [
        {
          id: 'att_ics',
          filename: 'invite.ics',
          mimeType: 'text/calendar',
          sizeBytes: icsText.length,
          contentBase64: Buffer.from(icsText, 'utf-8').toString('base64'),
        },
      ],
    })

    const invites = extractIcsInvitesFromEmail(email)
    expect(invites).toHaveLength(1)
    expect(invites[0].uid).toBe('meeting-abc@360.org.vn')
    expect(invites[0].title).toBe('Review sản phẩm VuaOffice')
    expect(invites[0].organizer).toBe('lead@360.org.vn')

    const existingEvents: CalendarEvent[] = [
      {
        id: 'evt_overlap',
        accountId: 'acc_1',
        title: 'Họp khách hàng trùng giờ',
        startIso: '2026-12-10T09:30:00.000Z',
        endIso: '2026-12-10T10:30:00.000Z',
      },
      {
        id: 'evt_other',
        accountId: 'acc_1',
        title: 'Họp chiều không trùng',
        startIso: '2026-12-10T14:00:00.000Z',
        endIso: '2026-12-10T15:00:00.000Z',
      },
    ]

    const localConflicts = findLocalCalendarConflicts(
      invites[0].startIso,
      invites[0].endIso,
      existingEvents,
      invites[0].uid,
    )
    expect(localConflicts.map((c) => c.id)).toEqual(['evt_overlap'])

    const mainConflicts = findCalendarConflicts(
      invites[0].startIso,
      invites[0].endIso,
      existingEvents,
      invites[0].uid,
    )
    expect(mainConflicts.map((c) => c.id)).toEqual(['evt_overlap'])
  })

  it('B1-3: buildIcsReply tạo chuẩn RFC 5545 METHOD:REPLY (ACCEPTED/TENTATIVE/DECLINED) và METHOD:COUNTER cho Đề xuất giờ mới', () => {
    const acceptedIcs = buildIcsReply({
      uid: 'uid-999@360.org.vn',
      title: 'Kickoff VuaOffice',
      startIso: '2026-12-12T02:00:00.000Z',
      endIso: '2026-12-12T03:00:00.000Z',
      organizerEmail: 'pm@360.org.vn',
      attendeeEmail: 'dev@360.org.vn',
      attendeeName: 'Dev 360',
      action: 'accepted',
    })
    expect(acceptedIcs).toContain('METHOD:REPLY')
    expect(acceptedIcs).toContain('PARTSTAT=ACCEPTED')
    expect(acceptedIcs).toContain('UID:uid-999@360.org.vn')

    const counterIcs = buildIcsReply({
      uid: 'uid-999@360.org.vn',
      title: 'Kickoff VuaOffice',
      startIso: '2026-12-12T02:00:00.000Z',
      endIso: '2026-12-12T03:00:00.000Z',
      organizerEmail: 'pm@360.org.vn',
      attendeeEmail: 'dev@360.org.vn',
      action: 'proposed',
      proposedStartIso: '2026-12-12T04:00:00.000Z',
      proposedEndIso: '2026-12-12T05:00:00.000Z',
      comment: 'Đề xuất lùi 2 tiếng',
    })
    expect(counterIcs).toContain('METHOD:COUNTER')
    expect(counterIcs).toContain('PARTSTAT=TENTATIVE')
    expect(counterIcs).toContain('DTSTART:20261212T040000Z')
    expect(counterIcs).toContain('COMMENT:Đề xuất lùi 2 tiếng')
  })

  it('B1-4: setMeetingRsvpStatus lưu trạng thái RSVP trên EmailMessage trong SQLite', () => {
    const acc = storage.addAccount({
      name: 'Main',
      email: 'dev@360.org.vn',
      provider: 'custom',
      status: 'connected',
    })
    const inbox = storage.getFolders(acc.id).find((f) => f.kind === 'inbox')!
    storage.insertEmailDirectly({
      id: 'm_rsvp_1',
      accountId: acc.id,
      folderId: inbox.id,
      subject: 'Invite',
      senderName: 'PM',
      senderEmail: 'pm@360.org.vn',
      recipientEmails: ['dev@360.org.vn'],
      dateIso: new Date().toISOString(),
      snippet: 'Join',
      isRead: false,
      isStarred: false,
      hasAttachments: false,
      category: 'focused',
      bodyHtml: '<p>Join</p>',
      plainText: 'Join',
    })

    const updated = storage.setMeetingRsvpStatus('m_rsvp_1', 'accepted')
    expect(updated?.meetingRsvpStatus).toBe('accepted')
    expect(storage.getEmailById('m_rsvp_1')?.meetingRsvpStatus).toBe('accepted')
  })

  // ── B4: MDN Read Receipt + Reply/Forward Infobar Tracking ──
  it('B4-1: parseDispositionNotificationTo trích xuất email từ header Disposition-Notification-To', () => {
    expect(parseDispositionNotificationTo('Nguyen Van A <boss@360.org.vn>')).toBe('boss@360.org.vn')
    expect(parseDispositionNotificationTo('mdn@partner.com')).toBe('mdn@partner.com')
    expect(parseDispositionNotificationTo('')).toBeUndefined()
    expect(parseDispositionNotificationTo(undefined)).toBeUndefined()
  })

  it('B4-2: markReadReceiptSent lưu mốc thời gian gửi MDN và sendEmail tự động gắn repliedAtIso/forwardedAtIso lên thư gốc', () => {
    const acc = storage.addAccount({
      name: 'Main',
      email: 'me@360.org.vn',
      provider: 'custom',
      status: 'connected',
    })
    const inbox = storage.getFolders(acc.id).find((f) => f.kind === 'inbox')!
    storage.insertEmailDirectly({
      id: 'm_mdn_src',
      accountId: acc.id,
      folderId: inbox.id,
      subject: 'Hợp đồng cần duyệt',
      senderName: 'Khách hàng',
      senderEmail: 'client@corp.vn',
      recipientEmails: ['me@360.org.vn'],
      dateIso: new Date().toISOString(),
      snippet: 'Vui lòng xác nhận đã đọc',
      isRead: false,
      isStarred: false,
      hasAttachments: false,
      category: 'focused',
      readReceiptTo: 'client@corp.vn',
      bodyHtml: '<p>Hi</p>',
      plainText: 'Hi',
    })

    expect(storage.getEmailById('m_mdn_src')?.readReceiptTo).toBe('client@corp.vn')
    const afterMdn = storage.markReadReceiptSent('m_mdn_src')
    expect(afterMdn?.readReceiptSentAtIso).toBeTruthy()

    const replySent = storage.sendEmail({
      accountId: acc.id,
      to: ['client@corp.vn'],
      subject: 'Re: Hợp đồng cần duyệt',
      bodyHtml: '<p>Đã duyệt!</p>',
      sourceEmailId: 'm_mdn_src',
      sourceAction: 'reply',
    })
    const afterReply = storage.getEmailById('m_mdn_src')
    expect(afterReply?.repliedAtIso).toBeTruthy()
    expect(afterReply?.repliedEmailId).toBe(replySent.emailId)

    const fwdSent = storage.sendEmail({
      accountId: acc.id,
      to: ['legal@360.org.vn'],
      subject: 'Fwd: Hợp đồng cần duyệt',
      bodyHtml: '<p>Nhờ pháp chế xem</p>',
      sourceEmailId: 'm_mdn_src',
      sourceAction: 'forward',
    })
    const afterFwd = storage.getEmailById('m_mdn_src')
    expect(afterFwd?.forwardedAtIso).toBeTruthy()
    expect(afterFwd?.forwardedEmailId).toBe(fwdSent.emailId)
  })
})
