import React, { useCallback, useMemo, useRef, useState } from 'react'
import { highlightTextInHtml } from '../../../../shared/mail-batch24-utils'

/**
 * Khung hiển thị nội dung HTML của email — CÁCH LY BẮT BUỘC.
 * ---------------------------------------------------------------------------
 * Nội dung email do người gửi kiểm soát hoàn toàn, nên nó KHÔNG BAO GIỜ được
 * đưa thẳng vào cây DOM của ứng dụng. Trước đây ReadingPane dùng
 * `dangerouslySetInnerHTML` với `body.html`, tạo ra hai lỗi:
 *
 *  1. XSS: một email chứa `<script>` hoặc thuộc tính sự kiện (`onerror`,
 *     `onload`…) chạy được mã tùy ý ngay trong tiến trình Renderer, nơi có
 *     quyền gọi các API mà preload công bố qua contextBridge.
 *  2. Rò rỉ CSS: thẻ `<style>` trong email áp lên TOÀN BỘ giao diện ứng dụng,
 *     cho phép người gửi đổi giao diện app của người nhận.
 *
 * Cách xử lý ở đây là cách ly bằng `<iframe sandbox>` thay vì lọc chuỗi:
 *
 *  - Thuộc tính `sandbox` KHÔNG chứa `allow-scripts`, nên trình duyệt chặn mọi
 *    dạng thực thi: thẻ `<script>`, thuộc tính sự kiện inline, và URL
 *    `javascript:`. Đây là chặn ở tầng trình duyệt, không phụ thuộc vào một bộ
 *    lọc chuỗi vốn luôn có nguy cơ bị vượt qua bằng biến thể mã hóa mới.
 *  - Không có `allow-forms`, `allow-popups`, `allow-top-navigation`: email
 *    không thể gửi biểu mẫu, mở cửa sổ, hay điều hướng cửa sổ chính đi nơi khác.
 *  - CSS của email bị giới hạn trong tài liệu của iframe, không chạm tới app.
 *
 * `allow-same-origin` được bật CÓ CHỦ ĐÍCH và an toàn ở đây: nó chỉ cho phép
 * khung cha đọc chiều cao nội dung để tự giãn khung. Cảnh báo kinh điển
 * "đừng kết hợp allow-same-origin với allow-scripts" chỉ áp dụng khi CẢ HAI
 * cùng bật — thiếu `allow-scripts` thì nội dung vẫn hoàn toàn trơ.
 *
 * ⚠️ Khi sửa tệp này: KHÔNG thêm `allow-scripts` vào danh sách sandbox. Thêm
 * vào là mở lại đúng lỗ hổng XSS mà nó sinh ra để bịt.
 */

/** Nền tài liệu email cố định theo chuẩn "dark chrome, white paper" (CLAUDE.md quy tắc 4). */
const FRAME_DOCUMENT_STYLE = `
  <style>
    html, body {
      margin: 0;
      padding: 4px 2px 12px;
      background: #ffffff;
      color: #1e293b;
      font-family: -apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI', Inter, Roboto, Arial, sans-serif;
      font-size: 14px;
      line-height: 1.65;
      overflow-wrap: break-word;
      -webkit-font-smoothing: antialiased;
    }
    p { margin: 0 0 10px; }
    a { color: #0077cd; text-decoration: none; }
    a:hover { text-decoration: underline; }
    blockquote {
      margin: 10px 0;
      padding: 6px 0 6px 14px;
      border-left: 3px solid #cbd5e1;
      color: #475569;
    }
    img, table { max-width: 100%; }
    img { height: auto; }
  </style>
`

const MIN_HEIGHT = 120
const MAX_HEIGHT = 20000

const BLOCKED_IMG_PLACEHOLDER =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="28" viewBox="0 0 120 28">' +
      '<rect x="0.5" y="0.5" width="119" height="27" rx="4" fill="#f3f4f6" stroke="#d1d5db"/>' +
      '<text x="60" y="18" text-anchor="middle" font-family="sans-serif" font-size="11" fill="#6b7280">Ảnh bị chặn</text>' +
    '</svg>',
  )

const EXTERNAL_URL_RE = /^(?:https?:)?\/\//i

/**
 * Quét & vô hiệu hóa mọi URL ảnh từ xa (http/https/protocol-relative) trước khi
 * đưa vào iframe sandbox, giữ nguyên ảnh nhúng cục bộ (`data:` / `cid:`).
 * Trả về HTML đã thay thế và số lượng ảnh từ xa bị chặn để hiển thị Privacy Banner.
 */
