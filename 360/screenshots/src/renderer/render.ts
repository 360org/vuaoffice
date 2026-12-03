import { clampRect, pixelate, taperedArrowPolygon } from '../shared/geometry'
import type { Shape } from '../shared/types'

const imageCache = new Map<string, HTMLImageElement>()

/** Return or create a cached HTMLImageElement for an overlay image shape. */
export function getCachedImage(src: string): HTMLImageElement {
  let img = imageCache.get(src)
  if (!img) {
    img = new Image()
    img.src = src
    imageCache.set(src, img)
  }
  return img
}

/** Store an already-decoded HTMLImageElement in the render cache so frame 1 paints synchronously. */
export function cacheImage(src: string, img: HTMLImageElement): void {
  imageCache.set(src, img)
}

/** Preload all image assets referenced by image shapes so export won't be blank. */
export async function ensureImagesLoaded(shapes: readonly Shape[]): Promise<void> {
  const pending: Promise<void>[] = []
  for (const s of shapes) {
    if (s.tool === 'image') {
      const img = getCachedImage(s.src)
      if (!img.complete) {
        pending.push(
          new Promise<void>((resolve) => {
            img.addEventListener('load', () => resolve(), { once: true })
            img.addEventListener('error', () => resolve(), { once: true })
          }),
        )
      }
    }
  }
  if (pending.length > 0) await Promise.all(pending)
}

/**
 * Paint one annotation onto the composed canvas. Called in list order, so a
 * pixelate region also hides the annotations drawn before it — the export is
 * exactly what the user sees.
 */
export function drawShape(ctx: CanvasRenderingContext2D, s: Shape): void {
  ctx.save()
  ctx.strokeStyle = s.color ?? '#0077cd'
  ctx.fillStyle = s.color ?? '#0077cd'
  ctx.lineWidth = s.width ?? 2
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  switch (s.tool) {
    case 'arrow': {
      // Tapered arrow ("đầu to đuôi nhỏ")
      const pts = taperedArrowPolygon(s.from, s.to, s.width ?? 2)
      if (pts.length < 3) break
      ctx.lineWidth = 1
      ctx.lineJoin = 'miter'
      ctx.miterLimit = 4
      ctx.beginPath()
      ctx.moveTo(pts[0].x, pts[0].y)
      for (let i = 1; i < pts.length; i++) {
        ctx.lineTo(pts[i].x, pts[i].y)
      }
      ctx.closePath()
      ctx.fill()
      ctx.stroke()
      break
    }
    case 'line':
      ctx.beginPath()
      ctx.moveTo(s.from.x, s.from.y)
      ctx.lineTo(s.to.x, s.to.y)
      ctx.stroke()
      break
    case 'rect':
      ctx.strokeRect(s.rect.x, s.rect.y, s.rect.width, s.rect.height)
      break
    case 'ellipse':
      ctx.beginPath()
      ctx.ellipse(
        s.rect.x + s.rect.width / 2,
        s.rect.y + s.rect.height / 2,
        s.rect.width / 2,
        s.rect.height / 2,
        0,
        0,
        Math.PI * 2,
      )
      ctx.stroke()
      break
    case 'image': {
      const img = getCachedImage(s.src)
      if (img.complete && img.naturalWidth > 0) {
        ctx.drawImage(img, s.rect.x, s.rect.y, s.rect.width, s.rect.height)
      }
      break
    }
    case 'pen':
    case 'marker':
      if (s.tool === 'marker') {
        ctx.globalAlpha = 0.4
        ctx.lineWidth = s.width * 4
        ctx.lineCap = 'square'
      }
      ctx.beginPath()
      s.points.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)))
      // a single click still leaves a dot
      if (s.points.length === 1) ctx.lineTo(s.points[0].x + 0.01, s.points[0].y)
      ctx.stroke()
      break
    case 'text': {
      ctx.font = `600 ${s.size}px -apple-system, "Segoe UI", Roboto, sans-serif`
      ctx.textBaseline = 'top'
      // a contrasting outline keeps the text readable on any background
      ctx.lineWidth = Math.max(2, s.size / 8)
      ctx.strokeStyle = isLight(s.color) ? 'rgba(0,0,0,0.75)' : 'rgba(255,255,255,0.9)'
      ctx.strokeText(s.text, s.at.x, s.at.y)
      ctx.fillText(s.text, s.at.x, s.at.y)
      break
    }
    case 'step': {
      const r = 10 + s.width * 2
      ctx.beginPath()
      ctx.arc(s.at.x, s.at.y, r, 0, Math.PI * 2)
      ctx.fill()
      ctx.lineWidth = 2
      ctx.strokeStyle = '#ffffff'
      ctx.stroke()
      ctx.fillStyle = isLight(s.color) ? '#1a1a1a' : '#ffffff'
      ctx.font = `700 ${Math.round(r * 1.1)}px -apple-system, "Segoe UI", Roboto, sans-serif`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(String(s.n), s.at.x, s.at.y + 1)
      break
    }
    case 'blur': {
      const r = clampRect(s.rect, ctx.canvas.width, ctx.canvas.height)
      if (r) {
        const img = ctx.getImageData(r.x, r.y, r.width, r.height)
        pixelate(img.data, r.width, { x: 0, y: 0, width: r.width, height: r.height }, blockSize(r))
        ctx.putImageData(img, r.x, r.y)
      }
      break
    }
  }
  ctx.restore()
}

/** pixel block grows with the region, so a large redaction is as unreadable as a small one */
function blockSize(r: { width: number; height: number }): number {
  return Math.max(12, Math.round(Math.min(r.width, r.height) / 4))
}

function isLight(hex: string): boolean {
  const n = parseInt(hex.slice(1), 16)
  const lum = 0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)
  return lum > 186
}

/** Base image + every shape, at the image's native resolution. */
export function compose(base: HTMLImageElement, shapes: readonly Shape[]): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = base.naturalWidth
  canvas.height = base.naturalHeight
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(base, 0, 0)
  for (const s of shapes) drawShape(ctx, s)
  return canvas
}

export async function canvasToPng(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
  if (!blob) throw new Error('PNG encode failed')
  return new Uint8Array(await blob.arrayBuffer())
}

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('image decode failed'))
    img.src = src
  })
}

export function pngUrl(png: Uint8Array): string {
  return URL.createObjectURL(new Blob([png as BlobPart], { type: 'image/png' }))
}
