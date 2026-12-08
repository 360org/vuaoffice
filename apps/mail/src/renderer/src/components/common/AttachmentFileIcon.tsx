import React from 'react'
import iconDocx from '../../assets/file-types/file-docx.svg'
import iconXlsx from '../../assets/file-types/file-xlsx.svg'
import iconPptx from '../../assets/file-types/file-pptx.svg'
import iconPdf from '../../assets/file-types/file-pdf.svg'
import iconMd from '../../assets/file-types/file-md.svg'
import iconHtml from '../../assets/file-types/file-html.svg'
import iconJson from '../../assets/file-types/file-json.svg'
import iconTxt from '../../assets/file-types/file-txt.svg'
import iconImage from '../../assets/file-types/file-screenshots.svg'

export type AttachmentFileKind =
  | 'word'
  | 'excel'
  | 'powerpoint'
  | 'pdf'
  | 'markdown'
  | 'html'
  | 'json'
  | 'text'
  | 'image'
  | 'eml'
  | 'archive'
  | 'video'
  | 'audio'
  | 'generic'

const EXT_TO_KIND: Record<string, AttachmentFileKind> = {
  // Word / Docs
  doc: 'word',
  docx: 'word',
  docm: 'word',
  dotx: 'word',
  odt: 'word',
  ott: 'word',
  rtf: 'word',
  hwp: 'word',
  hwpx: 'word',
  pages: 'word',
  // Excel / Sheets
  xls: 'excel',
  xlsx: 'excel',
  xlsm: 'excel',
  xlsb: 'excel',
  csv: 'excel',
  tsv: 'excel',
  ods: 'excel',
  ots: 'excel',
  numbers: 'excel',
  // PowerPoint / Slides
  ppt: 'powerpoint',
  pptx: 'powerpoint',
  pptm: 'powerpoint',
  ppsx: 'powerpoint',
  odp: 'powerpoint',
  otp: 'powerpoint',
  key: 'powerpoint',
  // PDF
  pdf: 'pdf',
  // Markdown
  md: 'markdown',
  markdown: 'markdown',
  mdx: 'markdown',
  // HTML / Web
  html: 'html',
  htm: 'html',
  mhtml: 'html',
  xhtml: 'html',
  // JSON / Data
  json: 'json',
  jsonc: 'json',
  geojson: 'json',
  // Plain text / Code
  txt: 'text',
  log: 'text',
  ini: 'text',
  cfg: 'text',
  conf: 'text',
  yaml: 'text',
  yml: 'text',
  xml: 'text',
  sql: 'text',
  js: 'text',
  ts: 'text',
  tsx: 'text',
  jsx: 'text',
  py: 'text',
  css: 'text',
  sh: 'text',
  // Images
  png: 'image',
  jpg: 'image',
  jpeg: 'image',
  gif: 'image',
  webp: 'image',
  bmp: 'image',
  svg: 'image',
  tif: 'image',
  tiff: 'image',
  heic: 'image',
  heif: 'image',
  ico: 'image',
  // Email files
  eml: 'eml',
  msg: 'eml',
  // Archives
  zip: 'archive',
  rar: 'archive',
  '7z': 'archive',
  tar: 'archive',
  gz: 'archive',
  tgz: 'archive',
  bz2: 'archive',
  xz: 'archive',
  // Video
  mp4: 'video',
  mov: 'video',
  avi: 'video',
  mkv: 'video',
  webm: 'video',
  m4v: 'video',
  wmv: 'video',
  // Audio
  mp3: 'audio',
  wav: 'audio',
  m4a: 'audio',
  aac: 'audio',
  flac: 'audio',
  ogg: 'audio',
  opus: 'audio',
}

const KIND_SVG_ASSET: Partial<Record<AttachmentFileKind, string>> = {
  word: iconDocx,
  excel: iconXlsx,
  powerpoint: iconPptx,
  pdf: iconPdf,
  markdown: iconMd,
  html: iconHtml,
  json: iconJson,
  text: iconTxt,
  image: iconImage,
}

