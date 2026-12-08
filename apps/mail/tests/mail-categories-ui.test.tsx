import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ReadingPane } from '../src/renderer/src/components/detail/ReadingPane'
import { MailList } from '../src/renderer/src/components/list/MailList'
import { MailRibbon } from '../src/renderer/src/components/ribbon/MailRibbon'
import {
  getMailColorCategory,
  MAIL_COLOR_CATEGORIES,
  type EmailBody,
  type EmailMessage,
} from '../src/shared/types'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const SAMPLE_EMAIL: EmailMessage = {
  id: 'msg-cat-1',
  accountId: 'acc-1',
  folderId: 'folder-inbox',
  senderName: 'Stig Rune Høivik',
  senderEmail: 'stig.rune.hoivik@optimarin.com',
  recipientEmails: ['chilv@khanhgia.com'],
  subject: 'RE: Optimarin BWTS - January 2027',
  snippet: 'Thank you for your email from September.',
  dateIso: '2026-12-07T11:13:00.000Z',
  isRead: true,
  isStarred: false,
  isPinned: false,
  flagStatus: 'none',
  categories: ['important', 'blue'],
  hasAttachments: true,
  attachments: [
    {
      id: 'att-pdf',
      filename: 'KGC_Bao_Cao_Cong_Viec - Tuan 49 (1.12-4.12).pdf',
      sizeBytes: 269517,
      mimeType: 'application/pdf',
    },
    {
      id: 'att-docx',
      filename: 'Ke hoach Marketing.docx',
      sizeBytes: 42100,
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    },
    {
      id: 'att-xlsx',
      filename: 'BANG CHAM CONG.xlsx',
      sizeBytes: 18400,
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    },
  ],
}

const SAMPLE_BODY: EmailBody = {
  emailId: SAMPLE_EMAIL.id,
  html: '<p>Dear Mr. Luong,</p><p>Thank you for your email.</p>',
  plainText: 'Dear Mr. Luong,\nThank you for your email.',
}

