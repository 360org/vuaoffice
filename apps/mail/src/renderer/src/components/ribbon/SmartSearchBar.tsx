import React, { useEffect, useMemo, useRef, useState } from 'react'
import type {
  CalendarEvent,
  ContactInfo,
  EmailMessage,
  MailNote,
  TodoItem,
} from '../../../../shared/types'
import {
  decodeHtmlEntities,
  extractFreeSearchTerms,
  getEmailSearchMatchBadges,
  normalizeSearchText,
  type SmartSearchActionHit,
  type SmartSearchAnythingResult,
  type SmartSearchAttachmentHit,
} from '../../utils/mail-search-thread'
import {
  IconPaperclip,
  IconCalendarPlus,
  IconFlag,
  IconLightning,
  IconMail,
  IconSearch,
  IconUsers,
  IconX,
} from '../common/MailIcons'

export type SmartSearchScope = 'all' | 'folder'
type SmartSearchCategory =
  | 'all'
  | 'emails'
  | 'attachments'
  | 'contacts'
  | 'events'
  | 'todos'
  | 'notes'
  | 'actions'

interface SmartSearchBarProps {
  searchQuery: string
  onSearchChange: (q: string) => void
  searchScope: SmartSearchScope
  onSearchScopeChange: (scope: SmartSearchScope) => void
  isSearchingFts?: boolean
  results: SmartSearchAnythingResult
  ftsMatchedIds?: Set<string> | null
  folderNameById: Record<string, string>
  recentSenders: Array<{ name: string; email: string }>
  onFocusOpen?: () => void
  onSelectEmail: (email: EmailMessage) => void
  onSelectContact: (contact: ContactInfo, action: 'view' | 'filter' | 'compose') => void
  onSelectEvent: (ev: CalendarEvent) => void
  onSelectTodo: (todo: TodoItem) => void
  onSelectNote: (note: MailNote) => void
  onRunAction: (actionId: string) => void
}

const RECENT_STORAGE_KEY = 'vua_mail_smart_search_recent_v1'
const MAX_RECENT = 6

const SMART_FILTER_CHIPS: Array<{ label: string; token: string }> = [
  { label: 'Chưa đọc', token: 'is:unread' },
  { label: 'Có tệp đính kèm', token: 'has:attachment' },
  { label: 'Gắn cờ', token: 'is:flagged' },
  { label: 'Ưu tiên cao', token: 'priority:high' },
  { label: 'Hôm nay', token: 'after:today' },
]

function loadRecentQueries(): string[] {
  try {
    const raw = window.localStorage.getItem(RECENT_STORAGE_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string').slice(0, MAX_RECENT) : []
  } catch {
    return []
  }
}

function saveRecentQuery(q: string, prev: string[]): string[] {
  const clean = q.trim()
  if (clean.length < 2) return prev
  const next = [clean, ...prev.filter((x) => x.toLowerCase() !== clean.toLowerCase())].slice(0, MAX_RECENT)
  try {
    window.localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(next))
  } catch {
    // Bỏ qua nếu localStorage đầy
  }
  return next
}

