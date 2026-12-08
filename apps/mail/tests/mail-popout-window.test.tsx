import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PopoutEmailWindow } from '../src/renderer/src/components/detail/PopoutEmailWindow'
import type { EmailAccount, EmailBody, EmailMessage, MailFolder } from '../src/shared/types'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const ACCOUNT: EmailAccount = {
  id: 'acc-1',
  name: 'Chí Lương',
  email: 'chilv@khanhgia.com',
  provider: 'custom_imap',
  isDefault: true,
}

const FOLDERS: MailFolder[] = [
  { id: 'folder-inbox', accountId: 'acc-1', name: 'INBOX', kind: 'inbox', unreadCount: 1 },
]

const SAMPLE_EMAIL: EmailMessage = {
  id: 'msg-popout-1',
  accountId: 'acc-1',
  folderId: 'folder-inbox',
  senderName: 'Stig Rune Høivik',
  senderEmail: 'stig.rune.hoivik@optimarin.com',
  recipientEmails: ['chilv@khanhgia.com'],
  subject: 'RE: Optimarin BWTS - January 2027',
  snippet: 'Thank you for your email from September.',
  dateIso: '2026-12-07T11:13:00.000Z',
  isRead: false,
  isStarred: false,
  isPinned: false,
  flagStatus: 'none',
  categories: ['important'],
  hasAttachments: true,
  attachments: [
    {
      id: 'att-pdf',
      filename: 'Optimarin_Proposal.pdf',
      sizeBytes: 245000,
      mimeType: 'application/pdf',
    },
    {
      id: 'att-xlsx',
      filename: 'Budget_2027.xlsx',
      sizeBytes: 38200,
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    },
  ],
}

const SAMPLE_BODY: EmailBody = {
  emailId: SAMPLE_EMAIL.id,
  html: '<p>Dear Mr. Luong,</p><p>Please see attached proposal.</p>',
  plainText: 'Dear Mr. Luong,\nPlease see attached proposal.',
}

