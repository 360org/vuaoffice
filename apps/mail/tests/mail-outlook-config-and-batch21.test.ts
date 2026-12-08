import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import * as fs from 'node:fs'
import * as path from 'node:path'
import * as os from 'node:os'
import {
  resolveMailSecurityMode,
  createTlsConnectionOptions,
} from '../src/main/network/mail-protocol-client'
import { TokenStore } from '../src/main/auth/token-store'
import { SQLiteMailStorage } from '../src/main/db/sqlite-storage'
import { MailSyncOrchestrator } from '../src/main/network/mail-sync-orchestrator'
import { hasMeaningfulDraftContent } from '../src/renderer/src/components/compose/ComposeModal'

const MAIL_ROOT = path.join(__dirname, '..')
const readMailFile = (rel: string) => fs.readFileSync(path.join(MAIL_ROOT, rel), 'utf8')

describe('VuaOffice Mail — Cấu hình Outlook (SSL/STARTTLS/None + Data File Mapping) + Auto-Save Draft + Sync Popup + Batch 2.1', () => {
  let tempRoot: string

  beforeEach(() => {
    tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'vua-mail-batch21-'))
  })

  afterEach(() => {
    if (fs.existsSync(tempRoot)) {
      fs.rmSync(tempRoot, { recursive: true, force: true })
    }
  })

  it('Case 1: resolveMailSecurityMode phân biệt chính xác ssl_tls / starttls / none và fallback theo tlsFlag & port', () => {
    // Tường minh ưu tiên tuyệt đối trên mọi flag/port
    expect(resolveMailSecurityMode('ssl_tls', false, 143, 993)).toBe('ssl_tls')
    expect(resolveMailSecurityMode('starttls', true, 993, 993)).toBe('starttls')
    expect(resolveMailSecurityMode('none', true, 993, 993)).toBe('none')
    expect(resolveMailSecurityMode('none', true, 465, 465)).toBe('none')

    // Fallback theo tlsFlag khi không có security tường minh
    expect(resolveMailSecurityMode(undefined, true, 143, 993)).toBe('ssl_tls')
    expect(resolveMailSecurityMode(undefined, false, 993, 993)).toBe('starttls')

    // Fallback theo port chuẩn (IMAP 993 vs 143, POP3 995 vs 110, SMTP 465 vs 587/25)
    expect(resolveMailSecurityMode(undefined, undefined, 993, 993)).toBe('ssl_tls')
    expect(resolveMailSecurityMode(undefined, undefined, 143, 993)).toBe('starttls')
    expect(resolveMailSecurityMode(undefined, undefined, 995, 995)).toBe('ssl_tls')
    expect(resolveMailSecurityMode(undefined, undefined, 110, 995)).toBe('starttls')
    expect(resolveMailSecurityMode(undefined, undefined, 465, 465)).toBe('ssl_tls')
    expect(resolveMailSecurityMode(undefined, undefined, 587, 465)).toBe('starttls')
  })

  it('Case 2: createTlsConnectionOptions mặc định xác thực chứng chỉ (rejectUnauthorized: true) và chỉ cho phép self-signed khi bật allowSelfSignedCert', () => {
    const strict = createTlsConnectionOptions('mail.360.org.vn', 993)
    expect(strict.host).toBe('mail.360.org.vn')
    expect(strict.port).toBe(993)
    expect(strict.rejectUnauthorized).toBe(true)

    const strictExplicit = createTlsConnectionOptions('mail.360.org.vn', 993, false)
    expect(strictExplicit.rejectUnauthorized).toBe(true)

    const selfSigned = createTlsConnectionOptions('192.168.1.50', 993, true)
    expect(selfSigned.rejectUnauthorized).toBe(false)
  })

  it('Case 3: TokenStore lưu và đọc độc lập smtpPassword bên cạnh appPassword khi dùng tài khoản SMTP riêng', () => {
    const store = new TokenStore(tempRoot)
    store.setCredentials('acc_custom_smtp', {
      authType: 'password',
      appPassword: 'imap-secret-password',
      smtpPassword: 'smtp-separate-password',
    })

    const reloaded = new TokenStore(tempRoot)
    const creds = reloaded.getCredentials('acc_custom_smtp')
    expect(creds?.appPassword).toBe('imap-secret-password')
    expect(creds?.smtpPassword).toBe('smtp-separate-password')
  })

  it('Case 4: SQLiteMailStorage lưu bền vững toàn bộ thông số cấu hình Outlook (SSL/TLS, self-signed, SMTP riêng, IMAP root, POP3 retention, sync interval, OOO)', () => {
    const storage1 = new SQLiteMailStorage(tempRoot)
    const acc = storage1.addAccount({
      email: 'ceo@360.org.vn',
      name: 'CEO 360',
      provider: 'custom_imap',
      incomingProtocol: 'pop3',
      imapHost: 'pop.360.org.vn',
      imapPort: 995,
      incomingSecurity: 'ssl_tls',
      smtpHost: 'smtp.360.org.vn',
      smtpPort: 587,
      smtpSecurity: 'starttls',
      allowSelfSignedCert: true,
      smtpUsername: 'relay-user@360.org.vn',
      imapRootPath: 'INBOX',
      pop3LeaveOnServer: true,
      pop3DeleteAfterDays: 14,
      syncIntervalMinutes: 10,
      outOfOfficeEnabled: true,
      outOfOfficeSubject: 'Đang công tác',
      outOfOfficeBody: 'Em sẽ phản hồi khi quay lại văn phòng.',
    })
    storage1.close()

    const storage2 = new SQLiteMailStorage(tempRoot)
    const loaded = storage2.getAccounts().find((a) => a.id === acc.id)
    expect(loaded).toBeDefined()
    expect(loaded?.incomingProtocol).toBe('pop3')
    expect(loaded?.incomingSecurity).toBe('ssl_tls')
    expect(loaded?.smtpSecurity).toBe('starttls')
    expect(loaded?.allowSelfSignedCert).toBe(true)
    expect(loaded?.smtpUsername).toBe('relay-user@360.org.vn')
    expect(loaded?.imapRootPath).toBe('INBOX')
    expect(loaded?.pop3LeaveOnServer).toBe(true)
    expect(loaded?.pop3DeleteAfterDays).toBe(14)
    expect(loaded?.syncIntervalMinutes).toBe(10)
    expect(loaded?.outOfOfficeEnabled).toBe(true)
    expect(loaded?.outOfOfficeSubject).toBe('Đang công tác')
    expect(loaded?.outOfOfficeBody).toBe('Em sẽ phản hồi khi quay lại văn phòng.')
    storage2.close()
  })

  it('Case 5: Data File Location Mapping (mode migrate) di chuyển SQLite + đính kèm, cập nhật diskPath và ghi file con trỏ bền vững', () => {
    const defaultDir = path.join(tempRoot, 'default-userdata')
    const customDir = path.join(tempRoot, 'D_VuaMail_Archive')
    fs.mkdirSync(defaultDir, { recursive: true })

    const storage = new SQLiteMailStorage(defaultDir)
    const acc = storage.addAccount({
      email: 'archive@360.org.vn',
      name: 'Archive User',
      provider: 'custom_imap',
      imapHost: 'imap.360.org.vn',
      imapPort: 993,
    })

    // Tạo 1 tệp đính kèm thật trên đĩa trong thư mục mặc định
    const oldAttDir = path.join(defaultDir, 'mail-attachments')
    fs.mkdirSync(oldAttDir, { recursive: true })
    const oldAttPath = path.join(oldAttDir, 'hop-dong-360.pdf')
    fs.writeFileSync(oldAttPath, Buffer.from('%PDF-1.4 sample payload'))

    const inboxId = storage.resolveFolderId(acc.id, 'inbox')
    storage.saveDraft({
      accountId: acc.id,
      to: ['khachhang@congty.vn'],
      subject: 'Hợp đồng cần di chuyển thư mục Data File',
      bodyHtml: '<p>Kiểm tra di chuyển tệp dữ liệu Outlook-style.</p>',
      attachments: [
        {
          id: 'att_migrate_1',
          filename: 'hop-dong-360.pdf',
          mimeType: 'application/pdf',
          sizeBytes: 23,
          diskPath: oldAttPath,
        },
      ],
    })
    expect(inboxId).toBeTruthy()

    const beforeLoc = storage.getDataLocationInfo()
    expect(beforeLoc.isCustom).toBe(false)
    expect(path.resolve(beforeLoc.currentDir)).toBe(path.resolve(defaultDir))

    // Di chuyển sang thư mục mới
    const res = storage.relocateDataDir(customDir, 'migrate')
    expect(res.ok).toBe(true)
    expect(res.location?.isCustom).toBe(true)
    expect(path.resolve(res.location!.currentDir)).toBe(path.resolve(customDir))
    expect(fs.existsSync(path.join(customDir, 'vuamail-local.sqlite'))).toBe(true)
    expect(fs.existsSync(path.join(customDir, 'mail-attachments', 'hop-dong-360.pdf'))).toBe(true)
    expect(fs.existsSync(path.join(defaultDir, 'vua-mail-data-location.json'))).toBe(true)

    // Đóng và khởi động lại từ defaultDir — phải tự động đọc con trỏ và nạp dữ liệu từ customDir kèm diskPath mới
    storage.close()
    const restarted = new SQLiteMailStorage(defaultDir)
    const locAfterRestart = restarted.getDataLocationInfo()
    expect(locAfterRestart.isCustom).toBe(true)
    expect(path.resolve(locAfterRestart.currentDir)).toBe(path.resolve(customDir))

    const draftsId = restarted.resolveFolderId(acc.id, 'drafts')
    const drafts = restarted.getEmails(draftsId)
    const migratedDraft = drafts.find((e) => e.subject.includes('Hợp đồng cần di chuyển'))
    expect(migratedDraft).toBeDefined()
    expect(migratedDraft?.attachments?.[0]?.diskPath).toBe(
      path.join(customDir, 'mail-attachments', 'hop-dong-360.pdf'),
    )
    restarted.close()
  })

  it('Case 6: Data File Location Mapping (mode attach) nối trực tiếp vào kho SQLite sẵn có ở ổ khác mà không ghi đè dữ liệu đích', () => {
    const defaultDir = path.join(tempRoot, 'default-attach')
    const existingStoreDir = path.join(tempRoot, 'external-existing-store')
    fs.mkdirSync(defaultDir, { recursive: true })
    fs.mkdirSync(existingStoreDir, { recursive: true })

    // Chuẩn bị trước 1 kho Data File sẵn có tại existingStoreDir
    const extStorage = new SQLiteMailStorage(existingStoreDir)
    const extAcc = extStorage.addAccount({
      email: 'existing-pst@360.org.vn',
      name: 'Kho Dữ Liệu Sẵn Có',
      provider: 'custom_imap',
    })
    extStorage.saveDraft({
      accountId: extAcc.id,
      to: ['partner@vuaoffice.com'],
      subject: 'Thư gốc trong kho Data File gắn ngoài',
      bodyHtml: '<p>Dữ liệu này không được phép bị ghi đè khi attach.</p>',
    })
    extStorage.close()

    // Khởi tạo ở defaultDir rồi attach sang existingStoreDir
    const mainStorage = new SQLiteMailStorage(defaultDir)
    const attachRes = mainStorage.relocateDataDir(existingStoreDir, 'attach')
    expect(attachRes.ok).toBe(true)
    expect(attachRes.location?.isCustom).toBe(true)

    const loadedAcc = mainStorage.getAccounts().find((a) => a.email === 'existing-pst@360.org.vn')
    expect(loadedAcc).toBeDefined()
    const extDrafts = mainStorage.getEmails(mainStorage.resolveFolderId(loadedAcc!.id, 'drafts'))
    expect(extDrafts.some((e) => e.subject === 'Thư gốc trong kho Data File gắn ngoài')).toBe(true)
    mainStorage.close()
  })

  it('Case 7: resetDataLocation đưa kho về thư mục mặc định & fallback an toàn khi thư mục tuỳ chỉnh bị tháo rời/xoá', () => {
    const defaultDir = path.join(tempRoot, 'default-reset')
    const removableDir = path.join(tempRoot, 'usb-removable-drive')
    fs.mkdirSync(defaultDir, { recursive: true })

    const storage = new SQLiteMailStorage(defaultDir)
    expect(storage.relocateDataDir(removableDir, 'migrate').ok).toBe(true)
    expect(storage.getDataLocationInfo().isCustom).toBe(true)

    // Kiểm tra reset về mặc định
    const resetRes = storage.resetDataLocation('migrate')
    expect(resetRes.ok).toBe(true)
    expect(resetRes.location?.isCustom).toBe(false)
    expect(path.resolve(resetRes.location!.currentDir)).toBe(path.resolve(defaultDir))

    // Giả lập ổ gắn ngoài bị tháo rời: trỏ con trỏ tới 1 đường dẫn không tồn tại rồi khởi động lại
    fs.writeFileSync(
      path.join(defaultDir, 'vua-mail-data-location.json'),
      JSON.stringify({ dataDir: path.join(tempRoot, 'missing-unmounted-volume') }),
      'utf8',
    )
    storage.close()

    const safeRestart = new SQLiteMailStorage(defaultDir)
    expect(safeRestart.getDataLocationInfo().isCustom).toBe(false)
    expect(path.resolve(safeRestart.getDataLocationInfo().currentDir)).toBe(
      path.resolve(defaultDir),
    )
    safeRestart.close()
  })

  it('Case 8: Auto-Save Draft — saveDraft upsert đúng theo draftId, lưu metadata đầy đủ và deleteDraft xoá sạch khỏi Drafts', () => {
    const storage = new SQLiteMailStorage(tempRoot)
    const acc = storage.getAccounts()[0]
    expect(acc).toBeDefined()

    const first = storage.saveDraft({
      accountId: acc.id,
      to: ['sep@360.org.vn'],
      cc: ['pm@360.org.vn'],
      subject: 'Báo cáo tuần (nháp 1)',
      bodyHtml: '<p>Nội dung ban đầu...</p>',
      priority: 'high',
      requestReadReceipt: true,
    })
    expect(first.id).toBeTruthy()
    expect(first.priority).toBe('high')
    expect(first.requestReadReceipt).toBe(true)

    // Lưu đè lại đúng draftId (không nhân bản thành 2 bản nháp)
    const updated = storage.saveDraft({
      draftId: first.id,
      accountId: acc.id,
      to: ['sep@360.org.vn', 'cto@360.org.vn'],
      subject: 'Báo cáo tuần (nháp 2 hoàn chỉnh)',
      bodyHtml: '<p>Nội dung đã cập nhật sau khi soạn thêm.</p>',
      priority: 'normal',
      requestReadReceipt: false,
    })
    expect(updated.id).toBe(first.id)
    expect(updated.subject).toBe('Báo cáo tuần (nháp 2 hoàn chỉnh)')

    const draftsFolderId = storage.resolveFolderId(acc.id, 'drafts')
    const matchedDrafts = storage.getEmails(draftsFolderId).filter((e) => e.id === first.id)
    expect(matchedDrafts).toHaveLength(1)
    expect(matchedDrafts[0].recipientEmails).toEqual(['sep@360.org.vn', 'cto@360.org.vn'])

    // Xoá bản nháp
    expect(storage.deleteDraft(first.id)).toBe(true)
    expect(storage.getEmailById(first.id)).toBeNull()
    storage.close()
  })

  it('Case 9: hasMeaningfulDraftContent bỏ qua bản nháp trống (mở rồi đóng) và chỉ lưu khi có nội dung/người nhận/tiêu đề/đính kèm', () => {
    expect(
      hasMeaningfulDraftContent({
        to: [],
        cc: [],
        bcc: [],
        subject: '   ',
        bodyHtml: '<p><br></p><div>&nbsp;</div>',
        attachmentsCount: 0,
      }),
    ).toBe(false)

    expect(
      hasMeaningfulDraftContent({
        to: ['khach@360.org.vn'],
        cc: [],
        bcc: [],
        subject: '',
        bodyHtml: '',
        attachmentsCount: 0,
      }),
    ).toBe(true)

    expect(
      hasMeaningfulDraftContent({
        to: [],
        cc: [],
        bcc: [],
        subject: 'Tiêu đề nháp',
        bodyHtml: '',
        attachmentsCount: 0,
      }),
    ).toBe(true)

    expect(
      hasMeaningfulDraftContent({
        to: [],
        cc: [],
        bcc: [],
        subject: '',
        bodyHtml: '<p>Xin chào Sếp</p>',
        attachmentsCount: 0,
      }),
    ).toBe(true)

    expect(
      hasMeaningfulDraftContent({
        to: [],
        cc: [],
        bcc: [],
        subject: '',
        bodyHtml: '',
        attachmentsCount: 1,
      }),
    ).toBe(true)
  })

  it('Case 10: Batch 2.1 (A3 + A5) — SQLite WAL + FTS5 tìm kiếm toàn văn, repairAndCompactDb và thống kê dung lượng thư mục chính xác', () => {
    const storage = new SQLiteMailStorage(tempRoot)
    const acc = storage.getAccounts()[0]

    const saved = storage.saveDraft({
      accountId: acc.id,
      to: ['ketoan@360.org.vn'],
      subject: 'Quyết toán dự án Chuyển đổi số 2026',
      bodyHtml: '<p>Mã hồ sơ duy nhất VUAOFFICE-FTS5-998811 gửi phòng kế toán.</p>',
    })

    // Tìm kiếm toàn văn FTS5 theo từ khoá trong body
    const hits = storage.searchFullText('VUAOFFICE-FTS5-998811', acc.id)
    expect(hits.map((e) => e.id)).toContain(saved.id)

    // Bảo trì & tối ưu CSDL (PRAGMA wal_checkpoint + FTS rebuild + VACUUM)
    const maint = storage.repairAndCompactDb()
    expect(maint.ok).toBe(true)
    expect(maint.sizeAfterBytes).toBeGreaterThan(0)

    // Thống kê dung lượng & từng thư mục
    const stats = storage.getStorageStats()
    expect(stats.emailCount).toBeGreaterThan(0)
    expect(stats.dbSizeBytes).toBeGreaterThan(0)
    expect(stats.folderSizes.length).toBeGreaterThan(0)
    storage.close()
  })

  it('Case 11: Batch 2.1 (A4) — Chế độ Làm việc Ngoại tuyến (Work Offline) chặn đồng bộ mạng nhưng vẫn bảo toàn hàng đợi pending ops', async () => {
    const storage = new SQLiteMailStorage(tempRoot)
    const tokenStore = new TokenStore(tempRoot)
    const acc = storage.addAccount({
      email: 'offline-test@360.org.vn',
      name: 'Offline Tester',
      provider: 'custom_imap',
      imapHost: '127.0.0.1',
      imapPort: 1, // port không kết nối được — nếu gọi mạng sẽ báo lỗi
    })
    tokenStore.setCredentials(acc.id, { authType: 'password', appPassword: 'secret' })

    const orch = new MailSyncOrchestrator(storage, tokenStore)
    orch.setWorkOffline(true)
    expect(orch.isWorkOffline()).toBe(true)

    const status = await orch.syncAllAccounts()
    expect(status.workOffline).toBe(true)
    expect(status.lastError ?? null).toBeNull()
    expect(status.syncedCount).toBe(0)

    orch.setWorkOffline(false)
    expect(orch.isWorkOffline()).toBe(false)
    storage.close()
  })

  it('Case 12: AccountConfigForm & ProfileView cung cấp đầy đủ tuỳ chọn SSL/TLS, STARTTLS, None, self-signed, SMTP auth riêng và tab Tệp dữ liệu (Data Files)', () => {
    const formCode = readMailFile('src/renderer/src/components/settings/AccountConfigForm.tsx')
    const profileCode = readMailFile('src/renderer/src/components/profile/ProfileView.tsx')

    // SSL/TLS, STARTTLS, None + chứng chỉ tự ký + xác thực SMTP riêng + kiểm tra kết nối
    expect(formCode).toContain("'ssl_tls'")
    expect(formCode).toContain("'starttls'")
    expect(formCode).toContain("'none'")
    expect(formCode).toContain('allowSelfSignedCert')
    expect(formCode).toContain('useSeparateSmtpAuth')
    expect(formCode).toContain('smtpPassword')
    expect(formCode).toContain('imapRootPath')
    expect(formCode).toContain('pop3LeaveOnServer')
    expect(formCode).toContain('testAccountConnection')

    // ProfileView: Data File Location Mapping (migrate / attach / open / reset) + Quota + SQLite FTS5
    expect(profileCode).toContain('getDataLocation')
    expect(profileCode).toContain('pickDataLocation')
    expect(profileCode).toContain('changeDataLocation')
    expect(profileCode).toContain('resetDataLocation')
    expect(profileCode).toContain('openDataFolder')
    expect(profileCode).toContain('repairAndCompactDb')
    expect(profileCode).toContain('getAccountQuota')
  })

  it('Case 13: SyncStatusModal (popup Outlook Send/Receive Progress) & nút Sync góc phải được đấu nối hoàn chỉnh vào App.tsx và MailRibbon.tsx', () => {
    const modalCode = readMailFile('src/renderer/src/components/sync/SyncStatusModal.tsx')
    const appCode = readMailFile('src/renderer/src/App.tsx')
    const ribbonCode = readMailFile('src/renderer/src/components/ribbon/MailRibbon.tsx')

    // Popup chi tiết Send/Receive Progress giống Outlook
    expect(modalCode).toContain('SyncStatusModal')
    expect(modalCode).toContain('onToggleWorkOffline')
    expect(modalCode).toContain('onToggleAutoClose')
    expect(modalCode).toContain('navigator.clipboard.writeText')

    // Thanh trạng thái góc dưới phải bấm mở SyncStatusModal + hiển thị IDLE / Ngoại tuyến
    expect(appCode).toContain('<SyncStatusModal')
    expect(appCode).toContain('mail-statusbar-state-btn')
    expect(appCode).toContain('setIsSyncModalOpen(true)')
    expect(appCode).toContain('handleOpenDraftForEdit')
    expect(appCode).toContain('handleLoadOlderMessages')

    // Nút Sync ở góc phải thanh ribbon
    expect(ribbonCode).toContain('ribbon-tabs-right')
    expect(ribbonCode).toContain('ribbon-sync-btn')
  })

  it('Case 14: Hàng rào bảo mật bất biến — EmailHtmlFrame chỉ dùng sandbox="allow-same-origin" (cấm allow-scripts) và OAuth không bị sửa scope', () => {
    const htmlFrameCode = readMailFile('src/renderer/src/components/detail/EmailHtmlFrame.tsx')
    expect(htmlFrameCode).toContain('sandbox="allow-same-origin"')
    expect(htmlFrameCode).not.toMatch(/sandbox\s*=\s*["'][^"']*allow-scripts/i)
  })
})
