import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  ComposeModal,
  formatAiDraftToHtml,
  resolvePreferredAccountId,
  shouldInitializeComposeSession,
} from '../src/renderer/src/components/compose/ComposeModal'
import type { EmailAccount } from '../src/shared/types'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const SAMPLE_ACCOUNTS: EmailAccount[] = [
  {
    id: 'acc_1',
    email: 'chaulb@360.org.vn',
    name: 'Châu Lê',
    provider: 'custom_imap',
    isDefault: true,
    imapHost: 'imap.360.org.vn',
    smtpHost: 'smtp.360.org.vn',
  },
  {
    id: 'acc_2',
    email: 'sales@360.org.vn',
    name: 'Sales 360',
    provider: 'custom_imap',
    isDefault: false,
    imapHost: 'imap.360.org.vn',
    smtpHost: 'smtp.360.org.vn',
  },
]

const LONG_AI_RESPONSE = [
  'Tiêu đề: Kế hoạch triển khai hệ thống VuaOffice Mail Quý II',
  '',
  'Kính gửi anh Châu,',
  '',
  'Đoạn 1: Đây là nội dung kiểm thử rất dài do VuaAI Pro soạn thảo nhằm xác nhận cửa sổ phóng to không làm mất dữ liệu.',
  '',
  'Đoạn 2: Các hạng mục chính bao gồm **đồng bộ danh bạ theo tài khoản**, xem tệp ảnh đính kèm và theo dõi tiến trình gửi nhận.',
  '',
  'Đoạn 3: Kính mong anh xem qua và phản hồi trước thứ Sáu tuần này.',
].join('\n')

function setNativeInputValue(el: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  setter?.call(el, value)
  el.dispatchEvent(new Event('input', { bubbles: true }))
}