describe('VuaOffice Mail — PopoutEmailWindow (Mở thư trong cửa sổ riêng)', () => {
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

  it('Case 1: Nạp đầy đủ thư trong cửa sổ riêng với giao diện ReadingPane chuẩn, icon tệp đính kèm đúng định dạng, không hiển thị nút mở cửa sổ lặp lại', async () => {
    const markRead = vi.fn().mockResolvedValue(undefined)
    const updateEmailMeta = vi.fn().mockImplementation(async (_id, patch) => ({
      ...SAMPLE_EMAIL,
      isRead: true,
      ...patch,
    }))
    const printEmail = vi.fn().mockResolvedValue(true)
    const saveEmailEml = vi.fn().mockResolvedValue(true)
    const openAttachment = vi.fn().mockResolvedValue(true)
    const saveAttachment = vi.fn().mockResolvedValue({ saved: true, filePath: '/tmp/test.pdf' })

    ;(window as { vuaMail?: unknown }).vuaMail = {
      getEmailById: vi.fn().mockResolvedValue(SAMPLE_EMAIL),
      getEmailBody: vi.fn().mockResolvedValue(SAMPLE_BODY),
      getAccounts: vi.fn().mockResolvedValue([ACCOUNT]),
      getFolders: vi.fn().mockResolvedValue(FOLDERS),
      markRead,
      updateEmailMeta,
      printEmail,
      saveEmailEml,
      openAttachment,
      saveAttachment,
      archiveEmail: vi.fn().mockResolvedValue(undefined),
      deleteEmail: vi.fn().mockResolvedValue(undefined),
      restoreEmail: vi.fn().mockResolvedValue({ success: true }),
      sendEmail: vi.fn().mockResolvedValue({ success: true, smtpSent: true }),
      getContacts: vi.fn().mockResolvedValue([]),
    }

    await act(async () => {
      root.render(<PopoutEmailWindow emailId={SAMPLE_EMAIL.id} />)
    })
    await act(async () => {
      await Promise.resolve()
    })

    // Thanh tiêu đề pop-out chuẩn VuaOffice: nhãn thư mục + tài khoản
    expect(container.querySelector('.popout-email-bar')?.textContent).toContain('VuaOffice Mail')
    expect(container.querySelector('.popout-email-pill')?.textContent).toBe('Hộp thư đến')
    expect(container.querySelector('.popout-email-account')?.textContent).toBe('chilv@khanhgia.com')
    expect(document.title).toContain('Optimarin BWTS - January 2027')
    expect(markRead).toHaveBeenCalledWith(SAMPLE_EMAIL.id, true)

    // ReadingPane hiển thị đủ tiêu đề, người gửi, iframe sandbox an toàn và không lặp nút mở cửa sổ mới
    expect(container.querySelector('.reading-subject')?.textContent).toContain(SAMPLE_EMAIL.subject)
    expect(
      container.querySelector('button[title="Mở thư trong cửa sổ riêng (Shift+Enter)"]'),
    ).toBeNull()

    const iframe = container.querySelector('iframe[sandbox]')
    expect(iframe).not.toBeNull()
    expect(iframe?.getAttribute('sandbox')).toBe('allow-same-origin')

    // Icon đính kèm nhận diện đúng PDF và Excel
    const fileKinds = Array.from(container.querySelectorAll('[data-file-kind]')).map((el) =>
      el.getAttribute('data-file-kind'),
    )
    expect(fileKinds).toEqual(['pdf', 'excel'])

    // Click nút Tag trong cửa sổ riêng KHÔNG crash và cập nhật nhãn thành công
    const tagBtn = container.querySelector(
      'button[title="Gắn nhãn màu sắc (Color Categories)"]',
    ) as HTMLButtonElement | null
    expect(tagBtn).not.toBeNull()
    await act(async () => {
      tagBtn!.click()
    })
    const workItem = Array.from(
      container.querySelectorAll('.mail-cat-popover .mail-cat-popover-item'),
    ).find((el) => el.textContent?.includes('Công việc')) as HTMLButtonElement | undefined
    expect(workItem).toBeDefined()
    await act(async () => {
      workItem!.click()
    })
    expect(updateEmailMeta).toHaveBeenCalledWith(SAMPLE_EMAIL.id, {
      categories: ['important', 'work'],
    })

    // Click In thư & Xuất .eml trong menu "Thêm thao tác khác" (•••) gọi đúng IPC
    for (const label of ['In thư (Ctrl+P)', 'Lưu tệp thư (.eml)']) {
      await act(async () => {
        ;(container.querySelector('button[title="Thêm thao tác khác"]') as HTMLButtonElement).click()
      })
      const item = Array.from(
        container.querySelectorAll('.reading-more-menu .mail-cat-popover-item'),
      ).find((el) => el.textContent?.includes(label)) as HTMLButtonElement | undefined
      expect(item).toBeDefined()
      await act(async () => {
        item!.click()
      })
    }
    expect(printEmail).toHaveBeenCalledWith(SAMPLE_EMAIL.id)
    expect(saveEmailEml).toHaveBeenCalledWith(SAMPLE_EMAIL.id)

    // Click Trả lời (icon Outlook header) mở ngay ComposeModal trong cửa sổ riêng
    const replyBtn = container.querySelector(
      'button[aria-label="Trả lời"]',
    ) as HTMLButtonElement | null
    expect(replyBtn).not.toBeNull()
    await act(async () => {
      replyBtn!.click()
    })
    expect(container.querySelector('.compose-modal')).not.toBeNull()
  })

  it('Case 2: Main process không còn render raw data:text/html cho OPEN_EMAIL_POPUP mà mở BrowserWindow qua rendererUrl(mail, { popoutEmailId })', () => {
    const mailMainSrc = readFileSync(
      resolve(__dirname, '../src/main/mail-main.ts'),
      'utf8',
    )
    const mailIpcSrc = readFileSync(
      resolve(__dirname, '../src/main/ipc/mail-ipc.ts'),
      'utf8',
    )

    expect(mailMainSrc).toContain('openEmailPopoutWindow')
    expect(mailMainSrc).toContain("{ popoutEmailId: emailId }")
    expect(mailMainSrc).toContain('registerMailRenderer(popupWin.webContents)')

    // Lấy riêng phần thân của handler OPEN_EMAIL_POPUP để chắc chắn đã bỏ data:text/html
    const popupStart = mailIpcSrc.indexOf('VUA_MAIL_IPC.OPEN_EMAIL_POPUP')
    const printStart = mailIpcSrc.indexOf('VUA_MAIL_IPC.PRINT_EMAIL')
    const popupSection = mailIpcSrc.slice(popupStart, printStart)
    expect(popupSection).toContain('openEmailPopoutWindow')
    expect(popupSection).not.toContain('data:text/html')
  })
})
