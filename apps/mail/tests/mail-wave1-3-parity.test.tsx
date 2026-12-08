import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { parseEml } from '@genoffice/mail-engine'
import { SQLiteMailStorage } from '../src/main/db/sqlite-storage'
import {
  buildIcsInvite,
  isSenderBlocked,
  parseIcsEvents,
  parseListUnsubscribeHeader,
} from '../src/main/utils/mail-intelligence'
import { blockExternalImagesInHtml } from '../src/renderer/src/components/detail/EmailHtmlFrame'
import { ReadingPane } from '../src/renderer/src/components/detail/ReadingPane'
import { MailList } from '../src/renderer/src/components/list/MailList'
import { ComposeModal } from '../src/renderer/src/components/compose/ComposeModal'
import { OAuthWaitingModal } from '../src/renderer/src/components/settings/OAuthWaitingModal'
import { BrainView } from '../src/renderer/src/components/brain/BrainView'
import { TodoView } from '../src/renderer/src/components/todo/TodoView'
import { CalendarView } from '../src/renderer/src/components/calendar/CalendarView'
import {
  buildHtmlTable,
  detectForgottenAttachment,
  extractMentionsFromHtml,
  replaceOrInsertSignatureHtml,
  resolveDefaultSignatureForAccount,
} from '../src/renderer/src/utils/compose-helpers'
import { groupEmailsIntoConversations } from '../src/renderer/src/utils/mail-search-thread'
import type {
  BrainProfile,
  CalendarEvent,
  EmailAccount,
  EmailBody,
  EmailMessage,
  MailSignature,
  TodoItem,
} from '../src/shared/types'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const tempDirs: string[] = []

function makeTempDb(): SQLiteMailStorage {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vuamail-wave1-3-'))
  tempDirs.push(dir)
  return new SQLiteMailStorage(dir)
}

function addTestAccount(storage: SQLiteMailStorage, email = 'chau@360.org.vn') {
  return storage.addAccount({
    email,
    name: 'Sếp Châu',
    provider: 'custom_imap',
    imapHost: 'imap.360.org.vn',
    smtpHost: 'smtp.360.org.vn',
  })
}

function makeEmail(overrides: Partial<EmailMessage> = {}): EmailMessage {
  return {
    id: overrides.id || 'em_1',
    accountId: overrides.accountId || 'acc_1',
    folderId: overrides.folderId || 'f_inbox',
    threadId: overrides.threadId,
    subject: overrides.subject || 'Báo cáo tiến độ dự án',
    senderName: overrides.senderName || 'Đối tác A',
    senderEmail: overrides.senderEmail || 'partner@example.com',
    recipientEmails: overrides.recipientEmails || ['chau@360.org.vn'],
    ccEmails: overrides.ccEmails || [],
    snippet: overrides.snippet || 'Nội dung tóm tắt email...',
    dateIso: overrides.dateIso || '2026-12-07T08:00:00.000Z',
    isRead: overrides.isRead ?? false,
    isStarred: overrides.isStarred ?? false,
    flagStatus: overrides.flagStatus ?? 'none',
    isPinned: overrides.isPinned ?? false,
    hasAttachments: overrides.hasAttachments ?? false,
    categories: overrides.categories ?? [],
    category: overrides.category ?? 'focused',
    ...overrides,
  }
}

function insertEmail(storage: SQLiteMailStorage, email: EmailMessage, html = '<p>Nội dung thư</p>') {
  storage.insertEmailDirectly({
    ...email,
    bodyHtml: html,
    bodyPlain: email.snippet,
  })
  if (email.flagStatus && email.flagStatus !== 'none') {
    storage.updateEmailMeta(email.id, { flagStatus: email.flagStatus })
  }
}

