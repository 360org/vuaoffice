import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { resolveInlineCidImages } from '@genoffice/mail-engine'
import {
  getMailColorCategory,
  MAIL_COLOR_CATEGORIES,
  type CalendarEvent,
  type CustomMailCategory,
  type EmailAttachment,
  type EmailBody,
  type EmailFlagStatus,
  type EmailMessage,
  type MeetingInviteSummary,
  type MeetingRsvpAction,
  type SmimeVerifyResult,
  type ThreadEmailItem,
} from '../../../../shared/types'
import {
  analyzeEmailSecurityHeaders,
  computeThreadFindSummary,
  inspectSmimeAttachments,
  resolveAllMailCategories,
  SENSITIVITY_LABELS,
} from '../../../../shared/mail-batch24-utils'
import {
  decodeHtmlEntities,
  extractIcsInvitesFromEmail,
  findLocalCalendarConflicts,
} from '../../utils/mail-search-thread'
import { EmailHtmlFrame } from './EmailHtmlFrame'
import { AttachmentFileIcon } from '../common/AttachmentFileIcon'
import {
  IconMail,
  IconReply,
  IconReplyAll,
  IconForward,
  IconArchive,
  IconTrash,
  IconRestore,
  IconSparkles,
  IconPaperclip,
  IconCalendarCheck,
  IconCheckSquare,
  IconExternalLink,
  IconX,
  IconMaximize,
  IconPrinter,
  IconDownload,
  IconFlag,
  IconTag,
  IconClock,
  IconJunk,
  IconPin,
  IconSearch,
  IconVolume,
  IconGlobe,
  IconCalendar,
  IconBellOff,
  IconCleanUp,
  IconLightning,
  IconFileText,
  IconShield,
  IconLock,
  IconCode,
  IconMoreHorizontal,
  IconChevronDown,
  IconChevronRight,
  IconCheck,
} from '../common/MailIcons'