export function extractFileExtension(filename?: string): string {
  if (!filename) return ''
  const clean = filename.trim().split(/[?#]/)[0] || ''
  const base = clean.split(/[/\\]/).pop() || ''
  const dot = base.lastIndexOf('.')
  if (dot <= 0 || dot === base.length - 1) return ''
  return base.slice(dot + 1).toLowerCase()
}

export function resolveAttachmentFileKind(
  filename?: string,
  contentType?: string,
): AttachmentFileKind {
  const ext = extractFileExtension(filename)
  if (ext && EXT_TO_KIND[ext]) {
    return EXT_TO_KIND[ext]
  }

  const mime = (contentType || '').split(';')[0].trim().toLowerCase()
  if (!mime) return 'generic'

  if (mime === 'application/pdf') return 'pdf'
  if (
    mime === 'application/msword' ||
    mime.includes('wordprocessingml') ||
    mime.includes('opendocument.text') ||
    mime === 'application/rtf' ||
    mime === 'text/rtf'
  ) {
    return 'word'
  }
  if (
    mime === 'application/vnd.ms-excel' ||
    mime.includes('spreadsheetml') ||
    mime.includes('opendocument.spreadsheet') ||
    mime === 'text/csv' ||
    mime === 'text/tab-separated-values'
  ) {
    return 'excel'
  }
  if (
    mime === 'application/vnd.ms-powerpoint' ||
    mime.includes('presentationml') ||
    mime.includes('opendocument.presentation')
  ) {
    return 'powerpoint'
  }
  if (mime.startsWith('image/')) return 'image'
  if (mime.startsWith('video/')) return 'video'
  if (mime.startsWith('audio/')) return 'audio'
  if (mime === 'text/markdown') return 'markdown'
  if (mime === 'text/html' || mime === 'application/xhtml+xml') return 'html'
  if (mime === 'application/json' || mime.endsWith('+json')) return 'json'
  if (mime === 'message/rfc822' || mime === 'application/vnd.ms-outlook') return 'eml'
  if (
    mime.includes('zip') ||
    mime.includes('rar') ||
    mime.includes('7z') ||
    mime.includes('x-tar') ||
    mime.includes('gzip') ||
    mime.includes('compressed')
  ) {
    return 'archive'
  }
  if (mime.startsWith('text/')) return 'text'

  return 'generic'
}

export interface AttachmentFileIconProps {
  filename?: string
  contentType?: string
  size?: number
  className?: string
}

export const AttachmentFileIcon: React.FC<AttachmentFileIconProps> = ({
  filename,
  contentType,
  size = 22,
  className,
}) => {
  const kind = resolveAttachmentFileKind(filename, contentType)
  const asset = KIND_SVG_ASSET[kind]
  const ext = extractFileExtension(filename)

  if (asset) {
    return (
      <img
        src={asset}
        width={size}
        height={size}
        alt=""
        aria-hidden="true"
        data-file-kind={kind}
        className={className}
        style={{
          width: size,
          height: size,
          display: 'inline-block',
          objectFit: 'contain',
          flexShrink: 0,
        }}
      />
    )
  }

  if (kind === 'eml') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 240 240"
        aria-hidden="true"
        data-file-kind="eml"
        className={className}
        style={{ flexShrink: 0 }}
      >
        <rect width="240" height="240" rx="48" fill="#0078D4" />
        <path
          d="M52 76L120 128L188 76"
          stroke="#ffffff"
          strokeWidth="14"
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
        <rect
          x="52"
          y="76"
          width="136"
          height="88"
          rx="8"
          stroke="#ffffff"
          strokeWidth="14"
          fill="none"
        />
      </svg>
    )
  }

  const fallbackSpec = { bg: '#64748b', label: ext ? ext.slice(0, 3).toUpperCase() : 'FILE' }
  const badgeSpec: Partial<Record<AttachmentFileKind, { bg: string; label: string }>> = {
    archive: { bg: '#d97706', label: (ext || 'ZIP').slice(0, 3).toUpperCase() },
    video: { bg: '#7c3aed', label: 'VID' },
    audio: { bg: '#0d9488', label: 'AUD' },
    generic: fallbackSpec,
  }
  const spec = badgeSpec[kind] ?? fallbackSpec
  const fontSize = spec.label.length >= 4 ? 9 : spec.label.length === 3 ? 10 : 12

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      aria-hidden="true"
      data-file-kind={kind}
      className={className}
      style={{ flexShrink: 0 }}
    >
      <rect width="32" height="32" rx="7.5" fill={spec.bg} />
      <text
        x="16"
        y="16.5"
        textAnchor="middle"
        dominantBaseline="central"
        fill="#ffffff"
        fontSize={fontSize}
        fontWeight="700"
        fontFamily="system-ui, -apple-system, 'Segoe UI', sans-serif"
      >
        {spec.label}
      </text>
    </svg>
  )
}