function setNativeValue(el: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const proto =
    el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set
  setter?.call(el, value)
  el.dispatchEvent(new Event('input', { bubbles: true }))
  el.dispatchEvent(new Event('change', { bubbles: true }))
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

describe('Wave 1–3 Parity — Storage, Intelligence, Threading, Privacy, Signatures & Views', () => {
  let container: HTMLDivElement
  let root: Root
  const prevVuaMail = (window as { vuaMail?: unknown }).vuaMail

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(async () => {
    await act(async () => {
      root.unmount()
    })
    container.remove()
    ;(window as { vuaMail?: unknown }).vuaMail = prevVuaMail
    vi.restoreAllMocks()
  })

  // --- Group A: Wave 1 Storage & Persistence ---

  it('1. Storage: brainProfiles phân tích thật theo tài khoản & hỗ trợ CRUD fact bền vững', () => {
    const storage = makeTempDb()
    const acc = addTestAccount(storage)
    const inbox = storage.getFolders(acc.id).find((f) => f.kind === 'inbox')!
    insertEmail(
      storage,
      makeEmail({
        id: 'em_brain_1',
        accountId: acc.id,
        folderId: inbox.id,
        senderName: 'Khách hàng VIP',
        senderEmail: 'vip@client.vn',
        subject: 'Hợp đồng ERP 2027',
      }),
    )

    const profile = storage.getBrainProfile(acc.id)
    expect(profile).not.toBeNull()
    expect(profile!.accountId).toBe(acc.id)
    expect(profile!.analyzedEmailCount).toBeGreaterThanOrEqual(2)

    const updated = storage.upsertBrainFact(acc.id, {
      category: 'project',
      text: 'Ưu tiên triển khai VuaOffice Mail trước Tết',
      source: 'manual',
    })
    const added = updated!.facts.find((f) => f.text.includes('VuaOffice Mail'))
    expect(added).toBeDefined()

    const afterDelete = storage.deleteBrainFact(acc.id, added!.id)
    expect(afterDelete!.facts.some((f) => f.id === added!.id)).toBe(false)
  })

  it('2. Storage: todos tự động đồng bộ thư gắn cờ (flagged) và hỗ trợ CRUD + đồng bộ ngược', () => {
    const storage = makeTempDb()
    const acc = addTestAccount(storage)
    const inbox = storage.getFolders(acc.id).find((f) => f.kind === 'inbox')!
    insertEmail(
      storage,
      makeEmail({
        id: 'em_flag_todo',
        accountId: acc.id,
        folderId: inbox.id,
        subject: 'Duyệt ngân sách Q1',
        flagStatus: 'flagged',
        isStarred: true,
      }),
    )

    const todos = storage.getTodos(acc.id)
    const synced = todos.find((t) => t.sourceEmailId === 'em_flag_todo')
    expect(synced).toBeDefined()
    expect(synced!.title).toBe('Duyệt ngân sách Q1')
    expect(synced!.isCompleted).toBe(false)

    // Đánh dấu hoàn thành To-Do -> email chuyển flagStatus = 'completed'
    storage.upsertTodo({ id: synced!.id, title: synced!.title, isCompleted: true })
    expect(storage.getEmailById('em_flag_todo')?.flagStatus).toBe('completed')

    // Thêm công việc thủ công & xoá
    const manual = storage.upsertTodo({ accountId: acc.id, title: 'Gửi biên bản họp' })
    expect(storage.getTodos(acc.id).some((t) => t.id === manual.id)).toBe(true)
    expect(storage.deleteTodo(manual.id)).toBe(true)
    expect(storage.getTodos(acc.id).some((t) => t.id === manual.id)).toBe(false)
  })

  it('3. Storage: calendarEvents & calendarFeeds lưu bền vững + import .ics', () => {
    const storage = makeTempDb()
    const acc = addTestAccount(storage)
    const ev = storage.upsertCalendarEvent({
      accountId: acc.id,
      title: 'Họp kiến trúc VuaOffice',
      startIso: '2026-12-08T09:00:00.000Z',
      endIso: '2026-12-08T10:00:00.000Z',
      location: 'Phòng họp 360',
    })
    expect(storage.getCalendarEvents(acc.id).some((e) => e.id === ev.id)).toBe(true)

    const feed = storage.addCalendarFeedRecord({
      accountId: acc.id,
      name: 'Lịch công ty',
      url: 'https://example.com/calendar.ics',
      color: 'work',
    })
    storage.importIcsText(
      [
        'BEGIN:VCALENDAR',
        'BEGIN:VEVENT',
        'UID:ics-feed-01',
        'SUMMARY:Review Sprint 12',
        'DTSTART:20261209T090000Z',
        'DTEND:20261209T100000Z',
        'END:VEVENT',
        'END:VCALENDAR',
      ].join('\r\n'),
      { accountId: acc.id, feedId: feed.id, calendarName: feed.name },
    )
    expect(storage.getCalendarFeeds().some((f) => f.id === feed.id)).toBe(true)
    expect(storage.getCalendarEvents(acc.id).some((e) => e.uid === 'ics-feed-01')).toBe(true)

    expect(storage.deleteCalendarEvent(ev.id)).toBe(true)
    expect(storage.removeCalendarFeed(feed.id)).toBe(true)
    expect(storage.getCalendarEvents(acc.id).some((e) => e.uid === 'ics-feed-01')).toBe(false)
  })

  it('4. Storage: Folder CRUD (tạo/đổi tên/xoá thư mục tuỳ chỉnh) & markAllRead / emptyFolder', () => {
    const storage = makeTempDb()
    const acc = addTestAccount(storage)
    const folders = storage.getFolders(acc.id)
    const inbox = folders.find((f) => f.kind === 'inbox')!
    const trash = folders.find((f) => f.kind === 'trash')!

    const custom = storage.createFolder(acc.id, 'Dự án VIP')
    expect(custom.kind).toBe('custom')
    const renamed = storage.renameFolder(custom.id, 'Khách hàng chiến lược')
    expect(renamed?.name).toBe('Khách hàng chiến lược')

    // Không được xoá thư mục hệ thống Inbox
    expect(storage.deleteFolder(inbox.id)).toBe(false)
    expect(storage.deleteFolder(custom.id)).toBe(true)

    insertEmail(storage, makeEmail({ id: 'em_u1', accountId: acc.id, folderId: inbox.id, isRead: false }))
    insertEmail(storage, makeEmail({ id: 'em_u2', accountId: acc.id, folderId: inbox.id, isRead: false }))
    expect(storage.markAllRead(inbox.id)).toBeGreaterThanOrEqual(2)
    expect(storage.getEmails(inbox.id).every((e) => e.isRead)).toBe(true)

    insertEmail(storage, makeEmail({ id: 'em_t1', accountId: acc.id, folderId: trash.id }))
    expect(storage.emptyFolder(trash.id)).toBe(1)
    expect(storage.getEmails(trash.id)).toHaveLength(0)
  })

  it('5. Storage: Blocked Senders & Mail Rules tự động lọc thư mới và chạy thủ công', () => {
    const storage = makeTempDb()
    const acc = addTestAccount(storage)
    const inbox = storage.getFolders(acc.id).find((f) => f.kind === 'inbox')!
    const junk = storage.getFolders(acc.id).find((f) => f.kind === 'junk')!
    const archive = storage.getFolders(acc.id).find((f) => f.kind === 'archive')!

    storage.addBlockedSender('spam@bad-domain.com')
    insertEmail(
      storage,
      makeEmail({
        id: 'em_spam',
        accountId: acc.id,
        folderId: inbox.id,
        senderEmail: 'spam@bad-domain.com',
        subject: 'Trúng thưởng',
      }),
    )
    insertEmail(
      storage,
      makeEmail({
        id: 'em_invoice',
        accountId: acc.id,
        folderId: inbox.id,
        senderEmail: 'billing@partner.vn',
        subject: 'Hóa đơn tháng 12',
      }),
    )

    const blockedResult = storage.applyIncomingPolicies('em_spam')
    expect(blockedResult.blocked).toBe(true)
    expect(storage.getEmailById('em_spam')?.folderId).toBe(junk.id)

    storage.upsertMailRule({
      name: 'Lưu trữ Hóa đơn',
      enabled: true,
      accountId: acc.id,
      conditionField: 'subject',
      conditionValue: 'Hóa đơn',
      actionType: 'move_folder',
      actionValue: archive.id,
    })
    const runRes = storage.runMailRules(acc.id)
    expect(runRes.matchedCount).toBe(1)
    expect(storage.getEmailById('em_invoice')?.folderId).toBe(archive.id)
  })

  it('6. Storage: Quick Steps mặc định & runQuickStep thực thi chuỗi hành động lên email', () => {
    const storage = makeTempDb()
    const acc = addTestAccount(storage)
    const inbox = storage.getFolders(acc.id).find((f) => f.kind === 'inbox')!
    const archive = storage.getFolders(acc.id).find((f) => f.kind === 'archive')!
    insertEmail(
      storage,
      makeEmail({
        id: 'em_qs',
        accountId: acc.id,
        folderId: inbox.id,
        isRead: false,
        isStarred: false,
      }),
    )

    const step = storage.upsertQuickStep({
      name: 'Đọc xong & Lưu trữ + Gắn cờ',
      actions: [{ type: 'mark_read' }, { type: 'flag' }, { type: 'archive' }],
    })
    const res = storage.runQuickStep(step.id, 'em_qs')
    expect(res.ok).toBe(true)
    const after = storage.getEmailById('em_qs')
    expect(after?.isRead).toBe(true)
    expect(after?.flagStatus).toBe('flagged')
    expect(after?.folderId).toBe(archive.id)
  })

  it('7. Storage: Scheduled Send + cancelScheduledSend & Snooze + wakeDueSnoozedEmails', () => {
    const storage = makeTempDb()
    const acc = addTestAccount(storage)
    const inbox = storage.getFolders(acc.id).find((f) => f.kind === 'inbox')!
    const archive = storage.getFolders(acc.id).find((f) => f.kind === 'archive')!

    const futureIso = new Date(Date.now() + 3600_000).toISOString()
    const scheduled = storage.sendEmail({
      accountId: acc.id,
      to: ['client@vn.com'],
      subject: 'Thư hẹn giờ gửi',
      bodyHtml: '<p>Nội dung hẹn gửi</p>',
      scheduledAtIso: futureIso,
    })
    expect(scheduled.success).toBe(true)
    expect(scheduled.scheduled).toBe(true)
    const scheduledEmail = storage.getEmailById(scheduled.emailId!)
    expect(scheduledEmail?.sendStatus).toBe('scheduled')

    const canceled = storage.cancelScheduledSend(scheduled.emailId!)
    expect(canceled.success).toBe(true)
    expect(canceled.draftHtml).toContain('Nội dung hẹn gửi')
    expect(storage.getEmailById(scheduled.emailId!)).toBeNull()

    insertEmail(storage, makeEmail({ id: 'em_snz', accountId: acc.id, folderId: inbox.id, isRead: true }))
    const snoozed = storage.snoozeEmail('em_snz', '2026-12-07T07:00:00.000Z')
    expect(snoozed?.folderId).toBe(archive.id)

    const woken = storage.wakeDueSnoozedEmails(Date.parse('2026-12-07T09:00:00.000Z'))
    expect(woken).toHaveLength(1)
    expect(woken[0].folderId).toBe(inbox.id)
    expect(woken[0].isRead).toBe(false)
  })

  it('8. Storage: registerEphemeralEml & getThreadEmails gom đúng Inbox + Sent, loại Trash/Junk', () => {
    const storage = makeTempDb()
    const acc = addTestAccount(storage)
    const inbox = storage.getFolders(acc.id).find((f) => f.kind === 'inbox')!
    const sent = storage.getFolders(acc.id).find((f) => f.kind === 'sent')!
    const trash = storage.getFolders(acc.id).find((f) => f.kind === 'trash')!

    insertEmail(
      storage,
      makeEmail({
        id: 'em_th1',
        accountId: acc.id,
        folderId: inbox.id,
        subject: 'Hợp đồng VuaOffice',
        dateIso: '2026-12-07T08:00:00.000Z',
      }),
    )
    insertEmail(
      storage,
      makeEmail({
        id: 'em_th2',
        accountId: acc.id,
        folderId: sent.id,
        subject: 'Re: Hợp đồng VuaOffice',
        dateIso: '2026-12-07T09:00:00.000Z',
      }),
    )
    insertEmail(
      storage,
      makeEmail({
        id: 'em_th_trash',
        accountId: acc.id,
        folderId: trash.id,
        subject: 'Re: Hợp đồng VuaOffice',
        dateIso: '2026-12-07T10:00:00.000Z',
      }),
    )

    const thread = storage.getThreadEmails('em_th1')
    expect(thread.map((t) => t.email.id)).toEqual(['em_th1', 'em_th2'])
    expect(thread[1].folderKind).toBe('sent')

    // Ephemeral .eml
    const eph = makeEmail({ id: 'eml_file_xyz', accountId: 'eml_external', folderId: 'eml_external' })
    storage.registerEphemeralEml(eph, {
      emailId: eph.id,
      html: '<p>Mở từ Finder</p>',
      plainText: 'Mở từ Finder',
    })
    expect(storage.getEmailById('eml_file_xyz')?.subject).toBe(eph.subject)
    expect(storage.getThreadEmails('eml_file_xyz')).toHaveLength(1)
  })

  it('9. Storage: Signatures & MailAppSettings tách mặc định Thư mới vs Trả lời theo từng accountId', () => {
    const storage = makeTempDb()
    const acc = addTestAccount(storage)
    const sigNew = storage.upsertSignature({
      name: 'Chữ ký 360 Đầy đủ',
      accountId: acc.id,
      html: '<p><b>Sếp Châu</b> — 360 CORP</p>',
    })
    const sigReply = storage.upsertSignature({
      name: 'Chữ ký Trả lời gọn',
      accountId: acc.id,
      html: '<p>Trân trọng, Châu</p>',
    })

    const settings = storage.updateMailSettings({
      blockExternalImages: true,
      trustedExternalImageSenders: ['trusted@360.org.vn', '  TRUSTED@360.ORG.VN '],
      signatureDefaults: {
        [acc.id]: {
          newMailSignatureId: sigNew.id,
          replyForwardSignatureId: sigReply.id,
        },
      },
    })
    expect(settings.trustedExternalImageSenders).toEqual(['trusted@360.org.vn'])
    expect(settings.signatureDefaults?.[acc.id]?.newMailSignatureId).toBe(sigNew.id)
    expect(settings.signatureDefaults?.[acc.id]?.replyForwardSignatureId).toBe(sigReply.id)

    expect(storage.deleteSignature(sigReply.id)).toBe(true)
    expect(storage.getMailSettings().signatureDefaults?.[acc.id]?.replyForwardSignatureId).toBeUndefined()
  })

  // --- Group B: Intelligence & EML Engine ---

  it('10. Intelligence: parseIcsEvents hỗ trợ folded lines & all-day; buildIcsInvite sinh đúng RFC 5545', () => {
    const ics = buildIcsInvite({
      uid: 'meet-360-1',
      title: 'Họp triển khai, khách hàng VIP',
      startIso: '2026-12-10T02:00:00.000Z',
      endIso: '2026-12-10T03:30:00.000Z',
      location: 'Google Meet',
      description: 'Dòng 1\nDòng 2',
      organizerEmail: 'chau@360.org.vn',
      attendees: ['dev@360.org.vn'],
    })
    expect(ics).toContain('BEGIN:VCALENDAR')
    const events = parseIcsEvents(ics, { accountId: 'acc_1' })
    expect(events).toHaveLength(1)
    expect(events[0].title).toBe('Họp triển khai, khách hàng VIP')
    expect(events[0].location).toBe('Google Meet')
    expect(events[0].description).toContain('Dòng 1\nDòng 2')
  })

  it('11. Intelligence: parseListUnsubscribeHeader trích xuất cả URL https và mailto', () => {
    const info = parseListUnsubscribeHeader(
      '<mailto:unsubscribe@news.vn?subject=stop>, <https://news.vn/unsub?id=42>',
    )
    expect(info?.mailto).toBe('mailto:unsubscribe@news.vn?subject=stop')
    expect(info?.httpUrl).toBe('https://news.vn/unsub?id=42')
  })

  it('12. Intelligence: isSenderBlocked khớp email chính xác, @domain và wildcard *@domain', () => {
    const list = ['spam@evil.com', '@promo.vn', '*@ads.example.org']
    expect(isSenderBlocked('SPAM@evil.com', list)).toBe(true)
    expect(isSenderBlocked('bot@promo.vn', list)).toBe(true)
    expect(isSenderBlocked('noreply@ads.example.org', list)).toBe(true)
    expect(isSenderBlocked('boss@360.org.vn', list)).toBe(false)
  })

  it('13. EML Engine: parseEml giữ đầy đủ headers List-Unsubscribe / Message-ID / References', () => {
    const raw = [
      'From: "Newsletter" <news@partner.vn>',
      'To: <chau@360.org.vn>',
      'Subject: Weekly Digest',
      'Message-ID: <msg-99@partner.vn>',
      'In-Reply-To: <msg-98@partner.vn>',
      'References: <msg-97@partner.vn> <msg-98@partner.vn>',
      'List-Unsubscribe: <https://partner.vn/unsub/1>',
      'Content-Type: text/plain; charset=utf-8',
      '',
      'Xin chào từ VuaOffice!',
    ].join('\r\n')
    const parsed = parseEml(raw)
    expect(parsed.messageId).toBe('<msg-99@partner.vn>')
    expect(parsed.headers['list-unsubscribe']).toBe('<https://partner.vn/unsub/1>')
    expect(parsed.bodyText).toContain('Xin chào từ VuaOffice!')
  })

  // --- Group C: Privacy Banner & Sandbox Security ---

  it('14. Privacy: blockExternalImagesInHtml chặn mọi http/https trong img, srcset và CSS background url()', () => {
    const dirty = `
      <p>Hello</p>
      <img src="https://tracker.evil.com/pixel.png" width="1" height="1" />
      <img srcset="https://cdn.evil.com/hero@2x.png 2x" />
      <div style="background-image: url('http://cdn.evil.com/bg.jpg')">Box</div>
    `
    const res = blockExternalImagesInHtml(dirty)
    expect(res.blockedCount).toBe(3)
    expect(res.html).not.toContain('tracker.evil.com')
    expect(res.html).not.toContain('cdn.evil.com')
    expect(res.html).toContain('data-blocked-src="1"')
  })

  it('15. Privacy: blockExternalImagesInHtml giữ nguyên ảnh cid: và data:image/ inline', () => {
    const safe = `
      <img src="cid:logo_360@vuaoffice" />
      <img src="data:image/png;base64,iVBORw0KGgo=" />
    `
    const res = blockExternalImagesInHtml(safe)
    expect(res.blockedCount).toBe(0)
    expect(res.html).toContain('cid:logo_360@vuaoffice')
    expect(res.html).toContain('data:image/png;base64,iVBORw0KGgo=')
  })

  it('16. ReadingPane: hiện Privacy Banner khi chặn ảnh ngoài, bấm Tải / Tin cậy / Cài đặt hoạt động & iframe giữ nguyên sandbox an toàn', async () => {
    const onTrust = vi.fn()
    const onOpenPrivacy = vi.fn()
    const email = makeEmail({
      id: 'em_priv_1',
      senderEmail: 'marketing@vendor.vn',
    })
    const body: EmailBody = {
      emailId: 'em_priv_1',
      html: '<p>Xem ảnh:</p><img src="https://vendor.vn/banner.png" />',
      plainText: 'Xem ảnh',
    }

    await act(async () => {
      root.render(
        <ReadingPane
          email={email}
          body={body}
          aiSummary={null}
          isLoadingBody={false}
          blockExternalImages={true}
          trustedExternalImageSenders={[]}
          onTrustExternalImageSender={onTrust}
          onOpenPrivacySettings={onOpenPrivacy}
          onTriggerAiSummary={vi.fn()}
        />,
      )
    })

    expect(container.textContent).toContain('Đã chặn tải')
    expect(container.textContent).toContain('bảo vệ quyền riêng tư')
    const iframe = container.querySelector('iframe')!
    expect(iframe.getAttribute('sandbox')).toBe('allow-same-origin')
    expect(iframe.getAttribute('sandbox')).not.toContain('allow-scripts')

    const settingsBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Đi tới Cài đặt'),
    )!
    const trustBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Tin cậy người gửi'),
    )!

    await act(async () => {
      settingsBtn.click()
      trustBtn.click()
    })

    expect(onOpenPrivacy).toHaveBeenCalledTimes(1)
    expect(onTrust).toHaveBeenCalledWith('marketing@vendor.vn')
    expect(container.querySelector('.mail-privacy-banner')).toBeNull()
  })

  // --- Group D: Cross-Folder Conversation Threading ---

  it('17. Threading: groupEmailsIntoConversations gom Inbox + Sent vào 1 hội thoại duy nhất', () => {
    const inboxMail = makeEmail({
      id: 'm_in',
      accountId: 'acc_1',
      folderId: 'f_inbox',
      subject: 'Báo giá dịch vụ AI',
      dateIso: '2026-12-07T08:00:00.000Z',
    })
    const sentReply = makeEmail({
      id: 'm_sent',
      accountId: 'acc_1',
      folderId: 'f_sent',
      subject: 'Re: Báo giá dịch vụ AI',
      senderName: 'Sếp Châu',
      senderEmail: 'chau@360.org.vn',
      dateIso: '2026-12-07T09:15:00.000Z',
    })
    const groups = groupEmailsIntoConversations([inboxMail], [sentReply])
    expect(groups).toHaveLength(1)
    expect(groups[0].messages).toHaveLength(2)
    expect(groups[0].messages.map((m) => m.id)).toEqual(['m_sent', 'm_in'])
  })

  it('18. MailList: hiển thị nhóm hội thoại mở rộng (▾/▸) kèm huy hiệu Đã gửi và click chọn thư con', async () => {
    const onSelect = vi.fn()
    const inboxMail = makeEmail({
      id: 'm_in',
      accountId: 'acc_1',
      folderId: 'f_inbox',
      subject: 'Kế hoạch Q1',
      dateIso: '2026-12-07T08:00:00.000Z',
    })
    const sentReply = makeEmail({
      id: 'm_sent',
      accountId: 'acc_1',
      folderId: 'f_sent',
      subject: 'Re: Kế hoạch Q1',
      senderName: 'Sếp Châu',
      senderEmail: 'chau@360.org.vn',
      dateIso: '2026-12-07T09:30:00.000Z',
    })

    await act(async () => {
      root.render(
        <MailList
          emails={[inboxMail]}
          conversationPool={[sentReply]}
          folderKindById={{ f_inbox: 'inbox', f_sent: 'sent' }}
          activeAccountId="acc_1"
          selectedEmailId="m_sent"
          onSelectEmail={onSelect}
          categoryTab="all"
          onCategoryChange={vi.fn()}
        />,
      )
    })

    expect(container.textContent).toContain('Đã gửi')
    const toggleBtn = container.querySelector('.mail-thread-badge') as HTMLButtonElement
    expect(toggleBtn).not.toBeNull()

    await act(async () => {
      toggleBtn.click()
    })

    const children = container.querySelectorAll('.mail-thread-children .msg-card')
    expect(children.length).toBe(1)
    await act(async () => {
      ;(children[0] as HTMLElement).click()
    })
    expect(onSelect).toHaveBeenCalledWith('m_in')
  })

  it('19. ReadingPane: hiển thị chuỗi hội thoại xếp tầng (reading-thread-stack) khi có nhiều thư trong thread', async () => {
    const m1 = makeEmail({
      id: 'm1',
      folderId: 'f_inbox',
      subject: 'Thiết kế UI',
      dateIso: '2026-12-07T08:00:00.000Z',
    })
    const m2 = makeEmail({
      id: 'm2',
      folderId: 'f_sent',
      subject: 'Re: Thiết kế UI',
      senderName: 'Sếp Châu',
      senderEmail: 'chau@360.org.vn',
      dateIso: '2026-12-07T09:00:00.000Z',
    })

    await act(async () => {
      root.render(
        <ReadingPane
          email={m2}
          body={{ emailId: 'm2', html: '<p>Đã duyệt!</p>', plainText: 'Đã duyệt!' }}
          threadMessages={[
            {
              email: m1,
              folderKind: 'inbox',
              body: { emailId: 'm1', html: '<p>Gửi bản nháp</p>', plainText: 'Gửi bản nháp' },
            },
            {
              email: m2,
              folderKind: 'sent',
              body: { emailId: 'm2', html: '<p>Đã duyệt!</p>', plainText: 'Đã duyệt!' },
            },
          ]}
          aiSummary={null}
          isLoadingBody={false}
          onTriggerAiSummary={vi.fn()}
        />,
      )
    })

    expect(container.querySelector('.reading-thread-stack')).not.toBeNull()
    expect(container.querySelectorAll('.thread-message-card')).toHaveLength(2)
    expect(container.textContent).toContain('Đã gửi')
  })

  // --- Group E: Compose Helpers, Rich Toolbar & Signatures ---

  it('20. Compose Helpers: replaceOrInsertSignatureHtml thay thế chữ ký sạch tại chỗ, không nhân đôi và giữ trích dẫn', () => {
    const sig1: MailSignature = {
      id: 's1',
      name: 'Sig 1',
      html: '<p>Chữ ký 1</p>',
      updatedAtIso: '2026-12-07T00:00:00Z',
    }
    const sig2: MailSignature = {
      id: 's2',
      name: 'Sig 2',
      html: '<p>Chữ ký 2</p>',
      updatedAtIso: '2026-12-07T00:00:00Z',
    }
    const base = '<p>Nội dung thư</p><blockquote class="gmail_quote"><p>Thư cũ</p></blockquote>'

    const step1 = replaceOrInsertSignatureHtml(base, sig1)
    expect(step1).toContain('Chữ ký 1')
    expect(step1.indexOf('Chữ ký 1')).toBeLessThan(step1.indexOf('gmail_quote'))

    const step2 = replaceOrInsertSignatureHtml(step1, sig2)
    expect(step2).not.toContain('Chữ ký 1')
    expect(step2).toContain('Chữ ký 2')
    expect(step2).toContain('Thư cũ')

    const step3 = replaceOrInsertSignatureHtml(step2, null)
    expect(step3).not.toContain('Chữ ký 2')
    expect(step3).toContain('Nội dung thư')
    expect(step3).toContain('Thư cũ')
  })

  it('21. Compose Helpers: resolveDefaultSignatureForAccount tách riêng Thư mới vs Trả lời/Chuyển tiếp', () => {
    const sigs: MailSignature[] = [
      { id: 's_new', name: 'New', html: '<p>New</p>', updatedAtIso: '2026-12-07T00:00:00Z' },
      { id: 's_rep', name: 'Reply', html: '<p>Reply</p>', updatedAtIso: '2026-12-07T00:00:00Z' },
    ]
    const defaults = {
      acc_1: { newMailSignatureId: 's_new', replyForwardSignatureId: 's_rep' },
    }
    expect(resolveDefaultSignatureForAccount(sigs, defaults, 'acc_1', false)?.id).toBe('s_new')
    expect(resolveDefaultSignatureForAccount(sigs, defaults, 'acc_1', true)?.id).toBe('s_rep')
  })

  it('22. Compose Helpers: detectForgottenAttachment phát hiện đúng, bỏ qua chữ ký/trích dẫn và không báo nhầm khi đã có tệp', () => {
    expect(
      detectForgottenAttachment('Gửi báo giá', '<p>Em xin gửi đính kèm bảng giá.</p>', 0),
    ).toBe(true)
    expect(
      detectForgottenAttachment('Gửi báo giá', '<p>Em xin gửi đính kèm bảng giá.</p>', 1),
    ).toBe(false)
    expect(
      detectForgottenAttachment(
        'Họp',
        '<p>Ok anh nhé.</p><div data-vua-signature="true"><p>Xem file đính kèm trong profile</p></div>',
        0,
      ),
    ).toBe(false)
  })

  it('23. Compose Helpers: buildHtmlTable & extractMentionsFromHtml tạo bảng và trích @mention chuẩn', () => {
    const table = buildHtmlTable(3, 4)
    expect(table.match(/<th /g)?.length).toBe(4)
    expect(table.match(/<tr>/g)?.length).toBe(3)

    const mentions = extractMentionsFromHtml(
      '<p>Nhờ <span data-mention-email="Dev@360.org.vn">@Dev</span> và <span data-mention-email="qa@360.org.vn">@QA</span> kiểm tra.</p>',
    )
    expect(mentions).toEqual(['dev@360.org.vn', 'qa@360.org.vn'])
  })

  it('24. ComposeModal: đủ công cụ Rich Text Outlook (X²/X₂/Bảng/Ảnh/Xoá định dạng/Format Painter) & dropdown Chữ ký gọi onOpenSignatureManager', async () => {
    const onOpenSigMgr = vi.fn()
    const accounts: EmailAccount[] = [
      { id: 'acc_1', name: 'Sếp Châu', email: 'chau@360.org.vn', provider: 'custom_imap', isDefault: true },
    ]
    const signatures: MailSignature[] = [
      { id: 'sig_1', name: '360 Official', html: '<p>360 CORP</p>', updatedAtIso: '2026-12-07T00:00:00Z' },
    ]

    await act(async () => {
      root.render(
        <ComposeModal
          isOpen={true}
          accounts={accounts}
          signatures={signatures}
          signatureDefaults={{ acc_1: { newMailSignatureId: 'sig_1' } }}
          onOpenSignatureManager={onOpenSigMgr}
          onClose={vi.fn()}
          onSend={vi.fn()}
        />,
      )
    })

    expect(container.querySelector('button[title*="Chỉ số trên"]')).not.toBeNull()
    expect(container.querySelector('button[title*="Chỉ số dưới"]')).not.toBeNull()
    expect(container.querySelector('button[title*="Clear Formatting"]')).not.toBeNull()
    expect(container.querySelector('button[title*="Format Painter"]')).not.toBeNull()
    expect(container.querySelector('button[title*="Chèn bảng"]')).not.toBeNull()
    expect(container.querySelector('button[title*="Chèn hình ảnh"]')).not.toBeNull()
    expect(container.querySelector('button[aria-label="Tuỳ chọn hẹn giờ gửi thư"]')).not.toBeNull()

    const sigBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Chữ ký'),
    )!
    await act(async () => {
      sigBtn.click()
    })

    expect(container.textContent).toContain('Không dùng chữ ký')
    const manageBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Quản lý chữ ký'),
    )!
    await act(async () => {
      manageBtn.click()
    })
    expect(onOpenSigMgr).toHaveBeenCalledTimes(1)
  })

  // --- Group F: OAuth Waiting Modal & Wave 2 Real Views ---

  it('25. OAuthWaitingModal: hiển thị logo, emailHint, Mở lại trình duyệt gọi reopenOAuthBrowser() và nút Hủy', async () => {
    const reopenOAuthBrowser = vi.fn().mockResolvedValue(true)
    const onCancel = vi.fn()
    ;(window as { vuaMail?: unknown }).vuaMail = { reopenOAuthBrowser }

    await act(async () => {
      root.render(
        <OAuthWaitingModal
          isOpen={true}
          provider="google"
          emailHint="chau@gmail.com"
          onCancel={onCancel}
        />,
      )
    })

    expect(container.textContent).toContain('Google Workspace / Gmail')
    expect(container.textContent).toContain('chau@gmail.com')

    const reopenBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Mở lại trình duyệt để đăng nhập'),
    )!
    const cancelBtn = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Hủy',
    )!

    await act(async () => {
      reopenBtn.click()
    })
    expect(reopenOAuthBrowser).toHaveBeenCalledTimes(1)

    await act(async () => {
      cancelBtn.click()
    })
    expect(onCancel).toHaveBeenCalledTimes(1)
  })

  it('26. BrainView: nạp hồ sơ thật từ IPC getBrainProfile (không dữ liệu demo giả) & thêm fact mới', async () => {
    const profile: BrainProfile = {
      accountId: 'acc_1',
      analyzedEmailCount: 42,
      updatedAtIso: '2026-12-07T10:00:00.000Z',
      identity: {
        name: 'Sếp Châu',
        role: 'CEO',
        company: '360 CORP',
        languages: 'Tiếng Việt',
        workingHours: '08:00 - 18:00',
        communicationStyle: 'Chuyên nghiệp',
      },
      facts: [
        {
          id: 'f_real_1',
          category: 'project',
          text: 'Triển khai VuaOffice Mail 1.0',
          source: 'auto',
          updatedAtIso: '2026-12-07T10:00:00.000Z',
        },
      ],
    }
    const upsertBrainFact = vi.fn().mockImplementation(async (_accId, fact) => ({
      ...profile,
      facts: [
        {
          id: 'f_new',
          category: fact.category,
          text: fact.text,
          source: 'manual',
          updatedAtIso: '2026-12-07T10:05:00.000Z',
        },
        ...profile.facts,
      ],
    }))
    ;(window as { vuaMail?: unknown }).vuaMail = {
      getBrainProfile: vi.fn().mockResolvedValue(profile),
      analyzeBrain: vi.fn().mockResolvedValue(profile),
      upsertBrainFact,
      deleteBrainFact: vi.fn().mockResolvedValue(profile),
    }

    await act(async () => {
      root.render(
        <BrainView
          activeAccountId="acc_1"
          accounts={[
            { id: 'acc_1', name: 'Sếp Châu', email: 'chau@360.org.vn', provider: 'custom_imap', isDefault: true },
          ]}
        />,
      )
    })

    expect(container.textContent).toContain('Triển khai VuaOffice Mail 1.0')

    const input = container.querySelector('input[placeholder*="VuaAI"]') as HTMLInputElement
    expect(input).not.toBeNull()
    await act(async () => {
      setNativeValue(input, 'Luôn trả lời khách VIP trong 2 giờ')
    })
    const form = input.closest('form')!
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    expect(upsertBrainFact).toHaveBeenCalledWith(
      'acc_1',
      expect.objectContaining({ text: 'Luôn trả lời khách VIP trong 2 giờ' }),
    )
  })

  it('27. TodoView: nạp danh sách việc từ IPC getTodos, tạo việc mới và mở lại thư gốc qua onOpenEmail', async () => {
    const todos: TodoItem[] = [
      {
        id: 't_1',
        accountId: 'acc_1',
        sourceEmailId: 'em_origin_99',
        title: 'Phản hồi hợp đồng từ email',
        isCompleted: false,
        category: 'email',
        priority: 'high',
      },
    ]
    const upsertTodo = vi.fn().mockImplementation(async (input) => ({
      id: 't_2',
      title: input.title,
      isCompleted: false,
      category: 'work',
      priority: 'normal',
    }))
    const onOpenEmail = vi.fn()
    ;(window as { vuaMail?: unknown }).vuaMail = {
      getTodos: vi.fn().mockResolvedValue(todos),
      upsertTodo,
      deleteTodo: vi.fn().mockResolvedValue(true),
    }

    await act(async () => {
      root.render(<TodoView activeAccountId="acc_1" onOpenEmail={onOpenEmail} />)
    })

    expect(container.textContent).toContain('Phản hồi hợp đồng từ email')
    const openEmailBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Mở thư gốc trong Hộp thư'),
    )!
    expect(openEmailBtn).toBeDefined()
    await act(async () => {
      openEmailBtn.click()
    })
    expect(onOpenEmail).toHaveBeenCalledWith('em_origin_99')

    const titleInput = container.querySelector('input[placeholder*="việc cần làm mới"]') as HTMLInputElement
    expect(titleInput).not.toBeNull()
    await act(async () => {
      setNativeValue(titleInput, 'Kiểm tra backup server')
    })
    const form = titleInput.closest('form')!
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    expect(upsertTodo).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Kiểm tra backup server' }),
    )
  })

  it('28. CalendarView: dùng IPC getCalendarEvents + modal tạo sự kiện thật (không dùng window.prompt/alert)', async () => {
    const promptSpy = vi.spyOn(window, 'prompt').mockImplementation(() => null)
    const alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {})
    const todayIso = new Date().toISOString()
    const events: CalendarEvent[] = [
      {
        id: 'ev_1',
        accountId: 'acc_1',
        title: 'Daily Standup 360',
        startIso: todayIso,
        endIso: todayIso,
      },
    ]
    const upsertCalendarEvent = vi.fn().mockImplementation(async (input) => ({
      ...input,
      id: 'ev_new',
    }))
    ;(window as { vuaMail?: unknown }).vuaMail = {
      getCalendarEvents: vi.fn().mockResolvedValue(events),
      getCalendarFeeds: vi.fn().mockResolvedValue([]),
      upsertCalendarEvent,
      deleteCalendarEvent: vi.fn().mockResolvedValue(true),
      syncCalendarFeeds: vi.fn().mockResolvedValue({ syncedCount: 0, errors: [] }),
      removeCalendarFeed: vi.fn().mockResolvedValue(true),
      importIcsText: vi.fn().mockResolvedValue([]),
    }

    await act(async () => {
      root.render(
        <CalendarView
          activeAccountId="acc_1"
          accounts={[
            { id: 'acc_1', name: 'Sếp Châu', email: 'chau@360.org.vn', provider: 'custom_imap', isDefault: true },
          ]}
        />,
      )
    })

    expect(container.textContent).toContain('Daily Standup 360')
    const newBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Sự kiện mới'),
    )!
    expect(newBtn).toBeDefined()
    await act(async () => {
      newBtn.click()
    })

    const modalTitleInput = container.querySelector(
      'input[placeholder*="Tiêu đề cuộc họp"]',
    ) as HTMLInputElement
    expect(modalTitleInput).not.toBeNull()
    await act(async () => {
      setNativeValue(modalTitleInput, 'Họp chốt release VuaOffice')
    })
    const saveBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Lưu sự kiện'),
    )!
    await act(async () => {
      saveBtn.click()
    })

    expect(upsertCalendarEvent).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Họp chốt release VuaOffice' }),
    )
    expect(promptSpy).not.toHaveBeenCalled()
    expect(alertSpy).not.toHaveBeenCalled()
  })
})
