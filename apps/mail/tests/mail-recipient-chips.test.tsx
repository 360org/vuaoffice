import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ComposeModal } from '../src/renderer/src/components/compose/ComposeModal'
import {
  isValidEmailAddress,
  parseRecipientInput,
} from '../src/renderer/src/components/compose/RecipientChipsInput'
import type { ContactInfo, EmailAccount } from '../src/shared/types'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const ACCOUNTS: EmailAccount[] = [
  {
    id: 'acc_1',
    name: 'Khanh Gia Admin',
    email: 'admin@khanhgia.com',
    provider: 'custom_imap',
    isDefault: true,
  },
]

const CONTACTS: ContactInfo[] = [
  { id: 'c1', name: 'Châu Lê', email: 'chaulb@icloud.com', company: '360 CORP' },
  { id: 'c2', name: 'Châu Gmail', email: 'chaulv8x@gmail.com', company: '360 CORP' },
  { id: 'c3', name: 'Phòng Kế toán', email: 'ketoan@khanhgia.com', company: 'Khanh Gia' },
]

function setInputValue(el: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  setter?.call(el, value)
  el.dispatchEvent(new Event('input', { bubbles: true }))
}

describe('VuaOffice Mail — Compose To/Cc/Bcc Recipient Tag Chips', () => {
  let container: HTMLDivElement
  let root: Root
  const prevVuaMail = (window as { vuaMail?: unknown }).vuaMail

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    ;(window as { vuaMail?: unknown }).vuaMail = {
      getContacts: vi.fn().mockResolvedValue(CONTACTS),
    }
  })

  afterEach(async () => {
    await act(async () => {
      root.unmount()
    })
    container.remove()
    ;(window as { vuaMail?: unknown }).vuaMail = prevVuaMail
    vi.restoreAllMocks()
  })

  it('Case 1: parseRecipientInput và isValidEmailAddress xử lý chuẩn email đơn, nhiều email và dạng Tên <email>', () => {
    expect(isValidEmailAddress('chaulb@icloud.com')).toBe(true)
    expect(isValidEmailAddress('chaulb@icloud')).toBe(false)
    expect(isValidEmailAddress('not-an-email')).toBe(false)
    expect(
      parseRecipientInput(
        '"Châu Lê" <chaulb@icloud.com>, CHAULB@icloud.com; chaulv8x@gmail.com\nketoan@khanhgia.com',
      ),
    ).toEqual(['chaulb@icloud.com', 'chaulv8x@gmail.com', 'ketoan@khanhgia.com'])
  })

  it('Case 2: Hiển thị To/Cc/Bcc dạng tag chip kèm tên liên hệ và badge đếm chính xác số lượng tài khoản', async () => {
    const onSend = vi.fn()
    await act(async () => {
      root.render(
        <ComposeModal
          isOpen={true}
          accounts={ACCOUNTS}
          initialTo="chaulb@icloud.com, chaulv8x@gmail.com"
          initialCc="ketoan@khanhgia.com"
          initialSubject="Báo giá mới"
          onClose={vi.fn()}
          onSend={onSend}
        />,
      )
    })
    await act(async () => {
      await Promise.resolve()
    })

    const toBox = container.querySelector('[data-recipient-field="to"]')!
    const ccBox = container.querySelector('[data-recipient-field="cc"]')!

    const toChips = Array.from(toBox.querySelectorAll('[data-recipient-chip]'))
    expect(toChips.map((c) => c.getAttribute('data-recipient-chip'))).toEqual([
      'chaulb@icloud.com',
      'chaulv8x@gmail.com',
    ])
    expect(toChips.every((c) => c.getAttribute('data-valid') === 'true')).toBe(true)
    expect(toBox.querySelector('[data-recipient-count]')?.textContent).toBe('2')
    // Hiện tên liên hệ khớp danh bạ
    expect(toBox.textContent).toContain('Châu Lê')

    const ccChips = Array.from(ccBox.querySelectorAll('[data-recipient-chip]'))
    expect(ccChips.length).toBe(1)
    expect(ccBox.querySelector('[data-recipient-count]')?.textContent).toBe('1')

    // Mở thêm Bcc và thêm email bằng phím Enter
    const addBccBtn = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === '+ Bcc',
    ) as HTMLButtonElement
    await act(async () => {
      addBccBtn.click()
    })
    const bccBox = container.querySelector('[data-recipient-field="bcc"]')!
    const bccInput = bccBox.querySelector('input.recipient-chip-input') as HTMLInputElement
    await act(async () => {
      setInputValue(bccInput, 'director@360.org.vn')
    })
    await act(async () => {
      bccInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    })
    expect(bccBox.querySelectorAll('[data-recipient-chip]').length).toBe(1)
    expect(bccBox.querySelector('[data-recipient-count]')?.textContent).toBe('1')

    // Xoá 1 chip trong To bằng nút × -> số lượng còn 1
    const removeBtn = toBox.querySelector(
      'button[aria-label="Xoá chaulv8x@gmail.com"]',
    ) as HTMLButtonElement
    await act(async () => {
      removeBtn.click()
    })
    expect(toBox.querySelectorAll('[data-recipient-chip]').length).toBe(1)
    expect(toBox.querySelector('[data-recipient-count]')?.textContent).toBe('1')

    // Bấm Gửi thư nhận đủ mảng to, cc, bcc chuẩn
    const sendBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Gửi thư (Send)'),
    ) as HTMLButtonElement
    await act(async () => {
      sendBtn.click()
    })
    expect(onSend).toHaveBeenCalledWith(
      expect.objectContaining({
        to: ['chaulb@icloud.com'],
        cc: ['ketoan@khanhgia.com'],
        bcc: ['director@360.org.vn'],
      }),
    )
  })

  it('Case 3: Đánh dấu đỏ chip sai định dạng email, báo số lỗi trên badge và chặn gửi thư', async () => {
    const onSend = vi.fn()
    await act(async () => {
      root.render(
        <ComposeModal
          isOpen={true}
          accounts={ACCOUNTS}
          initialTo="chaulb@icloud.com, sai-dinh-dang"
          initialSubject="Test lỗi email"
          onClose={vi.fn()}
          onSend={onSend}
        />,
      )
    })

    const toBox = container.querySelector('[data-recipient-field="to"]')!
    const invalidChip = toBox.querySelector('[data-recipient-chip="sai-dinh-dang"]')
    expect(invalidChip?.getAttribute('data-valid')).toBe('false')
    expect(toBox.querySelector('[data-recipient-count]')?.textContent).toBe('2 (1 lỗi)')

    const sendBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Gửi thư (Send)'),
    ) as HTMLButtonElement
    await act(async () => {
      sendBtn.click()
    })
    expect(onSend).not.toHaveBeenCalled()
    expect(container.querySelector('[role="alert"]')?.textContent).toContain('sai-dinh-dang')
  })

  it('Case 4: Gợi ý danh bạ khi gõ tên/email và click chọn tạo ngay tag chip hợp lệ', async () => {
    await act(async () => {
      root.render(
        <ComposeModal
          isOpen={true}
          accounts={ACCOUNTS}
          initialSubject="Test autocomplete"
          onClose={vi.fn()}
          onSend={vi.fn()}
        />,
      )
    })
    await act(async () => {
      await Promise.resolve()
    })

    const toBox = container.querySelector('[data-recipient-field="to"]')!
    const toInput = toBox.querySelector('input.recipient-chip-input') as HTMLInputElement
    await act(async () => {
      toInput.focus()
      setInputValue(toInput, 'ketoan')
    })

    const suggestItem = toBox.querySelector('.recipient-suggest-item') as HTMLButtonElement | null
    expect(suggestItem).not.toBeNull()
    expect(suggestItem?.textContent).toContain('Phòng Kế toán')

    await act(async () => {
      suggestItem!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))
    })
    expect(toBox.querySelector('[data-recipient-chip="ketoan@khanhgia.com"]')).not.toBeNull()
    expect(toBox.querySelector('[data-recipient-count]')?.textContent).toBe('1')
  })
})
