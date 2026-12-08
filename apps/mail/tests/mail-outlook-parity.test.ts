import { describe, it, expect, vi, afterEach } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { buildEml } from '@genoffice/mail-engine'
import { SQLiteMailStorage } from '../src/main/db/sqlite-storage'
import { NativeImapClient } from '../src/main/network/mail-protocol-client'
import {
  buildReplyOrForwardDraft,
  extractFullPlainTextFromBody,
  groupEmailsIntoConversations,
  matchesAdvancedSearch,
  normalizeThreadSubject,
  sanitizeQuotedHtml,
  sortEmailsPinnedFirst,
} from '../src/renderer/src/utils/mail-search-thread'
import {
  extractQuotedThreadHtml,
  runAiDraftRequest,
} from '../src/renderer/src/components/compose/ComposeModal'
import { resolveAttachmentFileKind } from '../src/renderer/src/components/common/AttachmentFileIcon'
import type { EmailMessage } from '../src/shared/types'

const tempDirs: string[] = []

function makeTempDb(): SQLiteMailStorage {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vuamail-outlook-parity-'))
  tempDirs.push(dir)
  return new SQLiteMailStorage(dir)
}

function makeSampleEmail(overrides: Partial<EmailMessage> = {}): EmailMessage {
  return {
    id: overrides.id || 'e_1',
    accountId: overrides.accountId || 'acc_1',
    folderId: overrides.folderId || 'f_inbox',
    subject: overrides.subject || 'Báo giá đơn hàng Q4',
    senderName: overrides.senderName || 'Nguyễn An',
    senderEmail: overrides.senderEmail || 'an@partner.vn',
    recipientEmails: overrides.recipientEmails || ['me@360.org.vn', 'sales@360.org.vn'],
    ccEmails: overrides.ccEmails || ['director@360.org.vn'],
    snippet: overrides.snippet || 'Đoạn trích ngắn 140 ký tự...',
    dateIso: overrides.dateIso || '2026-12-07T08:00:00.000Z',
    isRead: overrides.isRead ?? false,
    isStarred: overrides.isStarred ?? false,
    flagStatus: overrides.flagStatus ?? 'none',
    isPinned: overrides.isPinned ?? false,
    isImportant: overrides.isImportant ?? false,
    priority: overrides.priority ?? 'normal',
    hasAttachments: overrides.hasAttachments ?? false,
    categories: overrides.categories ?? [],
    category: overrides.category ?? 'focused',
    sendStatus: overrides.sendStatus,
    sendError: overrides.sendError,
    attachments: overrides.attachments,
  }
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

describe('VuaOffice Mail — Outlook Parity & Compose AI Fixes', () => {
  it('Case 1: SQLiteMailStorage tạo đầy đủ thư mục Outbox (Hộp thư đi) và hỗ trợ vòng đời sending -> failed -> requeue -> sent', () => {
    const storage = makeTempDb()
    const acc = storage.addAccount({
      email: 'tester@360.org.vn',
      name: 'Tester',
      provider: 'custom_imap',
      imapHost: 'imap.360.org.vn',
      smtpHost: 'smtp.360.org.vn',
    })

    const folders = storage.getFolders(acc.id)
    const outbox = folders.find((f) => f.kind === 'outbox')
    const sent = folders.find((f) => f.kind === 'sent')
    expect(outbox).toBeDefined()
    expect(sent).toBeDefined()

    const sendRes = storage.sendEmail({
      accountId: acc.id,
      to: ['client@example.com'],
      subject: 'Hợp đồng dịch vụ',
      bodyHtml: '<p>Đính kèm hợp đồng.</p>',
      priority: 'high',
      requestReadReceipt: true,
      attachments: [
        {
          id: 'att_1',
          filename: 'hop-dong.pdf',
          mimeType: 'application/pdf',
          sizeBytes: 1024,
          contentBase64: Buffer.from('PDFDATA').toString('base64'),
        },
      ],
    })
    expect(sendRes.success).toBe(true)
    const saved = storage.getEmails(sent!.id).find((e) => e.id === sendRes.emailId)!
    expect(saved).toBeDefined()
    expect(saved.hasAttachments).toBe(true)
    expect(saved.priority).toBe('high')
    expect(saved.requestReadReceipt).toBe(true)

    storage.markEmailSendStatus(saved.id, 'sending')
    const outboxEmails1 = storage.getEmails(outbox!.id)
    expect(outboxEmails1.some((e) => e.id === saved.id && e.sendStatus === 'sending')).toBe(true)

    storage.markEmailSendStatus(saved.id, 'failed', 'SMTP 535 Authentication Failed')
    const outboxEmails2 = storage.getEmails(outbox!.id)
    const failed = outboxEmails2.find((e) => e.id === saved.id)
    expect(failed?.sendStatus).toBe('failed')
    expect(failed?.sendError).toContain('SMTP 535')

    const requeued = storage.requeueFailedSend(saved.id)
    expect(requeued).toBe(true)

    storage.markEmailSendStatus(saved.id, 'sent')
    const sentEmails = storage.getEmails(sent!.id)
    expect(sentEmails.some((e) => e.id === saved.id && e.sendStatus === 'sent')).toBe(true)
    expect(storage.getEmails(outbox!.id).some((e) => e.id === saved.id)).toBe(false)
  })

  it('Case 2: SQLiteMailStorage lưu trữ bền vững Pin, 3-state Flag (none/flagged/completed), 6 Color Categories và Priority', () => {
    const storage = makeTempDb()
    const acc = storage.addAccount({
      email: 'meta@360.org.vn',
      name: 'Meta',
      provider: 'custom_imap',
    })
    const sendRes = storage.sendEmail({
      accountId: acc.id,
      to: ['partner@example.com'],
      subject: 'Test metadata',
      bodyHtml: '<p>Meta test</p>',
    })
    const emailId = sendRes.emailId!

    const u1 = storage.updateEmailMeta(emailId, {
      isPinned: true,
      flagStatus: 'flagged',
      categories: ['red', 'blue'],
      priority: 'high',
    })
    expect(u1?.isPinned).toBe(true)
    expect(u1?.flagStatus).toBe('flagged')
    expect(u1?.isStarred).toBe(true)
    expect(u1?.categories).toEqual(['red', 'blue'])
    expect(u1?.priority).toBe('high')
    expect(u1?.isImportant).toBe(true)

    const u2 = storage.updateEmailMeta(emailId, { flagStatus: 'completed' })
    expect(u2?.flagStatus).toBe('completed')
    expect(u2?.isStarred).toBe(false)
  })

  it('Case 3: Auto-Reply (Out-of-Office) lưu & nạp lại đúng theo từng tài khoản qua updateAccount', () => {
    const storage = makeTempDb()
    const acc = storage.addAccount({
      email: 'ooo@360.org.vn',
      name: 'OOO User',
      provider: 'custom_imap',
    })

    const updated = storage.updateAccount(acc.id, {
      autoReply: {
        enabled: true,
        startIso: '2026-12-10',
        endIso: '2026-12-15',
        message: 'Tôi đang đi công tác, vui lòng liên hệ support@360.org.vn.',
      },
    })
    expect(updated?.autoReply?.enabled).toBe(true)
    expect(updated?.autoReply?.startIso).toBe('2026-12-10')
    expect(updated?.autoReply?.endIso).toBe('2026-12-15')

    const reloaded = storage.getAccounts().find((a) => a.id === acc.id)
    expect(reloaded?.autoReply?.message).toContain('support@360.org.vn')
  })

  it('Case 4: RFC 822 EML Builder sinh chuẩn header X-Priority, Importance và Disposition-Notification-To', () => {
    const eml = buildEml({
      from: { address: 'ceo@360.org.vn' },
      to: [{ address: 'client@example.com' }],
      subject: 'Thông báo khẩn',
      bodyText: 'Nội dung quan trọng',
      bodyHtml: '<p>Nội dung quan trọng</p>',
      priority: 'high',
      readReceiptTo: 'ceo@360.org.vn',
    })
    expect(eml).toContain('X-Priority: 1 (Highest)')
    expect(eml).toContain('Importance: High')
    expect(eml).toContain('Disposition-Notification-To: ceo@360.org.vn')

    const lowEml = buildEml({
      from: { address: 'ceo@360.org.vn' },
      to: [{ address: 'client@example.com' }],
      subject: 'Bản tin tuần',
      bodyText: 'Low priority',
      priority: 'low',
    })
    expect(lowEml).toContain('X-Priority: 5 (Lowest)')
    expect(lowEml).toContain('Importance: Low')
  })

  it('Case 5: Tìm kiếm nâng cao hỗ trợ from:, to:, subject:, has:attachment, is:unread, is:flagged, is:pinned, category:, priority:', () => {
    const target = makeSampleEmail({
      senderName: 'Phòng Kế Toán',
      senderEmail: 'ketoan@vendor.vn',
      recipientEmails: ['me@360.org.vn'],
      subject: 'Hóa đơn tháng 12',
      isRead: false,
      flagStatus: 'flagged',
      isStarred: true,
      isPinned: true,
      hasAttachments: true,
      categories: ['red', 'teal'],
      priority: 'high',
    })

    expect(
      matchesAdvancedSearch(
        target,
        'from:vendor.vn to:360.org.vn subject:"Hóa đơn" has:attachment is:unread is:flagged is:pinned category:red priority:high',
      ),
    ).toBe(true)
    expect(matchesAdvancedSearch(target, 'is:read')).toBe(false)
    expect(matchesAdvancedSearch(target, 'category:purple')).toBe(false)
    expect(matchesAdvancedSearch(target, 'priority:low')).toBe(false)
  })

  it('Case 6: Sắp xếp thư Đã ghim (Pinned) luôn nổi lên trên thư mới hơn chưa ghim', () => {
    const olderPinned = makeSampleEmail({
      id: 'old_pin',
      isPinned: true,
      dateIso: '2026-12-01T08:00:00.000Z',
    })
    const newerNormal = makeSampleEmail({
      id: 'new_norm',
      isPinned: false,
      dateIso: '2026-12-07T10:00:00.000Z',
    })
    const sorted = sortEmailsPinnedFirst([newerNormal, olderPinned])
    expect(sorted.map((e) => e.id)).toEqual(['old_pin', 'new_norm'])
  })

  it('Case 7: Conversation Threading gom chuẩn các thư Re:/Fwd:/Trả lời: thành chuỗi hội thoại', () => {
    expect(normalizeThreadSubject('Re: Fwd: Re: Báo giá Q4')).toBe('Báo giá Q4')
    expect(normalizeThreadSubject('Trả lời: Kế hoạch 2027')).toBe('Kế hoạch 2027')

    const groups = groupEmailsIntoConversations([
      makeSampleEmail({ id: 't1', subject: 'Báo giá Q4', dateIso: '2026-12-06T08:00:00Z' }),
      makeSampleEmail({ id: 't2', subject: 'Re: Báo giá Q4', dateIso: '2026-12-07T09:00:00Z', isRead: false }),
      makeSampleEmail({ id: 't3', subject: 'Chủ đề khác', dateIso: '2026-12-07T07:00:00Z' }),
    ])
    expect(groups).toHaveLength(2)
    expect(groups[0].messages).toHaveLength(2)
    expect(groups[0].latest.id).toBe('t2')
    expect(groups[0].unreadCount).toBe(2)
  })

  it('Case 8: Reply / Reply All / Forward giữ đầy đủ toàn văn & HTML gốc (không cắt 140 ký tự snippet)', () => {
    const longPlain =
      'Dear Khanh Gia Co Ltd,\n\nĐây là nội dung email đầy đủ dài hơn 250 ký tự để chứng minh tuyệt đối không bị cắt cụt ở 140 ký tự như snippet. '.repeat(
        3,
      )
    const richHtml = `<html><body><p>Dear Khanh Gia Co Ltd,</p><p>With over 20 years of manufacturing experience, Likings supplies cranes.</p><img src="https://example.com/banner.jpg" /><script>alert(1)</script></body></html>`
    const email = makeSampleEmail({
      senderEmail: 'vendor@global.com',
      recipientEmails: ['me@360.org.vn', 'ops@360.org.vn'],
      ccEmails: ['boss@360.org.vn'],
      snippet: longPlain.slice(0, 140),
    })

    const fullText = extractFullPlainTextFromBody(
      { emailId: email.id, html: richHtml, plainText: longPlain },
      email.snippet,
    )
    expect(fullText.length).toBeGreaterThan(300)

    const reply = buildReplyOrForwardDraft(
      email,
      { emailId: email.id, html: richHtml, plainText: longPlain },
      'reply',
      'me@360.org.vn',
    )
    expect(reply.to).toBe('vendor@global.com')
    expect(reply.cc).toBeUndefined()
    expect(reply.body).toContain('không bị cắt cụt')
    expect(reply.bodyHtml).toContain('data-mail-quote="1"')
    expect(reply.bodyHtml).toContain('With over 20 years of manufacturing experience')
    expect(reply.bodyHtml).toContain('https://example.com/banner.jpg')
    expect(reply.bodyHtml).not.toContain('<script>')

    const replyAll = buildReplyOrForwardDraft(
      email,
      { emailId: email.id, html: richHtml, plainText: longPlain },
      'replyAll',
      'me@360.org.vn',
    )
    expect(replyAll.to).toBe('vendor@global.com')
    expect(replyAll.cc).toContain('ops@360.org.vn')
    expect(replyAll.cc).toContain('boss@360.org.vn')
    expect(replyAll.cc).not.toContain('me@360.org.vn')

    const fwd = buildReplyOrForwardDraft(
      email,
      { emailId: email.id, html: richHtml, plainText: longPlain },
      'forward',
      'me@360.org.vn',
    )
    expect(fwd.to).toBe('')
    expect(fwd.subject.startsWith('Fwd:')).toBe(true)
    expect(fwd.body).toContain('Thư chuyển tiếp')
    expect(fwd.bodyHtml).toContain('Thư chuyển tiếp')
  })

  it('Case 9: ComposeModal.runAiDraftRequest tự fallback sang aiStream khi aiChat trả về rỗng (fix "AI returned an empty response")', async () => {
    let streamListener: ((chunk: any) => void) | null = null
    const mockApi = {
      aiChat: vi.fn().mockResolvedValue({ ok: false, error: 'AI returned an empty response' }),
      onAiStream: vi.fn((cb: (chunk: any) => void) => {
        streamListener = cb
        return () => {
          streamListener = null
        }
      }),
      aiStream: vi.fn((req: { requestId: string }) => {
        queueMicrotask(() => {
          streamListener?.({ requestId: req.requestId, type: 'delta', text: 'Kính gửi Quý công ty,\n' })
          streamListener?.({ requestId: req.requestId, type: 'delta', text: 'Cảm ơn Quý vị đã liên hệ.' })
          streamListener?.({ requestId: req.requestId, type: 'done' })
        })
        return Promise.resolve()
      }),
    }

    const res = await runAiDraftRequest(
      mockApi as any,
      { provider: 'vuaaipro', model: 'gpt-4o-mini' } as any,
      'system',
      'user',
    )
    expect(res.ok).toBe(true)
    expect(res.content).toContain('Kính gửi Quý công ty')
    expect(mockApi.aiChat).toHaveBeenCalledTimes(1)
    expect(mockApi.aiStream).toHaveBeenCalledTimes(1)
  })

  it('Case 10: extractQuotedThreadHtml giữ nguyên chuỗi trích dẫn email gốc (cả data-mail-quote="1" lẫn ---) khi AI tạo nháp phản hồi', () => {
    const richQuote =
      '<p>Chào bạn,</p><div class="mail-quoted-thread" data-mail-quote="1"><div>Vào 07/12/2026, Iris đã viết:</div><blockquote><p>Full HTML content</p></blockquote></div>'
    const extractedRich = extractQuotedThreadHtml(richQuote)
    expect(extractedRich).toContain('data-mail-quote="1"')
    expect(extractedRich).toContain('Full HTML content')

    const plainQuote =
      '<div></div><div>---</div><div>Vào 07/12/2026, Vendor đã viết:</div><div>&gt; Nội dung thư gốc</div>'
    const extractedPlain = extractQuotedThreadHtml(plainQuote)
    expect(extractedPlain).toContain('Vendor đã viết')
    expect(extractedPlain).toContain('Nội dung thư gốc')
  })

  it('Case 11: VuaOffice Mail CSS khai báo đủ token đồng bộ Light / Dark / System trong mail-theme.css', () => {
    const css = fs.readFileSync(
      path.join(__dirname, '../src/renderer/src/styles/mail-theme.css'),
      'utf8',
    )
    for (const token of [
      '--mail-cat-red',
      '--mail-cat-blue',
      '--mail-cat-green',
      '--mail-cat-orange',
      '--mail-cat-purple',
      '--mail-cat-teal',
      '--mail-warning',
      '--mail-flag-completed',
      '--mail-priority-high',
    ]) {
      const occurrences = css.split(`${token}:`).length - 1
      expect(occurrences, `${token} phải có đủ 3 block Light/Dark/System`).toBeGreaterThanOrEqual(3)
    }
  })

  it('Case 12: EmailHtmlFrame giữ nguyên thuộc tính sandbox="allow-same-origin" không có allow-scripts', () => {
    const frameCode = fs.readFileSync(
      path.join(__dirname, '../src/renderer/src/components/detail/EmailHtmlFrame.tsx'),
      'utf8',
    )
    const sandboxMatch = frameCode.match(/sandbox="([^"]+)"/)
    expect(sandboxMatch).not.toBeNull()
    expect(sandboxMatch![1]).toBe('allow-same-origin')
    expect(sandboxMatch![1]).not.toContain('allow-scripts')
  })

  it('Case 13: sanitizeQuotedHtml loại bỏ script/onerror/javascript: và vẫn giải ảnh inline cid: an toàn', () => {
    const dirty =
      '<div onclick="evil()"><img src="cid:logo1" onerror="alert(1)" /><a href="javascript:alert(2)">link</a><script>hack()</script><p>Nội dung sạch</p></div>'
    const clean = sanitizeQuotedHtml(dirty, [
      {
        id: 'a1',
        filename: 'logo.png',
        mimeType: 'image/png',
        sizeBytes: 10,
        contentId: 'logo1',
        contentBase64: Buffer.from('PNG').toString('base64'),
      },
    ])
    expect(clean).toContain('Nội dung sạch')
    expect(clean).toContain('data:image/png;base64,')
    expect(clean).not.toContain('<script')
    expect(clean).not.toContain('onerror=')
    expect(clean).not.toContain('onclick=')
    expect(clean).not.toContain('javascript:')
  })

  it('Case 14: SQLiteMailStorage.markRead cập nhật bền vững isRead xuống đĩa và tự động giảm unreadCount ở cả folder riêng lẫn all_inbox', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vuamail-read-persist-'))
    tempDirs.push(dir)

    const storage = new SQLiteMailStorage(dir)
    const acc = storage.addAccount({
      email: 'reader@360.org.vn',
      name: 'Reader',
      provider: 'custom_imap',
    })
    const inboxId = storage.resolveFolderId(acc.id, 'inbox')
    storage.insertEmailDirectly({
      id: 'imap_read_test_1',
      accountId: acc.id,
      folderId: inboxId,
      senderName: 'Đối tác',
      senderEmail: 'partner@vendor.vn',
      recipientEmails: ['reader@360.org.vn'],
      subject: 'Thư kiểm tra trạng thái đã đọc',
      snippet: 'Nội dung thư test',
      dateIso: '2026-12-07T09:00:00.000Z',
      isRead: false,
      isStarred: false,
      category: 'focused',
      bodyHtml: '<p>Nội dung thư test</p>',
      plainText: 'Nội dung thư test',
    })

    const beforeAccInbox = storage.getFolders(acc.id).find((f) => f.kind === 'inbox')!
    const beforeAllInbox = storage.getFolders('all_accounts').find((f) => f.kind === 'inbox')!
    expect(storage.getEmailById('imap_read_test_1')?.isRead).toBe(false)

    storage.markRead('imap_read_test_1', true)

    const afterAccInbox = storage.getFolders(acc.id).find((f) => f.kind === 'inbox')!
    const afterAllInbox = storage.getFolders('all_accounts').find((f) => f.kind === 'inbox')!
    expect(storage.getEmailById('imap_read_test_1')?.isRead).toBe(true)
    expect(afterAccInbox.unreadCount).toBe(beforeAccInbox.unreadCount - 1)
    expect(afterAllInbox.unreadCount).toBe(beforeAllInbox.unreadCount - 1)

    // Mở lại DB mới từ đĩa để xác minh không bị revert về unread
    const reloaded = new SQLiteMailStorage(dir)
    expect(reloaded.getEmailById('imap_read_test_1')?.isRead).toBe(true)
  })

  it('Case 15: NativeImapClient parse đúng cờ FLAGS (\\Seen) từ IMAP FETCH và App.tsx tự động đánh dấu đã đọc khi chọn/mở thư', () => {
    const client = new NativeImapClient({
      host: 'imap.360.org.vn',
      user: 'reader@360.org.vn',
      pass: 'secret',
      authType: 'password',
    })

    const eml1 = 'From: a@example.com\r\nTo: reader@360.org.vn\r\nSubject: Read Mail\r\n\r\nHello read'
    const eml2 = 'From: b@example.com\r\nTo: reader@360.org.vn\r\nSubject: Unread Mail\r\n\r\nHello unread'
    const rawResp =
      `* 1 FETCH (UID 101 FLAGS (\\Seen \\Answered) BODY[] {${Buffer.byteLength(eml1)}}\r\n${eml1})\r\n` +
      `* 2 FETCH (BODY[] {${Buffer.byteLength(eml2)}}\r\n${eml2} UID 102 FLAGS (\\Recent))\r\n` +
      `A003 OK FETCH completed\r\n`

    const parsed = (client as any).tryParseCompletedFetch(Buffer.from(rawResp, 'utf8'), 'A003')
    expect(parsed.complete).toBe(true)
    expect(parsed.items).toHaveLength(2)
    const readItem = parsed.items.find((i: any) => i.subject === 'Read Mail')
    const unreadItem = parsed.items.find((i: any) => i.subject === 'Unread Mail')
    expect(readItem?.isRead).toBe(true)
    expect(unreadItem?.isRead).toBe(false)

    // Xác minh App.tsx gắn handleSelectEmail (tự markRead + refreshFolderCounts) thay vì setSelectedEmailId trần
    const appCode = fs.readFileSync(
      path.join(__dirname, '../src/renderer/src/App.tsx'),
      'utf8',
    )
    expect(appCode).toContain('onSelectEmail={handleSelectEmail}')
    expect(appCode).toContain('void setEmailReadState(emailId, true)')
    expect(appCode).toContain('await refreshFolderCounts()')
  })

  it('Case 16: PeopleView tự thoát bộ lọc Mục yêu thích khi chọn tài khoản/đồng bộ danh bạ và hiển thị đúng trạng thái rỗng theo bộ lọc', () => {
    const peopleCode = fs.readFileSync(
      path.join(__dirname, '../src/renderer/src/components/people/PeopleView.tsx'),
      'utf8',
    )
    expect(peopleCode).toContain('if (filterFav && !allContacts.some((c) => c.isFavorite))')
    expect(peopleCode).toContain('Chưa có liên hệ yêu thích nào')
    expect(peopleCode).toContain('Xem tất cả liên hệ ({accountScopedContacts.length})')
    expect(peopleCode).toContain('Không tìm thấy liên hệ phù hợp')
  })

  it('Case 17: Cột thư mục bên trái thu/mở được, MailList bỏ ô tìm kiếm trùng và ReadingPane không ép tiêu đề / chồng 2 thanh AI', () => {
    const appCode = fs.readFileSync(
      path.join(__dirname, '../src/renderer/src/App.tsx'),
      'utf8',
    )
    const folderCode = fs.readFileSync(
      path.join(__dirname, '../src/renderer/src/components/sidebar/FolderTree.tsx'),
      'utf8',
    )
    const listCode = fs.readFileSync(
      path.join(__dirname, '../src/renderer/src/components/list/MailList.tsx'),
      'utf8',
    )
    const readingCode = fs.readFileSync(
      path.join(__dirname, '../src/renderer/src/components/detail/ReadingPane.tsx'),
      'utf8',
    )

    // Panel thư mục bên trái có thể thu/mở và lưu localStorage
    expect(appCode).toContain('vua_mail_folders_collapsed')
    expect(appCode).toContain('{!foldersCollapsed && (')
    expect(appCode).toContain('onCollapse={toggleFoldersCollapsed}')
    expect(appCode).toContain('onToggleFolders={toggleFoldersCollapsed}')
    expect(folderCode).toContain('folder-collapse-btn')
    expect(folderCode).toContain('Thu gọn cột thư mục')

    // MailList bỏ ô search trùng với Ribbon và gom 6 nút filter vào popover gọn
    expect(listCode).not.toContain('mail-list-search-input')
    expect(listCode).not.toContain('mail-quick-filters')
    expect(listCode).toContain('mail-filter-popover')
    expect(listCode).toContain('onToggleFolders')

    // ReadingPane dùng Outlook × VuaOffice icon header gọn gàng, không ép tiêu đề / chồng 2 thanh AI
    expect(readingCode).not.toContain('reading-header-top')
    expect(readingCode).not.toContain('reading-ai-summary-trigger')
    expect(readingCode).toContain('reading-subject-row')
    expect(readingCode).toContain('outlook-icon-btn')
    expect(readingCode).toContain('Tóm tắt AI')
  })

  it('Case 18: Ribbon & bộ Icon VuaOffice Mail đồng bộ mật độ chuẩn VuaOffice Suite (VuaAI Pro đầu tiên bên trái, nút Đồng bộ ở góc phải, dùng pinnedStroke)', () => {
    const ribbonCode = fs.readFileSync(
      path.join(__dirname, '../src/renderer/src/components/ribbon/MailRibbon.tsx'),
      'utf8',
    )
    const iconsCode = fs.readFileSync(
      path.join(__dirname, '../src/renderer/src/components/common/MailIcons.tsx'),
      'utf8',
    )
    const cssCode = fs.readFileSync(
      path.join(__dirname, '../src/renderer/src/styles/mail-theme.css'),
      'utf8',
    )

    // VuaAI Pro phải nằm TRƯỚC nút Soạn thư (nhóm đầu tiên bên trái giống PDF/Docs)
    const aiIdx = ribbonCode.indexOf('VuaAI Pro')
    const composeIdx = ribbonCode.indexOf('<span>Soạn thư</span>')
    expect(aiIdx).toBeGreaterThan(-1)
    expect(composeIdx).toBeGreaterThan(aiIdx)

    // Nút Đồng bộ nằm cụm bên phải thanh tiêu đề ribbon (ribbon-tabs-right + ribbon-sync-btn)
    expect(ribbonCode).toContain('ribbon-tabs-right')
    expect(ribbonCode).toContain('ribbon-sync-btn')
    expect(ribbonCode).toContain('className="ai-feature-icon"')
    expect(ribbonCode).toContain('<IconAiSummarize')
    expect(ribbonCode).toContain('<IconAiDraft')

    // MailIcons dùng pinnedStroke giống VuaOffice PDF và không hardcode #0077cd
    expect(iconsCode).not.toContain('#0077cd')
    expect(iconsCode).toContain('export function pinnedStroke(')
    expect(iconsCode).toContain('export const IconAiSummarize')
    expect(iconsCode).toContain('export const IconAiDraft')
    expect(iconsCode).toContain('export const IconMinus')

    // CSS Ribbon khớp thông số VuaOffice Suite
    expect(cssCode).toContain('.ai-feature-icon')
    expect(cssCode).toContain('color: var(--color-brand-secondary);')
    expect(cssCode).toContain('.ribbon-tabs-right')
  })

  it('Case 19: ComposeModal có nút Minimize (Thu nhỏ xuống góc) không chặn thao tác nền và dùng token chuẩn theme', () => {
    const composeCode = fs.readFileSync(
      path.join(__dirname, '../src/renderer/src/components/compose/ComposeModal.tsx'),
      'utf8',
    )
    const cssCode = fs.readFileSync(
      path.join(__dirname, '../src/renderer/src/styles/mail-theme.css'),
      'utf8',
    )

    expect(composeCode).toContain('const [isMinimized, setIsMinimized] = useState(false)')
    expect(composeCode).toContain('compose-minimized-dock')
    expect(composeCode).toContain('Thu nhỏ xuống góc để làm việc khác')
    expect(composeCode).toContain("display: isMinimized ? 'none' : 'flex'")
    expect(cssCode).toContain('.compose-minimized-dock')
    expect(cssCode).toContain('.compose-dock-badge.is-ai')
  })

  it('Case 20: Tệp đính kèm tự động nhận diện định dạng (Word/Excel/PowerPoint/PDF/MD/HTML/JSON/TXT/Ảnh/EML/ZIP/Video/Audio + MIME fallback) và gắn AttachmentFileIcon đồng bộ trên ReadingPane, ComposeModal, AiPanel', () => {
    // 1. Theo đuôi file (kể cả viết hoa và tên file phức tạp)
    expect(resolveAttachmentFileKind('KGC_Bao_Cao_Cong_Viec - Tuan 49 (1.12-4.12).pdf')).toBe('pdf')
    expect(resolveAttachmentFileKind('HOP_DONG_2026.PDF')).toBe('pdf')
    expect(resolveAttachmentFileKind('Ke hoach Marketing.docx')).toBe('word')
    expect(resolveAttachmentFileKind('Bien ban.doc')).toBe('word')
    expect(resolveAttachmentFileKind('BANG CHAM CONG.xlsx')).toBe('excel')
    expect(resolveAttachmentFileKind('Bao_cao_doanh_thu.csv')).toBe('excel')
    expect(resolveAttachmentFileKind('PitchDeck.pptx')).toBe('powerpoint')
    expect(resolveAttachmentFileKind('README.md')).toBe('markdown')
    expect(resolveAttachmentFileKind('invoice.html')).toBe('html')
    expect(resolveAttachmentFileKind('config.json')).toBe('json')
    expect(resolveAttachmentFileKind('notes.txt')).toBe('text')
    expect(resolveAttachmentFileKind('banner.webp')).toBe('image')
    expect(resolveAttachmentFileKind('forwarded.eml')).toBe('eml')
    expect(resolveAttachmentFileKind('backup.zip')).toBe('archive')
    expect(resolveAttachmentFileKind('demo.mp4')).toBe('video')
    expect(resolveAttachmentFileKind('recording.mp3')).toBe('audio')
    expect(resolveAttachmentFileKind('unknown.bin')).toBe('generic')

    // 2. Fallback theo MIME type khi tên file không có đuôi
    expect(resolveAttachmentFileKind('tai-lieu-khong-duoi', 'application/pdf')).toBe('pdf')
    expect(
      resolveAttachmentFileKind(
        'bao-cao',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      ),
    ).toBe('word')
    expect(
      resolveAttachmentFileKind(
        'bang-tinh',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      ),
    ).toBe('excel')
    expect(
      resolveAttachmentFileKind(
        'trinh-chieu',
        'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      ),
    ).toBe('powerpoint')
    expect(resolveAttachmentFileKind('image-raw', 'image/png')).toBe('image')
    expect(resolveAttachmentFileKind('mail-raw', 'message/rfc822')).toBe('eml')

    // 3. Cả 3 bề mặt hiển thị tệp đính kèm trong VuaOffice Mail đều dùng AttachmentFileIcon
    const readingCode = fs.readFileSync(
      path.join(__dirname, '../src/renderer/src/components/detail/ReadingPane.tsx'),
      'utf8',
    )
    const composeCode = fs.readFileSync(
      path.join(__dirname, '../src/renderer/src/components/compose/ComposeModal.tsx'),
      'utf8',
    )
    const aiPanelCode = fs.readFileSync(
      path.join(__dirname, '../src/renderer/src/components/ai/AiPanel.tsx'),
      'utf8',
    )
    expect(readingCode).toContain('<AttachmentFileIcon')
    expect(composeCode).toContain('<AttachmentFileIcon')
    expect(aiPanelCode).toContain('<AttachmentFileIcon')

    // 4. Đủ 9 asset SVG chuẩn từ VuaOffice Shell nằm trong apps/mail/src/renderer/src/assets/file-types/
    for (const file of [
      'file-docx.svg',
      'file-xlsx.svg',
      'file-pptx.svg',
      'file-pdf.svg',
      'file-md.svg',
      'file-html.svg',
      'file-json.svg',
      'file-txt.svg',
      'file-screenshots.svg',
    ]) {
      expect(
        fs.existsSync(path.join(__dirname, '../src/renderer/src/assets/file-types', file)),
      ).toBe(true)
    }
  })
})
