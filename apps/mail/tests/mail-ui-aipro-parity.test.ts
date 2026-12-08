import { describe, it, expect, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createMailSkill } from '../src/renderer/src/components/ai/mail-skill'
import type { EmailMessage } from '../src/shared/types'

const MAIL_ROOT = join(__dirname, '..')
const REPO_ROOT = join(__dirname, '..', '..', '..')

const readMailFile = (rel: string) => readFileSync(join(MAIL_ROOT, rel), 'utf8')

describe('VuaOffice Mail — Đồng nhất giao diện VuaOffice Suite, VuaAI Pro, Đính kèm Ảnh & Gửi/Nhận', () => {
  it('1. Entrypoint nạp đủ 10 stylesheet @genoffice/ui chuẩn cùng ScreenTips, Theme, Language & AI Panel Prefs', () => {
    const mainTsx = readMailFile('src/renderer/src/main.tsx')
    const requiredCss = [
      '@genoffice/ui/tokens.css',
      '@genoffice/ui/screentip.css',
      '@genoffice/ui/ai-model-picker.css',
      '@genoffice/ui/ai-queue-strip.css',
      '@genoffice/ui/ai-usage.css',
      '@genoffice/ui/ai-skills.css',
      '@genoffice/ui/dropdown.css',
      '@genoffice/ui/markdown.css',
      '@genoffice/ui/ai-panel-prefs.css',
      '@genoffice/ui/ai-scope-quote.css',
    ]
    for (const css of requiredCss) {
      expect(mainTsx).toContain(css)
    }
    expect(mainTsx).toContain('installScreenTips()')
    expect(mainTsx).toContain('applyAiPanelPrefs')
    expect(mainTsx).toContain('onAiPanelPrefsChanged')
    expect(mainTsx).toContain('onLanguageChanged')
    expect(mainTsx).toContain('onThemeChanged')
  })

  it('2. Preload & main-process đấu nối đủ toàn bộ kênh IPC chuẩn cho VuaAI Pro, ai:chat, Save Attachment & Sync Progress', () => {
    const preload = readMailFile('src/preload/index.ts')
    const mainSources = [
      readFileSync(join(REPO_ROOT, 'apps/shell/src/main/index.ts'), 'utf8'),
      readFileSync(join(REPO_ROOT, 'apps/shell/src/main/user-cli.ts'), 'utf8'),
      readFileSync(join(REPO_ROOT, 'apps/shell/src/shared/home-api.ts'), 'utf8'),
      readFileSync(join(REPO_ROOT, 'apps/docs/src/main/docs-main.ts'), 'utf8'),
    ].join('\n')

    const suiteChannels = [
      'ai:get-settings',
      'ai:set-settings',
      'ai:settings-changed',
      'ai:chat',
      'ai:open-model-settings',
      'ai:open-skills-settings',
      'ai:skills-list',
      'ai:skill-text',
      'ai:gsk-status',
      'home:open-path',
      'app:get-language',
      'app:language-changed',
      'app:get-ai-panel-prefs',
      'app:set-ai-panel-prefs',
      'app:ai-panel-prefs-changed',
    ]
    for (const ch of suiteChannels) {
      expect(preload).toContain(`'${ch}'`)
      expect(mainSources).toContain(`'${ch}'`)
    }

    const ipcEvents = readMailFile('src/shared/ipc-events.ts')
    expect(ipcEvents).toContain("SAVE_ATTACHMENT: 'vua-mail:save-attachment'")
    expect(ipcEvents).toContain("SYNC_PROGRESS: 'vua-mail:sync-progress'")
    expect(preload).toContain('VUA_MAIL_IPC.SAVE_ATTACHMENT')
    expect(preload).toContain('VUA_MAIL_IPC.SYNC_PROGRESS')
  })

  it('3. AiPanel dùng đúng 1 chuẩn VuaAI Pro từ @genoffice/ui (không tự sáng tạo UI chat riêng)', () => {
    const aiPanel = readMailFile('src/renderer/src/components/ai/AiPanel.tsx')
    const requiredComponents = [
      'AiPanelSideButton',
      'AiModelPicker',
      'AiSkillsMenu',
      'AiSkillChips',
      'AiUsageChip',
      'addTokenUsage',
      'AiComposer',
      'AiQueueStrip',
      'useChatRunQueue',
      'AiTypingIndicator',
      'Markdown',
      'createFileNav',
      'AgentLoop',
    ]
    for (const sym of requiredComponents) {
      expect(aiPanel).toContain(sym)
    }
    expect(aiPanel).toContain('className={`copilot')
    expect(aiPanel).toContain('className="ai-panel-header"')
    expect(aiPanel).toContain('className="ai-panel-resizer"')
    expect(aiPanel).toContain('className="ai-chat"')
    expect(aiPanel).toContain('className="ai-composer"')
    expect(aiPanel).not.toContain('ai-dock-content')
    expect(aiPanel).not.toContain('ai-messages-scroll')
    expect(aiPanel).not.toContain('ai-context-banner')
    expect(aiPanel).not.toContain('ai-starter-list')
  })

  it('4. App.tsx giữ cấu trúc .ai-dock + .ai-dock-off + nút .ai-rail giống hệt apps/pdf và nhớ trạng thái mở/đóng', () => {
    const appTsx = readMailFile('src/renderer/src/App.tsx')
    expect(appTsx).toContain('useAiSidebarEnabled')
    expect(appTsx).toContain("aiPanelInitiallyOpen('mail-ai-panel-open')")
    expect(appTsx).toContain("rememberAiPanelOpen('mail-ai-panel-open'")
    expect(appTsx).toContain('ai-dock-off')
    expect(appTsx).toContain('className="ai-rail"')
    expect(appTsx).not.toContain('Tóm tắt tự động từ VuaAI Pro:')
  })

  it('5. mail-theme.css định nghĩa đầy đủ semantic tokens (--accent, --mail-rail-*, --mail-ai-error, shimmer) ở đủ 3 khối Light/Dark/System', () => {
    const css = readMailFile('src/renderer/src/styles/mail-theme.css')
    const rootBlock = css.slice(css.indexOf(':root {'), css.indexOf("[data-theme='dark'] {"))
    const darkBlock = css.slice(
      css.indexOf("[data-theme='dark'] {"),
      css.indexOf('@media (prefers-color-scheme: dark)'),
    )
    const sysDarkBlock = css.slice(
      css.indexOf('@media (prefers-color-scheme: dark)'),
      css.indexOf('/* Global Reset'),
    )

    const requiredVars = [
      '--accent:',
      '--accent-dark:',
      '--accent-soft:',
      '--mail-rail-bg:',
      '--mail-rail-border:',
      '--mail-rail-ink:',
      '--mail-rail-ink-muted:',
      '--mail-ai-error:',
      '--mail-ai-error-border:',
      '--mail-focus-ring:',
      '--mail-shimmer-base:',
      '--mail-shimmer-hi:',
      '--mail-shadow-composer:',
    ]

    for (const v of requiredVars) {
      expect(rootBlock).toContain(v)
      expect(darkBlock).toContain(v)
      expect(sysDarkBlock).toContain(v)
    }
    expect(rootBlock).not.toContain('--mail-rail-bg: #004c87')
    expect(darkBlock).not.toContain('--mail-rail-bg: #152235')
  })

  it('6. .mail-apprail có order: -1 để luôn đứng ngoài cùng bên trái khi VuaAI Pro chuyển trái/phải', () => {
    const css = readMailFile('src/renderer/src/styles/mail-theme.css')
    const railMatch = css.match(/\.mail-apprail\s*\{[^}]*\}/)
    expect(railMatch).not.toBeNull()
    expect(railMatch![0]).toContain('order: -1;')
  })

  it('7. Ribbon Mail đồng bộ với VuaOffice Suite (--chrome-bg/--surface, drag region, không rò rỉ fallback #hex trong MailRibbon/FolderTree)', () => {
    const css = readMailFile('src/renderer/src/styles/mail-theme.css')
    const ribbonTabsMatch = css.match(/\.ribbon-tabs\s*\{[^}]*\}/)
    const ribbonBodyMatch = css.match(/\.ribbon-body\s*\{[^}]*\}/)
    expect(ribbonTabsMatch?.[0]).toMatch(/background:\s*var\(--(?:chrome-bg|surface)\)/)
    expect(ribbonTabsMatch?.[0]).toContain('-webkit-app-region: drag')
    expect(ribbonBodyMatch?.[0]).toMatch(/background:\s*var\(--(?:chrome-bg|surface)\)/)

    const ribbonTsx = readMailFile('src/renderer/src/components/ribbon/MailRibbon.tsx')
    const folderTsx = readMailFile('src/renderer/src/components/sidebar/FolderTree.tsx')
    expect(ribbonTsx).not.toMatch(/var\(--[^)]*#[0-9a-fA-F]{3,6}/)
    expect(folderTsx).not.toMatch(/var\(--[^)]*#[0-9a-fA-F]{3,6}/)
  })

  it('8. mail-theme.css không còn chứa bộ class AI cũ và khớp chuẩn .ai-dock / .copilot / .ai-composer / .ai-work-group', () => {
    const css = readMailFile('src/renderer/src/styles/mail-theme.css')
    expect(css).toContain('.ai-dock.collapsed.ai-dock-off')
    expect(css).toContain('.copilot {')
    expect(css).toContain('.ai-panel-resizer {')
    expect(css).toContain('.ai-work-group {')
    expect(css).toContain('.ai-typing-label {')
    expect(css).toContain('.ai-composer {')
    expect(css).not.toContain('.ai-dock-content')
    expect(css).not.toContain('.ai-messages-scroll')
    expect(css).not.toContain('.ai-context-banner')
    expect(css).not.toContain('.ai-starter-list')
  })

  it('9. Mail AI skill: get_current_email trả isError khi chưa chọn thư nào', async () => {
    const skill = createMailSkill({
      getSelectedEmail: () => null,
      getEmailBody: async () => null,
      onDraftReply: vi.fn(),
      onCreateTodo: vi.fn(),
      onCreateCalendarEvent: vi.fn(),
    })
    const res = await skill.executeTool({ id: 'c1', name: 'get_current_email', input: {} })
    expect(res.isError).toBe(true)
    expect(res.output).toContain('Không có email')
  })

  it('10. Mail AI skill: get_current_email trả đầy đủ tiêu đề, người gửi và nội dung từ getEmailBody', async () => {
    const sampleEmail: EmailMessage = {
      id: 'mail_100',
      accountId: 'acc_1',
      folderId: 'acc_1_inbox',
      threadId: 't1',
      subject: 'Đề xuất báo giá Q4',
      senderName: 'Nguyễn Minh',
      senderEmail: 'minh@khachhang.vn',
      recipientEmails: ['kinhdoanh@360.org.vn'],
      dateIso: '2026-12-07T08:00:00.000Z',
      snippet: 'Gửi anh báo giá',
      isRead: true,
      isStarred: false,
      hasAttachments: false,
    }
    const skill = createMailSkill({
      getSelectedEmail: () => sampleEmail,
      getEmailBody: async () => ({
        emailId: 'mail_100',
        plainText: 'Xin chào Sếp, nhờ duyệt báo giá Q4 trước 17h.',
        htmlBody: '<p>Xin chào Sếp, nhờ duyệt báo giá <b>Q4</b> trước 17h.</p>',
      }),
      onDraftReply: vi.fn(),
      onCreateTodo: vi.fn(),
      onCreateCalendarEvent: vi.fn(),
    })
    const res = await skill.executeTool({ id: 'c2', name: 'get_current_email', input: {} })
    expect(res.isError).toBeFalsy()
    expect(res.output).toContain('Đề xuất báo giá Q4')
    expect(res.output).toContain('Nguyễn Minh')
    expect(res.output).toContain('minh@khachhang.vn')
    expect(res.output).toContain('nhờ duyệt báo giá Q4 trước 17h.')
  })

  it('11. Mail AI skill: draft_reply truyền đúng nội dung trả lời và báo lỗi khi thiếu replyText', async () => {
    const onDraftReply = vi.fn()
    const skill = createMailSkill({
      getSelectedEmail: () => null,
      getEmailBody: async () => null,
      onDraftReply,
      onCreateTodo: vi.fn(),
      onCreateCalendarEvent: vi.fn(),
    })

    const errRes = await skill.executeTool({ id: 'c3', name: 'draft_reply', input: { replyText: '' } })
    expect(errRes.isError).toBe(true)
    expect(onDraftReply).not.toHaveBeenCalled()

    const okRes = await skill.executeTool({
      id: 'c4',
      name: 'draft_reply',
      input: { replyText: 'Cảm ơn anh, em đã nhận được.' },
    })
    expect(okRes.isError).toBeFalsy()
    expect(onDraftReply).toHaveBeenCalledWith('Cảm ơn anh, em đã nhận được.')
  })

  it('12. Mail AI skill: create_todo_task & schedule_calendar_event chuyển đúng payload cho host callbacks', async () => {
    const onCreateTodo = vi.fn()
    const onCreateCalendarEvent = vi.fn()
    const skill = createMailSkill({
      getSelectedEmail: () => null,
      getEmailBody: async () => null,
      onDraftReply: vi.fn(),
      onCreateTodo,
      onCreateCalendarEvent,
    })

    const taskOut = await skill.executeTool({
      id: 'c5',
      name: 'create_todo_task',
      input: { title: 'Gửi hợp đồng' },
    })
    expect(taskOut.isError).toBeFalsy()
    expect(onCreateTodo).toHaveBeenCalledWith('Gửi hợp đồng')

    const calOut = await skill.executeTool({
      id: 'c6',
      name: 'schedule_calendar_event',
      input: {
        title: 'Họp triển khai ERP',
        dateIso: '2026-12-09',
        time: '09:30',
        location: 'Phòng họp A',
      },
    })
    expect(calOut.isError).toBeFalsy()
    expect(onCreateCalendarEvent).toHaveBeenCalledWith({
      title: 'Họp triển khai ERP',
      dateIso: '2026-12-09',
      time: '09:30',
      location: 'Phòng họp A',
    })
  })

  it('13. ComposeModal "Tạo nháp AI" đấu thẳng vào hệ thống AI VuaOffice (ai:chat + getAiSettings), không còn stub giả', () => {
    const compose = readMailFile('src/renderer/src/components/compose/ComposeModal.tsx')
    expect(compose).toContain('api.getAiSettings()')
    expect(compose).toContain('api.aiChat(')
    expect(compose).toContain('openAiModelSettings')
    expect(compose).toContain('formatAiDraftToHtml')
    // Kiểm tra riêng thân hàm handleAiDraft không dùng setTimeout stub giả (ComposeModal có dùng setTimeout hợp lệ cho auto-save draft debounce)
    const aiFnStart = compose.indexOf('const handleAiDraft')
    const aiFnChunk = compose.slice(aiFnStart, aiFnStart + 2500)
    expect(aiFnStart).toBeGreaterThan(-1)
    expect(aiFnChunk).not.toContain('setTimeout(')
    expect(compose).not.toContain('Tự động tạo bởi VuaAI Pro (VuaOffice Mail)')
  })

  it('14. mail-ipc.ts mở ảnh bằng ứng dụng gốc (không gửi .png/.jpg vào openDocRouter), ghi đúng byte thật và hỗ trợ SAVE_ATTACHMENT', () => {
    const mailIpc = readMailFile('src/main/ipc/mail-ipc.ts')
    expect(mailIpc).toContain('VUAOFFICE_DOC_EXTS')
    expect(mailIpc).toContain('sanitizeAttachmentName')
    expect(mailIpc).toContain('decodeAttachmentBuffer')
    expect(mailIpc).toContain('VUA_MAIL_IPC.SAVE_ATTACHMENT')
    expect(mailIpc).toContain('dialog.showSaveDialog')
    expect(mailIpc).toContain('shell.openPath(')
    expect(mailIpc).not.toContain('Tệp đính kèm demo được tạo tự động')
  })

  it('15. ReadingPane có Lightbox xem ảnh ngay trong app, thumbnail ảnh, nút Tải xuống và tự giải cid: fallback', () => {
    const pane = readMailFile('src/renderer/src/components/detail/ReadingPane.tsx')
    expect(pane).toContain('resolveInlineCidImages')
    expect(pane).toContain('isImageAttachment')
    expect(pane).toContain('onSaveAttachment')
    expect(pane).toContain('mail-lightbox-backdrop')
    expect(pane).toContain('Tải xuống')
    expect(pane).toContain('Mở bằng ứng dụng')
  })

  it('16. EmailHtmlFrame giữ sandbox an toàn (không allow-scripts) và tự đo lại chiều cao sau khi ảnh tải xong', () => {
    const frame = readMailFile('src/renderer/src/components/detail/EmailHtmlFrame.tsx')
    const sandboxAttr = frame.match(/sandbox="([^"]+)"/)
    expect(sandboxAttr).not.toBeNull()
    expect(sandboxAttr![1]).toBe('allow-same-origin')
    expect(sandboxAttr![1]).not.toContain('allow-scripts')
    expect(frame).toContain("querySelectorAll('img')")
    expect(frame).toContain('measureHeight')
  })

  it('17. Trạng thái Gửi / Nhận kiểu Outlook được đồng bộ realtime từ orchestrator -> mail-main -> Ribbon & Status Bar', () => {
    const orch = readMailFile('src/main/network/mail-sync-orchestrator.ts')
    const mailMain = readMailFile('src/main/mail-main.ts')
    const ribbon = readMailFile('src/renderer/src/components/ribbon/MailRibbon.tsx')
    const app = readMailFile('src/renderer/src/App.tsx')

    expect(orch).toContain("phase: 'sending'")
    expect(orch).toContain("phase: 'receiving'")
    expect(orch).toContain("phase: 'completed'")
    expect(orch).toContain('needsContentRefresh')
    expect(mailMain).toContain('VUA_MAIL_IPC.SYNC_PROGRESS')
    expect(ribbon).toContain('ribbon-sync-pill')
    expect(app).toContain('onSyncProgress')
    expect(app).toContain('className="mail-statusbar"')
    expect(app).toContain('outlookStatusText')
  })

  it('18. sqlite-storage.ts tự sửa email cache cũ có cid:/MIME preamble và hỗ trợ refreshEmailContent khi đồng bộ lại', () => {
    const storage = readMailFile('src/main/db/sqlite-storage.ts')
    expect(storage).toContain('resolveInlineCidImages')
    expect(storage).toContain('multipart message in mime format')
    expect(storage).toContain('needsContentRefresh')
    expect(storage).toContain('refreshEmailContent')
  })
})
