import { describe, it, expect } from 'vitest'
import * as fs from 'node:fs'
import * as path from 'node:path'
import {
  highlightTextInHtml,
  analyzeEmailSecurityHeaders,
  parseSensitivityHeader,
  inspectSmimeAttachments,
  buildRedirectHeaders,
  evaluateMailTips,
  DEFAULT_AUTOCORRECT_RULES,
  applyAutoCorrectToWord,
  predictInlineCompletion,
  checkComposeAccessibility,
  toRfcSensitivityHeader,
  buildSearchQueryFromCriteria,
  matchesSmartFolderCriteria,
  findRedundantEmailsInThread,
  isFollowUpDue,
  resolveAllMailCategories,
  formatHourInTimezone,
  computeFreeBusySlots,
  computeNextTodoRecurrence,
  parseAutoconfigXml,
  filterAccountsByFocusProfile,
} from '../src/shared/mail-batch24-utils'
import type {
  CalendarEvent,
  EmailAccount,
  EmailAttachment,
  EmailMessage,
  FocusProfile,
  MailFolder,
  SmartSearchFolder,
} from '../src/shared/types'

function makeEmail(partial: Partial<EmailMessage> = {}): EmailMessage {
  return {
    id: partial.id || 'msg_1',
    accountId: partial.accountId || 'acc_1',
    folderId: partial.folderId || 'f_inbox',
    threadId: partial.threadId || 'thr_1',
    senderName: partial.senderName || 'Nguyen Van A',
    senderEmail: partial.senderEmail || 'a@vuahethong.com',
    recipientEmails: partial.recipientEmails || ['b@vuahethong.com'],
    subject: partial.subject || 'Báo cáo tuần',
    snippet: partial.snippet || 'Gửi anh báo cáo tuần mới nhất.',
    dateIso: partial.dateIso || '2026-12-08T08:00:00.000Z',
    isRead: partial.isRead ?? false,
    isStarred: partial.isStarred ?? false,
    isImportant: partial.isImportant ?? false,
    hasAttachments: partial.hasAttachments ?? false,
    category: partial.category || 'focused',
    ...partial,
  }
}

