import fs from 'node:fs'
import path from 'node:path'

const ROOT = process.cwd()

console.log('🔍 [360-Features] Đang kiểm tra tính vẹn toàn của 14 tính năng độc quyền 360 CORP...')

const checks = [
  {
    name: '1. Module VuaOffice Mail & Đồng nhất UI / VuaAI Pro (apps/mail)',
    test: () => {
      const mainPath = path.join(ROOT, 'apps/mail/src/main/mail-main.ts')
      const appPath = path.join(ROOT, 'apps/mail/src/renderer/src/App.tsx')
      const aiPanelPath = path.join(ROOT, 'apps/mail/src/renderer/src/components/ai/AiPanel.tsx')
      const rendererMainPath = path.join(ROOT, 'apps/mail/src/renderer/src/main.tsx')
      if (
        !fs.existsSync(mainPath) ||
        !fs.existsSync(appPath) ||
        !fs.existsSync(aiPanelPath) ||
        !fs.existsSync(rendererMainPath)
      ) {
        return false
      }
      const appCode = fs.readFileSync(appPath, 'utf8')
      const aiCode = fs.readFileSync(aiPanelPath, 'utf8')
      const entryCode = fs.readFileSync(rendererMainPath, 'utf8')
      const composeCode = fs.readFileSync(
        path.join(ROOT, 'apps/mail/src/renderer/src/components/compose/ComposeModal.tsx'),
        'utf8',
      )
      const readingCode = fs.readFileSync(
        path.join(ROOT, 'apps/mail/src/renderer/src/components/detail/ReadingPane.tsx'),
        'utf8',
      )
      const mailIpcCode = fs.readFileSync(
        path.join(ROOT, 'apps/mail/src/main/ipc/mail-ipc.ts'),
        'utf8',
      )
      const peopleCode = fs.readFileSync(
        path.join(ROOT, 'apps/mail/src/renderer/src/components/people/PeopleView.tsx'),
        'utf8',
      )
      const searchThreadPath = path.join(
        ROOT,
        'apps/mail/src/renderer/src/utils/mail-search-thread.ts',
      )
      const emlBuilderCode = fs.readFileSync(
        path.join(ROOT, 'packages/mail-engine/src/eml/builder.ts'),
        'utf8',
      )
      const mailMainCode = fs.readFileSync(mainPath, 'utf8')
      const frameCode = fs.readFileSync(
        path.join(ROOT, 'apps/mail/src/renderer/src/components/detail/EmailHtmlFrame.tsx'),
        'utf8',
      )
      const brainCode = fs.readFileSync(
        path.join(ROOT, 'apps/mail/src/renderer/src/components/brain/BrainView.tsx'),
        'utf8',
      )
      const todoCode = fs.readFileSync(
        path.join(ROOT, 'apps/mail/src/renderer/src/components/todo/TodoView.tsx'),
        'utf8',
      )
      const calendarCode = fs.readFileSync(
        path.join(ROOT, 'apps/mail/src/renderer/src/components/calendar/CalendarView.tsx'),
        'utf8',
      )
      const mailIntelPath = path.join(ROOT, 'apps/mail/src/main/utils/mail-intelligence.ts')
      const composeHelpersPath = path.join(
        ROOT,
        'apps/mail/src/renderer/src/utils/compose-helpers.ts',
      )
      const oauthModalPath = path.join(
        ROOT,
        'apps/mail/src/renderer/src/components/settings/OAuthWaitingModal.tsx',
      )
      const exchangeSanitizerPath = path.join(
        ROOT,
        'packages/mail-engine/src/address/exchange-sanitizer.ts',
      )
      const exchangeMigratorPath = path.join(
        ROOT,
        'apps/mail/src/main/network/exchange-imap-migrator.ts',
      )
      const builderCjsCode = fs.readFileSync(
        path.join(ROOT, 'apps/shell/electron-builder.cjs'),
        'utf8',
      )
      const homeCode = fs.readFileSync(path.join(ROOT, 'apps/shell/src/renderer/src/Home.tsx'), 'utf8')
      return (
        homeCode.includes("title: t('newMail')") &&
        !homeCode.includes("sub: isDevMode ? '.pst' : 'Coming Soon'") &&
        entryCode.includes('@genoffice/ui/ai-panel-prefs.css') &&
        entryCode.includes('applyAiPanelPrefs') &&
        appCode.includes('useAiSidebarEnabled') &&
        appCode.includes('ai-dock-off') &&
        appCode.includes('mail-statusbar') &&
        appCode.includes('onSyncProgress') &&
        appCode.includes('buildReplyOrForwardDraft') &&
        (appCode.includes('matchesAdvancedSearch') || appCode.includes('searchAnything')) &&
        fs.existsSync(path.join(ROOT, 'apps/mail/src/renderer/src/components/ribbon/SmartSearchBar.tsx')) &&
        aiCode.includes('AiPanelSideButton') &&
        aiCode.includes('AiModelPicker') &&
        aiCode.includes('AiSkillsMenu') &&
        aiCode.includes('AiComposer') &&
        aiCode.includes('AiQueueStrip') &&
        aiCode.includes('AiUsageChip') &&
        composeCode.includes('runAiDraftRequest') &&
        composeCode.includes('pickMailAttachments') &&
        composeCode.includes('replaceOrInsertSignatureHtml') &&
        composeCode.includes('detectForgottenAttachment') &&
        readingCode.includes('mail-lightbox-backdrop') &&
        readingCode.includes('resolveInlineCidImages') &&
        readingCode.includes('mail-outbox-banner') &&
        readingCode.includes('mail-privacy-banner') &&
        readingCode.includes('reading-thread-stack') &&
        frameCode.includes('blockExternalImagesInHtml') &&
        frameCode.includes('sandbox="allow-same-origin"') &&
        !frameCode.includes('sandbox="allow-same-origin allow-scripts"') &&
        mailMainCode.includes('openEmlFile') &&
        mailIpcCode.includes('VUAOFFICE_DOC_EXTS') &&
        mailIpcCode.includes('VUA_MAIL_IPC.SAVE_ATTACHMENT') &&
        mailIpcCode.includes('VUA_MAIL_IPC.SYNC_CONTACTS') &&
        mailIpcCode.includes('VUA_MAIL_IPC.RETRY_SEND') &&
        mailIpcCode.includes('VUA_MAIL_IPC.UPDATE_EMAIL_META') &&
        mailIpcCode.includes('VUA_MAIL_IPC.PICK_MAIL_ATTACHMENTS') &&
        mailIpcCode.includes('VUA_MAIL_IPC.GET_BRAIN_PROFILE') &&
        mailIpcCode.includes('VUA_MAIL_IPC.GET_TODOS') &&
        mailIpcCode.includes('VUA_MAIL_IPC.GET_CALENDAR_EVENTS') &&
        mailIpcCode.includes('VUA_MAIL_IPC.CREATE_FOLDER') &&
        mailIpcCode.includes('VUA_MAIL_IPC.MARK_ALL_READ') &&
        mailIpcCode.includes('VUA_MAIL_IPC.EMPTY_FOLDER') &&
        mailIpcCode.includes('VUA_MAIL_IPC.CANCEL_SCHEDULED_SEND') &&
        mailIpcCode.includes('VUA_MAIL_IPC.SNOOZE_EMAIL') &&
        mailIpcCode.includes('VUA_MAIL_IPC.UNSUBSCRIBE_EMAIL') &&
        mailIpcCode.includes('VUA_MAIL_IPC.GET_EMAIL_SOURCE') &&
        mailIpcCode.includes('VUA_MAIL_IPC.ADD_BLOCKED_SENDER') &&
        mailIpcCode.includes('VUA_MAIL_IPC.RUN_MAIL_RULES') &&
        mailIpcCode.includes('VUA_MAIL_IPC.RUN_QUICK_STEP') &&
        mailIpcCode.includes('VUA_MAIL_IPC.GET_THREAD_EMAILS') &&
        mailIpcCode.includes('VUA_MAIL_IPC.REOPEN_OAUTH_BROWSER') &&
        mailIpcCode.includes('VUA_MAIL_IPC.SANITIZE_MAILBOX_EXCHANGE') &&
        mailIpcCode.includes('VUA_MAIL_IPC.MIGRATE_EXCHANGE_START') &&
        mailIpcCode.includes('VUA_MAIL_IPC.VERIFY_SMIME') &&
        mailIpcCode.includes('VUA_MAIL_IPC.GET_SMART_FOLDERS') &&
        mailIpcCode.includes('VUA_MAIL_IPC.MUTE_THREAD') &&
        mailIpcCode.includes('VUA_MAIL_IPC.CLEAN_UP_THREAD') &&
        mailIpcCode.includes('VUA_MAIL_IPC.SWEEP_SENDER') &&
        mailIpcCode.includes('VUA_MAIL_IPC.GET_NOTES') &&
        mailIpcCode.includes('VUA_MAIL_IPC.SYNC_CALDAV') &&
        mailIpcCode.includes('VUA_MAIL_IPC.SYNC_CARDDAV') &&
        mailIpcCode.includes('VUA_MAIL_IPC.SEARCH_ORG_DIRECTORY') &&
        mailIpcCode.includes('VUA_MAIL_IPC.AUTODISCOVER_ACCOUNT') &&
        mailIpcCode.includes('sanitizeMailboxExchangeData') &&
        fs.existsSync(path.join(ROOT, 'apps/mail/src/shared/mail-batch24-utils.ts')) &&
        fs.existsSync(path.join(ROOT, 'apps/mail/src/renderer/src/components/notes/NotesView.tsx')) &&
        readingCode.includes('cleanDisplayName') &&
        readingCode.includes('reading-more-menu') &&
        !readingCode.includes('reading-ai-strip') &&
        fs.existsSync(searchThreadPath) &&
        fs.existsSync(mailIntelPath) &&
        fs.existsSync(composeHelpersPath) &&
        fs.existsSync(oauthModalPath) &&
        fs.existsSync(exchangeSanitizerPath) &&
        fs.existsSync(exchangeMigratorPath) &&
        emlBuilderCode.includes('X-Priority') &&
        emlBuilderCode.includes('Disposition-Notification-To') &&
        builderCjsCode.includes("ext: 'eml'") &&
        builderCjsCode.includes('message/rfc822') &&
        !peopleCode.includes('DEMO_CONTACTS') &&
        peopleCode.includes('syncContacts') &&
        !brainCode.includes('DEMO_FACTS') &&
        !todoCode.includes('INITIAL_TASKS') &&
        !calendarCode.includes('DEMO_EVENTS') &&
        !calendarCode.includes('window.prompt')
      )
    },
  },
  {
    name: '2. Cấu hình AI Provider VuaAI Pro (360 CORP Gateway)',
    test: () => {
      const brandCfg = JSON.parse(fs.readFileSync(path.join(ROOT, '360/brand-config.json'), 'utf8'))
      const prov = brandCfg.brand?.defaultProvider
      const label = brandCfg.brand?.vuaaiproLabel
      const openAiProto = fs.readFileSync(
        path.join(ROOT, 'packages/ai-provider/src/protocols/openai-compatible.ts'),
        'utf8',
      )
      return (
        brandCfg.brand?.vendor === '360 CORP' &&
        prov === 'vuaaipro' &&
        label === 'VuaAI Pro' &&
        openAiProto.includes('prompt_cache_key')
      )
    },
  },
  {
    name: '3. Bản quyền AboutModal 360 CORP & Apache 2.0 Attribution',
    test: () => {
      const code = fs.readFileSync(
        path.join(ROOT, 'apps/shell/src/renderer/src/AboutModal.tsx'),
        'utf8',
      )
      return (
        code.includes('360 CORP') &&
        code.includes('Original Work: Copyright 2026 Mainfunc, Inc. (GenOffice)')
      )
    },
  },
  {
    name: '4. Sửa tiêu đề Tab tài liệu (Tab Rename)',
    test: () => {
      const code = fs.readFileSync(path.join(ROOT, 'apps/shell/src/main/tab-manager.ts'), 'utf8')
      return code.includes('renameTab') || code.includes('customTitle') || code.includes('tabTitle')
    },
  },
  {
    name: '5. Tìm kiếm Font tiếng Việt gập dấu (Diacritic-Folding Font Search)',
    test: () => {
      const code = fs.readFileSync(path.join(ROOT, 'packages/ui/src/dropdown.tsx'), 'utf8')
      return (
        code.includes('searchable') &&
        (code.includes('removeAccents') ||
          code.includes('normalize') ||
          code.includes('toLowerCase'))
      )
    },
  },
  {
    name: '6. Offline Apple Vision OCR (macOS Native OCR)',
    test: () =>
      fs.existsSync(path.join(ROOT, 'packages/pdf2docx/ocr-helper/vision-ocr.swift')) ||
      fs.existsSync(path.join(ROOT, 'packages/pdf2docx/src/ocr-vision.ts')),
  },
  {
    name: '7. PDF Forensics Alteration Inspector',
    test: () => fs.existsSync(path.join(ROOT, 'apps/pdf/tests/pdf-forensics.test.ts')),
  },
  {
    name: '8. Cổng tải về vuahethong.net & Update Landing Page',
    test: () => {
      const code = fs.readFileSync(path.join(ROOT, 'apps/shell/src/main/updater.ts'), 'utf8')
      return (
        code.includes("DOWNLOAD_PAGE_URL = 'https://vuahethong.net/#download-desktop-app'") &&
        code.includes('void shell.openExternal(DOWNLOAD_PAGE_URL)')
      )
    },
  },
  {
    name: '9. Động cơ Whitelabel Song Ánh (360/brand-config.json)',
    test: () =>
      fs.existsSync(path.join(ROOT, '360/brand-config.json')) &&
      fs.existsSync(path.join(ROOT, 'scripts/360-brand.js')),
  },
  {
    name: '10. Website VuaOffice & Trình sinh Changelog tự động',
    test: () =>
      fs.existsSync(path.join(ROOT, 'tools/sync-site-updates.mjs')) &&
      fs.existsSync(path.join(ROOT, 'docs/updates.json')),
  },
  {
    name: '11. VuaOffice Egress Tunnel Native Core (360/tunnel/)',
    test: () =>
      fs.existsSync(path.join(ROOT, '360/tunnel/index.ts')) &&
      fs.existsSync(path.join(ROOT, '360/tunnel/client.ts')) &&
      fs.existsSync(path.join(ROOT, '360/tunnel/protocol.ts')) &&
      fs.existsSync(path.join(ROOT, '360/tunnel/allowlist.ts')) &&
      fs.existsSync(path.join(ROOT, '360/tunnel/local-proxy.ts')),
  },
  {
    name: '12. VuaOffice Screenshots & Photo Editor Core + AI Agent (360/screenshots/)',
    test: () => {
      const geo = fs.existsSync(path.join(ROOT, '360/screenshots/src/shared/geometry.ts'))
        ? fs.readFileSync(path.join(ROOT, '360/screenshots/src/shared/geometry.ts'), 'utf8')
        : ''
      const render = fs.existsSync(path.join(ROOT, '360/screenshots/src/renderer/render.ts'))
        ? fs.readFileSync(path.join(ROOT, '360/screenshots/src/renderer/render.ts'), 'utf8')
        : ''
      const editor = fs.existsSync(
        path.join(ROOT, '360/screenshots/src/renderer/ScreenshotsEditor.tsx'),
      )
        ? fs.readFileSync(
            path.join(ROOT, '360/screenshots/src/renderer/ScreenshotsEditor.tsx'),
            'utf8',
          )
        : ''
      return (
        fs.existsSync(path.join(ROOT, '360/screenshots/src/index.ts')) &&
        fs.existsSync(path.join(ROOT, '360/screenshots/src/shared/types.ts')) &&
        fs.existsSync(path.join(ROOT, '360/screenshots/src/main/screenshots-main.ts')) &&
        fs.existsSync(path.join(ROOT, '360/screenshots/src/renderer/ai/screenshots-skill.ts')) &&
        fs.existsSync(path.join(ROOT, '360/screenshots/src/renderer/ai/ScreenshotsAiPanel.tsx')) &&
        geo.includes('hitTestShape') &&
        geo.includes('resizeShapeHandle') &&
        render.includes('cacheImage') &&
        editor.includes('ResizeObserver') &&
        editor.includes('bringToFront')
      )
    },
  },
  {
    name: '13. Cấu hình Phím tắt Toàn hệ thống & VuaHệThống AI Profile / Token Usage (apps/shell/SettingsModal)',
    test: () => {
      const modal = fs.readFileSync(
        path.join(ROOT, 'apps/shell/src/renderer/src/SettingsModal.tsx'),
        'utf8',
      )
      const trackerPath = path.join(ROOT, 'apps/shell/src/main/ai-token-tracker.ts')
      const trackerCode = fs.existsSync(trackerPath) ? fs.readFileSync(trackerPath, 'utf8') : ''
      const captureArgs = fs.readFileSync(
        path.join(ROOT, '360/screenshots/src/shared/capture-args.ts'),
        'utf8',
      )
      return (
        trackerCode.includes('cacheReadTokens') &&
        modal.includes('ShortcutsPane') &&
        modal.includes('keyEventToAccelerator') &&
        modal.includes('formatAcceleratorBadges') &&
        modal.includes('set-ai-profile-card') &&
        modal.includes('set-ai-token-card') &&
        captureArgs.includes('DEFAULT_SCREENSHOT_HOTKEYS') &&
        captureArgs.includes('isValidAccelerator')
      )
    },
  },
  {
    name: '14. Siêu ứng dụng VuaHeThong Pro & Odoo Client Instance SaaS (apps/erp)',
    test: () => {
      const erpMain = fs.existsSync(path.join(ROOT, 'apps/erp/src/main/erp-main.ts'))
      const erpApp = fs.existsSync(path.join(ROOT, 'apps/erp/src/renderer/src/ErpApp.tsx'))
      const homeCode = fs.readFileSync(
        path.join(ROOT, 'apps/shell/src/renderer/src/Home.tsx'),
        'utf8',
      )
      const tabMgr = fs.readFileSync(path.join(ROOT, 'apps/shell/src/main/tab-manager.ts'), 'utf8')
      const menus = fs.readFileSync(path.join(ROOT, 'apps/erp/src/shared/menus.ts'), 'utf8')
      const erpUi = fs.readFileSync(path.join(ROOT, 'apps/erp/src/renderer/src/ErpApp.tsx'), 'utf8')
      // dynamic header menu: read from the instance's own menu service, icons derived by meaning
      const dynamicMenu =
        menus.includes('buildMenuTreeFromWebclient') &&
        menus.includes('menuIconKey') &&
        fs.existsSync(path.join(ROOT, 'apps/erp/src/renderer/src/SystemMenuBar.tsx')) &&
        erpUi.includes('o_menu_systray') &&
        erpUi.includes('getMenuAsTree')
      return (
        erpMain &&
        erpApp &&
        dynamicMenu &&
        homeCode.includes('VuaHeThong Pro') &&
        tabMgr.includes('openErpTab')
      )
    },
  },
  {
    name: '15. VuaOffice Mail — Cấu hình Outlook (SSL/STARTTLS/None + Data File Mapping), Auto-Save Draft, Sync Popup & Batch 2.1 (A1–A5)',
    test: () => {
      const proto = fs.readFileSync(
        path.join(ROOT, 'apps/mail/src/main/network/mail-protocol-client.ts'),
        'utf8',
      )
      const storage = fs.readFileSync(
        path.join(ROOT, 'apps/mail/src/main/db/sqlite-storage.ts'),
        'utf8',
      )
      const cfgForm = fs.readFileSync(
        path.join(ROOT, 'apps/mail/src/renderer/src/components/settings/AccountConfigForm.tsx'),
        'utf8',
      )
      const profile = fs.readFileSync(
        path.join(ROOT, 'apps/mail/src/renderer/src/components/profile/ProfileView.tsx'),
        'utf8',
      )
      const syncModal = fs.existsSync(
        path.join(ROOT, 'apps/mail/src/renderer/src/components/sync/SyncStatusModal.tsx'),
      )
        ? fs.readFileSync(
            path.join(ROOT, 'apps/mail/src/renderer/src/components/sync/SyncStatusModal.tsx'),
            'utf8',
          )
        : ''
      const compose = fs.readFileSync(
        path.join(ROOT, 'apps/mail/src/renderer/src/components/compose/ComposeModal.tsx'),
        'utf8',
      )
      return (
        proto.includes('resolveMailSecurityMode') &&
        proto.includes('createTlsConnectionOptions') &&
        storage.includes('relocateDataDir') &&
        storage.includes('resetDataLocation') &&
        storage.includes('repairAndCompactDb') &&
        storage.includes('searchFullText') &&
        cfgForm.includes('allowSelfSignedCert') &&
        cfgForm.includes("'starttls'") &&
        profile.includes('changeDataLocation') &&
        syncModal.includes('SyncStatusModal') &&
        compose.includes('hasMeaningfulDraftContent')
      )
    },
  },
]

let allPassed = true
for (const item of checks) {
  try {
    if (item.test()) {
      console.log(`  ✅ ${item.name}`)
    } else {
      console.error(`  ❌ THẤT BẠI: ${item.name} đã bị mất hoặc bị ghi đè!`)
      allPassed = false
    }
  } catch (err) {
    console.error(`  ❌ LỖI KIỂM TRA: ${item.name} (${err.message})`)
    allPassed = false
  }
}

if (!allPassed) {
  console.error(
    '\n🚨 CẢNH BÁO: Phát hiện tính năng 360 CORP bị thất lạc sau merge hoặc cập nhật! Vui lòng khôi phục trước khi release.',
  )
  process.exit(1)
}

console.log(
  `\n🎉 [360-Features] ĐẠT — Toàn bộ ${checks.length}/${checks.length} tính năng độc quyền của 360 CORP được bảo toàn đầy đủ 100%!\n`,
)