describe('VuaOffice Mail — ComposeModal AI Draft & Expand/Sync Preservation', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    const mem = new Map<string, string>()
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      value: {
        getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
        setItem: (k: string, v: string) => {
          mem.set(k, String(v))
        },
        removeItem: (k: string) => {
          mem.delete(k)
        },
        clear: () => {
          mem.clear()
        },
      },
    })
    ;(window as unknown as { vuaMail?: unknown }).vuaMail = {
      getContacts: vi.fn().mockResolvedValue([]),
      getAiSettings: vi.fn().mockResolvedValue({
        provider: 'vuaaipro',
        model: 'vuaaipro-default',
      }),
      aiChat: vi.fn().mockResolvedValue({
        ok: true,
        content: LONG_AI_RESPONSE,
      }),
    }
  })

  afterEach(async () => {
    await act(async () => {
      root.unmount()
    })
    container.remove()
    delete (window as unknown as { vuaMail?: unknown }).vuaMail
  })

  const getEditor = () => container.querySelector('[contenteditable="true"]') as HTMLDivElement
  const getSubjectInput = () =>
    container.querySelector('input[placeholder="Chủ đề thư..."]') as HTMLInputElement
  const getAiInput = () =>
    container.querySelector(
      'input[placeholder="Yêu cầu VuaAI Pro viết nháp thư..."]',
    ) as HTMLInputElement
  const getAiDraftButton = () =>
    Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Tạo nháp AI'),
    ) as HTMLButtonElement
  const getExpandButton = () =>
    container.querySelector(
      'button[title="Phóng to toàn màn hình"], button[title="Thu về kích thước mặc định"]',
    ) as HTMLButtonElement
  const getMinimizeToDockButton = () =>
    container.querySelector(
      'button[title="Thu nhỏ xuống góc để làm việc khác"]',
    ) as HTMLButtonElement

  it('1. Khởi tạo đúng người nhận từ danh bạ và gắn chữ ký mặc định khi mở modal', async () => {
    await act(async () => {
      root.render(
        <ComposeModal
          isOpen={true}
          accounts={SAMPLE_ACCOUNTS}
          initialTo="chaulb@icloud.com"
          onClose={vi.fn()}
          onSend={vi.fn()}
        />,
      )
    })

    const toChip = container.querySelector(
      '[data-recipient-field="to"] [data-recipient-chip="chaulb@icloud.com"]',
    )
    expect(toChip).not.toBeNull()
    expect(toChip?.getAttribute('data-valid')).toBe('true')
    expect(getEditor().innerHTML).toContain('VuaOffice Suite Team')
  })

  it('2. VuaAI Pro tạo nháp nội dung dài + điền tiêu đề tự động kèm chữ ký mặc định', async () => {
    await act(async () => {
      root.render(
        <ComposeModal
          isOpen={true}
          accounts={SAMPLE_ACCOUNTS}
          initialTo="chaulb@icloud.com"
          onClose={vi.fn()}
          onSend={vi.fn()}
        />,
      )
    })

    await act(async () => {
      setNativeInputValue(getAiInput(), 'viết cho anh nội dung test thật dài')
    })
    await act(async () => {
      getAiDraftButton().click()
    })

    expect(getSubjectInput().value).toBe('Kế hoạch triển khai hệ thống VuaOffice Mail Quý II')
    expect(getEditor().innerHTML).toContain('Đoạn 1: Đây là nội dung kiểm thử rất dài')
    expect(getEditor().innerHTML).toContain('<strong>đồng bộ danh bạ theo tài khoản</strong>')
    expect(getEditor().innerHTML).toContain('Đoạn 3: Kính mong anh xem qua')
    expect(getEditor().innerHTML).toContain('VuaOffice Suite Team')
  })

  it('3. Phóng to và thu nhỏ cửa sổ nhiều lần KHÔNG làm mất nội dung AI vừa soạn và tiêu đề', async () => {
    await act(async () => {
      root.render(
        <ComposeModal
          isOpen={true}
          accounts={SAMPLE_ACCOUNTS}
          initialTo="chaulb@icloud.com"
          onClose={vi.fn()}
          onSend={vi.fn()}
        />,
      )
    })

    await act(async () => {
      setNativeInputValue(getAiInput(), 'viết cho anh nội dung test thật dài')
    })
    await act(async () => {
      getAiDraftButton().click()
    })

    // Phóng to toàn màn hình
    await act(async () => {
      getExpandButton().click()
    })
    expect(getExpandButton().getAttribute('title')).toBe('Thu về kích thước mặc định')
    expect(getSubjectInput().value).toBe('Kế hoạch triển khai hệ thống VuaOffice Mail Quý II')
    expect(getEditor().innerHTML).toContain('Đoạn 1: Đây là nội dung kiểm thử rất dài')
    expect(getEditor().innerHTML).toContain('Đoạn 3: Kính mong anh xem qua')

    // Thu nhỏ rồi phóng to lần nữa
    await act(async () => {
      getExpandButton().click()
    })
    await act(async () => {
      getExpandButton().click()
    })
    expect(getSubjectInput().value).toBe('Kế hoạch triển khai hệ thống VuaOffice Mail Quý II')
    expect(getEditor().innerHTML).toContain('Đoạn 2: Các hạng mục chính bao gồm')
  })

  it('4. Background sync cập nhật mảng accounts mới KHÔNG được reset tiêu đề hay nội dung AI', async () => {
    const onClose = vi.fn()
    const onSend = vi.fn()

    await act(async () => {
      root.render(
        <ComposeModal
          isOpen={true}
          accounts={SAMPLE_ACCOUNTS}
          initialTo="chaulb@icloud.com"
          onClose={onClose}
          onSend={onSend}
        />,
      )
    })

    await act(async () => {
      setNativeInputValue(getAiInput(), 'viết cho anh nội dung test thật dài')
    })
    await act(async () => {
      getAiDraftButton().click()
    })

    // Mô phỏng onSyncCompleted -> setAccounts(accList) tạo array reference mới
    const refreshedAccounts = SAMPLE_ACCOUNTS.map((a) => ({ ...a }))
    await act(async () => {
      root.render(
        <ComposeModal
          isOpen={true}
          accounts={refreshedAccounts}
          initialTo="chaulb@icloud.com"
          onClose={onClose}
          onSend={onSend}
        />,
      )
    })

    expect(getSubjectInput().value).toBe('Kế hoạch triển khai hệ thống VuaOffice Mail Quý II')
    expect(getEditor().innerHTML).toContain('Đoạn 1: Đây là nội dung kiểm thử rất dài')
    expect(getEditor().innerHTML).toContain('Đoạn 3: Kính mong anh xem qua')
  })

  it('5. Kết hợp background sync đổi accounts + bấm phóng to cùng lúc vẫn giữ nguyên 100% nháp AI', async () => {
    const onClose = vi.fn()
    const onSend = vi.fn()

    await act(async () => {
      root.render(
        <ComposeModal
          isOpen={true}
          accounts={SAMPLE_ACCOUNTS}
          initialTo="chaulb@icloud.com"
          onClose={onClose}
          onSend={onSend}
        />,
      )
    })

    await act(async () => {
      setNativeInputValue(getAiInput(), 'viết cho anh nội dung test thật dài')
    })
    await act(async () => {
      getAiDraftButton().click()
    })

    await act(async () => {
      root.render(
        <ComposeModal
          isOpen={true}
          accounts={SAMPLE_ACCOUNTS.map((a) => ({ ...a }))}
          initialTo="chaulb@icloud.com"
          onClose={onClose}
          onSend={onSend}
        />,
      )
      getExpandButton().click()
    })

    expect(getSubjectInput().value).toBe('Kế hoạch triển khai hệ thống VuaOffice Mail Quý II')
    expect(getEditor().innerHTML).toContain('Đoạn 1: Đây là nội dung kiểm thử rất dài')
    expect(getEditor().innerHTML).toContain('Đoạn 2: Các hạng mục chính bao gồm')
  })

  it('6. Người dùng chỉnh sửa trực tiếp sau khi AI soạn, phóng to rồi bấm Gửi nhận đúng nội dung cuối', async () => {
    const onSend = vi.fn()
    const onClose = vi.fn()

    await act(async () => {
      root.render(
        <ComposeModal
          isOpen={true}
          accounts={SAMPLE_ACCOUNTS}
          initialTo="chaulb@icloud.com"
          onClose={onClose}
          onSend={onSend}
        />,
      )
    })

    await act(async () => {
      setNativeInputValue(getAiInput(), 'viết cho anh nội dung test thật dài')
    })
    await act(async () => {
      getAiDraftButton().click()
    })

    await act(async () => {
      const editor = getEditor()
      editor.innerHTML += '<p>Ghi chú bổ sung của Sếp Châu</p>'
      editor.dispatchEvent(new Event('input', { bubbles: true }))
    })

    await act(async () => {
      getExpandButton().click()
    })

    const sendBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Gửi thư'),
    ) as HTMLButtonElement

    await act(async () => {
      sendBtn.click()
    })

    expect(onSend).toHaveBeenCalledTimes(1)
    const payload = onSend.mock.calls[0][0]
    expect(payload.to).toEqual(['chaulb@icloud.com'])
    expect(payload.subject).toBe('Kế hoạch triển khai hệ thống VuaOffice Mail Quý II')
    expect(payload.bodyHtml).toContain('Đoạn 1: Đây là nội dung kiểm thử rất dài')
    expect(payload.bodyHtml).toContain('Ghi chú bổ sung của Sếp Châu')
  })

  it('7. Không ghi đè tiêu đề mà người dùng đã tự nhập trước khi bấm Tạo nháp AI', async () => {
    await act(async () => {
      root.render(
        <ComposeModal
          isOpen={true}
          accounts={SAMPLE_ACCOUNTS}
          initialTo="chaulb@icloud.com"
          onClose={vi.fn()}
          onSend={vi.fn()}
        />,
      )
    })

    await act(async () => {
      setNativeInputValue(getSubjectInput(), 'Tiêu đề riêng của anh')
      setNativeInputValue(getAiInput(), 'viết thư xác nhận')
    })
    await act(async () => {
      getAiDraftButton().click()
    })

    expect(getSubjectInput().value).toBe('Tiêu đề riêng của anh')
    expect(getEditor().innerHTML).toContain('Đoạn 1: Đây là nội dung kiểm thử rất dài')
  })

  it('8. Đóng modal rồi mở phiên soạn mới sẽ khởi tạo sạch prompt, tiêu đề và nội dung mới', async () => {
    const onClose = vi.fn()
    const onSend = vi.fn()

    await act(async () => {
      root.render(
        <ComposeModal
          isOpen={true}
          accounts={SAMPLE_ACCOUNTS}
          initialTo="first@example.com"
          onClose={onClose}
          onSend={onSend}
        />,
      )
    })

    await act(async () => {
      setNativeInputValue(getAiInput(), 'prompt phiên cũ')
    })
    await act(async () => {
      getAiDraftButton().click()
    })
    await act(async () => {
      getExpandButton().click()
    })

    // Đóng modal
    await act(async () => {
      root.render(
        <ComposeModal
          isOpen={false}
          accounts={SAMPLE_ACCOUNTS}
          initialTo="first@example.com"
          onClose={onClose}
          onSend={onSend}
        />,
      )
    })

    // Mở phiên soạn mới
    await act(async () => {
      root.render(
        <ComposeModal
          isOpen={true}
          accounts={SAMPLE_ACCOUNTS}
          initialTo="second@example.com"
          initialSubject="Thư mới hoàn toàn"
          initialBody="Xin chào đối tác mới"
          onClose={onClose}
          onSend={onSend}
        />,
      )
    })

    expect(getAiInput().value).toBe('')
    expect(getSubjectInput().value).toBe('Thư mới hoàn toàn')
    expect(getEditor().innerHTML).toContain('Xin chào đối tác mới')
    expect(getEditor().innerHTML).not.toContain('Đoạn 1: Đây là nội dung kiểm thử rất dài')
    expect(getExpandButton().getAttribute('title')).toBe('Phóng to toàn màn hình')
  })

  it('9. Tài khoản nạp trễ sau khi mở modal chỉ điền fromAccountId, không xóa nháp đang gõ', async () => {
    const onClose = vi.fn()
    const onSend = vi.fn()

    await act(async () => {
      root.render(
        <ComposeModal
          isOpen={true}
          accounts={[]}
          initialTo="late@example.com"
          onClose={onClose}
          onSend={onSend}
        />,
      )
    })

    await act(async () => {
      setNativeInputValue(getSubjectInput(), 'Đang soạn dở trước khi accounts tải xong')
      const editor = getEditor()
      editor.innerHTML = '<p>Nội dung quan trọng không được mất</p>'
      editor.dispatchEvent(new Event('input', { bubbles: true }))
    })

    // Tài khoản tải về sau
    await act(async () => {
      root.render(
        <ComposeModal
          isOpen={true}
          accounts={SAMPLE_ACCOUNTS}
          initialTo="late@example.com"
          onClose={onClose}
          onSend={onSend}
        />,
      )
    })

    expect(getSubjectInput().value).toBe('Đang soạn dở trước khi accounts tải xong')
    expect(getEditor().innerHTML).toContain('Nội dung quan trọng không được mất')
    const selectEl = container.querySelector('select') as HTMLSelectElement
    expect(selectEl.value).toBe('acc_1')
  })

  it('10. Kiểm tra hàm thuần formatAiDraftToHtml (escape XSS, bold, subject) và helper chọn tài khoản/phiên', () => {
    const parsed = formatAiDraftToHtml(
      '```text\nSubject: Báo cáo <script>alert(1)</script>\n\nXin chào **Sếp Châu**\nDòng 2\n```',
    )
    expect(parsed.parsedSubject).toBe('Báo cáo <script>alert(1)</script>')
    expect(parsed.html).toContain('<strong>Sếp Châu</strong>')
    expect(parsed.html).toContain('<br/>Dòng 2')
    expect(parsed.html).not.toContain('<script>')

    expect(shouldInitializeComposeSession(false, true)).toBe(true)
    expect(shouldInitializeComposeSession(true, true)).toBe(false)
    expect(shouldInitializeComposeSession(true, false)).toBe(false)
    expect(resolvePreferredAccountId(SAMPLE_ACCOUNTS, 'acc_2')).toBe('acc_2')
    expect(resolvePreferredAccountId(SAMPLE_ACCOUNTS)).toBe('acc_1')
  })

  it('11. Container vùng soạn thảo có minHeight: 0 và overflowY: auto để cuộn mượt nội dung dài khi phóng to', async () => {
    await act(async () => {
      root.render(
        <ComposeModal
          isOpen={true}
          accounts={SAMPLE_ACCOUNTS}
          initialTo="chaulb@icloud.com"
          onClose={vi.fn()}
          onSend={vi.fn()}
        />,
      )
    })

    const editor = getEditor()
    const scrollWrapper = editor.parentElement as HTMLDivElement
    expect(scrollWrapper.style.minHeight).toBe('0px')
    expect(scrollWrapper.style.overflowY).toBe('auto')
    expect(editor.style.flex).toContain('1 0 auto')
  })

  it('12. Thu nhỏ (Minimize) cửa sổ soạn thư xuống thanh dock góc dưới phải không chặn nền và giữ nguyên tiến trình AI đang viết', async () => {
    let resolveAi!: (val: { ok: boolean; content: string }) => void
    const pendingAi = new Promise<{ ok: boolean; content: string }>((resolve) => {
      resolveAi = resolve
    })
    ;(window as any).vuaMail.aiChat = vi.fn(async () => pendingAi)

    await act(async () => {
      root.render(
        <ComposeModal
          isOpen={true}
          accounts={SAMPLE_ACCOUNTS}
          initialTo="chaulb@icloud.com"
          initialSubject="Thư đang soạn dở"
          onClose={vi.fn()}
          onSend={vi.fn()}
        />,
      )
    })

    // Kích hoạt AI viết nháp (đang chờ response)
    await act(async () => {
      setNativeInputValue(getAiInput(), 'viết mail xác nhận tiến độ')
    })
    await act(async () => {
      getAiDraftButton().click()
    })

    // Bấm nút Thu nhỏ (—) xuống góc để làm việc khác
    await act(async () => {
      getMinimizeToDockButton().click()
    })

    const dock = container.querySelector('.compose-minimized-dock') as HTMLDivElement
    expect(dock).not.toBeNull()
    expect(dock.textContent).toContain('Thư đang soạn dở')
    expect(dock.textContent).toContain('VuaAI đang viết...')

    // Overlay modal bị ẩn (không chặn thao tác nền) nhưng DOM editor vẫn mount
    const overlay = container.querySelector('.compose-modal-overlay') as HTMLDivElement
    expect(overlay).not.toBeNull()
    expect(overlay.getAttribute('aria-hidden')).toBe('true')
    expect(overlay.style.display).toBe('none')

    // Khi AI trả kết quả lúc cửa sổ đang thu nhỏ, nội dung vẫn được ghi đầy đủ vào editor
    await act(async () => {
      resolveAi({
        ok: true,
        content: 'Kính gửi anh,\n\nTiến độ dự án đã hoàn thành 100% đúng hạn.\n\nTrân trọng.',
      })
      await pendingAi
    })

    // Bấm vào thanh dock để mở lại cửa sổ soạn thư
    const dockMain = dock.querySelector('.compose-dock-main') as HTMLButtonElement
    await act(async () => {
      dockMain.click()
    })

    expect(container.querySelector('.compose-minimized-dock')).toBeNull()
    expect(getEditor().innerHTML).toContain('Tiến độ dự án đã hoàn thành 100% đúng hạn.')
  })
})
