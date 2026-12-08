import { describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import type {
  CalendarEvent,
  ContactInfo,
  EmailMessage,
  MailNote,
  TodoItem,
} from '../src/shared/types'
import { SQLiteMailStorage } from '../src/main/db/sqlite-storage'
import { computeThreadFindSummary, countTextMatches } from '../src/shared/mail-batch24-utils'
import { getFolderBadgeCount } from '../src/renderer/src/components/sidebar/FolderTree'
import {
  decodeHtmlEntities,
  extractFreeSearchTerms,
  getEmailSearchMatchBadges,
  matchesAdvancedSearch,
  matchesStructuredSearchOperators,
  normalizeSearchText,
  searchAnything,
} from '../src/renderer/src/utils/mail-search-thread'

const MAIL_ROOT = path.resolve(__dirname, '..')
const CSS_PATH = path.join(MAIL_ROOT, 'src/renderer/src/styles/mail-theme.css')
const RENDERER_SRC = path.join(MAIL_ROOT, 'src/renderer/src')

function walkTsx(dir: string, out: string[] = []): string[] {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name)
    if (ent.isDirectory()) walkTsx(full, out)
    else if (ent.name.endsWith('.tsx')) out.push(full)
  }
  return out
}

function makeEmail(overrides: Partial<EmailMessage>): EmailMessage {
  return {
    id: 'msg-1',
    accountId: 'acc-1',
    folderId: 'inbox-1',
    subject: 'Báo cáo tài chính',
    senderName: 'Nguyễn Văn A',
    senderEmail: 'a@example.com',
    recipientEmails: ['admin@activesolution.vn'],
    snippet: 'Xin gửi anh báo cáo',
    dateIso: '2026-12-08T09:00:00.000Z',
    isRead: true,
    isStarred: false,
    hasAttachments: false,
    ...overrides,
  }
}