function formatCompactSize(bytes: number): string {
  if (!bytes || bytes <= 0) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function formatCompactDate(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const now = new Date()
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  if (sameDay) {
    return d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
  }
  return d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' })
}

/** Highlight các từ khóa (hỗ trợ khớp không dấu tiếng Việt) bằng thẻ <mark>. */
export function renderHighlightedText(text: string, terms: string[]): React.ReactNode {
  const safe = decodeHtmlEntities(text || '')
  if (!safe || terms.length === 0) return safe

  const normalizedTerms = terms.map((t) => normalizeSearchText(t)).filter((t) => t.length >= 1)
  if (normalizedTerms.length === 0) return safe

  // Xây dựng bảng ánh xạ chỉ số ký tự không dấu -> vị trí thật trong chuỗi gốc
  const normChars: string[] = []
  const origIdx: number[] = []
  for (let i = 0; i < safe.length; i++) {
    const piece = normalizeSearchText(safe[i])
    for (let j = 0; j < piece.length; j++) {
      normChars.push(piece[j])
      origIdx.push(i)
    }
  }
  const normStr = normChars.join('')
  const ranges: Array<[number, number]> = []

  for (const needle of normalizedTerms) {
    let pos = 0
    while (pos < normStr.length) {
      const hit = normStr.indexOf(needle, pos)
      if (hit < 0) break
      const start = origIdx[hit]
      const end = origIdx[Math.min(hit + needle.length - 1, origIdx.length - 1)] + 1
      ranges.push([start, end])
      pos = hit + needle.length
    }
  }
  if (ranges.length === 0) return safe

  ranges.sort((a, b) => a[0] - b[0])
  const merged: Array<[number, number]> = []
  for (const r of ranges) {
    const last = merged[merged.length - 1]
    if (last && r[0] <= last[1]) {
      last[1] = Math.max(last[1], r[1])
    } else {
      merged.push([r[0], r[1]])
    }
  }

  const out: React.ReactNode[] = []
  let cursor = 0
  merged.forEach(([s, e], idx) => {
    if (s > cursor) out.push(safe.slice(cursor, s))
    out.push(
      <mark key={idx} className="smart-search-hl">
        {safe.slice(s, e)}
      </mark>,
    )
    cursor = e
  })
  if (cursor < safe.length) out.push(safe.slice(cursor))
  return out
}

type FlatPaletteItem =
  | { kind: 'email'; key: string; email: EmailMessage }
  | { kind: 'attachment'; key: string; att: SmartSearchAttachmentHit }
  | { kind: 'contact'; key: string; contact: ContactInfo }
  | { kind: 'event'; key: string; event: CalendarEvent }
  | { kind: 'todo'; key: string; todo: TodoItem }
  | { kind: 'note'; key: string; note: MailNote }
  | { kind: 'action'; key: string; action: SmartSearchActionHit }

export const SmartSearchBar: React.FC<SmartSearchBarProps> = ({
  searchQuery,
  onSearchChange,
  searchScope,
  onSearchScopeChange,
  isSearchingFts = false,
  results,
  ftsMatchedIds,
  folderNameById,
  recentSenders,
  onFocusOpen,
  onSelectEmail,
  onSelectContact,
  onSelectEvent,
  onSelectTodo,
  onSelectNote,
  onRunAction,
}) => {
  const [open, setOpen] = useState(false)
  const [activeCat, setActiveCat] = useState<SmartSearchCategory>('all')
  const [activeIdx, setActiveIdx] = useState(-1)
  const [recentQueries, setRecentQueries] = useState<string[]>(() => loadRecentQueries())
  const containerRef = useRef<HTMLDivElement | null>(null)
  const inputRef = useRef<HTMLInputElement | null>(null)

  const trimmed = searchQuery.trim()
  const highlightTerms = useMemo(() => extractFreeSearchTerms(searchQuery), [searchQuery])

  // Phím tắt toàn cục Cmd+K / Ctrl+K mở Smart Search ngay lập tức
  useEffect(() => {
    const onGlobalKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setOpen(true)
        onFocusOpen?.()
        inputRef.current?.focus()
        inputRef.current?.select()
      }
    }
    window.addEventListener('keydown', onGlobalKey)
    return () => window.removeEventListener('keydown', onGlobalKey)
  }, [onFocusOpen])

  // Đóng popover khi click bên ngoài
  useEffect(() => {
    if (!open) return
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    window.addEventListener('mousedown', onPointerDown)
    return () => window.removeEventListener('mousedown', onPointerDown)
  }, [open])

  // Đặt lại vị trí con trỏ khi từ khóa thay đổi
  useEffect(() => {
    setActiveIdx(-1)
    if (!trimmed) setActiveCat('all')
  }, [trimmed, activeCat])

  const toggleToken = (token: string) => {
    const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const re = new RegExp(`(?:^|\\s)${escaped}(?=\\s|$)`, 'i')
    if (re.test(searchQuery)) {
      const next = searchQuery.replace(re, ' ').replace(/\s+/g, ' ').trim()
      onSearchChange(next)
    } else {
      const next = searchQuery.trim() ? `${searchQuery.trim()} ${token}` : token
      onSearchChange(next)
    }
    inputRef.current?.focus()
  }

  const hasToken = (token: string): boolean => {
    const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    return new RegExp(`(?:^|\\s)${escaped}(?=\\s|$)`, 'i').test(searchQuery)
  }

  const visibleEmails =
    activeCat === 'all' ? results.emails.slice(0, 6) : activeCat === 'emails' ? results.emails.slice(0, 20) : []
  const visibleAttachments =
    activeCat === 'all'
      ? results.attachments.slice(0, 4)
      : activeCat === 'attachments'
        ? results.attachments.slice(0, 15)
        : []
  const visibleContacts =
    activeCat === 'all'
      ? results.contacts.slice(0, 4)
      : activeCat === 'contacts'
        ? results.contacts.slice(0, 15)
        : []
  const visibleEvents =
    activeCat === 'all'
      ? results.events.slice(0, 3)
      : activeCat === 'events'
        ? results.events.slice(0, 15)
        : []
  const visibleTodos =
    activeCat === 'all'
      ? results.todos.slice(0, 3)
      : activeCat === 'todos'
        ? results.todos.slice(0, 15)
        : []
  const visibleNotes =
    activeCat === 'all'
      ? results.notes.slice(0, 3)
      : activeCat === 'notes'
        ? results.notes.slice(0, 15)
        : []
  const visibleActions =
    activeCat === 'all'
      ? results.actions.slice(0, 4)
      : activeCat === 'actions'
        ? results.actions.slice(0, 10)
        : []

  const flatItems = useMemo<FlatPaletteItem[]>(() => {
    const items: FlatPaletteItem[] = []
    for (const email of visibleEmails) items.push({ kind: 'email', key: `e:${email.id}`, email })
    for (const att of visibleAttachments) items.push({ kind: 'attachment', key: `a:${att.id}`, att })
    for (const contact of visibleContacts) items.push({ kind: 'contact', key: `c:${contact.id}`, contact })
    for (const event of visibleEvents) items.push({ kind: 'event', key: `ev:${event.id}`, event })
    for (const todo of visibleTodos) items.push({ kind: 'todo', key: `t:${todo.id}`, todo })
    for (const note of visibleNotes) items.push({ kind: 'note', key: `n:${note.id}`, note })
    for (const action of visibleActions) items.push({ kind: 'action', key: `act:${action.id}`, action })
    return items
  }, [
    visibleEmails,
    visibleAttachments,
    visibleContacts,
    visibleEvents,
    visibleTodos,
    visibleNotes,
    visibleActions,
  ])

  const commitQueryHistory = (q: string) => {
    if (q.trim().length >= 2) {
      setRecentQueries((prev) => saveRecentQuery(q, prev))
    }
  }

  const activateItem = (item: FlatPaletteItem) => {
    commitQueryHistory(searchQuery)
    setOpen(false)
    if (item.kind === 'email') onSelectEmail(item.email)
    else if (item.kind === 'attachment') onSelectEmail(item.att.email)
    else if (item.kind === 'contact') onSelectContact(item.contact, 'view')
    else if (item.kind === 'event') onSelectEvent(item.event)
    else if (item.kind === 'todo') onSelectTodo(item.todo)
    else if (item.kind === 'note') onSelectNote(item.note)
    else if (item.kind === 'action') onRunAction(item.action.id)
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      if (!open) setOpen(true)
      if (flatItems.length > 0) {
        setActiveIdx((prev) => (prev + 1) % flatItems.length)
      }
      return
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault()
      if (flatItems.length > 0) {
        setActiveIdx((prev) => (prev <= 0 ? flatItems.length - 1 : prev - 1))
      }
      return
    }
    if (e.key === 'Enter') {
      if (open && activeIdx >= 0 && flatItems[activeIdx]) {
        e.preventDefault()
        activateItem(flatItems[activeIdx])
      } else {
        commitQueryHistory(searchQuery)
        setOpen(false)
      }
      return
    }
    if (e.key === 'Escape') {
      e.preventDefault()
      if (open) {
        setOpen(false)
      } else if (searchQuery) {
        onSearchChange('')
      }
    }
  }

  const categoryTabs: Array<{ id: SmartSearchCategory; label: string; count: number }> = [
    { id: 'all', label: 'Tất cả', count: results.totalCount },
    { id: 'emails', label: 'Thư', count: results.emails.length },
    { id: 'attachments', label: 'Tệp đính kèm', count: results.attachments.length },
    { id: 'contacts', label: 'Danh bạ', count: results.contacts.length },
    { id: 'events', label: 'Lịch', count: results.events.length },
    { id: 'todos', label: 'Việc', count: results.todos.length },
    { id: 'notes', label: 'Ghi chú', count: results.notes.length },
    { id: 'actions', label: 'Lệnh', count: results.actions.length },
  ]

  let cursorIndex = -1

  return (
    <div ref={containerRef} className={`smart-search-root ${open ? 'is-open' : ''}`}>
      <div className={`ribbon-search-box smart-search-box ${open ? 'is-focused' : ''}`}>
        <IconSearch size={14} color={open ? 'var(--accent)' : 'var(--text-muted)'} />
        <input
          ref={inputRef}
          type="text"
          spellCheck={false}
          autoComplete="off"
          aria-label="Tìm kiếm thông minh mọi thứ"
          aria-expanded={open}
          placeholder="Tìm mọi thứ: thư, tệp, danh bạ, lịch, việc, ghi chú, lệnh..."
          value={searchQuery}
          onFocus={() => {
            setOpen(true)
            onFocusOpen?.()
          }}
          onChange={(e) => {
            onSearchChange(e.target.value)
            if (!open) setOpen(true)
          }}
          onKeyDown={handleKeyDown}
        />
        {trimmed && (
          <span className="smart-search-count-pill" title="Tổng kết quả tìm được">
            {isSearchingFts ? 'Đang tìm…' : `${results.totalCount} kết quả`}
          </span>
        )}
        <button
          type="button"
          className={`smart-search-scope-toggle ${searchScope === 'all' ? 'is-all' : ''}`}
          onClick={() => onSearchScopeChange(searchScope === 'all' ? 'folder' : 'all')}
          title={
            searchScope === 'all'
              ? 'Đang tìm xuyên suốt Tất cả thư mục — nhấn để chỉ tìm trong thư mục hiện tại'
              : 'Đang tìm trong Thư mục hiện tại — nhấn để tìm Tất cả thư mục'
          }
        >
          {searchScope === 'all' ? 'Tất cả' : 'Thư mục này'}
        </button>
        {searchQuery ? (
          <button
            type="button"
            className="search-clear-btn"
            onClick={() => {
              onSearchChange('')
              inputRef.current?.focus()
            }}
            title="Xoá tìm kiếm (Esc)"
          >
            <IconX size={13} />
          </button>
        ) : (
          <span className="ribbon-search-kbd" aria-hidden="true">
            ⌘K
          </span>
        )}
      </div>

      {open && (
        <div className="smart-search-palette" role="dialog" aria-label="Bảng tìm kiếm thông minh">
          {/* Smart Filter Chips Row */}
          <div className="smart-search-chips-bar">
            <span className="smart-search-chips-label">Lọc nhanh:</span>
            {SMART_FILTER_CHIPS.map((chip) => {
              const active = hasToken(chip.token)
              return (
                <button
                  key={chip.token}
                  type="button"
                  className={`smart-search-chip ${active ? 'is-active' : ''}`}
                  onClick={() => toggleToken(chip.token)}
                >
                  {chip.label}
                </button>
              )
            })}
          </div>

          {!trimmed ? (
            /* Empty State: Recent Searches + Frequent Senders + Smart Tips */
            <div className="smart-search-body">
              {recentQueries.length > 0 && (
                <div className="smart-search-section">
                  <div className="smart-search-section-head">
                    <span>Tìm kiếm gần đây</span>
                    <button
                      type="button"
                      className="smart-search-clear-link"
                      onClick={() => {
                        setRecentQueries([])
                        try {
                          window.localStorage.removeItem(RECENT_STORAGE_KEY)
                        } catch {}
                      }}
                    >
                      Xoá lịch sử
                    </button>
                  </div>
                  <div className="smart-search-recent-list">
                    {recentQueries.map((q) => (
                      <button
                        key={q}
                        type="button"
                        className="smart-search-recent-pill"
                        onClick={() => {
                          onSearchChange(q)
                          inputRef.current?.focus()
                        }}
                      >
                        <IconSearch size={11} />
                        <span>{q}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {recentSenders.length > 0 && (
                <div className="smart-search-section">
                  <div className="smart-search-section-head">
                    <span>Lọc nhanh theo người gửi</span>
                  </div>
                  <div className="smart-search-recent-list">
                    {recentSenders.slice(0, 6).map((s) => (
                      <button
                        key={s.email}
                        type="button"
                        className="smart-search-sender-pill"
                        onClick={() => {
                          onSearchChange(`from:${s.email}`)
                          inputRef.current?.focus()
                        }}
                        title={s.email}
                      >
                        <span className="smart-search-sender-dot">
                          {(s.name || s.email).charAt(0).toUpperCase()}
                        </span>
                        <span>{s.name || s.email}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="smart-search-section">
                <div className="smart-search-section-head">
                  <span>Tìm mọi thứ &amp; Cú pháp thông minh</span>
                </div>
                <div className="smart-search-tips-grid">
                  <button
                    type="button"
                    className="smart-search-tip-card"
                    onClick={() => {
                      onSearchChange('from:')
                      inputRef.current?.focus()
                    }}
                  >
                    <code>from:ten@domain</code>
                    <span>Tìm theo người gửi</span>
                  </button>
                  <button
                    type="button"
                    className="smart-search-tip-card"
                    onClick={() => {
                      onSearchChange('file:pdf')
                      inputRef.current?.focus()
                    }}
                  >
                    <code>file:pdf / xlsx</code>
                    <span>Tìm tệp đính kèm</span>
                  </button>
                  <button
                    type="button"
                    className="smart-search-tip-card"
                    onClick={() => {
                      onSearchChange('subject:')
                      inputRef.current?.focus()
                    }}
                  >
                    <code>subject:&quot;hợp đồng&quot;</code>
                    <span>Tìm đúng tiêu đề</span>
                  </button>
                  <button
                    type="button"
                    className="smart-search-tip-card"
                    onClick={() => {
                      onSearchChange('soạn thư')
                      inputRef.current?.focus()
                    }}
                  >
                    <code>soạn thư / đồng bộ</code>
                    <span>Chạy lệnh nhanh tức thì</span>
                  </button>
                </div>
              </div>
            </div>
          ) : (
            /* Active Search Results across All 7 Entities */
            <>
              <div className="smart-search-tabs" role="tablist">
                {categoryTabs
                  .filter((t) => t.id === 'all' || t.count > 0)
                  .map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      role="tab"
                      aria-selected={activeCat === t.id}
                      className={`smart-search-tab ${activeCat === t.id ? 'is-active' : ''}`}
                      onClick={() => setActiveCat(t.id)}
                    >
                      <span>{t.label}</span>
                      <span className="smart-search-tab-count">{t.count}</span>
                    </button>
                  ))}
              </div>

              <div className="smart-search-body">
                {flatItems.length === 0 ? (
                  <div className="smart-search-empty">
                    <div className="smart-search-empty-title">
                      Không tìm thấy kết quả cho &ldquo;{trimmed}&rdquo;
                    </div>
                    <div className="smart-search-empty-sub">
                      {searchScope === 'folder' ? (
                        <>
                          Bạn đang tìm trong <strong>Thư mục hiện tại</strong>.{' '}
                          <button
                            type="button"
                            className="smart-search-clear-link"
                            onClick={() => onSearchScopeChange('all')}
                          >
                            Mở rộng tìm sang Tất cả thư mục
                          </button>
                        </>
                      ) : (
                        'Thử bỏ bớt bộ lọc, gõ không dấu tiếng Việt, hoặc tìm theo tên người gửi / tên tệp đính kèm.'
                      )}
                    </div>
                  </div>
                ) : (
                  <>
                    {/* 1. EMAILS */}
                    {visibleEmails.length > 0 && (
                      <div className="smart-search-section">
                        <div className="smart-search-section-head">
                          <span className="smart-search-sec-title">
                            <IconMail size={12} /> Thư ({results.emails.length})
                          </span>
                          {activeCat === 'all' && results.emails.length > visibleEmails.length && (
                            <button
                              type="button"
                              className="smart-search-clear-link"
                              onClick={() => setActiveCat('emails')}
                            >
                              Xem tất cả {results.emails.length} thư
                            </button>
                          )}
                        </div>
                        {visibleEmails.map((email) => {
                          cursorIndex += 1
                          const idx = cursorIndex
                          const badges = getEmailSearchMatchBadges(
                            email,
                            searchQuery,
                            Boolean(ftsMatchedIds?.has(email.id)),
                          )
                          const folderLabel = folderNameById[email.folderId] || ''
                          return (
                            <button
                              key={email.id}
                              type="button"
                              className={`smart-search-item ${activeIdx === idx ? 'is-active' : ''}`}
                              onMouseEnter={() => setActiveIdx(idx)}
                              onClick={() => activateItem({ kind: 'email', key: `e:${email.id}`, email })}
                            >
                              <div className="smart-search-item-avatar">
                                {(email.senderName || email.senderEmail || '?').charAt(0).toUpperCase()}
                              </div>
                              <div className="smart-search-item-main">
                                <div className="smart-search-item-top">
                                  <span className={`smart-search-item-sender ${!email.isRead ? 'is-unread' : ''}`}>
                                    {renderHighlightedText(
                                      email.senderName || email.senderEmail,
                                      highlightTerms,
                                    )}
                                  </span>
                                  <div className="smart-search-item-meta">
                                    {folderLabel && (
                                      <span className="smart-search-folder-pill">{folderLabel}</span>
                                    )}
                                    {badges.map((b) => (
                                      <span key={b} className="smart-search-match-pill">
                                        {b}
                                      </span>
                                    ))}
                                    <span className="smart-search-item-date">
                                      {formatCompactDate(email.dateIso)}
                                    </span>
                                  </div>
                                </div>
                                <div className="smart-search-item-subject">
                                  {renderHighlightedText(
                                    email.subject || '(Không có tiêu đề)',
                                    highlightTerms,
                                  )}
                                </div>
                                <div className="smart-search-item-snippet">
                                  {renderHighlightedText(email.snippet || '', highlightTerms)}
                                </div>
                              </div>
                            </button>
                          )
                        })}
                      </div>
                    )}

                    {/* 2. ATTACHMENTS */}
                    {visibleAttachments.length > 0 && (
                      <div className="smart-search-section">
                        <div className="smart-search-section-head">
                          <span className="smart-search-sec-title">
                            <IconPaperclip size={12} /> Tệp đính kèm ({results.attachments.length})
                          </span>
                        </div>
                        {visibleAttachments.map((att) => {
                          cursorIndex += 1
                          const idx = cursorIndex
                          return (
                            <button
                              key={att.id}
                              type="button"
                              className={`smart-search-item ${activeIdx === idx ? 'is-active' : ''}`}
                              onMouseEnter={() => setActiveIdx(idx)}
                              onClick={() => activateItem({ kind: 'attachment', key: `a:${att.id}`, att })}
                            >
                              <div className="smart-search-item-icon">
                                <IconPaperclip size={14} />
                              </div>
                              <div className="smart-search-item-main">
                                <div className="smart-search-item-top">
                                  <span className="smart-search-item-sender">
                                    {renderHighlightedText(att.filename, highlightTerms)}
                                  </span>
                                  <span className="smart-search-item-date">
                                    {formatCompactSize(att.sizeBytes)}
                                  </span>
                                </div>
                                <div className="smart-search-item-snippet">
                                  Trong thư: {att.email.subject || '(Không có tiêu đề)'} ·{' '}
                                  {att.email.senderName || att.email.senderEmail}
                                </div>
                              </div>
                            </button>
                          )
                        })}
                      </div>
                    )}

                    {/* 3. CONTACTS */}
                    {visibleContacts.length > 0 && (
                      <div className="smart-search-section">
                        <div className="smart-search-section-head">
                          <span className="smart-search-sec-title">
                            <IconUsers size={12} /> Danh bạ ({results.contacts.length})
                          </span>
                        </div>
                        {visibleContacts.map((contact) => {
                          cursorIndex += 1
                          const idx = cursorIndex
                          return (
                            <div
                              key={contact.id}
                              className={`smart-search-item smart-search-item-row ${activeIdx === idx ? 'is-active' : ''}`}
                              onMouseEnter={() => setActiveIdx(idx)}
                              onClick={() =>
                                activateItem({ kind: 'contact', key: `c:${contact.id}`, contact })
                              }
                            >
                              <div className="smart-search-item-avatar">
                                {(contact.name || contact.email || '?').charAt(0).toUpperCase()}
                              </div>
                              <div className="smart-search-item-main">
                                <div className="smart-search-item-sender">
                                  {renderHighlightedText(contact.name || contact.email, highlightTerms)}
                                </div>
                                <div className="smart-search-item-snippet">
                                  {renderHighlightedText(
                                    [contact.email, contact.company, contact.phone]
                                      .filter(Boolean)
                                      .join(' · '),
                                    highlightTerms,
                                  )}
                                </div>
                              </div>
                              <div
                                className="smart-search-inline-actions"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <button
                                  type="button"
                                  className="smart-search-mini-btn"
                                  onClick={() => {
                                    onSearchChange(`from:${contact.email}`)
                                    setOpen(false)
                                  }}
                                >
                                  Lọc thư
                                </button>
                                <button
                                  type="button"
                                  className="smart-search-mini-btn primary"
                                  onClick={() => {
                                    setOpen(false)
                                    onSelectContact(contact, 'compose')
                                  }}
                                >
                                  Soạn thư
                                </button>
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    )}

                    {/* 4. CALENDAR EVENTS */}
                    {visibleEvents.length > 0 && (
                      <div className="smart-search-section">
                        <div className="smart-search-section-head">
                          <span className="smart-search-sec-title">
                            <IconCalendarPlus size={12} /> Lịch hẹn ({results.events.length})
                          </span>
                        </div>
                        {visibleEvents.map((ev) => {
                          cursorIndex += 1
                          const idx = cursorIndex
                          return (
                            <button
                              key={ev.id}
                              type="button"
                              className={`smart-search-item ${activeIdx === idx ? 'is-active' : ''}`}
                              onMouseEnter={() => setActiveIdx(idx)}
                              onClick={() => activateItem({ kind: 'event', key: `ev:${ev.id}`, event: ev })}
                            >
                              <div className="smart-search-item-icon">
                                <IconCalendarPlus size={14} />
                              </div>
                              <div className="smart-search-item-main">
                                <div className="smart-search-item-top">
                                  <span className="smart-search-item-sender">
                                    {renderHighlightedText(ev.title, highlightTerms)}
                                  </span>
                                  <span className="smart-search-item-date">
                                    {formatCompactDate(ev.startIso)}
                                  </span>
                                </div>
                                <div className="smart-search-item-snippet">
                                  {renderHighlightedText(
                                    ev.location || ev.description || 'Sự kiện lịch',
                                    highlightTerms,
                                  )}
                                </div>
                              </div>
                            </button>
                          )
                        })}
                      </div>
                    )}

                    {/* 5. TODOS */}
                    {visibleTodos.length > 0 && (
                      <div className="smart-search-section">
                        <div className="smart-search-section-head">
                          <span className="smart-search-sec-title">
                            <IconFlag size={12} /> Công việc ({results.todos.length})
                          </span>
                        </div>
                        {visibleTodos.map((todo) => {
                          cursorIndex += 1
                          const idx = cursorIndex
                          return (
                            <button
                              key={todo.id}
                              type="button"
                              className={`smart-search-item ${activeIdx === idx ? 'is-active' : ''}`}
                              onMouseEnter={() => setActiveIdx(idx)}
                              onClick={() => activateItem({ kind: 'todo', key: `t:${todo.id}`, todo })}
                            >
                              <div className="smart-search-item-icon">
                                <IconFlag size={14} />
                              </div>
                              <div className="smart-search-item-main">
                                <div className="smart-search-item-top">
                                  <span className="smart-search-item-sender">
                                    {renderHighlightedText(todo.title, highlightTerms)}
                                  </span>
                                  <span className="smart-search-match-pill">
                                    {todo.isCompleted ? 'Hoàn tất' : 'Đang mở'}
                                  </span>
                                </div>
                                {todo.notes && (
                                  <div className="smart-search-item-snippet">
                                    {renderHighlightedText(todo.notes, highlightTerms)}
                                  </div>
                                )}
                              </div>
                            </button>
                          )
                        })}
                      </div>
                    )}

                    {/* 6. NOTES */}
                    {visibleNotes.length > 0 && (
                      <div className="smart-search-section">
                        <div className="smart-search-section-head">
                          <span className="smart-search-sec-title">
                            Ghi chú ({results.notes.length})
                          </span>
                        </div>
                        {visibleNotes.map((note) => {
                          cursorIndex += 1
                          const idx = cursorIndex
                          return (
                            <button
                              key={note.id}
                              type="button"
                              className={`smart-search-item ${activeIdx === idx ? 'is-active' : ''}`}
                              onMouseEnter={() => setActiveIdx(idx)}
                              onClick={() => activateItem({ kind: 'note', key: `n:${note.id}`, note })}
                            >
                              <div className="smart-search-item-main">
                                <div className="smart-search-item-sender">
                                  {renderHighlightedText(note.title || 'Ghi chú', highlightTerms)}
                                </div>
                                <div className="smart-search-item-snippet">
                                  {renderHighlightedText(note.content || '', highlightTerms)}
                                </div>
                              </div>
                            </button>
                          )
                        })}
                      </div>
                    )}

                    {/* 7. QUICK ACTIONS */}
                    {visibleActions.length > 0 && (
                      <div className="smart-search-section">
                        <div className="smart-search-section-head">
                          <span className="smart-search-sec-title">
                            <IconLightning size={12} /> Lệnh nhanh ({results.actions.length})
                          </span>
                        </div>
                        {visibleActions.map((act) => {
                          cursorIndex += 1
                          const idx = cursorIndex
                          return (
                            <button
                              key={act.id}
                              type="button"
                              className={`smart-search-item ${activeIdx === idx ? 'is-active' : ''}`}
                              onMouseEnter={() => setActiveIdx(idx)}
                              onClick={() => activateItem({ kind: 'action', key: `act:${act.id}`, action: act })}
                            >
                              <div className="smart-search-item-icon is-accent">
                                <IconLightning size={14} />
                              </div>
                              <div className="smart-search-item-main">
                                <div className="smart-search-item-top">
                                  <span className="smart-search-item-sender">
                                    {renderHighlightedText(act.label, highlightTerms)}
                                  </span>
                                  {act.shortcut && (
                                    <span className="ribbon-search-kbd">{act.shortcut}</span>
                                  )}
                                </div>
                                <div className="smart-search-item-snippet">{act.description}</div>
                              </div>
                            </button>
                          )
                        })}
                      </div>
                    )}
                  </>
                )}
              </div>
            </>
          )}

          <div className="smart-search-footer">
            <span>↑↓ Di chuyển · Enter Mở · Esc Đóng</span>
            <span>Smart Search — Search Anything</span>
          </div>
        </div>
      )}
    </div>
  )
}
