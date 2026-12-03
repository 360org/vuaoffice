import fs from 'node:fs'
import path from 'node:path'

const ROOT = process.cwd()

console.log('🔍 [360-Features] Đang kiểm tra tính vẹn toàn của 14 tính năng độc quyền 360 CORP...')

const checks = [
  {
    name: '1. Module VuaOffice Mail (apps/mail)',
    test: () =>
      fs.existsSync(path.join(ROOT, 'apps/mail/src/main/mail-main.ts')) &&
      fs.existsSync(path.join(ROOT, 'apps/mail/src/renderer/src/App.tsx')),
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
  '\n🎉 [360-Features] ĐẠT — Toàn bộ 14/14 tính năng độc quyền của 360 CORP được bảo toàn đầy đủ 100%!\n',
)