export function blockExternalImagesInHtml(rawHtml: string): {
  html: string
  blockedCount: number
} {
  if (!rawHtml) return { html: '', blockedCount: 0 }
  let blockedCount = 0

  // 1. Chặn <img ... src="http(s)://..."> và <source ... srcset="http(s)://...">
  let processed = rawHtml.replace(
    /<(img|source|input)\b([^>]*?)>/gi,
    (fullMatch, tag: string, attrs: string) => {
      let changed = false
      let nextAttrs = attrs.replace(
        /\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i,
        (m, dq?: string, sq?: string, bare?: string) => {
          const url = (dq ?? sq ?? bare ?? '').trim()
          if (!EXTERNAL_URL_RE.test(url)) return m
          blockedCount += 1
          changed = true
          return `src="${BLOCKED_IMG_PLACEHOLDER}" data-blocked-src="1"`
        },
      )
      nextAttrs = nextAttrs.replace(
        /\bsrcset\s*=\s*(?:"([^"]*)"|'([^']*)')/i,
        (m, dq?: string, sq?: string) => {
          const val = (dq ?? sq ?? '').trim()
          if (!/(?:https?:)?\/\//i.test(val)) return m
          if (!changed) blockedCount += 1
          changed = true
          return 'data-blocked-srcset="1"'
        },
      )
      return changed ? `<${tag}${nextAttrs}>` : fullMatch
    },
  )

  // 2. Chặn CSS background/background-image url(http(s)://...)
  processed = processed.replace(
    /url\(\s*(['"]?)((?:https?:)?\/\/[^)'"]+)\1\s*\)/gi,
    () => {
      blockedCount += 1
      return 'none'
    },
  )

  return { html: processed, blockedCount }
}

interface EmailHtmlFrameProps {
  html: string
  title?: string
  blockExternalImages?: boolean
  onExternalImagesBlocked?: (count: number) => void
  highlightQuery?: string
  activeMatchIndex?: number
  zoomPercent?: number
  onMatchCountChange?: (count: number) => void
}

export const EmailHtmlFrame: React.FC<EmailHtmlFrameProps> = ({
  html,
  title,
  blockExternalImages = false,
  onExternalImagesBlocked,
  highlightQuery = '',
  activeMatchIndex = -1,
  zoomPercent = 100,
  onMatchCountChange,
}) => {
  const frameRef = useRef<HTMLIFrameElement>(null)
  const [height, setHeight] = useState(MIN_HEIGHT)

  const { renderedHtml, blockedCount, matchCount } = useMemo(() => {
    const blocked = blockExternalImages
      ? blockExternalImagesInHtml(html)
      : { html, blockedCount: 0 }
    if (highlightQuery.trim()) {
      // Truyền activeIndex = -1 để srcDoc không reload mỗi khi người dùng bấm ↑/↓ chuyển kết quả
      const hl = highlightTextInHtml(blocked.html, highlightQuery, -1)
      return { renderedHtml: hl.html, blockedCount: blocked.blockedCount, matchCount: hl.matchCount }
    }
    return { renderedHtml: blocked.html, blockedCount: blocked.blockedCount, matchCount: 0 }
  }, [html, blockExternalImages, highlightQuery])

  React.useEffect(() => {
    onExternalImagesBlocked?.(blockedCount)
  }, [blockedCount, onExternalImagesBlocked])

  React.useEffect(() => {
    onMatchCountChange?.(matchCount)
  }, [matchCount, onMatchCountChange])

  // Tô sáng đậm kết quả đang chọn và cuộn mượt tới đúng vị trí mà không reload iframe
  const syncActiveMark = useCallback(
    (shouldScroll: boolean) => {
      try {
        const doc = frameRef.current?.contentDocument
        if (!doc) return
        const marks = doc.querySelectorAll<HTMLElement>('mark[data-vua-find]')
        if (marks.length === 0) return
        let targetEl: HTMLElement | null = null
        marks.forEach((el) => {
          const idx = Number(el.getAttribute('data-vua-find'))
          if (activeMatchIndex >= 0 && idx === activeMatchIndex) {
            el.style.background = '#f59e0b'
            el.style.outline = '2px solid #d97706'
            el.style.borderRadius = '2px'
            targetEl = el
          } else {
            el.style.background = '#fef08a'
            el.style.outline = 'none'
          }
        })
        if (shouldScroll && targetEl) {
          ;(targetEl as HTMLElement).scrollIntoView({
            behavior: 'smooth',
            block: 'center',
            inline: 'nearest',
          })
        }
      } catch {
        // bỏ qua nếu iframe chưa sẵn sàng
      }
    },
    [activeMatchIndex],
  )

  React.useEffect(() => {
    syncActiveMark(activeMatchIndex >= 0)
  }, [syncActiveMark, activeMatchIndex, renderedHtml])

  const clampedZoom = Math.min(200, Math.max(70, Math.round(zoomPercent || 100)))
  const zoomStyle =
    clampedZoom !== 100
      ? `<style>body { zoom: ${clampedZoom}%; }</style>`
      : ''

  const srcDoc = useMemo(
    () =>
      `<!doctype html><html><head>${FRAME_DOCUMENT_STYLE}${zoomStyle}</head><body>${renderedHtml}</body></html>`,
    [renderedHtml, zoomStyle],
  )

  // Tự giãn theo chiều cao nội dung để người đọc không phải cuộn trong khung,
  // đồng thời đo lại mỗi khi ảnh nội tuyến / ảnh từ xa tải xong.
  const measureHeight = useCallback(() => {
    try {
      const doc = frameRef.current?.contentDocument
      if (!doc?.body) return
      const measured = Math.max(doc.body.scrollHeight, doc.documentElement?.scrollHeight ?? 0)
      if (measured > 0) setHeight(Math.min(Math.max(measured, MIN_HEIGHT), MAX_HEIGHT))
    } catch {
      // giữ nguyên chiều cao mặc định
    }
  }, [])

  const handleLoad = useCallback(() => {
    measureHeight()
    syncActiveMark(activeMatchIndex >= 0)
    try {
      const doc = frameRef.current?.contentDocument
      if (!doc) return
      const imgs = doc.querySelectorAll('img')
      imgs.forEach((img) => {
        if (!img.complete) {
          img.addEventListener('load', measureHeight, { once: true })
          img.addEventListener('error', measureHeight, { once: true })
        }
      })
    } catch {
      // bỏ qua nếu trình duyệt chặn truy cập DOM khung
    }
  }, [measureHeight, syncActiveMark, activeMatchIndex])

  return (
    <iframe
      ref={frameRef}
      className="reading-body-frame"
      title={title || 'Nội dung email'}
      // KHÔNG thêm `allow-scripts` — xem chú thích đầu tệp.
      sandbox="allow-same-origin"
      srcDoc={srcDoc}
      onLoad={handleLoad}
      style={{ width: '100%', height: `${height}px`, border: 'none', display: 'block' }}
    />
  )
}