describe('VuaOffice Mail — Color Categories, Popover & Attachment Icons DOM Interaction', () => {
  let container: HTMLDivElement
  let root: Root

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
  })

  it('Case 1: getMailColorCategory giải mã đủ 6 ID chuẩn và 6 bí danh màu cũ (legacy aliases)', () => {
    for (const cat of MAIL_COLOR_CATEGORIES) {
      expect(getMailColorCategory(cat.id)).toEqual(cat)
    }
    expect(getMailColorCategory('red')?.id).toBe('important')
    expect(getMailColorCategory('blue')?.id).toBe('work')
    expect(getMailColorCategory('green')?.id).toBe('client')
    expect(getMailColorCategory('orange')?.id).toBe('followup')
    expect(getMailColorCategory('purple')?.id).toBe('finance')
    expect(getMailColorCategory('teal')?.id).toBe('personal')
    expect(getMailColorCategory('nonexistent')).toBeUndefined()
  })

  it('Case 2: ReadingPane click nút Gắn nhãn màu sắc (Tag) KHÔNG crash trắng màn hình, hiển thị đủ 6 nhãn màu và gọi onToggleCategory đúng ID', async () => {
    const onToggleCategory = vi.fn()
    const onTogglePin = vi.fn()
    const onCycleFlag = vi.fn()
    const onArchive = vi.fn()
    const onDelete = vi.fn()
    const onPrint = vi.fn()
    const onSaveEml = vi.fn()
    const onOpenInNewWindow = vi.fn()

    await act(async () => {
      root.render(
        <ReadingPane
          email={SAMPLE_EMAIL}
          body={SAMPLE_BODY}
          aiSummary={null}
          isLoadingBody={false}
          onTriggerAiSummary={vi.fn()}
          onToggleCategory={onToggleCategory}
          onTogglePin={onTogglePin}
          onCycleFlag={onCycleFlag}
          onArchive={onArchive}
          onDelete={onDelete}
          onPrint={onPrint}
          onSaveEml={onSaveEml}
          onOpenInNewWindow={onOpenInNewWindow}
        />,
      )
    })

    // Pill nhãn đang gắn (cả 'important' chuẩn và 'blue' legacy) hiển thị đúng
    const headerPills = Array.from(container.querySelectorAll('.mail-cat-pills .mail-cat-pill')).map(
      (el) => el.textContent?.trim(),
    )
    expect(headerPills).toEqual(['Quan trọng', 'Công việc'])

    // Tệp đính kèm tự động hiện đúng icon theo định dạng PDF / Word / Excel
    const fileKinds = Array.from(container.querySelectorAll('[data-file-kind]')).map((el) =>
      el.getAttribute('data-file-kind'),
    )
    expect(fileKinds).toEqual(['pdf', 'word', 'excel'])

    // Click nút Tag trong ReadingPane
    const tagBtn = container.querySelector(
      'button[title="Gắn nhãn màu sắc (Color Categories)"]',
    ) as HTMLButtonElement | null
    expect(tagBtn).not.toBeNull()

    await act(async () => {
      tagBtn!.click()
    })

    const popoverItems = Array.from(
      container.querySelectorAll('.mail-cat-popover .mail-cat-popover-item'),
    ) as HTMLButtonElement[]
    expect(popoverItems.length).toBe(MAIL_COLOR_CATEGORIES.length)

    // Mỗi dot mang đúng biến màu tương ứng (không rỗng, không bị undefined)
    const dotColors = popoverItems.map(
      (item) => (item.querySelector('.mail-cat-dot') as HTMLElement | null)?.style.backgroundColor,
    )
    expect(dotColors).toEqual(MAIL_COLOR_CATEGORIES.map((c) => c.colorVar))

    // Click chọn nhãn 'Khách hàng' -> gọi đúng onToggleCategory('client')
    const clientBtn = popoverItems.find((el) => el.textContent?.includes('Khách hàng'))
    expect(clientBtn).toBeDefined()
    await act(async () => {
      clientBtn!.click()
    })
    expect(onToggleCategory).toHaveBeenCalledWith('client')

    // Nhấn Escape đóng popover gọn gàng
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    })
    expect(container.querySelector('.mail-cat-popover')).toBeNull()

    // Click các nút action trực tiếp trên thanh công cụ ReadingPane không ném lỗi
    for (const selector of [
      'button[title="Ghim lên đầu danh sách"]',
      'button[title="Gắn cờ theo dõi"]',
      'button[title="Lưu trữ thư"]',
      'button[title="Xoá thư"]',
    ]) {
      const btn = container.querySelector(selector) as HTMLButtonElement | null
      expect(btn).not.toBeNull()
      await act(async () => {
        btn!.click()
      })
    }
    // Các thao tác phụ (Mở cửa sổ riêng, In thư, Lưu .eml) nằm gọn trong menu "Thêm thao tác khác" (•••)
    for (const label of ['Mở trong cửa sổ riêng', 'In thư (Ctrl+P)', 'Lưu tệp thư (.eml)']) {
      const moreBtn = container.querySelector(
        'button[title="Thêm thao tác khác"]',
      ) as HTMLButtonElement | null
      expect(moreBtn).not.toBeNull()
      await act(async () => {
        moreBtn!.click()
      })
      const item = Array.from(
        container.querySelectorAll('.reading-more-menu .mail-cat-popover-item'),
      ).find((el) => el.textContent?.includes(label)) as HTMLButtonElement | undefined
      expect(item).toBeDefined()
      await act(async () => {
        item!.click()
      })
    }
    expect(onTogglePin).toHaveBeenCalledTimes(1)
    expect(onCycleFlag).toHaveBeenCalledTimes(1)
    expect(onOpenInNewWindow).toHaveBeenCalledTimes(1)
    expect(onPrint).toHaveBeenCalledTimes(1)
    expect(onSaveEml).toHaveBeenCalledTimes(1)
    expect(onArchive).toHaveBeenCalledTimes(1)
    expect(onDelete).toHaveBeenCalledTimes(1)
  })

  it('Case 3: MailList hiển thị đúng pill nhãn và chuột phải (contextmenu) KHÔNG crash, click chọn nhãn gọi onToggleCategoryEmail', async () => {
    const onToggleCategoryEmail = vi.fn()

    await act(async () => {
      root.render(
        <MailList
          emails={[SAMPLE_EMAIL]}
          selectedEmailId={SAMPLE_EMAIL.id}
          onSelectEmail={vi.fn()}
          categoryTab="all"
          onCategoryChange={vi.fn()}
          onToggleCategoryEmail={onToggleCategoryEmail}
        />,
      )
    })

    const row = container.querySelector('.msg-card') as HTMLElement | null
    expect(row).not.toBeNull()

    // Pill trong danh sách thư hiện đúng
    const rowPills = Array.from(row!.querySelectorAll('.mail-cat-pill')).map((el) =>
      el.textContent?.trim(),
    )
    expect(rowPills).toEqual(['Quan trọng', 'Công việc'])

    // Chuột phải mở context menu không được crash
    await act(async () => {
      row!.dispatchEvent(
        new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 120, clientY: 160 }),
      )
    })

    const menu = container.querySelector('.mail-ctx-menu')
    expect(menu).not.toBeNull()
    const menuCatButtons = Array.from(menu!.querySelectorAll('button.mail-cat-pill')) as HTMLButtonElement[]
    expect(menuCatButtons.length).toBe(MAIL_COLOR_CATEGORIES.length)

    const financeBtn = menuCatButtons.find((b) => b.textContent?.includes('Tài chính'))
    expect(financeBtn).toBeDefined()
    await act(async () => {
      financeBtn!.click()
    })
    expect(onToggleCategoryEmail).toHaveBeenCalledWith(SAMPLE_EMAIL.id, 'finance')
  })

  it('Case 4: MailRibbon nút Phân loại mở popover position:fixed (không bị cắt bởi overflow-y:hidden của ribbon) với đúng 6 màu nhãn', async () => {
    const onToggleCategory = vi.fn()

    await act(async () => {
      root.render(
        <MailRibbon
          onNewMail={vi.fn()}
          onDelete={vi.fn()}
          onArchive={vi.fn()}
          onReply={vi.fn()}
          onReplyAll={vi.fn()}
          onForward={vi.fn()}
          onAiAssist={vi.fn()}
          onToggleAi={vi.fn()}
          aiOpen={false}
          hasSelectedEmail={true}
          selectedCategories={['important']}
          onToggleCategory={onToggleCategory}
          searchQuery=""
          onSearchChange={vi.fn()}
        />,
      )
    })

    const catBtn = container.querySelector(
      'button[title="Phân loại nhãn màu sắc (Color Categories)"]',
    ) as HTMLButtonElement | null
    expect(catBtn).not.toBeNull()

    await act(async () => {
      catBtn!.click()
    })

    const popover = container.querySelector('.mail-cat-popover') as HTMLElement | null
    expect(popover).not.toBeNull()
    expect(popover!.style.position).toBe('fixed')

    const items = Array.from(
      popover!.querySelectorAll('.mail-cat-popover-item'),
    ) as HTMLButtonElement[]
    expect(items.length).toBe(MAIL_COLOR_CATEGORIES.length)
    expect(
      items.map((i) => (i.querySelector('.mail-cat-dot') as HTMLElement | null)?.style.backgroundColor),
    ).toEqual(MAIL_COLOR_CATEGORIES.map((c) => c.colorVar))

    const followupBtn = items.find((i) => i.textContent?.includes('Cần theo dõi'))
    expect(followupBtn).toBeDefined()
    await act(async () => {
      followupBtn!.click()
    })
    expect(onToggleCategory).toHaveBeenCalledWith('followup')
    expect(container.querySelector('.mail-cat-popover')).toBeNull()
  })
})