describe('VuaOffice Mail — Layout CSS Parity & Security Invariants', () => {
  const css = fs.readFileSync(CSS_PATH, 'utf8')

  it('1. không còn static CSS class nào bị thiếu trên toàn bộ Mail TSX', () => {
    const defined = new Set<string>()
    for (const m of css.matchAll(/\.([a-zA-Z_-][a-zA-Z0-9_-]*)/g)) {
      defined.add(m[1])
    }
    const missing: Array<{ file: string; cls: string }> = []
    for (const file of walkTsx(RENDERER_SRC)) {
      const src = fs.readFileSync(file, 'utf8')
      for (const m of src.matchAll(/className\s*=\s*"([^"]+)"/g)) {
        for (const c of m[1].trim().split(/\s+/)) {
          if (c && !defined.has(c)) {
            missing.push({ file: path.relative(MAIL_ROOT, file), cls: c })
          }
        }
      }
    }
    expect(missing).toEqual([])
  })

  it('2. ComposeModal có đầy đủ layout flex/canvas/footer chống vỡ toolbar', () => {
    expect(css).toMatch(/\.compose-toolbar\s*\{[^}]*display:\s*flex/s)
    expect(css).toMatch(/\.compose-tb-anchor\s*\{[^}]*display:\s*inline-flex/s)
    expect(css).toMatch(/\.compose-editor-paper\s*\{[^}]*min-height:\s*220px/s)
    expect(css).toMatch(/\.compose-footer\s*\{[^}]*display:\s*flex/s)
    expect(css).toMatch(/\.compose-mailtips-banner\s*\{[^}]*padding:/s)
  })

  it('3. MailList giữ .mail-thread-badge 1 dòng & overlay checkbox lên avatar', () => {
    expect(css).toMatch(/\.mail-thread-badge\s*\{[^}]*white-space:\s*nowrap/s)
    expect(css).toMatch(/\.mail-thread-badge\s*\{[^}]*flex-shrink:\s*0/s)
    expect(css).toMatch(/\.msg-card-avatar-slot\s*\{[^}]*position:\s*relative/s)
    expect(css).toMatch(/\.msg-card-checkbox\s*\{[^}]*position:\s*absolute/s)
  })

  it('4. ReadingPane style .thread-mini-btn và ẩn banner SPF/DKIM/DMARC khi toàn unknown', () => {
    expect(css).toMatch(/\.thread-mini-btn\s*\{[^}]*border-radius:/s)
    const rpSrc = fs.readFileSync(
      path.join(RENDERER_SRC, 'components/detail/ReadingPane.tsx'),
      'utf8',
    )
    expect(rpSrc).toContain("!== 'unknown'")
    expect(rpSrc).toContain("securityAnalysis.riskLevel !== 'safe'")
  })

  it('5. EmailHtmlFrame giữ nguyên sandbox chỉ allow-same-origin, tuyệt đối không có allow-scripts', () => {
    const frameSrc = fs.readFileSync(
      path.join(RENDERER_SRC, 'components/detail/EmailHtmlFrame.tsx'),
      'utf8',
    )
    expect(frameSrc).toContain('sandbox="allow-same-origin"')
    expect(frameSrc).not.toMatch(/sandbox\s*=\s*["'][^"']*allow-scripts/i)
  })

  it('6. Smart Search & Modern UI block trong mail-theme.css không dùng raw hex/rgb', () => {
    const marker = '/* ==========================================================================\n   Modern Tech UI System'
    const idx = css.indexOf(marker)
    expect(idx).toBeGreaterThan(0)
    const modernSection = css.slice(idx)
    expect(modernSection).not.toMatch(/#[0-9a-fA-F]{3,8}\b/)
    expect(modernSection).not.toMatch(/\brgba?\s*\(/)
  })

  it('7. decodeHtmlEntities giải mã chính xác snippet tiếng Việt chứa HTML entities', () => {
    expect(
      decodeHtmlEntities('K&iacute;nh gửi Qu&yacute; kh&aacute;ch h&agrave;ng &amp; Đối t&aacute;c&nbsp;247'),
    ).toBe('Kính gửi Quý khách hàng & Đối tác 247')
    expect(decodeHtmlEntities('Đơn hàng &#x111;&atilde; giao &#39;OK&#39;')).toBe(
      "Đơn hàng đã giao 'OK'",
    )
  })
})

describe('VuaOffice Mail — Smart Search & Search Anything', () => {
  const sampleEmails: EmailMessage[] = [
    makeEmail({
      id: 'e1',
      folderId: 'inbox-1',
      senderName: 'noreply-dmarc-support',
      senderEmail: 'noreply-dmarc-support@google.com',
      subject: 'Report domain: activesolution.vn Submitter: google.com',
      snippet: 'DMARC aggregate report',
      dateIso: '2026-12-08T06:59:00.000Z',
      isRead: false,
      hasAttachments: true,
      attachments: [
        {
          id: 'att-1',
          filename: 'google.com!activesolution.vn!report.xml.gz',
          mimeType: 'application/gzip',
          sizeBytes: 4200,
        },
      ],
    }),
    makeEmail({
      id: 'e2',
      folderId: 'inbox-1',
      senderName: 'thao.lt',
      senderEmail: 'thao.lt@fedex-partner.vn',
      subject: 'RE: FedEx Vietnam - Hóa đơn & Chứng từ PO 100/26',
      snippet: 'Dear Kế toán, Em gửi chứng từ thanh toán đơn hàng',
      dateIso: '2026-12-08T11:30:00.000Z',
      isRead: true,
      hasAttachments: true,
      attachments: [
        {
          id: 'att-2',
          filename: 'HoaDon_PO_100_26.pdf',
          mimeType: 'application/pdf',
          sizeBytes: 128000,
        },
      ],
    }),
    makeEmail({
      id: 'e3',
      folderId: 'sent-1',
      senderName: 'Khanh Gia',
      senderEmail: 'admin@khanhgia.com',
      subject: 'Fwd: 247Express_Thông báo Lịch Nghỉ Tết Dương Lịch',
      snippet: 'K&iacute;nh gửi Qu&yacute; kh&aacute;ch h&agrave;ng lịch nghỉ',
      dateIso: '2026-12-07T12:07:00.000Z',
      isRead: true,
      flagStatus: 'flagged',
      isStarred: true,
      priority: 'high',
    }),
  ]

  const folderNameById: Record<string, string> = {
    'inbox-1': 'Hộp thư đến',
    'sent-1': 'Đã gửi',
  }

  const contacts: ContactInfo[] = [
    {
      id: 'c1',
      accountId: 'acc-1',
      name: 'Nguyễn Thế Vũ',
      email: 'vu.nt@khanhgia.com',
      company: 'Khanh Gia Corp',
      phone: '0913388893',
    },
  ]

  const events: CalendarEvent[] = [
    {
      id: 'ev1',
      accountId: 'acc-1',
      title: 'Họp chốt hợp đồng điện cáp với Khanh Gia',
      startIso: '2026-12-09T02:00:00.000Z',
      endIso: '2026-12-09T03:00:00.000Z',
      location: 'Phòng họp A - TP.HCM',
      attendees: ['vu.nt@khanhgia.com'],
    },
  ]

  const todos: TodoItem[] = [
    {
      id: 't1',
      accountId: 'acc-1',
      title: 'Kiểm tra hóa đơn FedEx PO 100/26',
      notes: 'Đối chiếu chứng từ hải quan',
      isCompleted: false,
      priority: 'high',
      createdAtIso: '2026-12-08T08:00:00.000Z',
    },
  ]

  const notes: MailNote[] = [
    {
      id: 'n1',
      accountId: 'acc-1',
      title: 'Ghi chú đối soát DMARC',
      content: 'Theo dõi báo cáo từ noreply-dmarc-support hàng tuần',
      color: 'yellow',
      tags: ['security', 'dns'],
      updatedAtIso: '2026-12-08T08:00:00.000Z',
    },
  ]

  it('8. tìm tiếng Việt không dấu (kể cả chữ đ/Đ) và HTML entity trong snippet', () => {
    expect(normalizeSearchText('Hóa đơn & Đơn hàng')).toBe('hoa don & don hang')
    expect(matchesAdvancedSearch(sampleEmails[1], 'hoa don')).toBe(true)
    expect(matchesAdvancedSearch(sampleEmails[1], 'don hang')).toBe(true)
    expect(matchesAdvancedSearch(sampleEmails[2], 'kinh gui quy khach')).toBe(true)
  })

  it('9. lọc từ khóa noreply chính xác, không lọt email không liên quan', () => {
    const res = searchAnything({
      query: 'noreply',
      emails: sampleEmails,
      folderNameById,
      contacts,
      events,
      todos,
      notes,
    })
    expect(res.emails.map((e) => e.id)).toEqual(['e1'])
    expect(res.notes.map((n) => n.id)).toEqual(['n1'])
  })

  it('10. hỗ trợ đầy đủ toán tử from:, file:, in:, is:unread, is:flagged, priority:high, before:, after:', () => {
    expect(matchesAdvancedSearch(sampleEmails[0], 'from:dmarc is:unread has:attachment')).toBe(true)
    expect(matchesAdvancedSearch(sampleEmails[1], 'file:pdf')).toBe(true)
    expect(matchesAdvancedSearch(sampleEmails[0], 'file:pdf')).toBe(false)
    expect(matchesAdvancedSearch(sampleEmails[2], 'in:"da gui" is:flagged priority:high', folderNameById)).toBe(true)
    expect(matchesAdvancedSearch(sampleEmails[2], 'before:2026-12-07')).toBe(true)
    expect(matchesAdvancedSearch(sampleEmails[1], 'after:2026-12-08')).toBe(true)
    expect(matchesAdvancedSearch(sampleEmails[2], 'after:2026-12-08')).toBe(false)
  })

  it('11. kết hợp toán tử với FTS5 vẫn cưỡng chế chặt chẽ toán tử (không lọt thư đã đọc)', () => {
    const ftsSet = new Set(['e1', 'e2', 'e3'])
    const res = searchAnything({
      query: 'is:unread noreply',
      emails: sampleEmails,
      ftsMatchedIds: ftsSet,
      folderNameById,
      contacts,
      events,
      todos,
      notes,
    })
    expect(extractFreeSearchTerms('is:unread noreply')).toEqual(['noreply'])
    expect(matchesStructuredSearchOperators(sampleEmails[1], 'is:unread noreply')).toBe(false)
    expect(res.emails.map((e) => e.id)).toEqual(['e1'])
  })

  it('12. Search Anything tìm trực tiếp Tệp đính kèm theo tên file hoặc đuôi .pdf', () => {
    const res = searchAnything({
      query: 'pdf',
      emails: sampleEmails,
      folderNameById,
      contacts,
      events,
      todos,
      notes,
    })
    expect(res.attachments).toHaveLength(1)
    expect(res.attachments[0].filename).toBe('HoaDon_PO_100_26.pdf')
    expect(res.attachments[0].email.id).toBe('e2')
  })

  it('13. Search Anything tìm Danh bạ (tên, email, công ty, số điện thoại)', () => {
    const res = searchAnything({
      query: 'khanh gia',
      emails: sampleEmails,
      folderNameById,
      contacts,
      events,
      todos,
      notes,
    })
    expect(res.contacts.map((c) => c.id)).toEqual(['c1'])
    expect(res.events.map((ev) => ev.id)).toEqual(['ev1'])
    expect(res.emails.map((e) => e.id)).toEqual(['e3'])
  })

  it('14. Search Anything tìm Lịch hẹn theo địa điểm & tiêu đề không dấu', () => {
    const res = searchAnything({
      query: 'hop dong',
      emails: sampleEmails,
      folderNameById,
      contacts,
      events,
      todos,
      notes,
    })
    expect(res.events.map((ev) => ev.id)).toEqual(['ev1'])
  })

  it('15. Search Anything tìm Công việc (To-Do) và Ghi chú (Notes) không dấu', () => {
    const todoHit = searchAnything({
      query: 'hai quan',
      emails: sampleEmails,
      folderNameById,
      contacts,
      events,
      todos,
      notes,
    })
    expect(todoHit.todos.map((t) => t.id)).toEqual(['t1'])

    const noteHit = searchAnything({
      query: 'doi soat',
      emails: sampleEmails,
      folderNameById,
      contacts,
      events,
      todos,
      notes,
    })
    expect(noteHit.notes.map((n) => n.id)).toEqual(['n1'])
  })

  it('16. Search Anything tìm Lệnh nhanh & xếp hạng Email khớp Người gửi/Tiêu đề lên trước khớp Nội dung FTS', () => {
    const actRes = searchAnything({
      query: 'soan thu',
      emails: sampleEmails,
      folderNameById,
      contacts,
      events,
      todos,
      notes,
    })
    expect(actRes.actions.some((a) => a.id === 'compose')).toBe(true)

    const ranked = searchAnything({
      query: 'noreply',
      emails: sampleEmails,
      ftsMatchedIds: new Set(['e1', 'e2']),
      folderNameById,
      contacts,
      events,
      todos,
      notes,
    })
    expect(ranked.emails.map((e) => e.id)).toEqual(['e1', 'e2'])
    expect(getEmailSearchMatchBadges(sampleEmails[0], 'noreply', true)).toContain('Người gửi')
    expect(getEmailSearchMatchBadges(sampleEmails[1], 'noreply', true)).toEqual(['Nội dung'])
  })
})

describe('VuaOffice Mail — Outlook Header, Unified All/Smart Mailbox & Deduplication', () => {
  it('17. ReadingPane dùng Outlook × VuaOffice icon header gọn gàng, MailRibbon bỏ nút Gửi / Nhận lặp ở tab Trang chủ', () => {
    const rpSrc = fs.readFileSync(
      path.join(RENDERER_SRC, 'components/detail/ReadingPane.tsx'),
      'utf8',
    )
    const ribbonSrc = fs.readFileSync(
      path.join(RENDERER_SRC, 'components/ribbon/MailRibbon.tsx'),
      'utf8',
    )
    expect(rpSrc).toContain('reading-subject-row')
    expect(rpSrc).toContain('outlook-icon-btn')
    expect(rpSrc).toContain('reading-outlook-right')
    expect(rpSrc).toContain('thread-outlook-right')
    expect(rpSrc).toContain('!isMultiMessageThread')
    expect(rpSrc).not.toContain('thread-message-quick-actions')
    expect(rpSrc).not.toContain('thread-mini-btn')
    // Tab Trang chủ không lặp lại nút Gửi / Nhận lớn (đã có ribbon-sync-btn ở thanh trên)
    expect(ribbonSrc).toContain('ribbon-sync-btn')
    expect(ribbonSrc).not.toContain('title="Gửi / Nhận thư ngay (F9)"')
  })

  it('18. FolderTree gộp All Mailbox, Favorites & Smart Mailbox thành 1 khối Tất cả tài khoản duy nhất, không tách MỤC YÊU THÍCH hay THƯ MỤC THÔNG MINH riêng', () => {
    const ftSrc = fs.readFileSync(
      path.join(RENDERER_SRC, 'components/sidebar/FolderTree.tsx'),
      'utf8',
    )
    expect(ftSrc).toContain('Tất cả tài khoản')
    expect(ftSrc).toContain('folder-unified-divider')
    expect(ftSrc).toContain('smartFolders.map')
    expect(ftSrc).not.toContain('<span>THƯ MỤC THÔNG MINH</span>')
    expect(ftSrc).not.toContain('MỤC YÊU THÍCH')
  })

  it('19. upsertRemoteFolders không tạo duplicate standard folders khi IMAP trả nhiều alias cùng kind', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vua-mail-dedup-remote-'))
    try {
      const storage = new SQLiteMailStorage(tmpDir)
      const acc = storage.addAccount({
        name: 'Active Admin',
        email: 'admin@activesolution.vn',
        provider: 'imap_smtp',
      })
      const folders = storage.upsertRemoteFolders(acc.id, [
        { name: 'INBOX', remotePath: 'INBOX', kind: 'inbox', specialUse: '\\Inbox' },
        { name: 'Inbox Alias', remotePath: 'INBOX.Inbox', kind: 'inbox' },
        { name: 'Sent', remotePath: 'Sent', kind: 'sent', specialUse: '\\Sent' },
        { name: 'Sent Items', remotePath: 'INBOX.Sent', kind: 'sent' },
        { name: 'Drafts', remotePath: 'Drafts', kind: 'drafts', specialUse: '\\Drafts' },
        { name: 'INBOX.Drafts', remotePath: 'INBOX.Drafts', kind: 'drafts' },
        { name: 'Junk', remotePath: 'Junk', kind: 'junk', specialUse: '\\Junk' },
        { name: 'Spam', remotePath: 'INBOX.Spam', kind: 'junk' },
        { name: 'Trash', remotePath: 'Trash', kind: 'trash', specialUse: '\\Trash' },
        { name: 'Deleted Items', remotePath: 'INBOX.Trash', kind: 'trash' },
        { name: 'Dự án 2026', remotePath: 'INBOX.DuAn2026', kind: 'custom' },
      ])
      const countByKind = (k: string) => folders.filter((f) => f.kind === k).length
      expect(countByKind('inbox')).toBe(1)
      expect(countByKind('sent')).toBe(1)
      expect(countByKind('drafts')).toBe(1)
      expect(countByKind('junk')).toBe(1)
      expect(countByKind('trash')).toBe(1)
      expect(countByKind('custom')).toBe(1)
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true })
    }
  })

  it('20. SqliteMailStorage tự động gộp duplicate standard folders trong DB cũ mà bảo toàn 100% email', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vua-mail-dedup-heal-'))
    try {
      const storeJsonPath = path.join(tmpDir, 'mail-local-store.json')
      fs.writeFileSync(
        storeJsonPath,
        JSON.stringify({
          accounts: [
            {
              id: 'acc_dup',
              name: 'Active Admin',
              email: 'admin@activesolution.vn',
              provider: 'imap_smtp',
              avatarColor: '#0077cd',
              unreadCount: 0,
            },
          ],
          folders: [
            { id: 'f_acc_dup_inbox', accountId: 'acc_dup', name: 'Hộp thư đến', kind: 'inbox', iconName: 'inbox', unreadCount: 0, totalCount: 0, isFavorite: true },
            { id: 'f_dup_inbox_2', accountId: 'acc_dup', name: 'Hộp thư đến', kind: 'inbox', iconName: 'inbox', unreadCount: 0, totalCount: 0, isFavorite: false, remotePath: 'INBOX', specialUse: '\\Inbox' },
            { id: 'f_acc_dup_sent', accountId: 'acc_dup', name: 'Thư đã gửi', kind: 'sent', iconName: 'send', unreadCount: 0, totalCount: 0, isFavorite: true },
            { id: 'f_dup_sent_2', accountId: 'acc_dup', name: 'Thư đã gửi', kind: 'sent', iconName: 'send', unreadCount: 0, totalCount: 0, isFavorite: false, remotePath: 'INBOX.Sent' },
          ],
          emails: [
            makeEmail({ id: 'm_a', accountId: 'acc_dup', folderId: 'f_acc_dup_inbox', subject: 'Thư ở folder 1' }),
            makeEmail({ id: 'm_b', accountId: 'acc_dup', folderId: 'f_dup_inbox_2', subject: 'Thư ở folder 2', previousFolderId: 'f_dup_sent_2' }),
          ],
          bodies: { m_a: '<p>A</p>', m_b: '<p>B</p>' },
          contacts: [],
          events: [],
          todos: [],
          drafts: [],
        }),
        'utf8',
      )

      const storage = new SQLiteMailStorage(tmpDir)
      const folders = storage.getFolders('acc_dup')
      const inboxes = folders.filter((f) => f.kind === 'inbox')
      const sents = folders.filter((f) => f.kind === 'sent')
      expect(inboxes).toHaveLength(1)
      expect(sents).toHaveLength(1)
      expect(inboxes[0].remotePath).toBe('INBOX')
      expect(sents[0].remotePath).toBe('INBOX.Sent')

      const inboxEmails = storage.getEmails(inboxes[0].id)
      expect(inboxEmails.map((e) => e.id).sort()).toEqual(['m_a', 'm_b'])
      const movedEmail = inboxEmails.find((e) => e.id === 'm_b')
      expect(movedEmail?.previousFolderId).toBe(sents[0].id)
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true })
    }
  })

  it('21. ComposeModal có option thu gọn header người nhận, ẩn/hiện thanh định dạng và giới hạn chiều cao khối header để không ép vùng soạn thảo', () => {
    const composeSrc = fs.readFileSync(
      path.join(RENDERER_SRC, 'components/compose/ComposeModal.tsx'),
      'utf8',
    )
    const css = fs.readFileSync(CSS_PATH, 'utf8')
    expect(composeSrc).toContain('headerCollapsed')
    expect(composeSrc).toContain('compose-header-summary')
    expect(composeSrc).toContain('compose-header-fields')
    expect(composeSrc).toContain('toolbarCollapsed')
    expect(composeSrc).toContain('vua_mail_compose_toolbar_collapsed')
    expect(css).toMatch(/\.compose-header-fields\s*\{[^}]*max-height:\s*36vh[^}]*overflow-y:\s*auto/s)
  })

  it('22. ReadingPane có option thu gọn lịch sử thư cũ (>= 2 thư cũ) và nút mở popup cửa sổ riêng cho từng thư trong chuỗi', () => {
    const rpSrc = fs.readFileSync(
      path.join(RENDERER_SRC, 'components/detail/ReadingPane.tsx'),
      'utf8',
    )
    expect(rpSrc).toContain('collapseThreadHistory')
    expect(rpSrc).toContain('vua_mail_thread_collapse_history')
    expect(rpSrc).toContain('thread-history-collapsed-bar')
    expect(rpSrc).toContain('thread-history-inline-bar')
    expect(rpSrc).toContain('collapsibleOlderItems.length >= 2')
    expect(rpSrc).toContain('onOpenInNewWindow(msg.id)')
    expect(rpSrc).toContain('Mở thư này trong cửa sổ riêng (Popup)')
  })

  it('23. MailList đã bỏ thanh hover quick actions trùng lặp (không che ngày giờ hay co hẹp dòng thư khi hover)', () => {
    const css = fs.readFileSync(CSS_PATH, 'utf8')
    const listSrc = fs.readFileSync(
      path.join(RENDERER_SRC, 'components/list/MailList.tsx'),
      'utf8',
    )
    expect(listSrc).not.toContain('mail-hover-actions')
    expect(listSrc).not.toContain('aria-label="Thao tác nhanh thư"')
    expect(css).not.toContain('.mail-hover-actions')
    expect(css).not.toMatch(/\.msg-card:hover\s+\.mail-card-date/)
  })

  it('24. Ô Smart Search và dropdown gợi ý được nới rộng (max-width 920px) tận dụng tốt thanh công cụ', () => {
    const css = fs.readFileSync(CSS_PATH, 'utf8')
    expect(css).toMatch(/\.smart-search-root\s*\{[^}]*max-width:\s*920px/s)
    expect(css).toMatch(/\.smart-search-palette\s*\{[^}]*max-width:\s*min\(920px,\s*90vw\)/s)
  })

  it('25. Thư nháp (drafts) và Hộp thư đi (outbox) hiển thị badge tổng số thư đang có ở cả Tất cả tài khoản, Mục ưa thích và từng tài khoản', () => {
    // 1. Unit check helper getFolderBadgeCount
    expect(getFolderBadgeCount({ kind: 'drafts', unreadCount: 0, totalCount: 5 })).toBe(5)
    expect(getFolderBadgeCount({ kind: 'outbox', unreadCount: 0, totalCount: 2 })).toBe(2)
    expect(getFolderBadgeCount({ kind: 'inbox', unreadCount: 3, totalCount: 10 })).toBe(3)
    expect(getFolderBadgeCount({ kind: 'sent', unreadCount: 0, totalCount: 20 })).toBe(0)

    // 2. Integration check với SQLiteMailStorage (tổng hợp all_accounts + từng tài khoản)
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vua-mail-draft-badge-'))
    try {
      const storage = new SQLiteMailStorage(tmpDir)
      const acc1 = storage.addAccount({ name: 'Acc 1', email: 'a1@example.com', provider: 'imap_smtp' })
      const acc2 = storage.addAccount({ name: 'Acc 2', email: 'a2@example.com', provider: 'imap_smtp' })
      const baselineAllDrafts =
        storage.getFolders('all_accounts').find((f) => f.kind === 'drafts')?.totalCount ?? 0

      storage.saveDraft({
        accountId: acc1.id,
        to: ['x@example.com'],
        subject: 'Nháp 1',
        bodyHtml: '<p>Nội dung 1</p>',
      })
      storage.saveDraft({
        accountId: acc1.id,
        to: ['y@example.com'],
        subject: 'Nháp 2',
        bodyHtml: '<p>Nội dung 2</p>',
      })
      storage.saveDraft({
        accountId: acc2.id,
        to: ['z@example.com'],
        subject: 'Nháp 3',
        bodyHtml: '<p>Nội dung 3</p>',
      })

      const acc1Drafts = storage.getFolders(acc1.id).find((f) => f.kind === 'drafts')!
      const acc2Drafts = storage.getFolders(acc2.id).find((f) => f.kind === 'drafts')!
      const allDrafts = storage.getFolders('all_accounts').find((f) => f.kind === 'drafts')!

      expect(acc1Drafts.unreadCount).toBe(0)
      expect(acc1Drafts.totalCount).toBe(2)
      expect(getFolderBadgeCount(acc1Drafts)).toBe(2)
      expect(getFolderBadgeCount(acc2Drafts)).toBe(1)
      expect(getFolderBadgeCount(allDrafts)).toBe(baselineAllDrafts + 3)
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true })
    }

    // 3. Cả 3 khu vực sidebar trong FolderTree.tsx đều dùng renderFolderBadge(f)
    const ftSrc = fs.readFileSync(
      path.join(RENDERER_SRC, 'components/sidebar/FolderTree.tsx'),
      'utf8',
    )
    const badgeCalls = ftSrc.match(/\{renderFolderBadge\(f\)\}/g) ?? []
    expect(badgeCalls.length).toBe(3)
  })

  it('26. Popup đọc thư nằm gọn trong VuaOffice (in-app modal, không out full màn hình) và ComposeModal có nút Thu gọn ngay tại khối Từ/Đến/Cc/Tiêu đề', () => {
    const appSrc = fs.readFileSync(path.join(RENDERER_SRC, 'App.tsx'), 'utf8')
    const popoutSrc = fs.readFileSync(
      path.join(RENDERER_SRC, 'components/detail/PopoutEmailWindow.tsx'),
      'utf8',
    )
    const mainSrc = fs.readFileSync(path.join(MAIL_ROOT, 'src/main/mail-main.ts'), 'utf8')
    const composeSrc = fs.readFileSync(
      path.join(RENDERER_SRC, 'components/compose/ComposeModal.tsx'),
      'utf8',
    )
    const css = fs.readFileSync(CSS_PATH, 'utf8')

    // App mở PopoutEmailWindow dạng modal trong VuaOffice thay vì cửa sổ OS riêng
    expect(appSrc).toContain('<PopoutEmailWindow')
    expect(appSrc).toContain('setPopoutEmailId(emailId)')
    expect(appSrc).not.toContain('window.vuaMail.openEmailPopup(')
    // PopoutEmailWindow hỗ trợ chế độ modal trong app + nút mở rộng/thu gọn
    expect(popoutSrc).toContain('popout-email-backdrop')
    expect(popoutSrc).toContain('is-modal')
    expect(popoutSrc).toContain('onClose?: () => void')
    // Cửa sổ OS (cho mở file .eml từ Finder) khoá fullscreenable: false
    expect(mainSrc).toContain('fullscreenable: false')
    expect(css).toMatch(/\.popout-email-shell\.is-modal\s*\{[^}]*width:\s*min\(1040px,\s*88vw\)/s)
    // ComposeModal có nút Thu gọn trực tiếp ngay dòng Tiêu đề bên trong khối header
    expect(composeSrc).toContain('compose-header-inline-collapse-btn')
  })

  it('27. Tìm kiếm trong thư (Find in Email) đếm đúng toàn bộ chuỗi hội thoại kể cả thư đang đóng, tự mở thư khớp, điều hướng ↑/↓ và có giao diện chuyên nghiệp', () => {
    // 1. Unit test countTextMatches & computeThreadFindSummary across HTML (có <style>), plain-text và snippet
    expect(countTextMatches('WOUND care & wound healing', 'wound')).toBe(2)
    expect(countTextMatches('Giá (100$) và (100$)', '(100$)')).toBe(2)
    expect(countTextMatches('Anything', '   ')).toBe(0)

    const summary = computeThreadFindSummary(
      [
        {
          id: 'm1_closed_older',
          html: '<style>.wound{color:red}</style><p>Bệnh nhân cần băng WOUND và kiểm tra wound lần 2.</p>',
        },
        {
          id: 'm2_closed_nomatch',
          html: '<p>Cảm ơn anh chị đã xác nhận lịch họp.</p>',
        },
        {
          id: 'm3_closed_plain',
          plainText: 'Nhắc lại mục Wound Dressing và WOUND care.',
        },
        {
          id: 'm4_open_latest',
          html: '<table><tr><td>Wound</td><td>Wound</td><td>Wound</td></tr></table>',
        },
      ],
      'WOUND',
    )

    expect(summary.totalMatches).toBe(7)
    expect(summary.matchingMessageIds).toEqual(['m1_closed_older', 'm3_closed_plain', 'm4_open_latest'])
    expect(summary.perMessageCounts).toEqual({
      m1_closed_older: 2,
      m2_closed_nomatch: 0,
      m3_closed_plain: 2,
      m4_open_latest: 3,
    })
    expect(summary.perMessageOffsets).toEqual({
      m1_closed_older: 0,
      m2_closed_nomatch: 2,
      m3_closed_plain: 2,
      m4_open_latest: 4,
    })

    // 2. ReadingPane dùng computeThreadFindSummary, tự mở thư đóng có match, bỏ ẩn khỏi collapseThreadHistory & có điều hướng
    const readingSrc = fs.readFileSync(
      path.join(RENDERER_SRC, 'components/detail/ReadingPane.tsx'),
      'utf8',
    )
    expect(readingSrc).toContain('computeThreadFindSummary')
    expect(readingSrc).toContain('stepFindMatch')
    expect(readingSrc).toContain('thread-find-match-pill')
    expect(readingSrc).toContain('mail-find-nav-btn')
    expect(readingSrc).toContain('mail-find-input')
    expect(readingSrc).toContain('msgMatchCount === 0')

    // 3. EmailHtmlFrame hỗ trợ activeMatchIndex + scrollIntoView nhưng TUYỆT ĐỐI giữ nguyên sandbox không allow-scripts
    const frameSrc = fs.readFileSync(
      path.join(RENDERER_SRC, 'components/detail/EmailHtmlFrame.tsx'),
      'utf8',
    )
    expect(frameSrc).toContain('activeMatchIndex')
    expect(frameSrc).toContain('syncActiveMark')
    expect(frameSrc).toContain('sandbox="allow-same-origin"')
    expect(frameSrc).not.toContain('sandbox="allow-same-origin allow-scripts"')

    // 4. CSS Find bar dùng semantic tokens, sticky elevated card & focus-within mượt
    const css = fs.readFileSync(CSS_PATH, 'utf8')
    expect(css).toContain('.mail-find-bar:focus-within')
    expect(css).toContain('.mail-find-nav-btn')
    expect(css).toContain('.thread-find-match-pill')
  })

  it('28. Đồng bộ IMAP chống lặp tải lại thư cid:, bỏ qua BODY.PEEK[] cho UID đã có và báo trạng thái hoàn tất từng tài khoản', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vua-mail-imap-dedup-'))
    try {
      const storage = new SQLiteMailStorage(tmpDir)
      const acc = storage.addAccount({
        name: 'Khanh Gia Test',
        email: 'admin@khanhgia.com',
        provider: 'imap_smtp',
      })
      const inboxId = storage.resolveFolderId(acc.id, 'inbox')

      // 1. Thư có cid: nhưng đã lưu đủ inline attachment -> KHÔNG refresh lặp lại
      storage.insertEmailDirectly({
        id: 'imap_khanhgia_101',
        accountId: acc.id,
        folderId: inboxId,
        senderName: 'Supplier',
        senderEmail: 'sales@supplier.com',
        recipientEmails: ['admin@khanhgia.com'],
        subject: 'Báo giá có ảnh chữ ký cid',
        snippet: 'Xin gửi báo giá',
        bodyHtml: '<p>Báo giá <img src="cid:logo1@supplier"></p>',
        plainText: 'Báo giá',
        hasAttachments: true,
        attachments: [
          {
            id: 'att_cid_1',
            filename: 'logo.png',
            mimeType: 'image/png',
            sizeBytes: 16,
            contentId: 'logo1@supplier',
            contentBase64: 'iVBORw0KGgo=',
          },
        ],
        imapUid: 101,
      })
      expect(storage.needsContentRefresh('imap_khanhgia_101')).toBe(false)

      // 2. Thư có cid: nhưng thiếu inline attachment -> cần refresh đúng 1 lần rồi dừng (không loop vô tận)
      storage.insertEmailDirectly({
        id: 'imap_khanhgia_102',
        accountId: acc.id,
        folderId: inboxId,
        senderName: 'Broken Sig',
        senderEmail: 'broken@supplier.com',
        recipientEmails: ['admin@khanhgia.com'],
        subject: 'Chữ ký cid bị thiếu trên server',
        snippet: 'Chào anh',
        bodyHtml: '<p>Chào anh <img src="cid:missing@supplier"></p>',
        plainText: 'Chào anh',
        hasAttachments: false,
        attachments: [],
        imapUid: 102,
      })
      expect(storage.needsContentRefresh('imap_khanhgia_102')).toBe(true)
      expect(storage.getSyncedImapUids(acc.id).has(101)).toBe(true)
      expect(storage.getSyncedImapUids(acc.id).has(102)).toBe(false)

      storage.refreshEmailContent('imap_khanhgia_102', {
        snippet: 'Chào anh',
        bodyHtml: '<p>Chào anh <img src="cid:missing@supplier"></p>',
        plainText: 'Chào anh',
      })
      expect(storage.needsContentRefresh('imap_khanhgia_102')).toBe(false)
      expect(storage.getSyncedImapUids(acc.id).has(102)).toBe(true)
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true })
    }

    // 3. Kiểm chứng dây nối incremental UID FETCH & accountState: 'completed'
    const protoSrc = fs.readFileSync(
      path.join(MAIL_ROOT, 'src/main/network/mail-protocol-client.ts'),
      'utf8',
    )
    const orchSrc = fs.readFileSync(
      path.join(MAIL_ROOT, 'src/main/network/mail-sync-orchestrator.ts'),
      'utf8',
    )
    const appSrc = fs.readFileSync(path.join(RENDERER_SRC, 'App.tsx'), 'utf8')
    expect(protoSrc).toContain("stage = 'fetch_uids'")
    expect(protoSrc).toContain('UID FETCH ${missingUids.join')
    expect(orchSrc).toContain('getSyncedImapUids(acc.id)')
    expect(orchSrc).toContain("accountState: 'completed'")
    expect(appSrc).toContain('progress.accountState ||')
  })

  it('29. Tự chữa lành cache email chứa ký tự lỗi U+FFFD (Outlook NBSP 0xA0) khi khởi động & giữ nguyên raw Buffer từ IMAP/POP3', () => {
    const FFFD = String.fromCharCode(0xfffd)
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vuamail-encoding-heal-'))
    try {
      const storage1 = new SQLiteMailStorage(tmpDir)
      const acc = storage1.addAccount({
        email: 'admin@khanhgia.com',
        name: 'Khanh Gia Admin',
        provider: 'custom_imap',
        imapHost: 'imap.khanhgia.com',
        imapPort: 993,
        smtpHost: 'smtp.khanhgia.com',
        smtpPort: 465,
      })
      const inboxId = `f_${acc.id}_inbox`
      storage1.insertEmailDirectly({
        id: 'imap_imap.khanhgia.com_89',
        accountId: acc.id,
        folderId: inboxId,
        senderName: 'Sealtech Vietnam',
        senderEmail: 'info@sealtech.com.vn',
        recipientEmails: ['vu.nt@khanhgia.com'],
        subject: 'RE: 26.254.NTV - RFQ. Gaskets',
        snippet: `Dear Mr. Vũ, ${FFFD} ${FFFD} ${FFFD} Thời hạn báo giá 15 ngày nhé bạn.`,
        bodyHtml: '<p>Dear Mr. Vũ,</p><p>&nbsp;</p><p>Thời hạn báo giá 15 ngày nhé bạn.</p>',
        plainText: `Dear Mr. Vũ,\r\n\r\n ${FFFD}\r\n\r\nThời hạn báo giá 15 ngày nhé bạn.`,
        imapUid: 89,
      })
      expect(storage1.needsContentRefresh('imap_imap.khanhgia.com_89')).toBe(true)

      // Mở lại SQLiteMailStorage (mô phỏng khởi động lại app) -> sanitizeCachedSnippets tự sửa ngay
      const storage2 = new SQLiteMailStorage(tmpDir)
      const healed = storage2.getEmailById('imap_imap.khanhgia.com_89')
      const healedBody = storage2.getEmailBody('imap_imap.khanhgia.com_89')
      expect(healed?.snippet).toBe('Dear Mr. Vũ, Thời hạn báo giá 15 ngày nhé bạn.')
      expect(healed?.snippet).not.toContain(FFFD)
      expect(healedBody?.plainText).not.toContain(FFFD)
      expect(storage2.needsContentRefresh('imap_imap.khanhgia.com_89')).toBe(false)
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true })
    }

    // Kiểm chứng IMAP & POP3 truyền raw Buffer vào parseEml thay vì ép .toString('utf8') sớm
    const protoSrc = fs.readFileSync(
      path.join(MAIL_ROOT, 'src/main/network/mail-protocol-client.ts'),
      'utf8',
    )
    expect(protoSrc).toContain('const rawEmlBuf = Buffer.from(buf.subarray(pos, pos + litBytes))')
    expect(protoSrc).toContain("const body = rawBuf.subarray(0, end).toString('latin1')")
    expect(protoSrc).toContain("const emlBuf = Buffer.from(eml, 'latin1')")
  })
})