describe('Batch 2.4 (B5–H3) Pure Logic & UI Parity Guard', () => {
  it('1. B5 highlightTextInHtml tô sáng text nhưng không phá thẻ HTML hoặc <style>', () => {
    const html = '<style>.report { color: red; }</style><p class="report">Báo cáo Report tuần này</p>'
    const res = highlightTextInHtml(html, 'report', 0)
    expect(res.matchCount).toBe(1)
    expect(res.html).toContain('<style>.report { color: red; }</style>')
    expect(res.html).toContain('<p class="report">')
    expect(res.html).toContain('data-vua-find="0"')
  })

  it('2. B5 highlightTextInHtml xử lý truy vấn rỗng hoặc ký tự regex đặc biệt an toàn', () => {
    const empty = highlightTextInHtml('<p>Hello</p>', '   ')
    expect(empty.matchCount).toBe(0)
    const special = highlightTextInHtml('<p>Giá (100$ + 10%)</p>', '(100$ + 10%)')
    expect(special.matchCount).toBe(1)
  })

  it('3. B6 analyzeEmailSecurityHeaders phân tích SPF/DKIM/DMARC đạt chuẩn (safe)', () => {
    const headers = [
      'Authentication-Results: mx.google.com; spf=pass; dkim=pass; dmarc=pass',
      'Sensitivity: Company-Confidential',
    ].join('\r\n')
    const analysis = analyzeEmailSecurityHeaders(headers, 'ceo@company.com', 'CEO')
    expect(analysis.spf).toBe('pass')
    expect(analysis.dkim).toBe('pass')
    expect(analysis.dmarc).toBe('pass')
    expect(analysis.sensitivity).toBe('confidential')
    expect(analysis.riskLevel).toBe('safe')
    expect(analysis.warnings).toHaveLength(0)
  })

  it('4. B6 analyzeEmailSecurityHeaders phát hiện SPF/DKIM fail, Reply-To lệch miền và giả mạo tên hiển thị', () => {
    const headers = [
      'Authentication-Results: mx.vua.vn; spf=fail; dkim=fail; dmarc=fail',
      'Reply-To: phish@evil.org',
    ].join('\r\n')
    const analysis = analyzeEmailSecurityHeaders(
      headers,
      'noreply@bank.vn',
      'admin@vuahethong.com',
    )
    expect(analysis.riskLevel).toBe('danger')
    expect(analysis.replyToMismatch?.replyToDomain).toBe('evil.org')
    expect(analysis.displayNameSpoof?.displayEmail).toBe('admin@vuahethong.com')
    expect(analysis.warnings.length).toBeGreaterThanOrEqual(3)
  })

  it('5. B6/C6 parseSensitivityHeader & toRfcSensitivityHeader ánh xạ 2 chiều chính xác', () => {
    expect(toRfcSensitivityHeader('confidential')).toBe('Company-Confidential')
    expect(toRfcSensitivityHeader('private')).toBe('Private')
    expect(toRfcSensitivityHeader('personal')).toBe('Personal')
    expect(toRfcSensitivityHeader('normal')).toBeUndefined()
    expect(parseSensitivityHeader('Sensitivity: Private\r\n')).toBe('private')
  })

  it('6. B7 inspectSmimeAttachments nhận diện chữ ký số .p7s và mã hoá .p7m', () => {
    const atts: EmailAttachment[] = [
      { id: 'a1', filename: 'smime.p7s', contentType: 'application/pkcs7-signature', sizeBytes: 1024 },
      { id: 'a2', filename: 'secret.p7m', contentType: 'application/pkcs7-mime', sizeBytes: 2048 },
    ]
    const info = inspectSmimeAttachments(atts)
    expect(info.isSigned).toBe(true)
    expect(info.isEncrypted).toBe(true)
    expect(info.signatureAttachment?.id).toBe('a1')
  })

  it('7. C3 buildRedirectHeaders tạo đủ Resent-From / Resent-To / Resent-Date / Resent-Message-ID', () => {
    const hdrs = buildRedirectHeaders(
      makeEmail({ senderEmail: 'partner@external.vn' }),
      'assistant@360.vn',
      ['boss@360.vn'],
    )
    expect(hdrs['Resent-From']).toBe('assistant@360.vn')
    expect(hdrs['Resent-To']).toBe('boss@360.vn')
    expect(hdrs['Resent-Date']).toBeTruthy()
    expect(hdrs['Resent-Message-ID']).toMatch(/^<resent-.+@.+>$/)
    expect(hdrs['X-VuaMail-Redirect-Original-From']).toBe('partner@external.vn')
  })

  it('8. C4 evaluateMailTips cảnh báo người nhận ngoài tổ chức, gửi danh sách lớn và Reply-All từ Bcc', () => {
    const many = Array.from({ length: 16 }, (_, i) => `u${i}@360.org.vn`)
    const tips = evaluateMailTips({
      senderEmail: 'chau@360.org.vn',
      to: [...many, 'partner@external.com'],
      isReplyAllFromBcc: true,
    })
    const codes = tips.map((t) => t.code)
    expect(codes).toContain('external_recipients')
    expect(codes).toContain('large_audience')
    expect(codes).toContain('reply_all_from_bcc')
  })

  it('9. C4 evaluateMailTips KHÔNG cảnh báo người nhận ngoài với tài khoản Gmail cá nhân', () => {
    const tips = evaluateMailTips({
      senderEmail: 'user@gmail.com',
      to: ['friend@yahoo.com'],
    })
    expect(tips.some((t) => t.code === 'external_recipients')).toBe(false)
  })

  it('10. C5 applyAutoCorrectToWord & predictInlineCompletion hoạt động cả mặc định và custom rules', () => {
    expect(DEFAULT_AUTOCORRECT_RULES.length).toBeGreaterThan(5)
    expect(applyAutoCorrectToWord('tks')).toBe('Cảm ơn')
    expect(applyAutoCorrectToWord('k/g', [{ trigger: 'k/g', replacement: 'Kính gửi' }])).toBe('Kính gửi')
    expect(applyAutoCorrectToWord('khong_co')).toBeNull()
    expect(predictInlineCompletion('Xin chào ')).toContain('anh/chị')
    expect(predictInlineCompletion('Nội dung bình thường')).toBe('')
  })

  it('11. C5 checkComposeAccessibility bắt đủ lỗi ảnh thiếu alt, link mơ hồ và bảng thiếu <th>', () => {
    const badHtml =
      '<img src="a.png"><a href="https://example.com">tại đây</a><table><tr><td>1</td></tr></table>'
    const issues = checkComposeAccessibility(badHtml)
    const codes = issues.map((i) => i.code)
    expect(codes).toContain('missing_alt_text')
    expect(codes).toContain('generic_link_text')
    expect(codes).toContain('table_missing_header')
  })

  it('12. D4 buildSearchQueryFromCriteria & matchesSmartFolderCriteria lọc nhiều tiêu chí AND chính xác', () => {
    const folder: SmartSearchFolder = {
      id: 'sf_1',
      name: 'Hoá đơn chưa đọc',
      criteria: [
        { id: 'c1', field: 'from', value: 'ketoan@360.vn' },
        { id: 'c2', field: 'has_attachment', value: 'true' },
        { id: 'c3', field: 'is_unread', value: 'true' },
      ],
      queryText: '',
      updatedAtIso: '2026-12-08T00:00:00.000Z',
    }
    const query = buildSearchQueryFromCriteria(folder.criteria)
    expect(query).toContain('from:ketoan@360.vn')
    expect(query).toContain('has:attachment')
    expect(query).toContain('is:unread')

    const match = makeEmail({ senderEmail: 'ketoan@360.vn', hasAttachments: true, isRead: false })
    const noMatch = makeEmail({ senderEmail: 'ketoan@360.vn', hasAttachments: false, isRead: false })
    expect(matchesSmartFolderCriteria(match, folder)).toBe(true)
    expect(matchesSmartFolderCriteria(noMatch, folder)).toBe(false)
  })

  it('13. D5 findRedundantEmailsInThread chỉ chọn thư cũ đã bị trích dẫn trọn vẹn & không có tệp đính kèm', () => {
    const oldMsg = makeEmail({
      id: 'm_old',
      dateIso: '2026-12-08T08:00:00.000Z',
      hasAttachments: false,
    })
    const oldWithAtt = makeEmail({
      id: 'm_att',
      dateIso: '2026-12-08T08:30:00.000Z',
      hasAttachments: true,
    })
    const latestMsg = makeEmail({
      id: 'm_new',
      dateIso: '2026-12-08T09:00:00.000Z',
      hasAttachments: false,
    })
    const redundant = findRedundantEmailsInThread([
      { email: oldMsg, plainText: 'Chào anh, vui lòng duyệt hợp đồng số 123 sớm giúp em nhé.' },
      { email: oldWithAtt, plainText: 'Đính kèm hợp đồng bản PDF đã ký đóng dấu.' },
      {
        email: latestMsg,
        plainText:
          'Anh đã duyệt rồi nhé!\n> Chào anh, vui lòng duyệt hợp đồng số 123 sớm giúp em nhé.\n> Đính kèm hợp đồng bản PDF đã ký đóng dấu.',
      },
    ])
    expect(redundant).toContain('m_old')
    expect(redundant).not.toContain('m_att')
    expect(redundant).not.toContain('m_new')
  })

  it('14. D6 isFollowUpDue & resolveAllMailCategories kết hợp nhãn mặc định và nhãn tuỳ chỉnh', () => {
    const dueEmail = makeEmail({
      flagStatus: 'flagged',
      followUpReminderIso: '2026-12-08T07:00:00.000Z',
    })
    const completedEmail = makeEmail({
      flagStatus: 'completed',
      followUpReminderIso: '2026-12-08T07:00:00.000Z',
    })
    const now = Date.parse('2026-12-08T09:00:00.000Z')
    expect(isFollowUpDue(dueEmail, now)).toBe(true)
    expect(isFollowUpDue(completedEmail, now)).toBe(false)

    const merged = resolveAllMailCategories([
      {
        id: 'vip_project',
        label: 'Dự án VIP',
        colorVar: 'var(--mail-cat-blue)',
        softBgVar: 'var(--mail-cat-blue-soft)',
      },
    ])
    expect(merged.some((c) => c.id === 'important')).toBe(true)
    expect(merged.some((c) => c.id === 'vip_project' && c.label === 'Dự án VIP')).toBe(true)
  })

  it('15. E3 formatHourInTimezone & computeFreeBusySlots phát hiện xung đột lịch họp chính xác', () => {
    const d = new Date('2026-12-08T02:00:00.000Z')
    expect(formatHourInTimezone(d, 'UTC')).toBe('02:00')
    expect(formatHourInTimezone(d, 'Asia/Tokyo')).toBe('11:00')

    const localStart = new Date(2026, 11, 8, 9, 0, 0).toISOString()
    const localEnd = new Date(2026, 11, 8, 10, 0, 0).toISOString()
    const ev: CalendarEvent = {
      id: 'ev_1',
      accountId: 'acc_1',
      title: 'Họp giao ban',
      startIso: localStart,
      endIso: localEnd,
    }
    const slots = computeFreeBusySlots([ev], '2026-12-08', {
      startHour: 8,
      endHour: 12,
      slotMinutes: 60,
      secondaryTimeZone: 'UTC',
    })
    expect(slots).toHaveLength(4)
    expect(slots[0].status).toBe('free')
    expect(slots[1].status).toBe('busy')
    expect(slots[1].conflictTitles).toContain('Họp giao ban')
    expect(slots[1].secondaryLabel).toBeTruthy()
  })

  it('16. G2 computeNextTodoRecurrence tính đúng hạn kế tiếp theo daily/weekly/monthly/yearly', () => {
    const base = '2026-12-08'
    expect(computeNextTodoRecurrence(base, 'daily')).toBe('2026-12-09')
    expect(computeNextTodoRecurrence(base, 'weekly')).toBe('2026-12-15')
    expect(computeNextTodoRecurrence(base, 'monthly')).toBe('2027-01-08')
    expect(computeNextTodoRecurrence(base, 'yearly')).toBe('2027-12-08')
    expect(computeNextTodoRecurrence(base, 'none')).toBeUndefined()
  })

  it('17. H3 parseAutoconfigXml bóc tách đúng IMAP/SMTP host, port, SSL/STARTTLS từ Mozilla XML', () => {
    const xml = `
      <clientConfig version="1.1">
        <emailProvider id="360.org.vn">
          <displayName>360 CORP Mail</displayName>
          <incomingServer type="imap">
            <hostname>imap.360.org.vn</hostname>
            <port>993</port>
            <socketType>SSL</socketType>
          </incomingServer>
          <outgoingServer type="smtp">
            <hostname>smtp.360.org.vn</hostname>
            <port>587</port>
            <socketType>STARTTLS</socketType>
          </outgoingServer>
        </emailProvider>
      </clientConfig>
    `
    const parsed = parseAutoconfigXml(xml)
    expect(parsed?.found).toBe(true)
    expect(parsed?.displayName).toBe('360 CORP Mail')
    expect(parsed?.imapHost).toBe('imap.360.org.vn')
    expect(parsed?.imapPort).toBe(993)
    expect(parsed?.incomingSecurity).toBe('ssl_tls')
    expect(parsed?.smtpHost).toBe('smtp.360.org.vn')
    expect(parsed?.smtpPort).toBe(587)
    expect(parsed?.smtpSecurity).toBe('starttls')
  })

  it('18. H3 filterAccountsByFocusProfile lọc đúng tài khoản & thư mục theo hồ sơ tập trung', () => {
    const accounts: EmailAccount[] = [
      { id: 'a1', name: 'Work', email: 'w@360.vn', provider: 'imap', color: '#0077cd', unreadCount: 2, isDefault: true },
      { id: 'a2', name: 'Home', email: 'h@gmail.com', provider: 'gmail', color: '#00ce2c', unreadCount: 5, isDefault: false },
    ]
    const folders: MailFolder[] = [
      { id: 'f1', accountId: 'a1', name: 'Inbox', kind: 'inbox', iconName: 'inbox', unreadCount: 2, totalCount: 10 },
      { id: 'f2', accountId: 'a2', name: 'Inbox', kind: 'inbox', iconName: 'inbox', unreadCount: 5, totalCount: 20 },
    ]
    const profile: FocusProfile = { id: 'fp_work', name: 'Công việc', accountIds: ['a1'] }
    const filtered = filterAccountsByFocusProfile(accounts, folders, profile)
    expect(filtered.accounts.map((a) => a.id)).toEqual(['a1'])
    expect(filtered.folders.map((f) => f.id)).toEqual(['f1'])
  })

  it('19. Security Guard: EmailHtmlFrame giữ sandbox="allow-same-origin" và KHÔNG có allow-scripts', () => {
    const frameSrc = fs.readFileSync(
      path.resolve(__dirname, '../src/renderer/src/components/detail/EmailHtmlFrame.tsx'),
      'utf8',
    )
    const sandboxMatch = frameSrc.match(/sandbox\s*=\s*"([^"]*)"/)
    expect(sandboxMatch?.[1]).toBe('allow-same-origin')
    expect(sandboxMatch?.[1]).not.toContain('allow-scripts')
  })

  it('20. UI/Layout Parity Guard: ReadingPane không lặp dải AI strip & đã có overflow menu + cleanDisplayName', () => {
    const readingSrc = fs.readFileSync(
      path.resolve(__dirname, '../src/renderer/src/components/detail/ReadingPane.tsx'),
      'utf8',
    )
    expect(readingSrc).toContain('cleanDisplayName')
    expect(readingSrc).toContain('reading-more-menu')
    expect(readingSrc).not.toContain('reading-ai-strip')
  })
})
