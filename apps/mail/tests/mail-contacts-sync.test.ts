import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { SQLiteMailStorage } from '../src/main/db/sqlite-storage'

const MAIL_ROOT = join(__dirname, '..')

describe('VuaOffice Mail — Account-Synced Contacts (Danh bạ đồng bộ tài khoản)', () => {
  let tmpDir: string
  let storePath: string
  let storage: SQLiteMailStorage

  beforeEach(() => {
    tmpDir = mkdtempSync(join(tmpdir(), 'vuamail-contacts-'))
    storePath = join(tmpDir, 'mail-local-store.json')
    storage = new SQLiteMailStorage(storePath)
  })

  afterEach(() => {
    try {
      rmSync(tmpDir, { recursive: true, force: true })
    } catch {}
  })

  it('1. Trích xuất liên hệ từ thư đến (From, To, Cc) theo đúng tài khoản và loại bỏ địa chỉ của chính tài khoản đó', () => {
    const acc = storage.addAccount({
      email: 'ceo@360.org.vn',
      name: 'Sếp Châu',
      provider: 'custom_imap',
    })
    const inboxId = storage.resolveFolderId(acc.id, 'inbox')

    storage.insertEmailDirectly({
      id: 'm1',
      accountId: acc.id,
      folderId: inboxId,
      senderName: 'Nguyễn Minh Khôi',
      senderEmail: 'khoi.nguyen@partner.vn',
      recipientEmails: ['Sếp Châu <ceo@360.org.vn>', 'Lan Anh <lan.anh@client.com>'],
      ccEmails: ['Support Team <support@vuahethong.com>'],
      subject: 'Hợp đồng Q2',
      snippet: 'Gửi anh hợp đồng',
      dateIso: '2026-12-07T09:00:00.000Z',
      isRead: false,
      isStarred: false,
      category: 'focused',
      bodyHtml: '<p>Gửi anh hợp đồng</p>',
      plainText: 'Gửi anh hợp đồng',
    })

    const count = storage.syncContactsFromEmails(acc.id)
    expect(count).toBe(3)

    const contacts = storage.getContacts(acc.id)
    const emails = contacts.map((c) => c.email)
    expect(emails).toContain('khoi.nguyen@partner.vn')
    expect(emails).toContain('lan.anh@client.com')
    expect(emails).toContain('support@vuahethong.com')
    expect(emails).not.toContain('ceo@360.org.vn')

    const khoi = contacts.find((c) => c.email === 'khoi.nguyen@partner.vn')
    expect(khoi?.name).toBe('Nguyễn Minh Khôi')
    expect(khoi?.company).toBe('partner.vn')
    expect(khoi?.source).toBe('synced_email')
    expect(khoi?.emailCount).toBe(1)
  })

  it('2. Tự động đồng bộ người nhận vào danh bạ ngay khi gọi sendEmail()', () => {
    const acc = storage.addAccount({
      email: 'sales@360.org.vn',
      name: 'Sales 360',
      provider: 'custom_imap',
    })

    storage.sendEmail({
      accountId: acc.id,
      to: ['Khách Hàng A <khach.a@enterprise.vn>'],
      cc: ['ke.toan@enterprise.vn'],
      subject: 'Báo giá',
      bodyHtml: '<p>Gửi báo giá</p>',
    })

    const contacts = storage.getContacts(acc.id)
    expect(contacts.some((c) => c.email === 'khach.a@enterprise.vn' && c.name === 'Khách Hàng A')).toBe(
      true,
    )
    expect(contacts.some((c) => c.email === 'ke.toan@enterprise.vn')).toBe(true)
  })

  it('3. Cô lập danh bạ theo từng tài khoản và hỗ trợ lọc all_accounts vs accountId', () => {
    const acc1 = storage.addAccount({
      email: 'a@360.org.vn',
      name: 'Account A',
      provider: 'google',
    })
    const acc2 = storage.addAccount({
      email: 'b@vuahethong.com',
      name: 'Account B',
      provider: 'microsoft',
    })

    storage.upsertContact({ accountId: acc1.id, name: 'Liên hệ A', email: 'contact.a@gmail.com' })
    storage.upsertContact({ accountId: acc2.id, name: 'Liên hệ B', email: 'contact.b@outlook.com' })

    expect(storage.getContacts(acc1.id).map((c) => c.email)).toEqual(['contact.a@gmail.com'])
    expect(storage.getContacts(acc2.id).map((c) => c.email)).toEqual(['contact.b@outlook.com'])
    expect(storage.getContacts('all_accounts').length).toBeGreaterThanOrEqual(2)
  })

  it('4. Gộp nhiều thư từ cùng 1 liên hệ, cộng dồn emailCount và chọn tên hiển thị tốt nhất', () => {
    const acc = storage.addAccount({
      email: 'me@360.org.vn',
      name: 'Me',
      provider: 'custom_imap',
    })
    const inboxId = storage.resolveFolderId(acc.id, 'inbox')

    storage.insertEmailDirectly({
      id: 'm_old',
      accountId: acc.id,
      folderId: inboxId,
      senderName: 'huong.tran',
      senderEmail: 'huong.tran@acme.vn',
      recipientEmails: ['me@360.org.vn'],
      subject: 'Thư 1',
      snippet: 'Xin chào',
      dateIso: '2026-12-01T08:00:00.000Z',
      isRead: true,
      isStarred: false,
      category: 'focused',
      bodyHtml: '<p>1</p>',
      plainText: '1',
    })
    storage.insertEmailDirectly({
      id: 'm_new',
      accountId: acc.id,
      folderId: inboxId,
      senderName: 'Trần Thu Hương',
      senderEmail: 'HUONG.TRAN@ACME.VN',
      recipientEmails: ['me@360.org.vn'],
      subject: 'Thư 2',
      snippet: 'Cập nhật',
      dateIso: '2026-12-07T10:30:00.000Z',
      isRead: false,
      isStarred: false,
      category: 'focused',
      bodyHtml: '<p>2</p>',
      plainText: '2',
    })

    storage.syncContactsFromEmails(acc.id)
    const contacts = storage.getContacts(acc.id)
    expect(contacts.length).toBe(1)
    expect(contacts[0].name).toBe('Trần Thu Hương')
    expect(contacts[0].emailCount).toBe(2)
    expect(contacts[0].lastContactedIso).toBe('2026-12-07T10:30:00.000Z')
  })

  it('5. Bảo toàn thông tin người dùng đã chỉnh sửa & trạng thái Yêu thích khi đồng bộ lại', () => {
    const acc = storage.addAccount({
      email: 'me@360.org.vn',
      name: 'Me',
      provider: 'custom_imap',
    })
    const inboxId = storage.resolveFolderId(acc.id, 'inbox')
    storage.insertEmailDirectly({
      id: 'm_edit',
      accountId: acc.id,
      folderId: inboxId,
      senderName: 'duc.le',
      senderEmail: 'duc.le@vendor.vn',
      recipientEmails: ['me@360.org.vn'],
      subject: 'Báo giá',
      snippet: 'Hello',
      dateIso: '2026-12-06T08:00:00.000Z',
      isRead: true,
      isStarred: false,
      category: 'focused',
      bodyHtml: '<p>Hi</p>',
      plainText: 'Hi',
    })

    storage.syncContactsFromEmails(acc.id)
    const existing = storage.getContacts(acc.id)[0]
    storage.upsertContact({
      ...existing,
      name: 'Lê Minh Đức (VIP)',
      phone: '+84 909 888 777',
      jobTitle: 'Giám đốc Kỹ thuật',
      isFavorite: true,
      source: 'manual',
    })

    storage.syncContactsFromEmails(acc.id)
    const afterResync = storage.getContacts(acc.id)[0]
    expect(afterResync.name).toBe('Lê Minh Đức (VIP)')
    expect(afterResync.phone).toBe('+84 909 888 777')
    expect(afterResync.jobTitle).toBe('Giám đốc Kỹ thuật')
    expect(afterResync.isFavorite).toBe(true)
  })

  it('6. Xóa liên hệ sẽ không bị hồi sinh khi sync lại từ email, nhưng cho phép thêm lại thủ công', () => {
    const acc = storage.addAccount({
      email: 'me@360.org.vn',
      name: 'Me',
      provider: 'custom_imap',
    })
    const inboxId = storage.resolveFolderId(acc.id, 'inbox')
    storage.insertEmailDirectly({
      id: 'm_spam',
      accountId: acc.id,
      folderId: inboxId,
      senderName: 'Newsletter',
      senderEmail: 'noreply@promo.io',
      recipientEmails: ['me@360.org.vn'],
      subject: 'Sale',
      snippet: '50% off',
      dateIso: '2026-12-07T08:00:00.000Z',
      isRead: true,
      isStarred: false,
      category: 'other',
      bodyHtml: '<p>Sale</p>',
      plainText: 'Sale',
    })

    storage.syncContactsFromEmails(acc.id)
    const target = storage.getContacts(acc.id).find((c) => c.email === 'noreply@promo.io')
    expect(target).toBeTruthy()
    expect(storage.deleteContact(target!.id)).toBe(true)

    storage.syncContactsFromEmails(acc.id)
    expect(storage.getContacts(acc.id).some((c) => c.email === 'noreply@promo.io')).toBe(false)

    // Thêm lại thủ công phải gỡ khỏi danh sách đã xóa
    const reAdded = storage.upsertContact({
      accountId: acc.id,
      name: 'Promo Contact',
      email: 'noreply@promo.io',
    })
    expect(reAdded.email).toBe('noreply@promo.io')
    expect(storage.getContacts(acc.id).some((c) => c.email === 'noreply@promo.io')).toBe(true)
  })

  it('7. Xóa tài khoản email tự động dọn sạch danh bạ thuộc tài khoản đó', () => {
    const acc = storage.addAccount({
      email: 'temp@360.org.vn',
      name: 'Temp',
      provider: 'custom_imap',
    })
    storage.upsertContact({
      accountId: acc.id,
      name: 'Temp Partner',
      email: 'partner@temp.vn',
    })
    expect(storage.getContacts(acc.id).length).toBe(1)

    storage.removeAccount(acc.id)
    expect(storage.getContacts(acc.id).length).toBe(0)
    expect(storage.getContacts('all_accounts').some((c) => c.email === 'partner@temp.vn')).toBe(
      false,
    )
  })

  it('8. Merge danh bạ từ Google/Microsoft Cloud bổ sung SĐT/chức danh nhưng không ghi đè liên hệ thủ công', () => {
    const acc = storage.addAccount({
      email: 'user@gmail.com',
      name: 'Google User',
      provider: 'google',
    })
    storage.upsertContact({
      accountId: acc.id,
      name: 'Tên Thủ Công',
      email: 'boss@company.vn',
      phone: '0900000001',
      source: 'manual',
    })

    const merged = storage.mergeExternalContacts(
      acc.id,
      [
        {
          email: 'boss@company.vn',
          name: 'Cloud Name Should Not Overwrite',
          phone: '0999999999',
        },
        {
          email: 'cloud.friend@gmail.com',
          name: 'Cloud Friend',
          phone: '+84 911 222 333',
          company: 'Cloud Corp',
          jobTitle: 'Architect',
        },
      ],
      'google',
    )

    expect(merged).toBe(2)
    const contacts = storage.getContacts(acc.id)
    const boss = contacts.find((c) => c.email === 'boss@company.vn')
    expect(boss?.name).toBe('Tên Thủ Công')
    expect(boss?.phone).toBe('0900000001')

    const friend = contacts.find((c) => c.email === 'cloud.friend@gmail.com')
    expect(friend?.source).toBe('google')
    expect(friend?.phone).toBe('+84 911 222 333')
    expect(friend?.company).toBe('Cloud Corp')
    expect(friend?.jobTitle).toBe('Architect')
  })

  it('9. Không suy diễn tên công ty cho domain phổ thông (gmail.com, outlook.com) và từ chối email sai định dạng', () => {
    const acc = storage.addAccount({
      email: 'me@360.org.vn',
      name: 'Me',
      provider: 'custom_imap',
    })
    const gmailContact = storage.upsertContact({
      accountId: acc.id,
      name: 'Anh Tuấn',
      email: 'tuan.nguyen@gmail.com',
    })
    expect(gmailContact.company).toBeUndefined()

    expect(() =>
      storage.upsertContact({
        accountId: acc.id,
        name: 'Bad Email',
        email: 'not-an-email',
      }),
    ).toThrow()
  })

  it('10. Lưu bền vững danh bạ vào mail-local-store.json và nạp lại đúng khi khởi động mới', () => {
    const acc = storage.addAccount({
      email: 'persist@360.org.vn',
      name: 'Persist',
      provider: 'custom_imap',
    })
    storage.upsertContact({
      accountId: acc.id,
      name: 'Đối tác Bền Vững',
      email: 'durable@partner.vn',
      isFavorite: true,
    })

    const reloaded = new SQLiteMailStorage(storePath)
    const contacts = reloaded.getContacts(acc.id)
    expect(contacts.length).toBe(1)
    expect(contacts[0].name).toBe('Đối tác Bền Vững')
    expect(contacts[0].isFavorite).toBe(true)
  })

  it('11. PeopleView loại bỏ hoàn toàn DEMO_CONTACTS, loại bỏ window.prompt() và nối IPC danh bạ thật', () => {
    const peopleSrc = readFileSync(
      join(MAIL_ROOT, 'src/renderer/src/components/people/PeopleView.tsx'),
      'utf8',
    )
    expect(peopleSrc).not.toContain('DEMO_CONTACTS')
    expect(peopleSrc).not.toContain('Alice Johnson')
    expect(peopleSrc).not.toContain('prompt(')
    expect(peopleSrc).toContain('getContacts')
    expect(peopleSrc).toContain('syncContacts')
    expect(peopleSrc).toContain('upsertContact')
    expect(peopleSrc).toContain('deleteContact')
  })

  it('12. Đấu nối đầy đủ IPC, preload, App.tsx và gợi ý danh bạ trong ComposeModal', () => {
    const ipcEvents = readFileSync(join(MAIL_ROOT, 'src/shared/ipc-events.ts'), 'utf8')
    const preload = readFileSync(join(MAIL_ROOT, 'src/preload/index.ts'), 'utf8')
    const ipcMain = readFileSync(join(MAIL_ROOT, 'src/main/ipc/mail-ipc.ts'), 'utf8')
    const compose = readFileSync(
      join(MAIL_ROOT, 'src/renderer/src/components/compose/ComposeModal.tsx'),
      'utf8',
    )

    for (const key of ['GET_CONTACTS', 'SYNC_CONTACTS', 'UPSERT_CONTACT', 'DELETE_CONTACT']) {
      expect(ipcEvents).toContain(key)
      expect(preload).toContain(key)
      expect(ipcMain).toContain(key)
    }
    expect(compose).toContain('RecipientChipsInput')
    expect(compose).toContain('contacts={contactSuggestions}')
    expect(compose).toContain('getContacts')
  })
})
