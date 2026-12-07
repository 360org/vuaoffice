/* global document, window, location, getComputedStyle, requestAnimationFrame, DataTransfer, ClipboardEvent -- evaluated inside the page by Playwright */
/**
 * End-to-end check of the Screenshots tab on the real built shell (23 cases:
 * every tool, undo/redo, crop, clipboard, PNG/JPEG save, close guard, theme,
 * hotkeys, IPC trust boundary). Run after `npm run build -w @genoffice/shell`:
 *   node 360/screenshots/tests/app.e2e.mjs
 * Exits non-zero when any case fails.
 */
import { _electron as electron } from 'playwright'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'
const ROOT = fileURLToPath(new URL('../../../', import.meta.url))
const require = createRequire(import.meta.url)
import { mkdtempSync, writeFileSync, existsSync, readFileSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const ud = mkdtempSync(join(tmpdir(), 'vo-ss-'))
const outDir = mkdtempSync(join(tmpdir(), 'vo-ss-out-'))
writeFileSync(join(ud, 'app-settings.json'), JSON.stringify({ onboardingSeen: true }))
const { ELECTRON_RUN_AS_NODE: _runAsNode, ...env } = process.env
const app = await electron.launch({
  executablePath: require('electron'),
  args: [join(ROOT, 'apps/shell')],
  env: { ...env, GENOFFICE_USER_DATA: ud, GENOFFICE_NO_SPARE_VIEW: '1', GENOFFICE_LANG: 'vi' },
  timeout: 60000,
})
const errs = []
app.process().stderr.on('data', (d) => {
  const s = String(d)
  if (/Uncaught|TypeError|ReferenceError|screenshots/i.test(s) && !/chrome-pressed|EGL/.test(s))
    errs.push(s.slice(0, 300))
})
const results = []
const check = (name, ok, detail = '') => {
  results.push({ name, ok: !!ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`)
}

const home = await app.firstWindow({ timeout: 60000 })
await home.waitForSelector('.quick-cards', { timeout: 30000 })
await home.locator('.quick-card', { hasText: 'Chụp màn hình AI' }).first().click()
const findSS = async () => {
  for (let i = 0; i < 80; i++) {
    for (const w of app.windows())
      if ((await w.evaluate(() => location.href).catch(() => '')).includes('screenshots')) return w
    await new Promise((r) => setTimeout(r, 250))
  }
  return null
}
const ss = await findSS()
check('1. Mở tab Screenshots từ thẻ Home', ss)
await ss.waitForSelector('.ss-root')
ss.on('pageerror', (e) => errs.push('pageerror ' + e.message))

// 2. single tab: clicking the card again focuses the same tab
await home
  .locator('.quick-card', { hasText: 'Chụp màn hình AI' })
  .first()
  .click()
  .catch(() => {})
await home.waitForTimeout(400)
const tabCount = await home.evaluate(
  () =>
    [...document.querySelectorAll('.tab-item')].filter((t) => /Chụp màn hình/.test(t.textContent))
      .length,
)
check('2. Mở lại không nhân đôi tab', tabCount === 1, `${tabCount} tab`)

// 3. paste an image (400x300 white with a black square) through a real paste event
await ss.bringToFront?.()
await ss.evaluate(async () => {
  const c = document.createElement('canvas')
  c.width = 400
  c.height = 300
  const g = c.getContext('2d')
  g.fillStyle = '#ffffff'
  g.fillRect(0, 0, 400, 300)
  g.fillStyle = '#000000'
  g.fillRect(20, 20, 60, 60)
  g.fillStyle = '#123456'
  g.font = '28px sans-serif'
  g.fillText('SECRET 1234', 150, 250)
  const blob = await new Promise((r) => c.toBlob(r, 'image/png'))
  const dt = new DataTransfer()
  dt.items.add(new File([blob], 'p.png', { type: 'image/png' }))
  window.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt }))
})
await ss.waitForSelector('canvas.ss-canvas', { timeout: 10000 })
await ss.waitForTimeout(300)
const dims = await ss.evaluate(() => {
  const c = document.querySelector('canvas.ss-canvas')
  return { w: c.width, h: c.height }
})
check(
  '3. Dán ảnh từ clipboard (⌘V) vào bàn vẽ',
  dims.w === 400 && dims.h === 300,
  `${dims.w}x${dims.h}`,
)

// helpers: image px -> screen px, read a pixel of the live canvas
const toScreen = async (x, y) =>
  ss.evaluate(
    ([x, y]) => {
      const c = document.querySelector('canvas.ss-canvas')
      const r = c.getBoundingClientRect()
      return [r.left + (x * r.width) / c.width, r.top + (y * r.height) / c.height]
    },
    [x, y],
  )
const px = async (x, y) =>
  ss.evaluate(
    ([x, y]) => [
      ...document.querySelector('canvas.ss-canvas').getContext('2d').getImageData(x, y, 1, 1).data,
    ],
    [x, y],
  )
const settle = () =>
  ss.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
const drag = async (a, b, steps = 8) => {
  await settle()
  const [x1, y1] = await toScreen(...a)
  const [x2, y2] = await toScreen(...b)
  await ss.mouse.move(x1, y1)
  await ss.mouse.down()
  await ss.mouse.move(x2, y2, { steps })
  await ss.mouse.up()
  await ss.waitForTimeout(120)
}
const tool = async (label) => {
  await ss.click(`.ss-toolbar button[aria-label="${label}"]`)
  await ss.waitForTimeout(60)
}
const isRed = ([r, g, b]) => r > 180 && g < 90 && b < 90

// 4. arrow
await tool('Mũi tên')
await drag([120, 60], [300, 140])
const arrowPx = await px(210, 100)
check('4. Vẽ mũi tên (A)', isRed(arrowPx), JSON.stringify(arrowPx))

// 5. rectangle outline (edge red, inside untouched)
await tool('Khung chữ nhật')
await drag([40, 120], [140, 200])
const rectEdge = await px(90, 120),
  rectIn = await px(90, 160)
check(
  '5. Vẽ khung chữ nhật (R): viền đỏ, ruột giữ nguyên',
  isRed(rectEdge) && rectIn[0] > 240 && rectIn[1] > 240,
  `${rectEdge} / ${rectIn}`,
)

// 6. ellipse
await tool('Hình elip')
await drag([200, 150], [300, 210])
check('6. Vẽ hình elip (O)', isRed(await px(250, 150)) || isRed(await px(250, 151)))

// 7. color switch via keyboard digit 5 (360 blue) + line
await ss.keyboard.press('5')
await tool('Đường thẳng')
await drag([10, 290], [390, 290])
const linePx = await px(200, 290)
check(
  '7. Phím số đổi màu + vẽ đường thẳng (L)',
  linePx[2] > 150 && linePx[0] < 60,
  JSON.stringify(linePx),
)

// 8. pen freehand
await ss.keyboard.press('1')
await tool('Bút vẽ')
await drag([330, 30], [390, 90], 15)
check('8. Bút vẽ tự do (P)', isRed(await px(360, 60)))

// 9. highlighter semi-transparent over the black square
await ss.keyboard.press('3')
await tool('Bút dạ quang')
await drag([15, 50], [85, 50], 10)
const hl = await px(50, 50)
check(
  '9. Bút dạ quang bán trong suốt (H)',
  hl[0] > 40 && hl[0] < 200 && hl[2] < 60,
  JSON.stringify(hl),
)

// 10. step numbers 1 and 2
await ss.keyboard.press('1')
await tool('Đánh số bước')
for (const [x, y] of [
  [350, 200],
  [380, 230],
]) {
  const [sx, sy] = await toScreen(x, y)
  await ss.mouse.click(sx, sy)
}
await ss.waitForTimeout(150)
check('10. Đánh số bước tự tăng (N)', isRed(await px(342, 192)) && isRed(await px(372, 222)))

// 11. text
await tool('Chữ')
{
  const [sx, sy] = await toScreen(150, 20)
  await ss.mouse.click(sx, sy)
}
await ss.waitForSelector('.ss-text-input')
await ss.keyboard.type('Ghi chú')
await ss.keyboard.press('Enter')
await ss.waitForTimeout(150)
const textPainted = await ss.evaluate(() => {
  const g = document.querySelector('canvas.ss-canvas').getContext('2d')
  const d = g.getImageData(150, 20, 140, 30).data
  let red = 0
  for (let i = 0; i < d.length; i += 4) if (d[i] > 180 && d[i + 1] < 90) red++
  return red
})
check('11. Chèn chữ (T) có viền tương phản', textPainted > 30, `${textPainted} px đỏ`)

// 12. pixelate: the dark text pixels are gone (blocks average them with the white page)
const darkest = () =>
  ss.evaluate(() => {
    const d = document
      .querySelector('canvas.ss-canvas')
      .getContext('2d')
      .getImageData(150, 225, 200, 35).data
    let m = 255
    for (let i = 0; i < d.length; i += 4)
      m = Math.min(m, 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2])
    return Math.round(m)
  })
const darkBefore = await darkest()
await tool('Làm mờ')
await drag([145, 220], [355, 262])
const darkAfter = await darkest()
check(
  '12. Làm mờ pixelate che chữ nhạy cảm (B)',
  darkBefore < 80 && darkAfter > 120,
  `độ tối nhất ${darkBefore} → ${darkAfter}`,
)

// 13. undo / redo: the whole region goes back and forth
const regionHash = () =>
  ss.evaluate(() => {
    const d = document
      .querySelector('canvas.ss-canvas')
      .getContext('2d')
      .getImageData(140, 215, 220, 50).data
    let h = 0
    for (let i = 0; i < d.length; i++) h = (h * 31 + d[i]) | 0
    return h
  })
const hBlur = await regionHash()
await ss.keyboard.press('Meta+z')
await ss.waitForTimeout(150)
const hUndo = await regionHash()
await ss.keyboard.press('Meta+Shift+z')
await ss.waitForTimeout(150)
const hRedo = await regionHash()
check('13. Hoàn tác ⌘Z / làm lại ⇧⌘Z', hUndo !== hBlur && hRedo === hBlur)

// 14. copy to the real system clipboard
await ss.keyboard.press('Meta+c')
await ss.waitForTimeout(500)
const clip = await app.evaluate(({ clipboard }) => {
  const i = clipboard.readImage()
  return i.isEmpty() ? null : i.getSize()
})
const toast = await ss.evaluate(() => document.querySelector('.ss-toast')?.textContent)
check(
  '14. Sao chép ⌘C vào clipboard hệ thống',
  clip && clip.width === 400 && clip.height === 300,
  `${JSON.stringify(clip)} · "${toast}"`,
)

// 15. save PNG + JPEG through the real IPC (dialog stubbed to a temp path)
const pngPath = join(outDir, 'shot.png'),
  jpgPath = join(outDir, 'shot.jpg')
await tool('Bút vẽ')
await drag([300, 150], [330, 170]) // make it dirty again
await app.evaluate(({ dialog }, p) => {
  dialog.showSaveDialog = async () => ({ canceled: false, filePath: p })
}, pngPath)
await ss.keyboard.press('Meta+s')
await ss.waitForTimeout(800)
const pngOk =
  existsSync(pngPath) && readFileSync(pngPath).subarray(0, 4).toString('hex') === '89504e47'
await app.evaluate(({ dialog }, p) => {
  dialog.showSaveDialog = async () => ({ canceled: false, filePath: p })
}, jpgPath)
await ss.click('.ss-toolbar button[aria-label="Lưu…"]')
await ss.waitForTimeout(800)
const jpgOk =
  existsSync(jpgPath) && readFileSync(jpgPath).subarray(0, 3).toString('hex') === 'ffd8ff'
check(
  '15. Lưu ⌘S ra PNG và JPEG',
  pngOk && jpgOk,
  `png ${pngOk ? statSync(pngPath).size : 0}B, jpg ${jpgOk ? statSync(jpgPath).size : 0}B`,
)

// 16. crop
await ss.keyboard.press('c')
await ss.waitForSelector('.ss-cropbar')
await drag([30, 30], [230, 130])
await ss.keyboard.press('Enter')
await ss.waitForTimeout(500)
const cropDims = await ss.evaluate(() => {
  const c = document.querySelector('canvas.ss-canvas')
  return { w: c.width, h: c.height }
})
check(
  '16. Cắt ảnh (C + Enter)',
  Math.abs(cropDims.w - 200) <= 2 && Math.abs(cropDims.h - 100) <= 2,
  `${cropDims.w}x${cropDims.h}`,
)
await ss.keyboard.press('Meta+z')
await ss.waitForTimeout(400)
const uncrop = await ss.evaluate(() => {
  const c = document.querySelector('canvas.ss-canvas')
  return { w: c.width, h: c.height }
})
check(
  '17. Hoàn tác phép cắt khôi phục ảnh gốc',
  uncrop.w === 400 && uncrop.h === 300,
  `${uncrop.w}x${uncrop.h}`,
)

// 17c-17g. Yandex.Disk-style crop frame: starts full-image, 8 handles, drag corners/edges, move
const canvasDims = () =>
  ss.evaluate(() => {
    const c = document.querySelector('canvas.ss-canvas')
    return { w: c.width, h: c.height }
  })
const frame = () =>
  ss.evaluate(() => {
    const c = document.querySelector('canvas.ss-canvas').getBoundingClientRect()
    const f = document.querySelector('.ss-crop')?.getBoundingClientRect()
    return f
      ? {
          x: Math.round(((f.left - c.left) * 400) / c.width),
          y: Math.round(((f.top - c.top) * 300) / c.height),
          w: Math.round((f.width * 400) / c.width),
          h: Math.round((f.height * 300) / c.height),
          handles: document.querySelectorAll('.ss-crop-handle').length,
        }
      : null
  })
await ss.keyboard.press('c')
await ss.waitForTimeout(150)
const f0 = await frame()
check(
  '17c. Bấm Cắt: khung phủ toàn ảnh, đủ 8 tay nắm',
  f0 && f0.x === 0 && f0.y === 0 && f0.w === 400 && f0.h === 300 && f0.handles === 8,
  JSON.stringify(f0),
)
await drag([400, 300], [300, 220])
const f1 = await frame()
check(
  '17d. Kéo góc dưới phải thu khung',
  f1 && Math.abs(f1.w - 300) <= 3 && Math.abs(f1.h - 220) <= 3 && f1.x === 0,
  JSON.stringify(f1),
)
await drag([0, 110], [50, 110])
const f2 = await frame()
check(
  '17e. Kéo cạnh trái chỉ đổi chiều ngang',
  f2 &&
    Math.abs(f2.x - 50) <= 3 &&
    Math.abs(f2.w - 250) <= 3 &&
    f2.y === 0 &&
    Math.abs(f2.h - 220) <= 3,
  JSON.stringify(f2),
)
await drag([170, 110], [200, 140])
const f3 = await frame()
check(
  '17f. Kéo bên trong di chuyển khung, giữ kích thước',
  f3 &&
    Math.abs(f3.x - 80) <= 3 &&
    Math.abs(f3.y - 30) <= 3 &&
    Math.abs(f3.w - 250) <= 3 &&
    Math.abs(f3.h - 220) <= 3,
  JSON.stringify(f3),
)
await drag([200, 150], [900, 900])
const f4 = await frame()
check(
  '17g. Kéo khung ra ngoài vẫn nằm trong ảnh',
  f4 && f4.x + f4.w <= 401 && f4.y + f4.h <= 301 && Math.abs(f4.w - 250) <= 3,
  JSON.stringify(f4),
)
await ss.click('.ss-cropbar .ss-text-btn.primary')
await ss.waitForTimeout(500)
const c5 = await canvasDims()
check(
  '17h. Nút Áp dụng cắt đúng khung đã chỉnh',
  Math.abs(c5.w - 250) <= 3 && Math.abs(c5.h - 220) <= 3,
  `${c5.w}x${c5.h}`,
)
await ss.keyboard.press('Meta+z')
await ss.waitForTimeout(400)
await ss.keyboard.press('c')
await ss.waitForTimeout(150)
await ss.keyboard.press('Escape')
await ss.waitForTimeout(150)
const c6 = await canvasDims()
check(
  '17i. Esc huỷ cắt, ảnh giữ nguyên',
  c6.w === 400 && c6.h === 300 && !(await ss.$('.ss-crop')),
  `${c6.w}x${c6.h}`,
)

// 17j-17n. keyboard shortcuts (Yandex.Disk parity)
const cssWidth = () =>
  ss.evaluate(() =>
    Math.round(document.querySelector('canvas.ss-canvas').getBoundingClientRect().width),
  )
await ss.keyboard.press('Meta+0')
await ss.waitForTimeout(200)
const w100 = await cssWidth()
await ss.keyboard.press('Meta+=')
await ss.waitForTimeout(200)
const w150 = await cssWidth()
await ss.keyboard.press('Meta+-')
await ss.keyboard.press('Meta+-')
await ss.waitForTimeout(200)
const w75 = await cssWidth()
check(
  '17j. ⌘0 / ⌘+ / ⌘− đổi mức phóng to',
  w100 === 400 && w150 === 600 && w75 === 300,
  `${w100} → ${w150} → ${w75}`,
)
await ss.click('.ss-text-btn:has-text("Vừa khung")')
await ss.waitForTimeout(200)

await ss.keyboard.press('c')
await ss.waitForTimeout(150)
await drag([400, 300], [300, 200])
await ss.keyboard.press('ArrowRight')
await ss.keyboard.press('Shift+ArrowDown')
await ss.waitForTimeout(150)
const nudged = await frame()
check(
  '17k. Phím mũi tên dịch khung cắt 1px, Shift 4px',
  nudged && nudged.x === 1 && nudged.y === 4 && Math.abs(nudged.w - 300) <= 3,
  JSON.stringify(nudged),
)
await ss.keyboard.press('Escape')
await ss.waitForTimeout(150)

await app.evaluate(({ dialog }) => {
  globalThis.__opened = false
  dialog.showOpenDialog = async () => {
    globalThis.__opened = true
    return { canceled: true, filePaths: [] }
  }
})
await ss.keyboard.press('Meta+o')
await ss.waitForTimeout(400)
check('17l. ⌘O mở hộp thoại chọn ảnh', await app.evaluate(() => globalThis.__opened))

const tips = await ss.evaluate(() =>
  [...document.querySelectorAll('.ss-toolbar [title]')].map((b) => b.getAttribute('title')),
)
const want = ['(⌥⇧⌘1)', '(⌥⇧⌘2)', '(⌥⇧⌘3)', '(⌘O)', '(⌘Z)', '(⇧⌘Z)', '(⌘C)', '(⌘S)', '(A)', '(C)']
const missing = want.filter((w) => !tips.some((t) => t.includes(w)))
check('17m. Tooltip hiện phím tắt cho mọi nút', missing.length === 0, missing.join(' '))

const ignored = await app.evaluate(({ webContents }) => {
  const wc = webContents.getAllWebContents().find((w) => w.getURL().includes('screenshots'))
  const seen = []
  const orig = wc.setIgnoreMenuShortcuts.bind(wc)
  wc.setIgnoreMenuShortcuts = (v) => {
    seen.push(v)
    orig(v)
  }
  globalThis.__seen = seen
  return true
})
await app.evaluate(async ({ webContents }) => {
  const wc = webContents.getAllWebContents().find((w) => w.getURL().includes('screenshots'))
  const send = (keyCode, modifiers = []) => {
    wc.sendInputEvent({ type: 'keyDown', keyCode, modifiers })
    wc.sendInputEvent({ type: 'keyUp', keyCode, modifiers })
  }
  send('z', ['meta'])
  send('w', ['meta'])
  send('a')
  await new Promise((r) => setTimeout(r, 200))
})
const seen = await app.evaluate(() => globalThis.__seen)
check(
  '17n. ⌘Z đi thẳng vào editor, ⌘W và phím thường vẫn để menu xử lý',
  ignored && seen[0] === true && seen.slice(2).every((v) => v === false),
  JSON.stringify(seen),
)

// 17b. paste inserts an undoable image overlay; open replaces base undoably (annotations are never wiped)
await tool('Mũi tên')
await drag([60, 200], [160, 240])
const hBefore = await ss.evaluate(() => {
  const d = document
    .querySelector('canvas.ss-canvas')
    .getContext('2d')
    .getImageData(0, 0, 400, 300).data
  let h = 0
  for (let i = 0; i < d.length; i++) h = (h * 31 + d[i]) | 0
  return h
})
await ss.evaluate(async () => {
  const c = document.createElement('canvas')
  c.width = 120
  c.height = 80
  const g = c.getContext('2d')
  g.fillStyle = '#00aa00'
  g.fillRect(0, 0, 120, 80)
  const blob = await new Promise((r) => c.toBlob(r, 'image/png'))
  const dt = new DataTransfer()
  dt.items.add(new File([blob], 'n.png', { type: 'image/png' }))
  window.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt }))
})
await ss.waitForTimeout(500)
const pastedCenter = await px(200, 150)
const pastedHandles = await ss.locator('.ss-selection-handle').count()
await ss.keyboard.press('Meta+z')
await ss.waitForTimeout(500)
const hAfterPasteUndo = await ss.evaluate(() => {
  const c = document.querySelector('canvas.ss-canvas')
  if (c.width !== 400) return c.width
  const d = c.getContext('2d').getImageData(0, 0, 400, 300).data
  let h = 0
  for (let i = 0; i < d.length; i++) h = (h * 31 + d[i]) | 0
  return h
})
const greenOverlayRendered = pastedCenter[1] > 140 && pastedCenter[0] < 40 && pastedHandles === 8
// Now test replacing base via Open image (⌘O): replaces canvas to 120x80 and ⌘Z restores 400x300 + annotations
const openReplacePath = join(outDir, 'replace-120x80.png')
const replaceB64 = await ss.evaluate(async () => {
  const c = document.createElement('canvas')
  c.width = 120
  c.height = 80
  const g = c.getContext('2d')
  g.fillStyle = '#00aa00'
  g.fillRect(0, 0, 120, 80)
  const blob = await new Promise((r) => c.toBlob(r, 'image/png'))
  const buf = new Uint8Array(await blob.arrayBuffer())
  let bin = ''
  for (const b of buf) bin += String.fromCharCode(b)
  return btoa(bin)
})
writeFileSync(openReplacePath, Buffer.from(replaceB64, 'base64'))
await app.evaluate(({ dialog }, p) => {
  dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] })
}, openReplacePath)
await ss.keyboard.press('Meta+o')
await ss.waitForTimeout(500)
const replaced = await ss.evaluate(() => document.querySelector('canvas.ss-canvas').width)
await ss.keyboard.press('Meta+z')
await ss.waitForTimeout(500)
const hBack = await ss.evaluate(() => {
  const c = document.querySelector('canvas.ss-canvas')
  if (c.width !== 400) return c.width
  const d = c.getContext('2d').getImageData(0, 0, 400, 300).data
  let h = 0
  for (let i = 0; i < d.length; i++) h = (h * 31 + d[i]) | 0
  return h
})
check(
  '17b. Dán chèn ảnh lớp trên & Mở ảnh mới không xoá chú thích cũ (⌘Z khôi phục)',
  greenOverlayRendered && hAfterPasteUndo === hBefore && replaced === 120 && hBack === hBefore,
  `overlay=${greenOverlayRendered} thay=${replaced}px`,
)

// 18. close guard: dirty tab prompts; Cancel keeps it
await tool('Mũi tên')
await drag([50, 250], [150, 280])
await app.evaluate(({ dialog }) => {
  globalThis.__prompts = []
  dialog.showMessageBox = async (...a) => {
    const o = a.length > 1 ? a[1] : a[0]
    globalThis.__prompts.push(o.message)
    return { response: 2, checkboxChecked: false }
  }
})
await home.evaluate(() => {
  const t = [...document.querySelectorAll('.tab-item')].find((x) =>
    /Chụp màn hình/.test(x.textContent),
  )
  t?.querySelector('.tab-close, button[aria-label]')?.click()
})
await home.waitForTimeout(600)
const prompted = await app.evaluate(() => globalThis.__prompts)
const stillOpen = await home.evaluate(() =>
  [...document.querySelectorAll('.tab-item')].some((t) => /Chụp màn hình/.test(t.textContent)),
)
check(
  '18. Đóng tab chưa lưu hỏi xác nhận, Huỷ giữ tab',
  prompted.length === 1 && stillOpen,
  JSON.stringify(prompted),
)

// 19. "Don't Save" closes
await app.evaluate(({ dialog }) => {
  dialog.showMessageBox = async () => ({ response: 1, checkboxChecked: false })
})
await home.evaluate(() => {
  const t = [...document.querySelectorAll('.tab-item')].find((x) =>
    /Chụp màn hình/.test(x.textContent),
  )
  t?.querySelector('.tab-close, button[aria-label]')?.click()
})
await home.waitForTimeout(600)
const closed = !(await home.evaluate(() =>
  [...document.querySelectorAll('.tab-item')].some((t) => /Chụp màn hình/.test(t.textContent)),
))
check('19. Chọn "Không lưu" thì đóng tab', closed)

// 20. dark theme follows the shell
await home.locator('.quick-card', { hasText: 'Chụp màn hình AI' }).first().click()
const ss2 = await findSS()
await ss2.waitForSelector('.ss-root')
await home.evaluate(() => window.aiOffice.setTheme('dark'))
await ss2.waitForTimeout(500)
const dark = await ss2.evaluate(() => ({
  attr: document.documentElement.getAttribute('data-theme'),
  bg: getComputedStyle(document.querySelector('.ss-toolbar')).backgroundColor,
}))
await home.evaluate(() => window.aiOffice.setTheme('system'))
check(
  '20. Theme tối áp dụng ngay cho tab',
  dark.attr === 'dark' && /rgb\((\d+)/.exec(dark.bg) && Number(/rgb\((\d+)/.exec(dark.bg)[1]) < 80,
  JSON.stringify(dark),
)

// 21. hotkeys registered
const hk = await app.evaluate(({ globalShortcut }) =>
  [
    'CommandOrControl+Alt+Shift+1',
    'CommandOrControl+Alt+Shift+2',
    'CommandOrControl+Alt+Shift+3',
  ].map((a) => globalShortcut.isRegistered(a)),
)
check('21. Đăng ký phím tắt toàn cục ⌥⇧⌘1/2/3', hk.every(Boolean), JSON.stringify(hk))

// 22. IPC rejects non-PNG payloads (trust boundary)
const bad = await ss2.evaluate(() =>
  window.screenshotsApi.copy(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9])),
)
check('22. IPC từ chối dữ liệu không phải PNG', bad === false)

// 24-28. Re-select, move, resize, hollow interior draw, image insert & z-order on a clean canvas
await ss2.evaluate(async () => {
  const c = document.createElement('canvas')
  c.width = 400
  c.height = 300
  const g = c.getContext('2d')
  g.fillStyle = '#ffffff'
  g.fillRect(0, 0, 400, 300)
  const blob = await new Promise((r) => c.toBlob(r, 'image/png'))
  const dt = new DataTransfer()
  dt.items.add(new File([blob], 'clean.png', { type: 'image/png' }))
  window.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt }))
})
await ss2.waitForSelector('canvas.ss-canvas', { timeout: 10000 })
await ss2.waitForTimeout(300)

const toScreen2 = async (x, y) =>
  ss2.evaluate(
    ([x, y]) => {
      const c = document.querySelector('canvas.ss-canvas')
      const r = c.getBoundingClientRect()
      return [r.left + (x * r.width) / c.width, r.top + (y * r.height) / c.height]
    },
    [x, y],
  )
const px2 = async (x, y) =>
  ss2.evaluate(
    ([x, y]) => [
      ...document.querySelector('canvas.ss-canvas').getContext('2d').getImageData(x, y, 1, 1).data,
    ],
    [x, y],
  )
const settle2 = () =>
  ss2.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
const drag2 = async (a, b, steps = 8) => {
  await settle2()
  const [x1, y1] = await toScreen2(...a)
  const [x2, y2] = await toScreen2(...b)
  await ss2.mouse.move(x1, y1)
  await ss2.mouse.down()
  await ss2.mouse.move(x2, y2, { steps })
  await ss2.mouse.up()
  await ss2.waitForTimeout(140)
  await settle2()
}
const tool2 = async (label) => {
  await ss2.click(`.ss-toolbar button[aria-label="${label}"]`)
  await ss2.waitForTimeout(60)
}

// 24. Draw a large hollow rect, draw an arrow INSIDE it without hijacking, then re-select & move the rect
await ss2.keyboard.press('1')
await tool2('Khung chữ nhật')
await drag2([30, 30], [230, 190])
await tool2('Mũi tên')
await ss2.keyboard.press('5')
await drag2([80, 110], [180, 110])
const rectBorderStillAt30 = isRed(await px2(30, 110))
const arrowInsideDrawn = (await px2(130, 110))[2] > 150
check(
  '24. Vẽ mũi tên bên trong khung chữ nhật rỗng không bị cướp thao tác',
  rectBorderStillAt30 && arrowInsideDrawn,
  `border=${rectBorderStillAt30}, arrow=${arrowInsideDrawn}`,
)

// 25. Re-select rect via border, drag it (+40, +30), then resize via SE handle
await drag2([30, 110], [70, 140])
const oldRectGone = (await px2(30, 110))[0] > 240 && (await px2(30, 110))[1] > 240
const newRectMoved = isRed(await px2(70, 140))
await drag2([270, 220], [310, 250])
const rectResized = isRed(await px2(310, 230))
check(
  '25. Chọn lại khung chữ nhật, kéo di chuyển & kéo tay nắm đổi kích thước',
  oldRectGone && newRectMoved && rectResized,
  `${oldRectGone}/${newRectMoved}/${rectResized}`,
)

// 26. Re-select arrow, move its tip handle & delete
await drag2([180, 110], [180, 170])
const arrowEndpointMoved = (await px2(180, 170))[2] > 150
await ss2.keyboard.press('Backspace')
await ss2.waitForTimeout(120)
const arrowDeleted = (await px2(180, 170))[0] > 240 && (await px2(180, 170))[1] > 240
check(
  '26. Chọn lại mũi tên, kéo đổi đầu mũi tên & xoá bằng Backspace',
  arrowEndpointMoved && arrowDeleted,
  `${arrowEndpointMoved}/${arrowDeleted}`,
)

// 27. Insert overlay image, verify immediate paint, move & resize it, and re-order Z-index
await ss2.evaluate(async () => {
  const c = document.createElement('canvas')
  c.width = 80
  c.height = 60
  const g = c.getContext('2d')
  g.fillStyle = '#e03131'
  g.fillRect(0, 0, 80, 60)
  const blob = await new Promise((r) => c.toBlob(r, 'image/png'))
  const dt = new DataTransfer()
  dt.items.add(new File([blob], 'overlay.png', { type: 'image/png' }))
  window.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt }))
})
await ss2.waitForTimeout(300)
const imgCenterRed = isRed(await px2(200, 150))
await drag2([200, 150], [260, 150])
const imgMoved = isRed(await px2(260, 150)) && (await px2(190, 150))[0] > 240
// Draw a blue line across (260, 150) — initially on top of image, then bring image forward and send backward
await tool2('Đường thẳng')
await ss2.keyboard.press('5')
await drag2([210, 150], [310, 150])
const pBlue1 = await px2(260, 150)
const blueOnTop = pBlue1[2] > 150 && pBlue1[0] < 60
await tool2('Chọn & Di chuyển')
await drag2([260, 165], [260, 165], 2)
await ss2.click('.ss-toolbar button[aria-label="Đưa lên trên"]')
await ss2.waitForTimeout(150)
const imgBackOnTop = isRed(await px2(260, 150))
await ss2.click('.ss-toolbar button[aria-label="Đưa xuống dưới"]')
await ss2.waitForTimeout(150)
const pBlue2 = await px2(260, 150)
const blueBackOnTop = pBlue2[2] > 150 && pBlue2[0] < 60
check(
  '27. Chèn ảnh hiển thị ngay, di chuyển & đổi thứ tự lớp (Đưa lên trên / xuống dưới)',
  imgCenterRed && imgMoved && blueOnTop && imgBackOnTop && blueBackOnTop,
  `${imgCenterRed}/${imgMoved}/${blueOnTop}/${imgBackOnTop}/${blueBackOnTop}`,
)

check('23. Không có lỗi JS trong renderer/main', errs.length === 0, errs.join(' | ').slice(0, 300))
console.log('SUMMARY', results.filter((r) => r.ok).length + '/' + results.length)
await app.evaluate(({ app }) => app.exit(0)).catch(() => {})
process.exit(results.every((r) => r.ok) ? 0 : 1)