/** Gỡ ký tự thoát RFC 5322 quoted-pair trong tên hiển thị (vd: `Nguyen Vu \(CTY\)` -> `Nguyen Vu (CTY)`). */
function cleanDisplayName(raw?: string | null): string {
  if (!raw) return ''
  return raw.replace(/\\([()\\"])/g, '$1').trim()
}

/** Tô sáng từ khoá tìm kiếm trong nội dung plain-text (đồng bộ với EmailHtmlFrame). */
function renderHighlightedPlainText(
  text: string,
  query: string,
  activeLocalIndex: number,
): React.ReactNode {
  const q = query.trim()
  if (!text || !q) return text
  const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const re = new RegExp(`(${escaped})`, 'gi')
  const parts = text.split(re)
  if (parts.length <= 1) return text
  let matchIdx = 0
  return parts.map((part, idx) => {
    if (idx % 2 === 1) {
      const currentIdx = matchIdx++
      const isActive = activeLocalIndex >= 0 && currentIdx === activeLocalIndex
      return (
        <mark
          key={idx}
          className={`mail-plain-find-mark ${isActive ? 'is-active' : ''}`}
          data-vua-plain-find-active={isActive ? '1' : undefined}
        >
          {part}
        </mark>
      )
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>
  })
}

interface ReadingPaneProps {
  email: EmailMessage | null
  body: EmailBody | null
  threadMessages?: ThreadEmailItem[]
  aiSummary: string | null
  isLoadingBody: boolean
  activeAccountEmail?: string
  targetAccountEmail?: string
  isTrashFolder?: boolean
  isDraftFolder?: boolean
  onEditDraft?: (email: EmailMessage) => void
  blockExternalImages?: boolean
  trustedExternalImageSenders?: string[]
  onTrustExternalImageSender?: (senderEmail: string) => void
  onOpenPrivacySettings?: () => void
  onTriggerAiSummary: () => void
  onSmartReply?: (replyText: string) => void
  onPreviewAttachment?: (att: EmailAttachment) => void
  onSaveAttachment?: (att: EmailAttachment) => void
  onSaveAllAttachmentsZip?: () => void
  onStartAttachmentDrag?: (att: EmailAttachment) => void
  onRemoveAttachment?: (attachmentId: string) => void
  onReply?: (targetEmail?: EmailMessage, targetBody?: EmailBody | null) => void
  onReplyAll?: (targetEmail?: EmailMessage, targetBody?: EmailBody | null) => void
  onForward?: (targetEmail?: EmailMessage, targetBody?: EmailBody | null) => void
  onExpandReply?: (currentText: string) => void
  /** B3: Gửi trực tiếp từ khung trả lời lồng (Inline Reply / Reply All / Forward) */
  onSendInlineReply?: (payload: {
    mode: 'reply' | 'replyAll' | 'forward'
    to: string
    cc: string
    bodyHtml: string
    plainText: string
  }) => Promise<void> | void
  /** B3: Phóng to inline composer sang ComposeModal kèm người nhận & nội dung đang gõ */
  onExpandInlineReply?: (payload: {
    mode: 'reply' | 'replyAll' | 'forward'
    to: string
    cc: string
    bodyHtml: string
  }) => void
  /** B3: Chữ ký mặc định cho trả lời/chuyển tiếp */
  defaultReplySignatureHtml?: string
  /** B1: Danh sách sự kiện lịch cục bộ để kiểm tra trùng lịch & handler phản hồi RSVP */
  calendarEvents?: CalendarEvent[]
  onRespondMeetingInvite?: (params: {
    invite: MeetingInviteSummary
    action: MeetingRsvpAction
    note?: string
    proposedStartIso?: string
    proposedEndIso?: string
  }) => Promise<{ ok: boolean; error?: string } | void> | void
  /** B4: Nhảy tới thư đã trả lời/chuyển tiếp & gửi xác nhận đã đọc MDN */
  onJumpToEmail?: (emailId: string) => void
  onSendReadReceipt?: (emailId: string) => Promise<{ ok: boolean; error?: string } | void> | void
  onDelete?: () => void
  onRestore?: () => void
  onArchive?: () => void
  onRetrySend?: () => void
  onCancelScheduledSend?: () => void
  onSnooze?: (snoozeUntilIso: string | null) => void
  onUnsubscribe?: () => Promise<{ ok: boolean; method?: string; error?: string } | void> | void
  onBlockSender?: (senderEmail: string) => void
  onViewSource?: () => Promise<string | null>
  onCycleFlag?: () => void
  onTogglePin?: () => void
  onToggleCategory?: (categoryId: string) => void
  onCreateTask?: (title: string) => void
  onCreateCalendar?: (title: string) => void
  onOpenInNewWindow?: (emailId?: string) => void
  onPrint?: () => void
  onSaveEml?: () => void
  /** Batch 2.4: C3 Redirect, D5 Mute/CleanUp/Sweep, D6 Follow-Up & Custom Categories, G1 Save to Note */
  customCategories?: CustomMailCategory[]
  onRedirect?: (targetEmail?: EmailMessage, targetBody?: EmailBody | null) => void
  onMuteThread?: (muted: boolean) => void
  onCleanUpThread?: () => void
  onSweepSender?: (mode: 'move_all' | 'keep_latest' | 'delete_older_10d') => void
  onUpdateFollowUp?: (patch: {
    followUpStartIso?: string
    followUpDueIso?: string
    followUpReminderIso?: string
  }) => void
  onSaveToNote?: () => void
}

function resolveCidHtml(rawHtml?: string, attachments?: EmailAttachment[]): string {
  if (!rawHtml) return ''
  if (!/cid:/i.test(rawHtml) || !attachments?.length) return rawHtml
  return resolveInlineCidImages(rawHtml, attachments)
}

function buildSnoozePresetIso(preset: '3h' | 'tomorrow8' | 'nextWeek'): string {
  const now = new Date()
  if (preset === '3h') {
    return new Date(now.getTime() + 3 * 3600_000).toISOString()
  }
  if (preset === 'tomorrow8') {
    const d = new Date(now)
    d.setDate(d.getDate() + 1)
    d.setHours(8, 0, 0, 0)
    return d.toISOString()
  }
  const d = new Date(now)
  const day = d.getDay()
  const addDays = day === 0 ? 1 : 8 - day
  d.setDate(d.getDate() + addDays)
  d.setHours(8, 0, 0, 0)
  return d.toISOString()
}

const IMAGE_EXT_RE = /\.(png|jpe?g|gif|webp|bmp|svg|ico|avif)$/i
const VUAOFFICE_OPEN_EXT_RE = /\.(docx?|xlsx?|pptx?|pdf|md|markdown|html?|txt|csv)$/i

function isVuaOfficeOpenable(att: EmailAttachment): boolean {
  return VUAOFFICE_OPEN_EXT_RE.test(att.filename || '')
}

function toDatetimeLocalValue(iso: string): string {
  const d = new Date(iso)
  if (!Number.isFinite(d.getTime())) return ''
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function inferImageMime(att: EmailAttachment): string {
  const raw = (att.mimeType || '').toLowerCase()
  if (raw.startsWith('image/')) return raw
  const lower = (att.filename || '').toLowerCase()
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg'
  if (lower.endsWith('.gif')) return 'image/gif'
  if (lower.endsWith('.webp')) return 'image/webp'
  if (lower.endsWith('.svg')) return 'image/svg+xml'
  if (lower.endsWith('.bmp')) return 'image/bmp'
  if (lower.endsWith('.avif')) return 'image/avif'
  return 'image/png'
}

function isImageAttachment(att: EmailAttachment): boolean {
  return (att.mimeType || '').toLowerCase().startsWith('image/') || IMAGE_EXT_RE.test(att.filename || '')
}

function getAttachmentDataUrl(att: EmailAttachment): string | null {
  if (!att.contentBase64) return null
  const clean = att.contentBase64.replace(/\s+/g, '')
  if (!clean) return null
  return `data:${inferImageMime(att)};base64,${clean}`
}

export const ReadingPane: React.FC<ReadingPaneProps> = ({
  email,
  body,
  threadMessages,
  aiSummary,
  isLoadingBody,
  activeAccountEmail,
  targetAccountEmail,
  isTrashFolder,
  isDraftFolder,
  onEditDraft,
  blockExternalImages = true,
  trustedExternalImageSenders = [],
  onTrustExternalImageSender,
  onOpenPrivacySettings,
  onTriggerAiSummary,
  onSmartReply,
  onPreviewAttachment,
  onSaveAttachment,
  onSaveAllAttachmentsZip,
  onStartAttachmentDrag,
  onRemoveAttachment,
  onReply,
  onReplyAll,
  onForward,
  onExpandReply,
  onSendInlineReply,
  onExpandInlineReply,
  defaultReplySignatureHtml,
  calendarEvents = [],
  onRespondMeetingInvite,
  onJumpToEmail,
  onSendReadReceipt,
  onDelete,
  onRestore,
  onArchive,
  onRetrySend,
  onCancelScheduledSend,
  onSnooze,
  onUnsubscribe,
  onBlockSender,
  onViewSource,
  onCycleFlag,
  onTogglePin,
  onToggleCategory,
  onCreateTask,
  onCreateCalendar,
  onOpenInNewWindow,
  onPrint,
  onSaveEml,
  customCategories = [],
  onRedirect,
  onMuteThread,
  onCleanUpThread,
  onSweepSender,
  onUpdateFollowUp,
  onSaveToNote,
}) => {
  const [quickReplyText, setQuickReplyText] = useState('')
  const [isQuickReplying, setIsQuickReplying] = useState(false)
  // B3: Inline / Nested Reply Composer state
  const [inlineMode, setInlineMode] = useState<'reply' | 'replyAll' | 'forward'>('reply')
  const [inlineTo, setInlineTo] = useState('')
  const [inlineCc, setInlineCc] = useState('')
  const [inlineShowCc, setInlineShowCc] = useState(false)
  const [inlineSending, setInlineSending] = useState(false)
  const inlineEditorRef = useRef<HTMLDivElement | null>(null)
  // B1: ICS RSVP state
  const [rsvpBusyUid, setRsvpBusyUid] = useState<string | null>(null)
  const [rsvpProposeUid, setRsvpProposeUid] = useState<string | null>(null)
  const [proposeStartLocal, setProposeStartLocal] = useState('')
  const [proposeEndLocal, setProposeEndLocal] = useState('')
  const [rsvpNote, setRsvpNote] = useState('')
  const [rsvpNotice, setRsvpNotice] = useState<string | null>(null)
  // B4: Read Receipt MDN banner dismiss/sending state
  const [mdnDismissedIds, setMdnDismissedIds] = useState<Record<string, boolean>>({})
  const [mdnSending, setMdnSending] = useState(false)
  const [lightboxAtt, setLightboxAtt] = useState<EmailAttachment | null>(null)
  const [catPickerOpen, setCatPickerOpen] = useState(false)
  const [snoozeOpen, setSnoozeOpen] = useState(false)
  const [allowImagesOnce, setAllowImagesOnce] = useState(false)
  const [blockedImageState, setBlockedImageState] = useState<{ emailId: string; count: number }>({
    emailId: '',
    count: 0,
  })
  const [unsubscribing, setUnsubscribing] = useState(false)
  const [unsubscribeMsg, setUnsubscribeMsg] = useState<string | null>(null)
  const [sourceModalText, setSourceModalText] = useState<string | null>(null)
  const [expandedThreadIds, setExpandedThreadIds] = useState<Record<string, boolean>>({})
  const [collapseThreadHistory, setCollapseThreadHistory] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem('vua_mail_thread_collapse_history')
      return saved === null ? true : saved === '1'
    } catch {
      return true
    }
  })
  const toggleCollapseThreadHistory = (nextVal?: boolean) => {
    setCollapseThreadHistory((prev) => {
      const next = typeof nextVal === 'boolean' ? nextVal : !prev
      try {
        window.localStorage.setItem('vua_mail_thread_collapse_history', next ? '1' : '0')
      } catch {
        // Bỏ qua nếu storage không khả dụng
      }
      return next
    })
  }
  // Batch 2.4: B5 Find/Zoom/ReadAloud/Translate, B7 S/MIME verify, D5 Sweep menu, D6 Follow-Up dates
  const [findBarOpen, setFindBarOpen] = useState(false)
  const [findQuery, setFindQuery] = useState('')
  const [findActiveIndex, setFindActiveIndex] = useState(0)
  const findInputRef = useRef<HTMLInputElement | null>(null)
  const [zoomPercent, setZoomPercent] = useState(100)
  const [isSpeaking, setIsSpeaking] = useState(false)
  const [translatedText, setTranslatedText] = useState<string | null>(null)
  const [translateTargetLang, setTranslateTargetLang] = useState<'vi' | 'en'>('vi')
  const [isTranslating, setIsTranslating] = useState(false)
  const [smimeVerify, setSmimeVerify] = useState<SmimeVerifyResult | null>(null)
  const [smimeVerifying, setSmimeVerifying] = useState(false)
  const [sweepMenuOpen, setSweepMenuOpen] = useState(false)
  const [followUpOpen, setFollowUpOpen] = useState(false)
  const [moreMenuOpen, setMoreMenuOpen] = useState(false)
  const [followUpDueInput, setFollowUpDueInput] = useState('')
  const [followUpReminderInput, setFollowUpReminderInput] = useState('')
  const catPickerRef = useRef<HTMLDivElement | null>(null)
  const snoozeRef = useRef<HTMLDivElement | null>(null)
  const moreMenuRef = useRef<HTMLDivElement | null>(null)
  const emailIdRef = useRef(email?.id || '')
  emailIdRef.current = email?.id || ''

  // Reset Batch 2.4 transient state when switching email
  useEffect(() => {
    setFindQuery('')
    setFindActiveIndex(0)
    setTranslatedText(null)
    setSmimeVerify(null)
    setSweepMenuOpen(false)
    setFollowUpOpen(false)
    setMoreMenuOpen(false)
    setFollowUpDueInput(email?.followUpDueIso ? email.followUpDueIso.slice(0, 10) : '')
    setFollowUpReminderInput(email?.followUpReminderIso ? email.followUpReminderIso.slice(0, 16) : '')
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel()
      } catch {}
    }
    setIsSpeaking(false)
  }, [email?.id, email?.followUpDueIso, email?.followUpReminderIso])

  useEffect(() => {
    if (!moreMenuOpen) return
    const onDocClick = (e: MouseEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setMoreMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', onDocClick)
    return () => document.removeEventListener('mousedown', onDocClick)
  }, [moreMenuOpen])

  const allCategories = useMemo(
    () => resolveAllMailCategories(customCategories),
    [customCategories],
  )

  const securityAnalysis = useMemo(() => {
    if (!email) return null
    return analyzeEmailSecurityHeaders(body?.rawHeaders, email.senderEmail, email.senderName)
  }, [email, body?.rawHeaders])

  const smimeInfo = useMemo(() => {
    if (!email) return null
    return inspectSmimeAttachments(email.attachments, body?.rawHeaders)
  }, [email, body?.rawHeaders])

  const handleToggleReadAloud = () => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return
    if (isSpeaking) {
      window.speechSynthesis.cancel()
      setIsSpeaking(false)
      return
    }
    const rawText = (body?.plainText || email?.snippet || '').trim()
    if (!rawText) return
    window.speechSynthesis.cancel()
    const utter = new SpeechSynthesisUtterance(`${email?.subject || ''}. ${rawText.slice(0, 4000)}`)
    utter.lang = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i.test(rawText)
      ? 'vi-VN'
      : 'en-US'
    utter.onend = () => setIsSpeaking(false)
    utter.onerror = () => setIsSpeaking(false)
    setIsSpeaking(true)
    window.speechSynthesis.speak(utter)
  }

  const handleTranslateEmail = async (lang: 'vi' | 'en') => {
    if (!email || isTranslating) return
    const plain = (body?.plainText || email.snippet || '').trim()
    if (!plain) return
    setTranslateTargetLang(lang)
    setIsTranslating(true)
    try {
      const targetName = lang === 'vi' ? 'Tiếng Việt' : 'English'
      if (window.vuaMail?.aiChat && window.vuaMail?.getAiSettings) {
        const aiSettings = await window.vuaMail.getAiSettings()
        const res = await window.vuaMail.aiChat({
          settings: aiSettings,
          system: `Bạn là biên dịch viên email chuyên nghiệp. Chỉ trả về bản dịch tự nhiên sang ${targetName}, không giải thích thừa.`,
          user: `Tiêu đề: ${email.subject || ''}\n\nNội dung:\n${plain.slice(0, 5000)}`,
        })
        if (res?.ok && res.content?.trim()) {
          setTranslatedText(res.content.trim())
        } else {
          setTranslatedText(res?.error || 'Vui lòng cấu hình Genspark AI để dịch thư tự động.')
        }
      } else {
        setTranslatedText('Chưa kết nối được dịch vụ Genspark AI.')
      }
    } catch (err: any) {
      setTranslatedText(err?.message || 'Lỗi dịch nội dung thư.')
    } finally {
      setIsTranslating(false)
    }
  }

  const handleVerifySmime = async () => {
    if (!email || smimeVerifying || !window.vuaMail?.verifySmime) return
    setSmimeVerifying(true)
    try {
      const res = await window.vuaMail.verifySmime(email.id)
      setSmimeVerify(res)
    } finally {
      setSmimeVerifying(false)
    }
  }

  const blockedImageCount =
    email?.id && blockedImageState.emailId === email.id ? blockedImageState.count : 0

  useEffect(() => {
    setLightboxAtt(null)
    setCatPickerOpen(false)
    setSnoozeOpen(false)
    setAllowImagesOnce(false)
    setUnsubscribeMsg(null)
    setSourceModalText(null)
    setIsQuickReplying(false)
    setQuickReplyText('')
    setRsvpProposeUid(null)
    setRsvpNote('')
    setRsvpNotice(null)
  }, [email?.id])

  const icsInvites = useMemo(() => extractIcsInvitesFromEmail(email), [email])

  const openInlineComposer = (mode: 'reply' | 'replyAll' | 'forward') => {
    if (!email) return
    setInlineMode(mode)
    if (mode === 'forward') {
      setInlineTo('')
      setInlineCc('')
      setInlineShowCc(false)
    } else if (mode === 'replyAll') {
      const self = (activeAccountEmail || targetAccountEmail || '').toLowerCase()
      setInlineTo(email.senderEmail || '')
      const others = [...(email.recipientEmails || []), ...(email.ccEmails || [])]
        .map((s) => s.trim())
        .filter((s) => s && s.toLowerCase() !== self && s.toLowerCase() !== (email.senderEmail || '').toLowerCase())
      const uniqueOthers = Array.from(new Set(others))
      setInlineCc(uniqueOthers.join(', '))
      setInlineShowCc(uniqueOthers.length > 0)
    } else {
      setInlineTo(email.senderEmail || '')
      setInlineCc('')
      setInlineShowCc(false)
    }
    setIsQuickReplying(true)
    setTimeout(() => {
      if (inlineEditorRef.current) {
        if (defaultReplySignatureHtml && !inlineEditorRef.current.innerHTML.trim()) {
          inlineEditorRef.current.innerHTML = `<p><br/></p><div class="vua-mail-signature" data-vua-sig="1">${defaultReplySignatureHtml}</div>`
        }
        inlineEditorRef.current.focus()
      }
    }, 30)
  }

  // Mặc định mở rộng email đang chọn & email mới nhất trong chuỗi hội thoại
  useEffect(() => {
    if (!email) return
    const items = threadMessages && threadMessages.length > 0 ? threadMessages : []
    const next: Record<string, boolean> = {}
    if (items.length > 0) {
      const latestId = items[items.length - 1].email.id
      next[latestId] = true
    }
    next[email.id] = true
    setExpandedThreadIds(next)
  }, [email?.id, threadMessages])

  useEffect(() => {
    if (!catPickerOpen && !snoozeOpen) return
    const onPointerDown = (e: MouseEvent) => {
      if (catPickerOpen && catPickerRef.current && !catPickerRef.current.contains(e.target as Node)) {
        setCatPickerOpen(false)
      }
      if (snoozeOpen && snoozeRef.current && !snoozeRef.current.contains(e.target as Node)) {
        setSnoozeOpen(false)
      }
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setCatPickerOpen(false)
        setSnoozeOpen(false)
      }
    }
    window.addEventListener('mousedown', onPointerDown)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('mousedown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [catPickerOpen, snoozeOpen])

  useEffect(() => {
    if (!lightboxAtt && sourceModalText === null) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLightboxAtt(null)
        setSourceModalText(null)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [lightboxAtt, sourceModalText])

  const resolvedBodyHtml = useMemo(
    () => resolveCidHtml(body?.html, email?.attachments),
    [body?.html, email?.attachments],
  )

  const handleExternalImagesBlocked = useCallback((count: number) => {
    const eid = emailIdRef.current
    if (!eid) return
    setBlockedImageState((prev) => {
      const prevCount = prev.emailId === eid ? prev.count : 0
      const nextCount = count > 0 ? Math.max(prevCount, count) : prevCount
      if (prev.emailId === eid && prev.count === nextCount) return prev
      return { emailId: eid, count: nextCount }
    })
  }, [])

  const isSenderTrustedForImages = useMemo(() => {
    const sender = (email?.senderEmail || '').trim().toLowerCase()
    if (!sender) return false
    const domain = sender.includes('@') ? sender.split('@')[1] : ''
    return trustedExternalImageSenders.some((entry) => {
      const clean = entry.trim().toLowerCase()
      return clean === sender || (domain && (clean === domain || clean === `@${domain}`))
    })
  }, [email?.senderEmail, trustedExternalImageSenders])

  const shouldBlockExternalImages =
    Boolean(blockExternalImages) && !allowImagesOnce && !isSenderTrustedForImages

  // Danh sách chuỗi hội thoại đã sắp theo thời gian tăng dần (cũ -> mới)
  const conversationItems: ThreadEmailItem[] = useMemo(() => {
    if (!email) return []
    if (threadMessages && threadMessages.length > 1) {
      return [...threadMessages].sort(
        (a, b) => new Date(a.email.dateIso).getTime() - new Date(b.email.dateIso).getTime(),
      )
    }
    return []
  }, [email, threadMessages])

  const isMultiMessageThread = conversationItems.length > 1
  const allThreadExpanded =
    isMultiMessageThread && conversationItems.every((item) => Boolean(expandedThreadIds[item.email.id]))
  const latestThreadEmailId = isMultiMessageThread
    ? conversationItems[conversationItems.length - 1].email.id
    : ''
  const collapsibleOlderItems = isMultiMessageThread
    ? conversationItems.filter(
        (item) => item.email.id !== latestThreadEmailId && !expandedThreadIds[item.email.id],
      )
    : []
  const canCollapseOlderHistory = collapsibleOlderItems.length >= 2

  // B5: Tìm kiếm chính xác trên TOÀN BỘ chuỗi hội thoại (kể cả thư đang đóng & thư lịch sử thu gọn)
  const trimmedFindQuery = findBarOpen ? findQuery.trim() : ''
  const findSummary = useMemo(() => {
    if (!email || !trimmedFindQuery) {
      return computeThreadFindSummary([], '')
    }
    if (isMultiMessageThread) {
      return computeThreadFindSummary(
        conversationItems.map((item) => ({
          id: item.email.id,
          html: resolveCidHtml(item.body?.html, item.email.attachments),
          plainText: item.body?.plainText,
          snippet: item.email.snippet,
        })),
        trimmedFindQuery,
      )
    }
    return computeThreadFindSummary(
      [
        {
          id: email.id,
          html: resolvedBodyHtml,
          plainText: body?.plainText,
          snippet: email.snippet,
        },
      ],
      trimmedFindQuery,
    )
  }, [email, trimmedFindQuery, isMultiMessageThread, conversationItems, resolvedBodyHtml, body?.plainText])

  const findMatchCount = findSummary.totalMatches
  const clampedFindActiveIndex =
    findMatchCount > 0 ? Math.min(Math.max(findActiveIndex, 0), findMatchCount - 1) : 0

  // Xác định email nào đang chứa kết quả active hiện tại để tô cam + cuộn tới đúng nơi
  const activeFindMessageId = useMemo(() => {
    if (!trimmedFindQuery || findMatchCount === 0) return ''
    for (const msgId of findSummary.matchingMessageIds) {
      const start = findSummary.perMessageOffsets[msgId] ?? 0
      const count = findSummary.perMessageCounts[msgId] ?? 0
      if (clampedFindActiveIndex >= start && clampedFindActiveIndex < start + count) {
        return msgId
      }
    }
    return findSummary.matchingMessageIds[0] || ''
  }, [trimmedFindQuery, findMatchCount, findSummary, clampedFindActiveIndex])

  // Tự động mở tất cả các thư đang đóng có chứa kết quả tìm kiếm
  const matchingIdsKey = findSummary.matchingMessageIds.join('|')
  useEffect(() => {
    setFindActiveIndex(0)
  }, [trimmedFindQuery])

  useEffect(() => {
    if (!trimmedFindQuery || findSummary.matchingMessageIds.length === 0) return
    setExpandedThreadIds((prev) => {
      let changed = false
      const next = { ...prev }
      for (const id of findSummary.matchingMessageIds) {
        if (!next[id]) {
          next[id] = true
          changed = true
        }
      }
      return changed ? next : prev
    })
  }, [trimmedFindQuery, matchingIdsKey])

  // Cuộn mượt tới thẻ <mark> active cho email plain-text
  useEffect(() => {
    if (!trimmedFindQuery || findMatchCount === 0) return
    const activePlainMark = document.querySelector<HTMLElement>('[data-vua-plain-find-active="1"]')
    if (activePlainMark && typeof activePlainMark.scrollIntoView === 'function') {
      activePlainMark.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' })
    }
  }, [trimmedFindQuery, findMatchCount, clampedFindActiveIndex])

  const stepFindMatch = (delta: 1 | -1) => {
    if (findMatchCount === 0) return
    const nextIdx = (clampedFindActiveIndex + delta + findMatchCount) % findMatchCount
    setFindActiveIndex(nextIdx)
    // Nếu người dùng vừa thu gọn tay thẻ thư chứa kết quả đích thì mở lại ngay
    if (isMultiMessageThread) {
      for (const msgId of findSummary.matchingMessageIds) {
        const start = findSummary.perMessageOffsets[msgId] ?? 0
        const count = findSummary.perMessageCounts[msgId] ?? 0
        if (nextIdx >= start && nextIdx < start + count) {
          setExpandedThreadIds((prev) => (prev[msgId] ? prev : { ...prev, [msgId]: true }))
          break
        }
      }
    }
  }

  const closeFindBar = () => {
    setFindQuery('')
    setFindActiveIndex(0)
    setFindBarOpen(false)
  }

  const toggleThreadExpandedAll = () => {
    const next: Record<string, boolean> = {}
    for (const item of conversationItems) {
      next[item.email.id] = !allThreadExpanded
    }
    if (allThreadExpanded && email) {
      // Giữ mở ít nhất email mới nhất để người đọc không bị trống
      next[conversationItems[conversationItems.length - 1].email.id] = true
    } else {
      // Khi mở rộng tất cả thì đảm bảo không ẩn cụm thư cũ
      setCollapseThreadHistory(false)
    }
    setExpandedThreadIds(next)
  }

  const handleViewSourceClick = async () => {
    if (!onViewSource) return
    const raw = await onViewSource()
    setSourceModalText(raw || '(Không có dữ liệu mã nguồn RFC822 cho thư này)')
  }

  const handleUnsubscribeClick = async () => {
    if (!onUnsubscribe || unsubscribing) return
    setUnsubscribing(true)
    try {
      const res = await onUnsubscribe()
      if (res && typeof res === 'object' && 'ok' in res) {
        setUnsubscribeMsg(
          res.ok
            ? 'Đã gửi yêu cầu hủy đăng ký nhận bản tin.'
            : res.error || 'Không thể hủy đăng ký tự động.',
        )
      } else {
        setUnsubscribeMsg('Đã mở liên kết hủy đăng ký.')
      }
    } finally {
      setUnsubscribing(false)
    }
  }

  if (!email) {
    return (
      <div className="mail-reading mail-reading-empty">
        <div className="mail-reading-empty-card">
          <IconMail size={44} color="var(--border-strong, #d0d4d9)" />
          <div className="mail-reading-empty-title">Chọn một email để đọc nội dung</div>
          <div className="mail-reading-empty-hint">
            Nhấn đúp vào thư để mở cửa sổ riêng hoặc kéo thả vào thư mục bên trái.
          </div>
        </div>
      </div>
    )
  }

  const initial = (email.senderName || email.senderEmail || 'U').charAt(0).toUpperCase()

  const formatOutlookHeaderDate = (iso: string) => {
    const d = new Date(iso)
    if (Number.isNaN(d.getTime())) return ''
    const weekday = d.toLocaleDateString('vi-VN', { weekday: 'short' })
    const datePart = d.toLocaleDateString('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    })
    const timePart = d.toLocaleTimeString('vi-VN', {
      hour: '2-digit',
      minute: '2-digit',
    })
    return `${weekday}, ${datePart} lúc ${timePart}`
  }

  const formatFileSize = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  }

  const smartReplies = [
    'Dạ em đã nhận được thông tin, sẽ xử lý ngay ạ.',
    'Cảm ơn Sếp, báo cáo rất đầy đủ và chi tiết.',
    'Em đã xem tài liệu và đồng ý với kế hoạch đề xuất.',
  ]

  const handleSendQuickReply = async () => {
    const html = inlineEditorRef.current?.innerHTML?.trim() || ''
    const plain = (inlineEditorRef.current?.innerText || quickReplyText || '').trim()
    if (!plain && !html) return
    if (onSendInlineReply) {
      if (!inlineTo.trim()) return
      setInlineSending(true)
      try {
        await onSendInlineReply({
          mode: inlineMode,
          to: inlineTo.trim(),
          cc: inlineCc.trim(),
          bodyHtml: html || `<p>${plain.replace(/\n/g, '<br/>')}</p>`,
          plainText: plain,
        })
        if (inlineEditorRef.current) inlineEditorRef.current.innerHTML = ''
        setQuickReplyText('')
        setIsQuickReplying(false)
      } finally {
        setInlineSending(false)
      }
      return
    }
    onSmartReply?.(plain)
    setQuickReplyText('')
    setIsQuickReplying(false)
  }

  const handleRsvpClick = async (invite: MeetingInviteSummary, action: MeetingRsvpAction) => {
    if (!onRespondMeetingInvite) return
    if (action === 'proposed' && rsvpProposeUid !== invite.uid) {
      setRsvpProposeUid(invite.uid)
      setProposeStartLocal(toDatetimeLocalValue(invite.startIso))
      setProposeEndLocal(toDatetimeLocalValue(invite.endIso))
      return
    }
    setRsvpBusyUid(invite.uid)
    setRsvpNotice(null)
    try {
      const proposedStartIso =
        action === 'proposed' && proposeStartLocal
          ? new Date(proposeStartLocal).toISOString()
          : undefined
      const proposedEndIso =
        action === 'proposed' && proposeEndLocal
          ? new Date(proposeEndLocal).toISOString()
          : undefined
      const res = await onRespondMeetingInvite({
        invite,
        action,
        note: rsvpNote.trim() || undefined,
        proposedStartIso,
        proposedEndIso,
      })
      if (res && res.ok === false) {
        setRsvpNotice(res.error || 'Không thể gửi phản hồi lịch họp.')
      } else {
        const label =
          action === 'accepted'
            ? 'Đã chấp nhận và lưu vào Lịch.'
            : action === 'tentative'
              ? 'Đã phản hồi Có thể tham dự.'
              : action === 'declined'
                ? 'Đã từ chối lời mời họp.'
                : 'Đã gửi đề xuất thời gian mới tới người tổ chức.'
        setRsvpNotice(label)
        setRsvpProposeUid(null)
      }
    } finally {
      setRsvpBusyUid(null)
    }
  }

  return (
    <div className="mail-reading">
      <div className="reading-surface-card">
        {/* Outbox Failed Send Banner (Outlook Parity) */}
        {email.sendStatus === 'failed' && (
          <div className="mail-outbox-banner" role="alert">
            <span>
              <strong>Gửi thư thất bại:</strong>{' '}
              {email.sendError || 'Không thể kết nối máy chủ SMTP. Thư đang nằm trong Hộp thư đi.'}
            </span>
            {onRetrySend && (
              <button type="button" className="mail-retry-btn" onClick={onRetrySend}>
                Gửi lại ngay
              </button>
            )}
          </div>
        )}

        {/* Scheduled Send Banner */}
        {email.sendStatus === 'scheduled' && email.scheduledAtIso && (
          <div className="mail-info-banner is-scheduled" role="status">
            <span>
              <strong>⏰ Đã hẹn giờ gửi:</strong>{' '}
              {new Date(email.scheduledAtIso).toLocaleString('vi-VN')}
            </span>
            {onCancelScheduledSend && (
              <button
                type="button"
                className="mail-banner-btn"
                onClick={onCancelScheduledSend}
              >
                Hủy hẹn gửi → Chuyển về Nháp
              </button>
            )}
          </div>
        )}

        {/* Snoozed Banner */}
        {email.snoozedUntilIso && (
          <div className="mail-info-banner is-snoozed" role="status">
            <span className="mail-banner-inline">
              <IconClock size={14} />
              <strong>Đang tạm ẩn tới:</strong>{' '}
              {new Date(email.snoozedUntilIso).toLocaleString('vi-VN')}
            </span>
            {onSnooze && (
              <button
                type="button"
                className="mail-banner-btn"
                onClick={() => onSnooze(null)}
              >
                Bỏ tạm ẩn
              </button>
            )}
          </div>
        )}

        {/* List-Unsubscribe 1-click Banner */}
        {(email.listUnsubscribe?.httpUrl || email.listUnsubscribe?.mailto) && (
          <div className="mail-info-banner is-unsubscribe" role="region" aria-label="Hủy đăng ký nhận bản tin">
            <span>
              {unsubscribeMsg || 'Thư này thuộc danh sách gửi tin định kỳ (Newsletter / Mailing List).'}
            </span>
            {!unsubscribeMsg && onUnsubscribe && (
              <button
                type="button"
                className="mail-banner-btn"
                onClick={() => void handleUnsubscribeClick()}
                disabled={unsubscribing}
              >
                {unsubscribing ? 'Đang hủy...' : 'Hủy đăng ký nhận tin'}
              </button>
            )}
          </div>
        )}

        {/* External Images Privacy Banner (Outlook Parity) */}
        {shouldBlockExternalImages && blockedImageCount > 0 && (
          <div
            className="mail-privacy-banner"
            role="region"
            aria-label="Bảo vệ quyền riêng tư hình ảnh bên ngoài"
          >
            <div className="mail-privacy-banner-text">
              <span className="mail-privacy-icon" aria-hidden="true">
                <IconShield size={15} />
              </span>
              <span>
                Đã chặn tải <strong>{blockedImageCount}</strong> hình ảnh bên ngoài để bảo vệ quyền riêng tư của bạn.
              </span>
            </div>
            <div className="mail-privacy-banner-actions">
              <button
                type="button"
                className="mail-privacy-btn is-primary"
                onClick={() => setAllowImagesOnce(true)}
              >
                Tải hình ảnh
              </button>
              {email.senderEmail && onTrustExternalImageSender && (
                <button
                  type="button"
                  className="mail-privacy-btn"
                  onClick={() => {
                    onTrustExternalImageSender(email.senderEmail)
                    setAllowImagesOnce(true)
                  }}
                >
                  Tin cậy người gửi
                </button>
              )}
              {onOpenPrivacySettings && (
                <button
                  type="button"
                  className="mail-privacy-btn is-link"
                  onClick={onOpenPrivacySettings}
                >
                  Đi tới Cài đặt
                </button>
              )}
            </div>
          </div>
        )}

        {/* Top Reading Header: Outlook-Precision × VuaOffice Clean Header */}
        <div className={`reading-header ${isMultiMessageThread ? 'is-thread-mode' : ''}`}>
          <div className="reading-subject-row">
            <div className="reading-subject">
              {(email.priority === 'high' || email.isImportant) && (
                <span className="mail-priority-badge" title="Ưu tiên cao">
                  !
                </span>
              )}
              <span>{email.subject || '(Không có tiêu đề)'}</span>
              {isMultiMessageThread && (
                <span className="reading-thread-pill" title="Số thư trong chuỗi hội thoại">
                  {conversationItems.length} thư
                </span>
              )}
              {email.priority === 'low' && (
                <span className="reading-account-pill">Ưu tiên thấp</span>
              )}
              {email.requestReadReceipt && (
                <span className="reading-account-pill">Yêu cầu xác nhận đã đọc</span>
              )}
              {(() => {
                const sens = email.sensitivity || securityAnalysis?.sensitivity
                if (!sens || sens === 'normal') return null
                return (
                  <span className="reading-account-pill is-sensitivity" title="Nhãn phân loại độ mật thư">
                    <IconLock size={11} />
                    <span>{SENSITIVITY_LABELS[sens] || sens}</span>
                  </span>
                )
              })()}
              {email.isMuted && (
                <span className="reading-account-pill">
                  <IconBellOff size={11} />
                  <span>Đã ẩn chuỗi</span>
                </span>
              )}
            </div>

            <div className="reading-subject-actions">
              {isDraftFolder && onEditDraft && (
                <button
                  type="button"
                  className="reading-tool-btn is-primary-draft"
                  onClick={() => onEditDraft(email)}
                  title="Mở bản nháp trong khung soạn thảo để tiếp tục chỉnh sửa và gửi"
                >
                  <span>Soạn tiếp thư nháp</span>
                </button>
              )}

              {isTrashFolder && (
                <button
                  type="button"
                  className="reading-tool-btn is-restore"
                  onClick={onRestore}
                  title="Khôi phục email về thư mục gốc trước khi xoá (Restore)"
                >
                  <IconRestore size={14} />
                  <span>Khôi phục</span>
                </button>
              )}

              {isMultiMessageThread && canCollapseOlderHistory && (
                <button
                  type="button"
                  className={`reading-thread-toggle-all ${collapseThreadHistory ? 'is-collapsed-history' : ''}`}
                  onClick={() => toggleCollapseThreadHistory()}
                  title={
                    collapseThreadHistory
                      ? `Hiện danh sách ${collapsibleOlderItems.length} thư cũ trong chuỗi`
                      : `Gộp gọn ${collapsibleOlderItems.length} thư cũ thành 1 dòng để tăng không gian đọc`
                  }
                  aria-expanded={!collapseThreadHistory}
                >
                  {collapseThreadHistory
                    ? `▾ Hiện ${collapsibleOlderItems.length} thư cũ`
                    : `▴ Thu gọn ${collapsibleOlderItems.length} thư cũ`}
                </button>
              )}

              {isMultiMessageThread && (
                <button
                  type="button"
                  className="reading-thread-toggle-all"
                  onClick={toggleThreadExpandedAll}
                  title={allThreadExpanded ? 'Thu gọn các thư cũ hơn trong chuỗi' : 'Mở rộng tất cả thư trong chuỗi'}
                >
                  {allThreadExpanded ? 'Thu gọn bớt' : 'Mở rộng tất cả'}
                </button>
              )}

              {!aiSummary && (
                <button
                  type="button"
                  className="reading-tool-btn is-ai"
                  onClick={onTriggerAiSummary}
                  title="Tóm tắt nội dung email bằng Genspark AI"
                >
                  <IconSparkles size={14} />
                  <span>Tóm tắt AI</span>
                </button>
              )}

              {onCycleFlag && (() => {
                const flagState: EmailFlagStatus =
                  email.flagStatus || (email.isStarred ? 'flagged' : 'none')
                return (
                  <button
                    type="button"
                    className={`outlook-icon-btn ${flagState !== 'none' ? 'is-active' : ''}`}
                    onClick={onCycleFlag}
                    title={
                      flagState === 'none'
                        ? 'Gắn cờ theo dõi'
                        : flagState === 'flagged'
                          ? 'Đánh dấu Hoàn tất'
                          : 'Bỏ cờ theo dõi'
                    }
                  >
                    {flagState === 'completed' ? (
                      <IconCheck size={15} color="var(--mail-flag-completed)" />
                    ) : (
                      <IconFlag size={15} active={flagState === 'flagged'} />
                    )}
                  </button>
                )
              })()}

              {onToggleCategory && (
                <div ref={catPickerRef} className="reading-popover-anchor">
                  <button
                    type="button"
                    className={`outlook-icon-btn ${catPickerOpen ? 'is-active' : ''}`}
                    onClick={() => setCatPickerOpen((v) => !v)}
                    title="Gắn nhãn màu sắc (Color Categories)"
                    aria-expanded={catPickerOpen}
                    aria-haspopup="menu"
                  >
                    <IconTag size={15} />
                  </button>
                  {catPickerOpen && (
                    <div className="mail-cat-popover reading-dropdown-right" role="menu">
                      {allCategories.map((cat) => {
                        const checked = (email.categories || []).includes(cat.id)
                        return (
                          <button
                            key={cat.id}
                            type="button"
                            role="menuitemcheckbox"
                            aria-checked={checked}
                            className={`mail-cat-popover-item ${checked ? 'is-selected' : ''}`}
                            onClick={() => onToggleCategory(cat.id)}
                          >
                            <span
                              className="mail-cat-dot"
                              style={{ backgroundColor: cat.colorVar, width: '9px', height: '9px' }}
                            />
                            <span style={{ flex: 1 }}>{cat.label}</span>
                            {checked && <IconCheck size={12} />}
                          </button>
                        )
                      })}
                    </div>
                  )}
                </div>
              )}

              {onTogglePin && (
                <button
                  type="button"
                  className={`outlook-icon-btn ${email.isPinned ? 'is-active' : ''}`}
                  onClick={onTogglePin}
                  title={email.isPinned ? 'Bỏ ghim thư' : 'Ghim lên đầu danh sách'}
                >
                  <IconPin size={15} active={Boolean(email.isPinned)} />
                </button>
              )}

              <button
                type="button"
                className={`outlook-icon-btn ${findBarOpen ? 'is-active' : ''}`}
                onClick={() => setFindBarOpen((v) => !v)}
                title="Tìm trong nội dung thư"
              >
                <IconSearch size={15} />
              </button>

              <button
                type="button"
                className="outlook-icon-btn"
                onClick={onArchive}
                title="Lưu trữ thư"
              >
                <IconArchive size={15} />
              </button>

              <button
                type="button"
                className="outlook-icon-btn is-danger"
                onClick={onDelete}
                title="Xoá thư"
              >
                <IconTrash size={15} />
              </button>

              {/* Popover anchors for Snooze / Follow-Up / Sweep triggered from overflow */}
              {snoozeOpen && onSnooze && (
                <div ref={snoozeRef} className="reading-popover-anchor">
                  <div className="mail-cat-popover reading-dropdown-right" role="menu">
                    <div className="reading-menu-section-label">Tạm ẩn thư (Snooze)</div>
                    <button
                      type="button"
                      role="menuitem"
                      className="mail-cat-popover-item"
                      onClick={() => {
                        onSnooze(buildSnoozePresetIso('3h'))
                        setSnoozeOpen(false)
                      }}
                    >
                      <IconClock size={13} />
                      <span>Sau 3 giờ nữa</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className="mail-cat-popover-item"
                      onClick={() => {
                        onSnooze(buildSnoozePresetIso('tomorrow8'))
                        setSnoozeOpen(false)
                      }}
                    >
                      <IconCalendar size={13} />
                      <span>08:00 Sáng mai</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className="mail-cat-popover-item"
                      onClick={() => {
                        onSnooze(buildSnoozePresetIso('nextWeek'))
                        setSnoozeOpen(false)
                      }}
                    >
                      <IconCalendar size={13} />
                      <span>08:00 Thứ Hai tuần sau</span>
                    </button>
                    {email.snoozedUntilIso && (
                      <button
                        type="button"
                        role="menuitem"
                        className="mail-cat-popover-item"
                        onClick={() => {
                          onSnooze(null)
                          setSnoozeOpen(false)
                        }}
                      >
                        <IconX size={13} />
                        <span>Bỏ tạm ẩn</span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              {followUpOpen && onUpdateFollowUp && (
                <div className="reading-popover-anchor">
                  <div
                    className="mail-cat-popover reading-dropdown-right"
                    style={{ minWidth: '236px', padding: '10px' }}
                  >
                    <div className="reading-menu-section-label" style={{ padding: '0 0 6px' }}>
                      Đặt lịch theo dõi (Follow-Up)
                    </div>
                    <label className="reading-popover-field">
                      <span>Ngày đến hạn</span>
                      <input
                        type="date"
                        value={followUpDueInput}
                        onChange={(e) => setFollowUpDueInput(e.target.value)}
                        className="mail-inline-input"
                      />
                    </label>
                    <label className="reading-popover-field">
                      <span>Nhắc nhở lúc</span>
                      <input
                        type="datetime-local"
                        value={followUpReminderInput}
                        onChange={(e) => setFollowUpReminderInput(e.target.value)}
                        className="mail-inline-input"
                      />
                    </label>
                    <div className="reading-popover-footer">
                      <button
                        type="button"
                        className="mail-banner-btn"
                        onClick={() => setFollowUpOpen(false)}
                      >
                        Huỷ
                      </button>
                      <button
                        type="button"
                        className="mail-privacy-btn is-primary"
                        onClick={() => {
                          onUpdateFollowUp({
                            followUpStartIso: new Date().toISOString(),
                            followUpDueIso: followUpDueInput
                              ? new Date(`${followUpDueInput}T17:00:00`).toISOString()
                              : undefined,
                            followUpReminderIso: followUpReminderInput
                              ? new Date(followUpReminderInput).toISOString()
                              : undefined,
                          })
                          setFollowUpOpen(false)
                        }}
                      >
                        Lưu Follow-Up
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {sweepMenuOpen && onSweepSender && email.senderEmail && (
                <div className="reading-popover-anchor">
                  <div className="mail-cat-popover reading-dropdown-right" style={{ minWidth: '236px' }}>
                    <div className="reading-menu-section-label">Quét dọn người gửi (Sweep)</div>
                    <button
                      type="button"
                      className="mail-cat-popover-item"
                      onClick={() => {
                        onSweepSender('keep_latest')
                        setSweepMenuOpen(false)
                      }}
                    >
                      <IconLightning size={13} />
                      <span>Chỉ giữ thư mới nhất của người này</span>
                    </button>
                    <button
                      type="button"
                      className="mail-cat-popover-item"
                      onClick={() => {
                        onSweepSender('delete_older_10d')
                        setSweepMenuOpen(false)
                      }}
                    >
                      <IconTrash size={13} />
                      <span>Xoá thư cũ hơn 10 ngày của người này</span>
                    </button>
                    <button
                      type="button"
                      className="mail-cat-popover-item"
                      onClick={() => {
                        onSweepSender('move_all')
                        setSweepMenuOpen(false)
                      }}
                    >
                      <IconArchive size={13} />
                      <span>Lưu trữ toàn bộ thư của người này</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Overflow Menu (•••) — gom toàn bộ công cụ nâng cao có phân nhóm khoa học */}
              <div ref={moreMenuRef} className="reading-popover-anchor">
                <button
                  type="button"
                  className={`outlook-icon-btn ${moreMenuOpen ? 'is-active' : ''}`}
                  onClick={() => setMoreMenuOpen((v) => !v)}
                  title="Thêm thao tác khác"
                  aria-expanded={moreMenuOpen}
                  aria-haspopup="menu"
                >
                  <IconMoreHorizontal size={16} />
                </button>
                {moreMenuOpen && (
                  <div className="mail-cat-popover reading-more-menu" role="menu">
                    <div className="reading-menu-section-label">Công việc &amp; Tích hợp</div>
                    <button
                      type="button"
                      role="menuitem"
                      className="mail-cat-popover-item"
                      onClick={() => {
                        setMoreMenuOpen(false)
                        onCreateTask?.(email.subject || 'Công việc từ email')
                      }}
                    >
                      <IconCheckSquare size={14} />
                      <span>Tạo việc cần làm (To-Do)</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className="mail-cat-popover-item"
                      onClick={() => {
                        setMoreMenuOpen(false)
                        onCreateCalendar?.(email.subject || 'Lịch hẹn từ email')
                      }}
                    >
                      <IconCalendarCheck size={14} />
                      <span>Lên lịch hẹn từ thư</span>
                    </button>
                    {onSaveToNote && (
                      <button
                        type="button"
                        role="menuitem"
                        className="mail-cat-popover-item"
                        onClick={() => {
                          setMoreMenuOpen(false)
                          onSaveToNote()
                        }}
                      >
                        <IconFileText size={14} />
                        <span>Lưu thành Ghi chú (Note)</span>
                      </button>
                    )}

                    <div className="reading-menu-divider" />
                    <div className="reading-menu-section-label">Đọc &amp; Ngôn ngữ</div>
                    <button
                      type="button"
                      role="menuitem"
                      className="mail-cat-popover-item"
                      disabled={isTranslating}
                      onClick={() => {
                        setMoreMenuOpen(false)
                        void handleTranslateEmail(translateTargetLang === 'vi' ? 'en' : 'vi')
                      }}
                    >
                      <IconGlobe size={14} />
                      <span>{isTranslating ? 'Đang dịch...' : 'Dịch thư (Việt ↔ Anh)'}</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className="mail-cat-popover-item"
                      onClick={() => {
                        setMoreMenuOpen(false)
                        handleToggleReadAloud()
                      }}
                    >
                      <IconVolume size={14} />
                      <span>{isSpeaking ? 'Dừng đọc thành tiếng' : 'Đọc thành tiếng (Read Aloud)'}</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className="mail-cat-popover-item"
                      onClick={() => setZoomPercent((z) => (z >= 150 ? 100 : z + 25))}
                    >
                      <IconMaximize size={14} />
                      <span>Thu phóng nội dung ({zoomPercent}%)</span>
                    </button>

                    <div className="reading-menu-divider" />
                    <div className="reading-menu-section-label">Quản lý &amp; Theo dõi</div>
                    {onSnooze && (
                      <button
                        type="button"
                        role="menuitem"
                        className="mail-cat-popover-item"
                        onClick={() => {
                          setMoreMenuOpen(false)
                          setSnoozeOpen(true)
                        }}
                      >
                        <IconClock size={14} />
                        <span>Tạm ẩn thư (Snooze)…</span>
                      </button>
                    )}
                    {onUpdateFollowUp && (
                      <button
                        type="button"
                        role="menuitem"
                        className="mail-cat-popover-item"
                        onClick={() => {
                          setMoreMenuOpen(false)
                          setFollowUpOpen(true)
                        }}
                      >
                        <IconCalendar size={14} />
                        <span>Đặt hạn Follow-Up…</span>
                      </button>
                    )}
                    {onRedirect && (
                      <button
                        type="button"
                        role="menuitem"
                        className="mail-cat-popover-item"
                        onClick={() => {
                          setMoreMenuOpen(false)
                          onRedirect()
                        }}
                      >
                        <IconForward size={14} />
                        <span>Chuyển hướng nguyên bản (Redirect)</span>
                      </button>
                    )}
                    {onMuteThread && (
                      <button
                        type="button"
                        role="menuitem"
                        className="mail-cat-popover-item"
                        onClick={() => {
                          setMoreMenuOpen(false)
                          onMuteThread(!email.isMuted)
                        }}
                      >
                        <IconBellOff size={14} />
                        <span>{email.isMuted ? 'Bỏ ẩn chuỗi hội thoại' : 'Ẩn chuỗi hội thoại (Mute)'}</span>
                      </button>
                    )}
                    {onCleanUpThread && isMultiMessageThread && (
                      <button
                        type="button"
                        role="menuitem"
                        className="mail-cat-popover-item"
                        onClick={() => {
                          setMoreMenuOpen(false)
                          onCleanUpThread()
                        }}
                      >
                        <IconCleanUp size={14} />
                        <span>Dọn thư trùng trong chuỗi</span>
                      </button>
                    )}
                    {onSweepSender && email.senderEmail && (
                      <button
                        type="button"
                        role="menuitem"
                        className="mail-cat-popover-item"
                        onClick={() => {
                          setMoreMenuOpen(false)
                          setSweepMenuOpen(true)
                        }}
                      >
                        <IconLightning size={14} />
                        <span>Quét dọn người gửi (Sweep)…</span>
                      </button>
                    )}
                    {onBlockSender && email.senderEmail && (
                      <button
                        type="button"
                        role="menuitem"
                        className="mail-cat-popover-item is-danger"
                        onClick={() => {
                          setMoreMenuOpen(false)
                          onBlockSender(email.senderEmail)
                        }}
                      >
                        <IconJunk size={14} />
                        <span>Chặn người gửi</span>
                      </button>
                    )}

                    <div className="reading-menu-divider" />
                    <div className="reading-menu-section-label">Xuất &amp; Kỹ thuật</div>
                    {onOpenInNewWindow && (
                      <button
                        type="button"
                        role="menuitem"
                        className="mail-cat-popover-item"
                        onClick={() => {
                          setMoreMenuOpen(false)
                          onOpenInNewWindow()
                        }}
                      >
                        <IconExternalLink size={14} />
                        <span>Mở trong cửa sổ riêng</span>
                      </button>
                    )}
                    {onPrint && (
                      <button
                        type="button"
                        role="menuitem"
                        className="mail-cat-popover-item"
                        onClick={() => {
                          setMoreMenuOpen(false)
                          onPrint()
                        }}
                      >
                        <IconPrinter size={14} />
                        <span>In thư (Ctrl+P)</span>
                      </button>
                    )}
                    {onSaveEml && (
                      <button
                        type="button"
                        role="menuitem"
                        className="mail-cat-popover-item"
                        onClick={() => {
                          setMoreMenuOpen(false)
                          onSaveEml()
                        }}
                      >
                        <IconDownload size={14} />
                        <span>Lưu tệp thư (.eml)</span>
                      </button>
                    )}
                    {onViewSource && (
                      <button
                        type="button"
                        role="menuitem"
                        className="mail-cat-popover-item"
                        onClick={() => {
                          setMoreMenuOpen(false)
                          void handleViewSourceClick()
                        }}
                      >
                        <IconCode size={14} />
                        <span>Xem mã nguồn &amp; Headers</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Single-Message Outlook-Style Sender Row (không lặp lại khi đã hiển thị trong chuỗi hội thoại) */}
          {!isMultiMessageThread ? (
            <div className="reading-meta is-outlook-header">
              <div className="reading-avatar">{initial}</div>
              <div className="reading-meta-body">
                <div className="reading-sender-line">
                  <span className="reading-sender-name">
                    {cleanDisplayName(email.senderName) || email.senderEmail}
                  </span>
                  <span className="reading-sender-addr">&lt;{email.senderEmail}&gt;</span>
                </div>
                <div className="reading-sender-email">
                  <span className="reading-recipients-label">Tới:</span>
                  <span className="reading-recipients-text">
                    {email.recipientEmails.join(', ')}
                  </span>
                  {email.ccEmails && email.ccEmails.length > 0 && (
                    <>
                      <span className="reading-sender-sep">·</span>
                      <span className="reading-recipients-label">CC:</span>
                      <span className="reading-recipients-text">{email.ccEmails.join(', ')}</span>
                    </>
                  )}
                  {targetAccountEmail && (
                    <span className="reading-account-pill">{targetAccountEmail}</span>
                  )}
                </div>
                {email.categories && email.categories.length > 0 && (
                  <div className="mail-cat-pills" style={{ marginTop: '6px' }}>
                    {email.categories.map((cid) => {
                      const def =
                        allCategories.find((c) => c.id === cid) || getMailColorCategory(cid)
                      if (!def) return null
                      return (
                        <span
                          key={cid}
                          className="mail-cat-pill"
                          style={{
                            backgroundColor: def.softBgVar,
                            color: def.colorVar,
                            borderColor: def.colorVar,
                          }}
                        >
                          <span className="mail-cat-dot" style={{ backgroundColor: def.colorVar }} />
                          <span>{def.label}</span>
                        </span>
                      )
                    })}
                  </div>
                )}
                {(email.followUpDueIso || email.followUpReminderIso) && (
                  <div className="reading-followup-meta">
                    <IconFlag size={12} active />
                    <span>
                      Theo dõi:{' '}
                      {email.followUpDueIso && (
                        <span>Hạn {new Date(email.followUpDueIso).toLocaleDateString('vi-VN')}</span>
                      )}
                      {email.followUpReminderIso && (
                        <span>
                          {' '}
                          · Nhắc lúc {new Date(email.followUpReminderIso).toLocaleString('vi-VN')}
                        </span>
                      )}
                    </span>
                  </div>
                )}
              </div>

              {/* Outlook-style Right Action Cluster: Row 1 Icon Actions + Row 2 Right-Aligned Timestamp */}
              <div className="reading-outlook-right">
                <div className="reading-outlook-icons" role="toolbar" aria-label="Phản hồi nhanh">
                  <button
                    type="button"
                    className="outlook-icon-btn"
                    onClick={() => onReply?.()}
                    title="Trả lời người gửi (R)"
                    aria-label="Trả lời"
                  >
                    <IconReply size={16} />
                  </button>
                  <button
                    type="button"
                    className="outlook-icon-btn"
                    onClick={() => onReplyAll?.()}
                    title="Trả lời tất cả người nhận (A)"
                    aria-label="Trả lời tất cả"
                  >
                    <IconReplyAll size={16} />
                  </button>
                  <button
                    type="button"
                    className="outlook-icon-btn"
                    onClick={() => onForward?.()}
                    title="Chuyển tiếp thư (Ctrl+F)"
                    aria-label="Chuyển tiếp"
                  >
                    <IconForward size={16} />
                  </button>
                  {onOpenInNewWindow && (
                    <button
                      type="button"
                      className="outlook-icon-btn"
                      onClick={() => onOpenInNewWindow(email.id)}
                      title="Mở thư này trong cửa sổ riêng (Popup)"
                      aria-label="Mở thư này trong cửa sổ riêng"
                    >
                      <IconExternalLink size={15} />
                    </button>
                  )}
                </div>
                <div className="reading-outlook-date">
                  {formatOutlookHeaderDate(email.dateIso)}
                </div>
              </div>
            </div>
          ) : (
            ((email.categories && email.categories.length > 0) ||
              email.followUpDueIso ||
              email.followUpReminderIso) && (
              <div className="reading-thread-meta-strip">
                {email.categories && email.categories.length > 0 && (
                  <div className="mail-cat-pills">
                    {email.categories.map((cid) => {
                      const def =
                        allCategories.find((c) => c.id === cid) || getMailColorCategory(cid)
                      if (!def) return null
                      return (
                        <span
                          key={cid}
                          className="mail-cat-pill"
                          style={{
                            backgroundColor: def.softBgVar,
                            color: def.colorVar,
                            borderColor: def.colorVar,
                          }}
                        >
                          <span className="mail-cat-dot" style={{ backgroundColor: def.colorVar }} />
                          <span>{def.label}</span>
                        </span>
                      )
                    })}
                  </div>
                )}
                {(email.followUpDueIso || email.followUpReminderIso) && (
                  <div className="reading-followup-meta">
                    <IconFlag size={12} active />
                    <span>
                      Theo dõi:{' '}
                      {email.followUpDueIso && (
                        <span>Hạn {new Date(email.followUpDueIso).toLocaleDateString('vi-VN')}</span>
                      )}
                      {email.followUpReminderIso && (
                        <span>
                          {' '}
                          · Nhắc lúc {new Date(email.followUpReminderIso).toLocaleString('vi-VN')}
                        </span>
                      )}
                    </span>
                  </div>
                )}
              </div>
            )
          )}
        </div>

        {/* B5: Thanh tìm kiếm trong nội dung thư & toàn bộ chuỗi hội thoại */}
        {findBarOpen && (
          <div className="mail-find-bar" role="search" aria-label="Tìm trong nội dung thư">
            <IconSearch size={15} className="mail-find-icon" />
            <input
              ref={findInputRef}
              type="text"
              className="mail-find-input"
              placeholder={
                isMultiMessageThread
                  ? 'Tìm trong thư & toàn bộ chuỗi hội thoại...'
                  : 'Tìm từ khoá trong nội dung thư...'
              }
              value={findQuery}
              onChange={(e) => setFindQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  stepFindMatch(e.shiftKey ? -1 : 1)
                } else if (e.key === 'Escape') {
                  e.preventDefault()
                  closeFindBar()
                }
              }}
              autoFocus
            />
            {findQuery && (
              <button
                type="button"
                className="mail-find-clear-btn"
                onClick={() => {
                  setFindQuery('')
                  setFindActiveIndex(0)
                  findInputRef.current?.focus()
                }}
                title="Xoá từ khoá"
                aria-label="Xoá từ khoá tìm kiếm"
              >
                <IconX size={13} />
              </button>
            )}
            {trimmedFindQuery && (
              <span
                className={`mail-find-count ${findMatchCount === 0 ? 'is-empty' : ''}`}
                aria-live="polite"
              >
                {findMatchCount > 0
                  ? `${clampedFindActiveIndex + 1} / ${findMatchCount}${
                      isMultiMessageThread && findSummary.matchingMessageIds.length > 0
                        ? ` · ${findSummary.matchingMessageIds.length} thư`
                        : ''
                    }`
                  : '0 kết quả'}
              </span>
            )}
            <span className="mail-find-sep" aria-hidden="true" />
            <button
              type="button"
              className="mail-find-nav-btn"
              onClick={() => stepFindMatch(-1)}
              disabled={findMatchCount === 0}
              title="Kết quả trước (Shift+Enter)"
              aria-label="Kết quả trước"
            >
              <span className="mail-find-nav-up" aria-hidden="true">
                <IconChevronDown size={14} />
              </span>
            </button>
            <button
              type="button"
              className="mail-find-nav-btn"
              onClick={() => stepFindMatch(1)}
              disabled={findMatchCount === 0}
              title="Kết quả tiếp theo (Enter)"
              aria-label="Kết quả tiếp theo"
            >
              <IconChevronDown size={14} />
            </button>
            <button
              type="button"
              className="mail-find-close-btn"
              onClick={closeFindBar}
              title="Đóng tìm kiếm (Esc)"
              aria-label="Đóng thanh tìm kiếm"
            >
              <IconX size={14} />
            </button>
          </div>
        )}

        {/* B6: Thanh kiểm định SPF / DKIM / DMARC & Chống giả mạo (Security Auth Banner)
            Chỉ hiển thị khi có cảnh báo bảo mật thực sự hoặc có kết quả xác thực SPF/DKIM/DMARC rõ ràng */}
        {securityAnalysis &&
          (securityAnalysis.riskLevel !== 'safe' ||
            (securityAnalysis.spf !== 'none' && securityAnalysis.spf !== 'unknown') ||
            (securityAnalysis.dkim !== 'none' && securityAnalysis.dkim !== 'unknown') ||
            (securityAnalysis.dmarc !== 'none' && securityAnalysis.dmarc !== 'unknown')) && (
            <div
              className={`mail-security-banner is-${securityAnalysis.riskLevel}`}
              role={securityAnalysis.riskLevel === 'danger' ? 'alert' : 'status'}
            >
              <div className="mail-security-badges">
                <span className="mail-banner-inline">
                  <IconShield size={14} />
                  <span>
                    {securityAnalysis.riskLevel === 'danger'
                      ? 'Cảnh báo bảo mật'
                      : securityAnalysis.riskLevel === 'warning'
                        ? 'Lưu ý xác thực'
                        : 'Xác thực thư'}
                  </span>
                </span>
                {securityAnalysis.spf !== 'none' && securityAnalysis.spf !== 'unknown' && (
                  <span className={`mail-auth-pill is-${securityAnalysis.spf}`}>
                    SPF: {securityAnalysis.spf.toUpperCase()}
                  </span>
                )}
                {securityAnalysis.dkim !== 'none' && securityAnalysis.dkim !== 'unknown' && (
                  <span className={`mail-auth-pill is-${securityAnalysis.dkim}`}>
                    DKIM: {securityAnalysis.dkim.toUpperCase()}
                  </span>
                )}
                {securityAnalysis.dmarc !== 'none' && securityAnalysis.dmarc !== 'unknown' && (
                  <span className={`mail-auth-pill is-${securityAnalysis.dmarc}`}>
                    DMARC: {securityAnalysis.dmarc.toUpperCase()}
                  </span>
                )}
              </div>
              {securityAnalysis.warnings.length > 0 && (
                <div className="mail-security-warnings">
                  {securityAnalysis.warnings.join(' · ')}
                </div>
              )}
            </div>
          )}

        {/* B7: Thanh chữ ký số & mã hoá S/MIME (.p7s / .p7m) */}
        {smimeInfo && (smimeInfo.isSigned || smimeInfo.isEncrypted) && (
          <div className="mail-info-banner is-smime" role="status">
            <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
              <span className="mail-banner-inline">
                <IconLock size={14} />
                <strong>{smimeInfo.summary}</strong>
                {smimeVerify && (
                  <>
                    {' '}
                    —{' '}
                    {smimeVerify.ok
                      ? `Hợp lệ (${smimeVerify.signerSubject || 'Chứng thư X.509'})`
                      : smimeVerify.error || 'Chưa xác minh được chứng thư'}
                  </>
                )}
              </span>
              {smimeVerify?.issuer && (
                <span style={{ fontSize: '11px', opacity: 0.85 }}>
                  CA: {smimeVerify.issuer} · Hạn: {smimeVerify.validTo || 'N/A'}
                  {smimeVerify.expired ? ' (Đã hết hạn)' : ''}
                </span>
              )}
            </div>
            <button
              type="button"
              className="mail-banner-btn"
              disabled={smimeVerifying}
              onClick={() => void handleVerifySmime()}
            >
              {smimeVerifying ? 'Đang kiểm tra...' : 'Xác thực chứng thư'}
            </button>
          </div>
        )}

        {/* B5: Kết quả dịch nhanh VuaAI */}
        {translatedText && (
          <div className="mail-translate-card" role="region" aria-label="Bản dịch nhanh">
            <div className="mail-translate-head">
              <strong className="mail-banner-inline">
                <IconGlobe size={14} />
                <span>Bản dịch ({translateTargetLang === 'vi' ? 'Tiếng Việt' : 'English'})</span>
              </strong>
              <div style={{ display: 'flex', gap: '6px' }}>
                <button
                  type="button"
                  className="mail-banner-btn"
                  onClick={() =>
                    void handleTranslateEmail(translateTargetLang === 'vi' ? 'en' : 'vi')
                  }
                >
                  Đổi sang {translateTargetLang === 'vi' ? 'English' : 'Tiếng Việt'}
                </button>
                <button
                  type="button"
                  className="mail-infobar-dismiss"
                  onClick={() => setTranslatedText(null)}
                  aria-label="Đóng bản dịch"
                >
                  <IconX size={13} />
                </button>
              </div>
            </div>
            <div className="mail-translate-body">{translatedText}</div>
          </div>
        )}

        {/* B4: Infobar lịch sử Trả lời / Chuyển tiếp */}
        {(email.repliedAtIso || email.forwardedAtIso) && (
          <div className="mail-infobar is-history" role="status">
            <span className="mail-infobar-text">
              {email.repliedAtIso && (
                <>
                  ↩ Bạn đã trả lời thư này lúc{' '}
                  <strong>{new Date(email.repliedAtIso).toLocaleString('vi-VN')}</strong>
                  {email.repliedEmailId && onJumpToEmail && (
                    <button
                      type="button"
                      className="mail-infobar-link"
                      onClick={() => onJumpToEmail(email.repliedEmailId!)}
                    >
                      Xem thư đã gửi
                    </button>
                  )}
                </>
              )}
              {email.repliedAtIso && email.forwardedAtIso && ' • '}
              {email.forwardedAtIso && (
                <>
                  ↪ Bạn đã chuyển tiếp lúc{' '}
                  <strong>{new Date(email.forwardedAtIso).toLocaleString('vi-VN')}</strong>
                  {email.forwardedEmailId && onJumpToEmail && (
                    <button
                      type="button"
                      className="mail-infobar-link"
                      onClick={() => onJumpToEmail(email.forwardedEmailId!)}
                    >
                      Xem thư đã chuyển tiếp
                    </button>
                  )}
                </>
              )}
            </span>
          </div>
        )}

        {/* B4: Infobar yêu cầu xác nhận đã đọc (MDN - Disposition-Notification-To) */}
        {email.readReceiptTo && !mdnDismissedIds[email.id] && (
          <div className="mail-infobar is-mdn" role="status">
            {email.readReceiptSentAtIso ? (
              <span className="mail-infobar-text">
                ✓ Đã gửi xác nhận đã đọc (MDN) tới <strong>{email.readReceiptTo}</strong> lúc{' '}
                {new Date(email.readReceiptSentAtIso).toLocaleTimeString('vi-VN', {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </span>
            ) : (
              <>
                <span className="mail-infobar-text">
                  📬 Người gửi yêu cầu xác nhận đã đọc gửi về <strong>{email.readReceiptTo}</strong>.
                </span>
                <div className="mail-infobar-actions">
                  {onSendReadReceipt && (
                    <button
                      type="button"
                      className="mail-banner-btn"
                      disabled={mdnSending}
                      onClick={async () => {
                        setMdnSending(true)
                        try {
                          await onSendReadReceipt(email.id)
                        } finally {
                          setMdnSending(false)
                        }
                      }}
                    >
                      {mdnSending ? 'Đang gửi...' : 'Gửi xác nhận đã đọc'}
                    </button>
                  )}
                  <button
                    type="button"
                    className="mail-infobar-dismiss"
                    onClick={() => setMdnDismissedIds((prev) => ({ ...prev, [email.id]: true }))}
                  >
                    Bỏ qua
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        {/* B1: Thẻ Lời mời họp .ics tương tác (Accept / Tentative / Decline / Propose New Time + Kiểm tra trùng lịch) */}
        {icsInvites.length > 0 && (
          <div className="mail-rsvp-stack">
            {icsInvites.map((invite) => {
              const conflicts = findLocalCalendarConflicts(
                invite.startIso,
                invite.endIso,
                calendarEvents,
                invite.uid,
              )
              const currentStatus = email.meetingRsvpStatus
              const isBusy = rsvpBusyUid === invite.uid
              const isProposing = rsvpProposeUid === invite.uid
              return (
                <div key={invite.uid} className="mail-rsvp-card">
                  <div className="mail-rsvp-head">
                    <div className="mail-rsvp-title-row">
                      <IconCalendarCheck size={16} color="var(--accent)" />
                      <strong>{invite.title}</strong>
                      {currentStatus && (
                        <span className={`mail-rsvp-status is-${currentStatus}`}>
                          {currentStatus === 'accepted'
                            ? '✓ Đã chấp nhận'
                            : currentStatus === 'tentative'
                              ? '? Có thể tham dự'
                              : currentStatus === 'declined'
                                ? '✕ Đã từ chối'
                                : '🕒 Đã đề xuất giờ mới'}
                        </span>
                      )}
                    </div>
                    <div className="mail-rsvp-meta">
                      <span>
                        🗓 {new Date(invite.startIso).toLocaleString('vi-VN')} –{' '}
                        {new Date(invite.endIso).toLocaleTimeString('vi-VN', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                      {invite.location && <span>📍 {invite.location}</span>}
                      {invite.organizer && <span>👤 Tổ chức: {invite.organizer}</span>}
                    </div>
                    {conflicts.length > 0 && (
                      <div className="mail-rsvp-conflict" role="alert">
                        ⚠ Trùng lịch với {conflicts.length} sự kiện:{' '}
                        <strong>{conflicts.map((c) => c.title).join(', ')}</strong>
                      </div>
                    )}
                  </div>

                  {onRespondMeetingInvite && (
                    <div className="mail-rsvp-actions">
                      <button
                        type="button"
                        className={`mail-rsvp-btn is-accept ${currentStatus === 'accepted' ? 'active' : ''}`}
                        disabled={isBusy}
                        onClick={() => void handleRsvpClick(invite, 'accepted')}
                      >
                        ✓ Chấp nhận
                      </button>
                      <button
                        type="button"
                        className={`mail-rsvp-btn is-tentative ${currentStatus === 'tentative' ? 'active' : ''}`}
                        disabled={isBusy}
                        onClick={() => void handleRsvpClick(invite, 'tentative')}
                      >
                        ? Có thể
                      </button>
                      <button
                        type="button"
                        className={`mail-rsvp-btn is-decline ${currentStatus === 'declined' ? 'active' : ''}`}
                        disabled={isBusy}
                        onClick={() => void handleRsvpClick(invite, 'declined')}
                      >
                        ✕ Từ chối
                      </button>
                      <button
                        type="button"
                        className={`mail-rsvp-btn ${isProposing ? 'active' : ''}`}
                        disabled={isBusy}
                        onClick={() => void handleRsvpClick(invite, 'proposed')}
                      >
                        🕒 Đề xuất giờ mới
                      </button>
                    </div>
                  )}

                  {isProposing && (
                    <div className="mail-rsvp-propose-box">
                      <div className="mail-rsvp-propose-row">
                        <label>
                          <span>Bắt đầu</span>
                          <input
                            type="datetime-local"
                            value={proposeStartLocal}
                            onChange={(e) => setProposeStartLocal(e.target.value)}
                          />
                        </label>
                        <label>
                          <span>Kết thúc</span>
                          <input
                            type="datetime-local"
                            value={proposeEndLocal}
                            onChange={(e) => setProposeEndLocal(e.target.value)}
                          />
                        </label>
                      </div>
                      <input
                        type="text"
                        className="mail-rsvp-note-input"
                        placeholder="Ghi chú gửi người tổ chức (tuỳ chọn)..."
                        value={rsvpNote}
                        onChange={(e) => setRsvpNote(e.target.value)}
                      />
                      <div className="mail-rsvp-propose-actions">
                        <button
                          type="button"
                          className="mail-rsvp-btn is-accept"
                          disabled={isBusy}
                          onClick={() => void handleRsvpClick(invite, 'proposed')}
                        >
                          Gửi đề xuất giờ mới
                        </button>
                        <button
                          type="button"
                          className="mail-rsvp-btn"
                          onClick={() => setRsvpProposeUid(null)}
                        >
                          Huỷ
                        </button>
                      </div>
                    </div>
                  )}

                  {rsvpNotice && <div className="mail-rsvp-notice">{rsvpNotice}</div>}
                </div>
              )
            })}
          </div>
        )}

        {aiSummary && (
          <div className="ai-summary-card">
            <div className="ai-summary-title">
              <IconSparkles size={14} color="var(--accent)" />
              <span>Genspark AI Summary</span>
            </div>
            <div className="ai-summary-text">{aiSummary}</div>
          </div>
        )}

        {/* Stacked Conversation Thread View (Inbox + Sent gom thành 1 luồng chuẩn Outlook × VuaOffice) */}
        {isMultiMessageThread ? (
          <div className="reading-thread-stack">
            {canCollapseOlderHistory && collapseThreadHistory ? (
              <button
                type="button"
                className="thread-history-collapsed-bar"
                onClick={() => toggleCollapseThreadHistory(false)}
                title={`Nhấn để hiển thị ${collapsibleOlderItems.length} thư trước đó trong chuỗi hội thoại`}
              >
                <span className="thread-history-count-badge">{collapsibleOlderItems.length}</span>
                <span className="thread-history-summary">
                  <strong>{collapsibleOlderItems.length} thư trước đó</strong>
                  <span className="thread-history-participants">
                    {Array.from(
                      new Set(
                        collapsibleOlderItems.map(
                          (it) => cleanDisplayName(it.email.senderName) || it.email.senderEmail,
                        ),
                      ),
                    )
                      .slice(0, 3)
                      .join(', ')}
                  </span>
                </span>
                <span className="thread-history-action">Hiện tất cả ▾</span>
              </button>
            ) : canCollapseOlderHistory ? (
              <div className="thread-history-inline-bar">
                <span>Đang hiển thị {collapsibleOlderItems.length} thư trước đó</span>
                <button
                  type="button"
                  className="thread-history-inline-btn"
                  onClick={() => toggleCollapseThreadHistory(true)}
                >
                  ▴ Thu gọn lại
                </button>
              </div>
            ) : null}

            {conversationItems.map((item) => {
              const msg = item.email
              const msgBody = msg.id === email.id ? body ?? item.body : item.body
              const msgMatchCount = trimmedFindQuery
                ? (findSummary.perMessageCounts[msg.id] ?? 0)
                : 0
              const localActiveMatchIndex =
                trimmedFindQuery && activeFindMessageId === msg.id && msgMatchCount > 0
                  ? clampedFindActiveIndex - (findSummary.perMessageOffsets[msg.id] ?? 0)
                  : -1
              const isExpanded = Boolean(expandedThreadIds[msg.id])
              if (
                canCollapseOlderHistory &&
                collapseThreadHistory &&
                msg.id !== latestThreadEmailId &&
                !isExpanded &&
                msgMatchCount === 0
              ) {
                return null
              }
              const isSentMsg =
                item.folderKind === 'sent' ||
                (Boolean(activeAccountEmail) &&
                  msg.senderEmail.toLowerCase() === activeAccountEmail!.toLowerCase())
              const msgHtml = resolveCidHtml(msgBody?.html, msg.attachments)
              const cleanSender = cleanDisplayName(msg.senderName) || msg.senderEmail
              const msgInitial = (cleanSender || 'U').charAt(0).toUpperCase()
              const isSelectedCard = msg.id === email.id

              return (
                <div
                  key={msg.id}
                  className={`thread-message-card ${isExpanded ? 'is-expanded' : 'is-collapsed'} ${isSentMsg ? 'is-sent' : ''} ${isSelectedCard ? 'is-current' : ''}`}
                >
                  <div
                    className="thread-message-header"
                    onClick={() =>
                      setExpandedThreadIds((prev) => ({ ...prev, [msg.id]: !prev[msg.id] }))
                    }
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        setExpandedThreadIds((prev) => ({ ...prev, [msg.id]: !prev[msg.id] }))
                      }
                    }}
                    aria-expanded={isExpanded}
                  >
                    <div className={`thread-avatar ${isSentMsg ? 'is-sent' : ''}`}>{msgInitial}</div>
                    <div className="thread-header-main">
                      <div className="thread-header-top">
                        <span className="thread-sender-name">{cleanSender}</span>
                        {isExpanded && (
                          <span className="thread-sender-addr">&lt;{msg.senderEmail}&gt;</span>
                        )}
                        <span className={`thread-direction-badge ${isSentMsg ? 'is-sent' : 'is-received'}`}>
                          {isSentMsg ? 'Đã gửi' : 'Đã nhận'}
                        </span>
                        {msg.hasAttachments && (
                          <span className="thread-att-indicator" title="Có tệp đính kèm">
                            <IconPaperclip size={12} />
                            {msg.attachments?.length ? <span>{msg.attachments.length}</span> : null}
                          </span>
                        )}
                        {msgMatchCount > 0 && (
                          <span
                            className="thread-find-match-pill"
                            title={`${msgMatchCount} kết quả khớp trong thư này`}
                          >
                            {msgMatchCount} khớp
                          </span>
                        )}
                      </div>
                      {!isExpanded ? (
                        <div className="thread-collapsed-snippet">
                          {decodeHtmlEntities(msg.snippet || '(Không có nội dung xem trước)')}
                        </div>
                      ) : (
                        <div className="thread-expanded-recipients">
                          <span className="reading-recipients-label">Tới:</span>{' '}
                          {(msg.recipientEmails || []).join(', ')}
                          {msg.ccEmails && msg.ccEmails.length > 0 && (
                            <>
                              <span className="reading-sender-sep">·</span>
                              <span className="reading-recipients-label">CC:</span>{' '}
                              {msg.ccEmails.join(', ')}
                            </>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Outlook-style Right Action Cluster: Row 1 Icon-Only Actions + Row 2 Right-Aligned Timestamp */}
                    <div className="thread-outlook-right">
                      <div
                        className="thread-outlook-icons"
                        onClick={(e) => e.stopPropagation()}
                        role="toolbar"
                        aria-label="Phản hồi thư trong chuỗi"
                      >
                        <button
                          type="button"
                          className="outlook-icon-btn is-compact"
                          title="Trả lời thư này"
                          aria-label="Trả lời thư này"
                          onClick={(e) => {
                            e.stopPropagation()
                            onReply?.(msg, msgBody)
                          }}
                        >
                          <IconReply size={15} />
                        </button>
                        <button
                          type="button"
                          className="outlook-icon-btn is-compact"
                          title="Trả lời tất cả"
                          aria-label="Trả lời tất cả"
                          onClick={(e) => {
                            e.stopPropagation()
                            onReplyAll?.(msg, msgBody)
                          }}
                        >
                          <IconReplyAll size={15} />
                        </button>
                        <button
                          type="button"
                          className="outlook-icon-btn is-compact"
                          title="Chuyển tiếp thư này"
                          aria-label="Chuyển tiếp"
                          onClick={(e) => {
                            e.stopPropagation()
                            onForward?.(msg, msgBody)
                          }}
                        >
                          <IconForward size={15} />
                        </button>
                        {onOpenInNewWindow && (
                          <button
                            type="button"
                            className="outlook-icon-btn is-compact"
                            title="Mở thư này trong cửa sổ riêng (Popup)"
                            aria-label="Mở thư này trong cửa sổ riêng"
                            onClick={(e) => {
                              e.stopPropagation()
                              onOpenInNewWindow(msg.id)
                            }}
                          >
                            <IconExternalLink size={14} />
                          </button>
                        )}
                        <span className="thread-outlook-sep" aria-hidden="true" />
                        <button
                          type="button"
                          className="outlook-icon-btn is-compact"
                          title={isExpanded ? 'Thu gọn thư này' : 'Mở rộng thư này'}
                          aria-label={isExpanded ? 'Thu gọn' : 'Mở rộng'}
                          onClick={(e) => {
                            e.stopPropagation()
                            setExpandedThreadIds((prev) => ({ ...prev, [msg.id]: !prev[msg.id] }))
                          }}
                        >
                          {isExpanded ? <IconChevronDown size={14} /> : <IconChevronRight size={14} />}
                        </button>
                      </div>
                      <div className="thread-outlook-date">
                        {formatOutlookHeaderDate(msg.dateIso)}
                      </div>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="thread-message-body">
                      {msgHtml ? (
                        <EmailHtmlFrame
                          html={msgHtml}
                          title={msg.subject}
                          blockExternalImages={shouldBlockExternalImages}
                          onExternalImagesBlocked={handleExternalImagesBlocked}
                          highlightQuery={trimmedFindQuery}
                          activeMatchIndex={localActiveMatchIndex}
                          zoomPercent={zoomPercent}
                        />
                      ) : (
                        <div className="reading-body">
                          {trimmedFindQuery
                            ? renderHighlightedPlainText(
                                msgBody?.plainText || msg.snippet || '',
                                trimmedFindQuery,
                                localActiveMatchIndex,
                              )
                            : msgBody?.plainText || msg.snippet}
                        </div>
                      )}

                      {msg.hasAttachments && msg.attachments && msg.attachments.length > 0 && (
                        <div className="reading-attachments is-nested">
                          <div className="attachments-title">
                            <IconPaperclip size={13} />
                            <span>Tệp đính kèm ({msg.attachments.length})</span>
                          </div>
                          <div className="attachments-list">
                            {msg.attachments.map((att) => {
                              const imgDataUrl = isImageAttachment(att) ? getAttachmentDataUrl(att) : null
                              return (
                                <div key={att.id} className="attachment-chip">
                                  {imgDataUrl ? (
                                    <button
                                      type="button"
                                      className="attachment-thumb-btn"
                                      onClick={() => setLightboxAtt(att)}
                                    >
                                      <img src={imgDataUrl} alt={att.filename} className="attachment-thumb" />
                                    </button>
                                  ) : (
                                    <AttachmentFileIcon
                                      filename={att.filename}
                                      contentType={att.mimeType}
                                      size={22}
                                    />
                                  )}
                                  <div className="attachment-meta">
                                    <div className="attachment-name">{att.filename}</div>
                                    <div className="attachment-size">{formatFileSize(att.sizeBytes)}</div>
                                  </div>
                                  <div className="attachment-actions">
                                    <button
                                      type="button"
                                      className="attachment-preview-btn"
                                      onClick={() => (imgDataUrl ? setLightboxAtt(att) : onPreviewAttachment?.(att))}
                                    >
                                      <IconExternalLink size={11} />
                                      <span>Xem</span>
                                    </button>
                                    <button
                                      type="button"
                                      className="attachment-download-btn"
                                      onClick={() => onSaveAttachment?.(att)}
                                    >
                                      <IconDownload size={11} />
                                      <span>Tải</span>
                                    </button>
                                  </div>
                                </div>
                              )
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        ) : isLoadingBody ? (
          <div className="reading-loading">Đang nạp nội dung thư...</div>
        ) : resolvedBodyHtml ? (
          <EmailHtmlFrame
            html={resolvedBodyHtml}
            title={email.subject}
            blockExternalImages={shouldBlockExternalImages}
            onExternalImagesBlocked={handleExternalImagesBlocked}
            highlightQuery={trimmedFindQuery}
            activeMatchIndex={trimmedFindQuery && findMatchCount > 0 ? clampedFindActiveIndex : -1}
            zoomPercent={zoomPercent}
          />
        ) : (
          <div className="reading-body">
            {trimmedFindQuery
              ? renderHighlightedPlainText(
                  body?.plainText || email.snippet || '',
                  trimmedFindQuery,
                  findMatchCount > 0 ? clampedFindActiveIndex : -1,
                )
              : body?.plainText || email.snippet}
          </div>
        )}

        {/* Attachments Section (hiển thị cho thư đơn; thư trong chuỗi đã hiện kèm từng thẻ) */}
        {!isMultiMessageThread && email.hasAttachments && email.attachments && email.attachments.length > 0 && (
          <div className="reading-attachments">
            <div className="attachments-header-row">
              <div className="attachments-title">
                <IconPaperclip size={14} color="var(--text-secondary)" />
                <span>Tệp đính kèm ({email.attachments.length})</span>
              </div>
              {onSaveAllAttachmentsZip && email.attachments.length > 0 && (
                <button
                  type="button"
                  className="attachment-zip-all-btn"
                  onClick={onSaveAllAttachmentsZip}
                  title="Nén và tải tất cả tệp đính kèm thành 1 tệp ZIP (B2)"
                >
                  <IconDownload size={12} />
                  <span>Lưu tất cả (.zip)</span>
                </button>
              )}
            </div>
            <div className="attachments-list">
              {email.attachments.map((att) => {
                const imgDataUrl = isImageAttachment(att) ? getAttachmentDataUrl(att) : null
                const openInGenOffice = !imgDataUrl && isVuaOfficeOpenable(att)
                const handleQuickPreview = () => {
                  if (imgDataUrl) {
                    setLightboxAtt(att)
                  } else {
                    onPreviewAttachment?.(att)
                  }
                }
                return (
                  <div
                    key={att.id}
                    className="attachment-chip"
                    draggable={Boolean(onStartAttachmentDrag)}
                    onDragStart={(e) => {
                      if (!onStartAttachmentDrag) return
                      e.preventDefault()
                      onStartAttachmentDrag(att)
                    }}
                    title="Kéo thả tệp này ra Finder / Desktop để lưu nhanh"
                  >
                    {imgDataUrl ? (
                      <button
                        type="button"
                        className="attachment-thumb-btn"
                        onClick={handleQuickPreview}
                        title={`Xem ảnh ${att.filename}`}
                      >
                        <img src={imgDataUrl} alt={att.filename} className="attachment-thumb" />
                      </button>
                    ) : (
                      <AttachmentFileIcon
                        filename={att.filename}
                        contentType={att.mimeType}
                        size={26}
                      />
                    )}
                    <div className="attachment-meta">
                      <div className="attachment-name">{att.filename}</div>
                      <div className="attachment-size">{formatFileSize(att.sizeBytes)}</div>
                    </div>
                    <div className="attachment-actions">
                      <button
                        type="button"
                        className="attachment-preview-btn"
                        onClick={handleQuickPreview}
                        title={
                          imgDataUrl
                            ? 'Xem ảnh trực tiếp'
                            : openInGenOffice
                              ? 'Mở trực tiếp trong Tab GenOffice (Docs/Sheets/Slides/PDF)'
                              : 'Mở nhanh tệp đính kèm'
                        }
                      >
                        <IconExternalLink size={11} />
                        <span>{openInGenOffice ? 'Mở GenOffice' : 'Xem nhanh'}</span>
                      </button>
                      <button
                        type="button"
                        className="attachment-download-btn"
                        onClick={() => onSaveAttachment?.(att)}
                        title="Tải tệp xuống máy"
                      >
                        <IconDownload size={11} />
                        <span>Tải xuống</span>
                      </button>
                      {onRemoveAttachment && (
                        <button
                          type="button"
                          className="attachment-remove-btn"
                          onClick={() => onRemoveAttachment(att.id)}
                          title="Xoá tệp đính kèm khỏi bản lưu thư này"
                          aria-label={`Xoá tệp ${att.filename}`}
                        >
                          <IconX size={11} />
                        </button>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {/* Built-in Image Lightbox Modal */}
        {lightboxAtt && getAttachmentDataUrl(lightboxAtt) && (
          <div
            className="mail-lightbox-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label={`Xem ảnh ${lightboxAtt.filename}`}
            onClick={() => setLightboxAtt(null)}
          >
            <div className="mail-lightbox-card" onClick={(e) => e.stopPropagation()}>
              <div className="mail-lightbox-header">
                <div className="mail-lightbox-title">
                  <span>{lightboxAtt.filename}</span>
                  <span className="mail-lightbox-size">{formatFileSize(lightboxAtt.sizeBytes)}</span>
                </div>
                <div className="mail-lightbox-actions">
                  <button
                    type="button"
                    className="reading-tool-btn"
                    onClick={() => onSaveAttachment?.(lightboxAtt)}
                  >
                    <IconDownload size={13} />
                    <span>Tải xuống</span>
                  </button>
                  <button
                    type="button"
                    className="reading-tool-btn"
                    onClick={() => onPreviewAttachment?.(lightboxAtt)}
                  >
                    <IconExternalLink size={13} />
                    <span>Mở bằng ứng dụng</span>
                  </button>
                  <button
                    type="button"
                    className="reading-tool-btn is-icon"
                    onClick={() => setLightboxAtt(null)}
                    aria-label="Đóng xem ảnh"
                  >
                    <IconX size={14} />
                  </button>
                </div>
              </div>
              <div className="mail-lightbox-stage">
                <img
                  src={getAttachmentDataUrl(lightboxAtt) || ''}
                  alt={lightboxAtt.filename}
                  className="mail-lightbox-img"
                />
              </div>
            </div>
          </div>
        )}

        {/* View Message Source (RFC822 Raw Headers & Body) Modal */}
        {sourceModalText !== null && (
          <div
            className="mail-lightbox-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label="Mã nguồn thư (RFC822 Source)"
            onClick={() => setSourceModalText(null)}
          >
            <div className="mail-source-modal" onClick={(e) => e.stopPropagation()}>
              <div className="mail-lightbox-header">
                <div className="mail-lightbox-title">
                  <span>Mã nguồn thư (RFC822 Headers &amp; Body)</span>
                </div>
                <div className="mail-lightbox-actions">
                  <button
                    type="button"
                    className="reading-tool-btn"
                    onClick={() => void navigator.clipboard?.writeText(sourceModalText)}
                  >
                    Sao chép
                  </button>
                  <button
                    type="button"
                    className="reading-tool-btn is-icon"
                    onClick={() => setSourceModalText(null)}
                    aria-label="Đóng mã nguồn"
                  >
                    <IconX size={14} />
                  </button>
                </div>
              </div>
              <pre className="mail-source-pre">{sourceModalText}</pre>
            </div>
          </div>
        )}

        {/* AI Smart Reply Quick Suggestion Section */}
        <div className="smart-reply-bar">
          <div className="smart-reply-title">
            <IconSparkles size={14} color="var(--mail-primary-blue, #0077cd)" />
            <span>Gợi ý phản hồi nhanh AI (Smart Reply)</span>
          </div>
          <div className="smart-reply-chips">
            {smartReplies.map((reply, idx) => (
              <button
                type="button"
                key={idx}
                className="smart-reply-chip"
                onClick={() => onSmartReply?.(reply)}
              >
                {reply}
              </button>
            ))}
          </div>
        </div>

        {/* B3: Inline / Nested Reply Composer (Trả lời / Trả lời tất cả / Chuyển tiếp ngay trong khung đọc) */}
        <div className="quick-reply-section">
          {!isQuickReplying ? (
            <div className="quick-reply-placeholder" onClick={() => openInlineComposer('reply')}>
              <div className="quick-reply-placeholder-left">
                <IconReply size={15} color="var(--text-secondary)" />
                <span>
                  Nhấp vào đây để trả lời trực tiếp <b>{email.senderName || email.senderEmail}</b>...
                </span>
              </div>
              <div className="quick-reply-mode-triggers" onClick={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  className="quick-reply-open-btn"
                  onClick={() => openInlineComposer('reply')}
                >
                  Trả lời
                </button>
                <button
                  type="button"
                  className="quick-reply-open-btn"
                  onClick={() => openInlineComposer('replyAll')}
                >
                  Trả lời tất cả
                </button>
                <button
                  type="button"
                  className="quick-reply-open-btn"
                  onClick={() => openInlineComposer('forward')}
                >
                  Chuyển tiếp
                </button>
              </div>
            </div>
          ) : (
            <div className="quick-reply-editor">
              <div className="quick-reply-editor-header">
                <div className="inline-reply-mode-tabs">
                  <button
                    type="button"
                    className={`inline-mode-tab ${inlineMode === 'reply' ? 'active' : ''}`}
                    onClick={() => openInlineComposer('reply')}
                  >
                    <IconReply size={12} /> Trả lời
                  </button>
                  <button
                    type="button"
                    className={`inline-mode-tab ${inlineMode === 'replyAll' ? 'active' : ''}`}
                    onClick={() => openInlineComposer('replyAll')}
                  >
                    <IconReplyAll size={12} /> Tất cả
                  </button>
                  <button
                    type="button"
                    className={`inline-mode-tab ${inlineMode === 'forward' ? 'active' : ''}`}
                    onClick={() => openInlineComposer('forward')}
                  >
                    <IconForward size={12} /> Chuyển tiếp
                  </button>
                </div>
                <div className="quick-reply-editor-actions">
                  <button
                    type="button"
                    className="quick-reply-expand-btn"
                    onClick={() => {
                      const html = inlineEditorRef.current?.innerHTML || ''
                      const plain = inlineEditorRef.current?.innerText || quickReplyText
                      if (onExpandInlineReply) {
                        onExpandInlineReply({
                          mode: inlineMode,
                          to: inlineTo,
                          cc: inlineCc,
                          bodyHtml: html,
                        })
                      } else if (onExpandReply) {
                        onExpandReply(plain)
                      } else {
                        onReply?.()
                      }
                      setIsQuickReplying(false)
                    }}
                    title="Tách ra cửa sổ soạn thảo đầy đủ (Pop-out)"
                  >
                    <IconMaximize size={12} color="var(--accent)" />
                    <span>Mở cửa sổ riêng</span>
                  </button>
                  <button
                    type="button"
                    className="quick-reply-close-btn"
                    onClick={() => setIsQuickReplying(false)}
                    aria-label="Đóng khung trả lời nhanh"
                  >
                    <IconX size={14} />
                  </button>
                </div>
              </div>

              <div className="inline-reply-recipients">
                <div className="inline-reply-field">
                  <label>Tới:</label>
                  <input
                    type="text"
                    value={inlineTo}
                    onChange={(e) => setInlineTo(e.target.value)}
                    placeholder="Nhập địa chỉ email người nhận..."
                  />
                  {!inlineShowCc && (
                    <button
                      type="button"
                      className="inline-cc-toggle"
                      onClick={() => setInlineShowCc(true)}
                    >
                      + Cc
                    </button>
                  )}
                </div>
                {inlineShowCc && (
                  <div className="inline-reply-field">
                    <label>Cc:</label>
                    <input
                      type="text"
                      value={inlineCc}
                      onChange={(e) => setInlineCc(e.target.value)}
                      placeholder="Nhập địa chỉ Cc cách nhau bởi dấu phẩy..."
                    />
                  </div>
                )}
              </div>

              <div className="inline-reply-toolbar">
                <button
                  type="button"
                  className="inline-fmt-btn"
                  title="In đậm (Ctrl+B)"
                  onMouseDown={(e) => {
                    e.preventDefault()
                    document.execCommand('bold')
                  }}
                >
                  <strong>B</strong>
                </button>
                <button
                  type="button"
                  className="inline-fmt-btn"
                  title="In nghiêng (Ctrl+I)"
                  onMouseDown={(e) => {
                    e.preventDefault()
                    document.execCommand('italic')
                  }}
                >
                  <em>I</em>
                </button>
                <button
                  type="button"
                  className="inline-fmt-btn"
                  title="Gạch chân (Ctrl+U)"
                  onMouseDown={(e) => {
                    e.preventDefault()
                    document.execCommand('underline')
                  }}
                >
                  <u>U</u>
                </button>
                <button
                  type="button"
                  className="inline-fmt-btn"
                  title="Danh sách chấm tròn"
                  onMouseDown={(e) => {
                    e.preventDefault()
                    document.execCommand('insertUnorderedList')
                  }}
                >
                  • List
                </button>
                {defaultReplySignatureHtml && (
                  <button
                    type="button"
                    className="inline-fmt-btn"
                    title="Chèn chữ ký mặc định"
                    onMouseDown={(e) => {
                      e.preventDefault()
                      if (inlineEditorRef.current) {
                        inlineEditorRef.current.innerHTML += `<div class="vua-mail-signature" data-vua-sig="1">${defaultReplySignatureHtml}</div>`
                      }
                    }}
                  >
                    ✍ Chữ ký
                  </button>
                )}
              </div>

              <div
                ref={inlineEditorRef}
                className="inline-reply-editable"
                contentEditable
                suppressContentEditableWarning
                data-placeholder="Nhập nội dung phản hồi trực tiếp..."
                onInput={(e) => setQuickReplyText((e.currentTarget.innerText || '').trim())}
                onKeyDown={(e) => {
                  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                    e.preventDefault()
                    void handleSendQuickReply()
                  }
                }}
              />

              <div className="quick-reply-footer">
                <span className="inline-reply-hint">Cmd/Ctrl + Enter để gửi nhanh</span>
                <div className="inline-reply-footer-btns">
                  <button
                    type="button"
                    className="quick-reply-cancel-btn"
                    onClick={() => {
                      if (inlineEditorRef.current) inlineEditorRef.current.innerHTML = ''
                      setQuickReplyText('')
                      setIsQuickReplying(false)
                    }}
                  >
                    Huỷ
                  </button>
                  <button
                    type="button"
                    className="quick-reply-send-btn"
                    disabled={inlineSending || !inlineTo.trim()}
                    onClick={() => void handleSendQuickReply()}
                  >
                    {inlineSending
                      ? 'Đang gửi...'
                      : inlineMode === 'forward'
                        ? 'Chuyển tiếp ngay'
                        : 'Gửi phản hồi'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
