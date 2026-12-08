import React, { useState, useEffect, useMemo } from 'react'
import {
  getMailColorCategory,
  MAIL_COLOR_CATEGORIES,
  type CustomMailCategory,
  type EmailFlagStatus,
  type EmailMessage,
  type MailSortDir,
  type MailSortField,
  type QuickStep,
} from '../../../../shared/types'
import { resolveAllMailCategories } from '../../../../shared/mail-batch24-utils'
import {
  decodeHtmlEntities,
  extractFreeSearchTerms,
  getEmailSearchMatchBadges,
  groupEmailsIntoConversations,
  groupItemsByDateBucket,
  sortEmailsByCriteria,
} from '../../utils/mail-search-thread'
import { renderHighlightedText, type SmartSearchScope } from '../ribbon/SmartSearchBar'
import {
  IconRefresh,
  IconStar,
  IconPaperclip,
  IconMail,
  IconMailUnread,
  IconTrash,
  IconArchive,
  IconJunk,
  IconFlag,
  IconReply,
  IconReplyAll,
  IconForward,
  IconExternalLink,
  IconPrinter,
  IconDownload,
  IconFilter,
  IconPanelLeft,
  IconX,
} from '../common/MailIcons'

interface MailListProps {
  emails: EmailMessage[]
  conversationPool?: EmailMessage[]
  folderKindById?: Record<string, string>
  selectedEmailId: string | null
  onSelectEmail: (emailId: string) => void
  categoryTab: string
  onCategoryChange: (cat: string) => void
  foldersCollapsed?: boolean
  onToggleFolders?: () => void
  folderName?: string
  activeAccountId?: string
  accounts?: Array<{ id: string; name: string; email: string }>
  quickSteps?: QuickStep[]
  onRunQuickStep?: (stepId: string, emailId: string) => void
  onSnoozeEmail?: (emailId: string, snoozeUntilIso: string | null) => void
  onBlockSender?: (senderEmail: string) => void
  onNewMail?: () => void
  onRefresh?: () => void
  onDeleteEmail?: (emailId: string, e?: React.MouseEvent) => void
  onArchiveEmail?: (emailId: string, e?: React.MouseEvent) => void
  onJunkEmail?: (emailId: string, e?: React.MouseEvent) => void
  onToggleReadEmail?: (emailId: string, e?: React.MouseEvent) => void
  onToggleFlagEmail?: (emailId: string, e?: React.MouseEvent) => void
  onSetFlagStatus?: (emailId: string, status: EmailFlagStatus) => void
  onTogglePinEmail?: (emailId: string, e?: React.MouseEvent) => void
  onToggleCategoryEmail?: (emailId: string, categoryId: string) => void
  onRetrySendEmail?: (emailId: string, e?: React.MouseEvent) => void
  onOpenInNewWindow?: (emailId: string) => void
  onReplyEmail?: (emailId: string) => void
  onReplyAllEmail?: (emailId: string) => void
  onForwardEmail?: (emailId: string) => void
  onPrintEmail?: (emailId: string) => void
  onSaveEml?: (emailId: string) => void
  onEditDraft?: (email: EmailMessage) => void
  onLoadOlder?: () => void
  isLoadingOlder?: boolean
  hasMoreOlder?: boolean
  /** D1: Thao tác hàng loạt với nhiều thư đã chọn */
  onBatchAction?: (
    action: 'markRead' | 'markUnread' | 'flag' | 'archive' | 'junk' | 'delete' | 'move',
    emailIds: string[],
  ) => Promise<void> | void
  batchProgress?: { label: string; done: number; total: number } | null
  /** Batch 2.4: D5 Mute/CleanUp/Sweep & D6 Custom Categories */
  customCategories?: CustomMailCategory[]
  onMuteThread?: (threadId: string, muted: boolean) => void
  onCleanUpThread?: (threadId: string) => void
  onSweepSender?: (senderEmail: string, mode: 'move_all' | 'keep_latest' | 'delete_older_10d') => void
  /** Smart Search active feedback, highlight & scope toggle */
  searchQuery?: string
  searchScope?: SmartSearchScope
  onSearchScopeChange?: (scope: SmartSearchScope) => void
  onClearSearch?: () => void
  ftsMatchedIds?: Set<string> | null
  folderNameById?: Record<string, string>
}

type FilterType = 'all' | 'unread' | 'flagged' | 'attachments' | 'pinned' | 'high'

const SORT_OPTIONS: Array<{ id: MailSortField; label: string }> = [
  { id: 'date', label: 'Ngày' },
  { id: 'sender', label: 'Người gửi' },
  { id: 'subject', label: 'Tiêu đề' },
  { id: 'size', label: 'Dung lượng' },
  { id: 'flag', label: 'Gắn cờ' },
  { id: 'category', label: 'Danh mục màu' },
  { id: 'attachments', label: 'Tệp đính kèm' },
]

const AVATAR_COLORS = ['#0077cd', '#107c41', '#8764b8', '#d13438', '#008272', '#b4009e', '#d83b01']

export const MailList: React.FC<MailListProps> = ({
  emails,
  conversationPool = [],
  folderKindById = {},
  selectedEmailId,
  onSelectEmail,
  categoryTab,
  onCategoryChange,
  foldersCollapsed = false,
  onToggleFolders,
  folderName,
  activeAccountId,
  accounts = [],
  quickSteps = [],
  onRunQuickStep,
  onSnoozeEmail,
  onBlockSender,
  onNewMail,
  onRefresh,
  onDeleteEmail,
  onArchiveEmail,
  onJunkEmail,
  onToggleReadEmail,
  onToggleFlagEmail,
  onSetFlagStatus,
  onTogglePinEmail,
  onToggleCategoryEmail,
  onRetrySendEmail,
  onOpenInNewWindow,
  onReplyEmail,
  onReplyAllEmail,
  onForwardEmail,
  onPrintEmail,
  onSaveEml,
  onEditDraft,
  onLoadOlder,
  isLoadingOlder = false,
  hasMoreOlder = true,
  onBatchAction,
  batchProgress = null,
  customCategories = [],
  onMuteThread,
  onCleanUpThread,
  onSweepSender,
  searchQuery = '',
  searchScope = 'all',
  onSearchScopeChange,
  onClearSearch,
  ftsMatchedIds,
  folderNameById = {},
}) => {
  const activeSearchTrimmed = searchQuery.trim()
  const searchHighlightTerms = useMemo(
    () => (activeSearchTrimmed ? extractFreeSearchTerms(activeSearchTrimmed) : []),
    [activeSearchTrimmed],
  )
  const allCategories = useMemo(
    () => resolveAllMailCategories(customCategories),
    [customCategories],
  )
  const [activeFilter, setActiveFilter] = useState<FilterType>('all')
  const [filterMenuOpen, setFilterMenuOpen] = useState(false)
  const [sortBy, setSortBy] = useState<MailSortField>('date')
  const [sortDir, setSortDir] = useState<MailSortDir>('desc')
  const [sortMenuOpen, setSortMenuOpen] = useState(false)
  const [conversationView, setConversationView] = useState(true)
  const [expandedThreads, setExpandedThreads] = useState<Record<string, boolean>>({})
  // D1: Trạng thái chọn nhiều email (Checkbox, Shift+Click, Cmd/Ctrl+Click, Cmd/Ctrl+A)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [anchorId, setAnchorId] = useState<string | null>(null)
  const [contextMenu, setContextMenu] = useState<{
    x: number
    y: number
    email: EmailMessage
  } | null>(null)

  // Close context menu and popovers on outside click or escape
  useEffect(() => {
    const handleOutside = () => {
      setContextMenu(null)
      setFilterMenuOpen(false)
      setSortMenuOpen(false)
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setContextMenu(null)
        setFilterMenuOpen(false)
        setSortMenuOpen(false)
        setSelectedIds(new Set())
      }
    }
    window.addEventListener('click', handleOutside)
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('click', handleOutside)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [])

  // Dọn các ID không còn nằm trong danh sách thư hiện hành
  useEffect(() => {
    const valid = new Set(emails.map((e) => e.id))
    setSelectedIds((prev) => {
      if (prev.size === 0) return prev
      let changed = false
      const next = new Set<string>()
      for (const id of prev) {
        if (valid.has(id)) next.add(id)
        else changed = true
      }
      return changed ? next : prev
    })
  }, [emails])

  const filtered = useMemo(() => {
    const matched = emails.filter((m) => {
      // Category tab filter (Focused / Other / All)
      if (categoryTab === 'primary' && m.category === 'other') return false
      if (categoryTab === 'other' && m.category !== 'other') return false

      // Quick filter type
      if (activeFilter === 'unread' && m.isRead) return false
      if (activeFilter === 'flagged' && m.flagStatus !== 'flagged' && !m.isStarred) return false
      if (activeFilter === 'attachments' && !m.hasAttachments) return false
      if (activeFilter === 'pinned' && !m.isPinned) return false
      if (activeFilter === 'high' && m.priority !== 'high' && !m.isImportant) return false

      return true
    })
    return sortEmailsByCriteria(matched, sortBy, sortDir)
  }, [emails, categoryTab, activeFilter, sortBy, sortDir])

  const conversationGroups = useMemo(() => {
    if (!conversationView) return []
    const groups = groupEmailsIntoConversations(filtered, conversationPool)
    if (sortBy === 'date' && sortDir === 'desc') return groups
    // Sắp xếp lại nhóm hội thoại theo chính tiêu chí Arrange By hiện hành dựa trên thư đại diện (latest)
    const orderedLatest = sortEmailsByCriteria(
      groups.map((g) => g.latest),
      sortBy,
      sortDir,
    )
    const byId = new Map(groups.map((g) => [g.latest.id, g]))
    return orderedLatest.map((e) => byId.get(e.id)!).filter(Boolean)
  }, [conversationView, filtered, conversationPool, sortBy, sortDir])

  // Danh sách ID hiển thị phẳng theo thứ tự trên màn hình để điều hướng bàn phím ↑/↓/J/K chuẩn Outlook
  const visibleOrderedIds = useMemo(() => {
    if (!conversationView) return filtered.map((m) => m.id)
    const ids: string[] = []
    for (const g of conversationGroups) {
      ids.push(g.latest.id)
      if (expandedThreads[g.key] && g.messages.length > 1) {
        for (const child of g.messages.slice(1)) {
          ids.push(child.id)
        }
      }
    }
    return ids
  }, [conversationView, filtered, conversationGroups, expandedThreads])

  // Keyboard shortcuts chuẩn Outlook khi người dùng không đang nhập liệu
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return
      }
      // D1: Cmd/Ctrl + A chọn toàn bộ danh sách thư hiện hành
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === 'a') {
        if (visibleOrderedIds.length > 0) {
          e.preventDefault()
          setSelectedIds(new Set(visibleOrderedIds))
        }
        return
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return

      const key = e.key
      const lower = key.toLowerCase()

      if (key === 'ArrowDown' || lower === 'j') {
        if (visibleOrderedIds.length === 0) return
        e.preventDefault()
        const idx = selectedEmailId ? visibleOrderedIds.indexOf(selectedEmailId) : -1
        const nextIdx = idx < 0 ? 0 : Math.min(idx + 1, visibleOrderedIds.length - 1)
        onSelectEmail(visibleOrderedIds[nextIdx])
        return
      }
      if (key === 'ArrowUp' || lower === 'k') {
        if (visibleOrderedIds.length === 0) return
        e.preventDefault()
        const idx = selectedEmailId ? visibleOrderedIds.indexOf(selectedEmailId) : 0
        const prevIdx = idx <= 0 ? 0 : idx - 1
        onSelectEmail(visibleOrderedIds[prevIdx])
        return
      }
      if (lower === 'c' && onNewMail) {
        e.preventDefault()
        onNewMail()
        return
      }
      if (!selectedEmailId) return
      if (key === 'Enter') {
        onOpenInNewWindow?.(selectedEmailId)
      } else if (lower === 'u') {
        e.preventDefault()
        onToggleReadEmail?.(selectedEmailId)
      } else if (lower === 'f') {
        e.preventDefault()
        onToggleFlagEmail?.(selectedEmailId)
      } else if (lower === 'e') {
        e.preventDefault()
        onArchiveEmail?.(selectedEmailId)
      } else if (key === 'Delete' || key === 'Backspace') {
        e.preventDefault()
        onDeleteEmail?.(selectedEmailId)
      } else if (lower === 'r') {
        e.preventDefault()
        onReplyEmail?.(selectedEmailId)
      } else if (lower === 'a') {
        e.preventDefault()
        onReplyAllEmail?.(selectedEmailId)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [
    visibleOrderedIds,
    selectedEmailId,
    onSelectEmail,
    onNewMail,
    onOpenInNewWindow,
    onToggleReadEmail,
    onToggleFlagEmail,
    onArchiveEmail,
    onDeleteEmail,
    onReplyEmail,
    onReplyAllEmail,
  ])

  // D2: Nhóm 6 bậc ngày (Hôm nay / Hôm qua / Tuần này / Tuần trước / Tháng này / Cũ hơn)
  const now = new Date()
  const isSameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()

  const pinnedEmails = sortBy === 'date' ? filtered.filter((m) => Boolean(m.isPinned)) : []
  const unpinnedEmails = sortBy === 'date' ? filtered.filter((m) => !m.isPinned) : filtered
  const flatDateBuckets = useMemo(
    () =>
      sortBy === 'date'
        ? groupItemsByDateBucket(unpinnedEmails, (m) => m.dateIso, now.getTime())
        : [],
    [sortBy, unpinnedEmails],
  )
  const pinnedConversations =
    sortBy === 'date' ? conversationGroups.filter((g) => Boolean(g.isPinned)) : []
  const unpinnedConversations =
    sortBy === 'date' ? conversationGroups.filter((g) => !g.isPinned) : conversationGroups
  const conversationDateBuckets = useMemo(
    () =>
      sortBy === 'date'
        ? groupItemsByDateBucket(unpinnedConversations, (g) => g.latest.dateIso, now.getTime())
        : [],
    [sortBy, unpinnedConversations],
  )

  const toggleItemSelection = (emailId: string, shiftKey: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (shiftKey && anchorId && visibleOrderedIds.length > 0) {
        const aIdx = visibleOrderedIds.indexOf(anchorId)
        const bIdx = visibleOrderedIds.indexOf(emailId)
        if (aIdx >= 0 && bIdx >= 0) {
          const [start, end] = aIdx <= bIdx ? [aIdx, bIdx] : [bIdx, aIdx]
          for (let i = start; i <= end; i++) next.add(visibleOrderedIds[i])
          return next
        }
      }
      if (next.has(emailId)) next.delete(emailId)
      else next.add(emailId)
      return next
    })
    setAnchorId(emailId)
  }

  const runBatch = async (
    action: 'markRead' | 'markUnread' | 'flag' | 'archive' | 'junk' | 'delete' | 'move',
  ) => {
    const ids = Array.from(selectedIds)
    if (ids.length === 0 || !onBatchAction) return
    await onBatchAction(action, ids)
    if (action === 'delete' || action === 'archive' || action === 'junk' || action === 'move') {
      setSelectedIds(new Set())
    }
  }

  const renderEmailCard = (
    msg: EmailMessage,
    index: number,
    threadMeta?: { count: number; key: string; expanded: boolean },
  ) => {
    const date = new Date(msg.dateIso)
    const isToday = isSameDay(date, now)
    const dateStr = isToday
      ? date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      : `${(date.getMonth() + 1).toString().padStart(2, '0')}/${date.getDate().toString().padStart(2, '0')}`

    const isSelected = msg.id === selectedEmailId
    const isChecked = selectedIds.has(msg.id)
    const hasAnyChecked = selectedIds.size > 0
    const avatarColor = AVATAR_COLORS[index % AVATAR_COLORS.length]
    const initial = (msg.senderName || msg.senderEmail || 'U').charAt(0).toUpperCase()
    const targetAccount = accounts.find((a) => a.id === msg.accountId)
    const flagState: EmailFlagStatus =
      msg.flagStatus || (msg.isStarred ? 'flagged' : 'none')
    const isHighPriority = msg.priority === 'high' || Boolean(msg.isImportant)
    const isDraftMsg = folderKindById[msg.folderId] === 'drafts'
    const isSentMsg =
      !isDraftMsg &&
      (folderKindById[msg.folderId] === 'sent' ||
        (Boolean(targetAccount?.email) &&
          msg.senderEmail.toLowerCase() === targetAccount!.email.toLowerCase()))

    return (
      <div
        key={msg.id}
        draggable
        onDragStart={(e) => {
          const dragIds = isChecked && selectedIds.size > 1 ? Array.from(selectedIds) : [msg.id]
          e.dataTransfer.setData('application/x-vua-email-ids', JSON.stringify(dragIds))
          e.dataTransfer.setData('text/email-id', msg.id)
          e.dataTransfer.setData('text/plain', dragIds.join(','))
          e.dataTransfer.effectAllowed = 'move'
        }}
        className={`msg-card ${isSelected ? 'active' : ''} ${isChecked ? 'multi-selected' : ''} ${hasAnyChecked ? 'has-multi-mode' : ''} ${!msg.isRead ? 'unread' : ''}`}
        onClick={(e) => {
          if (e.shiftKey || e.metaKey || e.ctrlKey) {
            e.preventDefault()
            toggleItemSelection(msg.id, e.shiftKey)
            return
          }
          setAnchorId(msg.id)
          onSelectEmail(msg.id)
        }}
        onDoubleClick={() => {
          if (isDraftMsg && onEditDraft) {
            onEditDraft(msg)
          } else {
            onOpenInNewWindow?.(msg.id)
          }
        }}
        onContextMenu={(e) => {
          e.preventDefault()
          onSelectEmail(msg.id)
          setContextMenu({
            x: e.clientX,
            y: e.clientY,
            email: msg,
          })
        }}
      >
        {/* Unread indicator dot */}
        {!msg.isRead && <span className="msg-card-unread-dot" />}

        {/* D1: Multi-select checkbox overlay + Sender Avatar */}
        <div
          className="msg-card-avatar-slot"
          onClick={(e) => {
            e.stopPropagation()
            toggleItemSelection(msg.id, e.shiftKey)
          }}
        >
          <input
            type="checkbox"
            className="msg-card-checkbox"
            checked={isChecked}
            onChange={() => {}}
            aria-label={`Chọn thư ${msg.subject || msg.senderName}`}
            title="Chọn thư (Shift+Click chọn dải, Cmd/Ctrl+Click chọn nhiều)"
          />
          <div className="msg-card-avatar" style={{ backgroundColor: avatarColor }}>
            {initial}
          </div>
        </div>

        <div className="msg-card-body">
          <div className="msg-card-top">
            <div className="msg-card-sender-row">
              {msg.isPinned && (
                <span title="Thư đã ghim lên đầu" style={{ color: 'var(--accent)', fontSize: '11px' }}>
                  📌
                </span>
              )}
              {isHighPriority && (
                <span className="mail-priority-badge" title="Mức độ ưu tiên cao">
                  !
                </span>
              )}
              {isDraftMsg && (
                <span className="msg-card-draft-pill" title="Thư nháp — nhấp đúp để soạn tiếp">
                  [Nháp]
                </span>
              )}
              <span className="msg-card-sender">
                {(() => {
                  const senderLabel = isDraftMsg
                    ? msg.recipientEmails?.length
                      ? msg.recipientEmails.join(', ')
                      : '(Chưa có người nhận)'
                    : (msg.senderName || msg.senderEmail).replace(/\\([()\\"])/g, '$1')
                  return searchHighlightTerms.length > 0
                    ? renderHighlightedText(senderLabel, searchHighlightTerms)
                    : decodeHtmlEntities(senderLabel)
                })()}
              </span>
              {isSentMsg && (
                <span className="msg-card-sent-pill" title="Thư bạn đã gửi trong luồng hội thoại">
                  ↩ Đã gửi
                </span>
              )}
              {threadMeta && threadMeta.count > 1 && (
                <button
                  type="button"
                  className="mail-thread-badge"
                  title="Mở rộng / thu gọn chuỗi hội thoại"
                  onClick={(e) => {
                    e.stopPropagation()
                    setExpandedThreads((prev) => ({
                      ...prev,
                      [threadMeta.key]: !prev[threadMeta.key],
                    }))
                  }}
                >
                  {threadMeta.expanded ? '▾' : '▸'} {threadMeta.count}
                </button>
              )}
              {activeAccountId === 'all_accounts' && targetAccount && (
                <span className="msg-card-account-pill" title={targetAccount.email}>
                  {targetAccount.email.split('@')[0]}
                </span>
              )}
            </div>

            {/* Date & Icons (Always present, zero layout shift) */}
            <div className="mail-card-date">
              {msg.hasAttachments && (
                <IconPaperclip size={12} color="var(--text-muted)" />
              )}
              {flagState === 'flagged' && <IconFlag size={12} active />}
              {flagState === 'completed' && (
                <span
                  title="Đã hoàn tất theo dõi"
                  style={{ color: 'var(--mail-flag-completed)', fontSize: '12px', fontWeight: 700 }}
                >
                  ✓
                </span>
              )}
              <span className="mail-card-date-text">{dateStr}</span>
            </div>
          </div>

          <div className="msg-card-subject">
            {searchHighlightTerms.length > 0
              ? renderHighlightedText(msg.subject || '(Không có tiêu đề)', searchHighlightTerms)
              : decodeHtmlEntities(msg.subject || '(Không có tiêu đề)')}
          </div>

          <div className="msg-card-snippet">
            {searchHighlightTerms.length > 0
              ? renderHighlightedText(msg.snippet || '', searchHighlightTerms)
              : decodeHtmlEntities(msg.snippet || '')}
          </div>

          {activeSearchTrimmed && (() => {
            const matchBadges = getEmailSearchMatchBadges(
              msg,
              activeSearchTrimmed,
              Boolean(ftsMatchedIds?.has(msg.id)),
            )
            const msgFolderName = searchScope === 'all' ? folderNameById[msg.folderId] : ''
            if (matchBadges.length === 0 && !msgFolderName) return null
            return (
              <div className="msg-card-search-meta">
                {msgFolderName && (
                  <span className="smart-search-folder-pill">{msgFolderName}</span>
                )}
                {matchBadges.map((b) => (
                  <span key={b} className="smart-search-match-pill">
                    Khớp: {b}
                  </span>
                ))}
              </div>
            )
          })()}

          {/* Outbox / Scheduled / Snoozed status / Color Category pills */}
          {((msg.sendStatus && msg.sendStatus !== 'sent') ||
            Boolean(msg.snoozedUntilIso) ||
            (msg.categories && msg.categories.length > 0)) && (
            <div
              className="mail-cat-pills"
              style={{ marginTop: '4px', alignItems: 'center' }}
              onClick={(e) => e.stopPropagation()}
            >
              {msg.sendStatus === 'sending' && (
                <span className="mail-status-pill is-sending">Đang gửi...</span>
              )}
              {msg.sendStatus === 'queued' && (
                <span className="mail-status-pill is-queued">Chờ gửi</span>
              )}
              {msg.sendStatus === 'scheduled' && (
                <span className="mail-status-pill is-queued">
                  ⏰ Hẹn gửi{' '}
                  {msg.scheduledAtIso
                    ? new Date(msg.scheduledAtIso).toLocaleTimeString('vi-VN', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })
                    : ''}
                </span>
              )}
              {msg.snoozedUntilIso && (
                <span className="mail-status-pill is-queued">
                  💤 Tạm ẩn tới{' '}
                  {new Date(msg.snoozedUntilIso).toLocaleDateString('vi-VN', {
                    day: '2-digit',
                    month: '2-digit',
                  })}
                </span>
              )}
              {msg.sendStatus === 'failed' && (
                <>
                  <span
                    className="mail-status-pill is-failed"
                    title={msg.sendError || 'Gửi thư thất bại'}
                  >
                    Gửi lỗi
                  </span>
                  {onRetrySendEmail && (
                    <button
                      type="button"
                      className="mail-retry-btn"
                      onClick={(e) => onRetrySendEmail(msg.id, e)}
                    >
                      Gửi lại
                    </button>
                  )}
                </>
              )}
              {(msg.categories || []).map((cid) => {
                const def = getMailColorCategory(cid)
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
        </div>
      </div>
    )
  }

  const focusedCount = emails.filter((m) => m.category !== 'other').length
  const otherCount = emails.filter((m) => m.category === 'other').length

  const FILTER_OPTIONS: Array<{ id: FilterType; label: string }> = [
    { id: 'all', label: 'Tất cả thư' },
    { id: 'unread', label: 'Chưa đọc' },
    { id: 'flagged', label: 'Đã gắn cờ' },
    { id: 'attachments', label: 'Có tệp đính kèm' },
    { id: 'pinned', label: 'Đã ghim' },
    { id: 'high', label: 'Ưu tiên cao' },
  ]
  const activeFilterLabel = FILTER_OPTIONS.find((f) => f.id === activeFilter)?.label || 'Tất cả thư'

  return (
    <div className="mail-list-pane">
      {/* Mail List Header: Sidebar Toggle + Folder Title + Filter / Thread / Refresh */}
      <div className="mail-list-header">
        <div className="mail-list-title-group">
          {onToggleFolders && (
            <button
              type="button"
              className={`mail-list-icon-btn ${foldersCollapsed ? 'active' : ''}`}
              onClick={onToggleFolders}
              title={foldersCollapsed ? 'Mở cột thư mục bên trái' : 'Thu gọn cột thư mục bên trái'}
              aria-label={foldersCollapsed ? 'Mở cột thư mục' : 'Thu gọn cột thư mục'}
            >
              <IconPanelLeft size={15} />
            </button>
          )}
          <span className="mail-list-title">{folderName || 'Hộp thư đến'}</span>
        </div>
        <div className="mail-list-header-actions">
          <button
            type="button"
            className={`mail-search-chip ${conversationView ? 'active' : ''}`}
            onClick={() => setConversationView((v) => !v)}
            title="Nhóm các thư cùng chủ đề thành chuỗi hội thoại (Conversation View)"
          >
            Hội thoại
          </button>

          <div className="mail-filter-anchor" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className={`mail-sort-pill-btn ${sortBy !== 'date' || sortDir !== 'desc' ? 'active' : ''}`}
              onClick={() => {
                setSortMenuOpen((v) => !v)
                setFilterMenuOpen(false)
              }}
              title="Sắp xếp danh sách thư (Arrange By)"
            >
              <span>{SORT_OPTIONS.find((s) => s.id === sortBy)?.label || 'Ngày'}</span>
              <span>{sortDir === 'desc' ? '↓' : '↑'}</span>
            </button>
            {sortMenuOpen && (
              <div className="mail-filter-popover" role="menu">
                <div className="mail-filter-popover-heading">Sắp xếp theo (Arrange By)</div>
                {SORT_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={sortBy === opt.id}
                    className={`mail-filter-popover-item ${sortBy === opt.id ? 'active' : ''}`}
                    onClick={() => {
                      if (sortBy === opt.id) {
                        setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'))
                      } else {
                        setSortBy(opt.id)
                        setSortDir(opt.id === 'sender' || opt.id === 'subject' ? 'asc' : 'desc')
                      }
                      setSortMenuOpen(false)
                    }}
                  >
                    <span>{opt.label}</span>
                    {sortBy === opt.id && (
                      <span className="mail-filter-check">{sortDir === 'desc' ? '↓' : '↑'}</span>
                    )}
                  </button>
                ))}
                <div className="mail-ctx-sep" />
                <button
                  type="button"
                  className="mail-filter-popover-item"
                  onClick={() => {
                    setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'))
                    setSortMenuOpen(false)
                  }}
                >
                  <span>Chiều: {sortDir === 'desc' ? 'Mới nhất / Lớn → Nhỏ' : 'Cũ nhất / A → Z'}</span>
                  <span className="mail-filter-check">⇅</span>
                </button>
              </div>
            )}
          </div>

          <div className="mail-filter-anchor" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className={`mail-list-icon-btn ${activeFilter !== 'all' ? 'active' : ''}`}
              onClick={() => {
                setFilterMenuOpen((v) => !v)
                setSortMenuOpen(false)
              }}
              title={`Lọc danh sách thư (${activeFilterLabel})`}
              aria-label="Lọc danh sách thư"
            >
              <IconFilter size={14} />
            </button>
            {filterMenuOpen && (
              <div className="mail-filter-popover" role="menu">
                {FILTER_OPTIONS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={activeFilter === f.id}
                    className={`mail-filter-popover-item ${activeFilter === f.id ? 'active' : ''}`}
                    onClick={() => {
                      setActiveFilter(f.id)
                      setFilterMenuOpen(false)
                    }}
                  >
                    <span>{f.label}</span>
                    {activeFilter === f.id && <span className="mail-filter-check">✓</span>}
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            className="mail-list-refresh-btn"
            onClick={onRefresh}
            title="Đồng bộ / Làm mới danh sách"
          >
            <IconRefresh size={14} />
          </button>
        </div>
      </div>

      {/* Smart Search Active Feedback Banner */}
      {activeSearchTrimmed && (
        <div className="mail-search-active-banner" role="status">
          <div className="mail-search-active-summary">
            <span>
              Tìm thấy <strong>{filtered.length}</strong> thư cho{' '}
              <span className="mail-search-active-query">&ldquo;{activeSearchTrimmed}&rdquo;</span>
            </span>
          </div>
          <div className="mail-search-active-controls">
            {onSearchScopeChange && (
              <button
                type="button"
                className="mail-search-scope-btn"
                onClick={() => onSearchScopeChange(searchScope === 'all' ? 'folder' : 'all')}
                title="Đổi phạm vi tìm kiếm giữa Tất cả thư mục và Thư mục hiện tại"
              >
                {searchScope === 'all' ? 'Phạm vi: Tất cả' : 'Phạm vi: Thư mục này'}
              </button>
            )}
            {onClearSearch && (
              <button
                type="button"
                className="mail-search-clear-btn"
                onClick={onClearSearch}
              >
                Xoá lọc
              </button>
            )}
          </div>
        </div>
      )}

      {/* Outlook Parity: Focused (Ưu tiên) / Other (Khác) Tab Switcher */}
      <div className="mail-category-tabs">
        <button
          type="button"
          className={`mail-category-tab ${categoryTab === 'primary' ? 'active' : ''}`}
          onClick={() => onCategoryChange('primary')}
        >
          <span>Ưu tiên</span>
          <span className="mail-category-count">{focusedCount}</span>
        </button>

        <button
          type="button"
          className={`mail-category-tab ${categoryTab === 'other' ? 'active' : ''}`}
          onClick={() => onCategoryChange('other')}
        >
          <span>Khác</span>
          <span className="mail-category-count">{otherCount}</span>
        </button>

        <button
          type="button"
          className={`mail-category-tab ${categoryTab === 'all' ? 'active' : ''}`}
          onClick={() => onCategoryChange('all')}
        >
          <span>Tất cả</span>
        </button>
      </div>

      {activeFilter !== 'all' && (
        <div className="mail-active-filter-bar">
          <span>Bộ lọc: <strong>{activeFilterLabel}</strong></span>
          <button
            type="button"
            className="mail-active-filter-clear"
            onClick={() => setActiveFilter('all')}
            title="Xoá bộ lọc"
          >
            <IconX size={12} />
            <span>Xoá</span>
          </button>
        </div>
      )}

      {/* D1: Sticky Batch Action Bar + Live Progress */}
      {(selectedIds.size > 0 || batchProgress) && (
        <div className="mail-batch-bar">
          <div className="mail-batch-bar-top">
            <label className="mail-batch-select-all">
              <input
                type="checkbox"
                checked={
                  visibleOrderedIds.length > 0 && selectedIds.size >= visibleOrderedIds.length
                }
                onChange={(e) => {
                  if (e.target.checked) setSelectedIds(new Set(visibleOrderedIds))
                  else setSelectedIds(new Set())
                }}
              />
              <span>
                Đã chọn <strong>{selectedIds.size}</strong> thư
              </span>
            </label>
            <button
              type="button"
              className="mail-batch-clear-btn"
              onClick={() => setSelectedIds(new Set())}
              title="Bỏ chọn tất cả (Esc)"
            >
              Bỏ chọn
            </button>
          </div>
          {onBatchAction && selectedIds.size > 0 && (
            <div className="mail-batch-actions">
              <button
                type="button"
                className="mail-batch-btn"
                disabled={Boolean(batchProgress)}
                onClick={() => void runBatch('markRead')}
                title="Đánh dấu đã đọc hàng loạt"
              >
                Đã đọc
              </button>
              <button
                type="button"
                className="mail-batch-btn"
                disabled={Boolean(batchProgress)}
                onClick={() => void runBatch('markUnread')}
                title="Đánh dấu chưa đọc hàng loạt"
              >
                Chưa đọc
              </button>
              <button
                type="button"
                className="mail-batch-btn"
                disabled={Boolean(batchProgress)}
                onClick={() => void runBatch('flag')}
                title="Gắn cờ hàng loạt"
              >
                Cờ
              </button>
              <button
                type="button"
                className="mail-batch-btn"
                disabled={Boolean(batchProgress)}
                onClick={() => void runBatch('archive')}
                title="Lưu trữ hàng loạt"
              >
                Lưu trữ
              </button>
              <button
                type="button"
                className="mail-batch-btn"
                disabled={Boolean(batchProgress)}
                onClick={() => void runBatch('move')}
                title="Di chuyển tất cả thư đã chọn vào thư mục..."
              >
                Di chuyển
              </button>
              <button
                type="button"
                className="mail-batch-btn"
                disabled={Boolean(batchProgress)}
                onClick={() => void runBatch('junk')}
                title="Chuyển vào Thư rác"
              >
                Rác
              </button>
              <button
                type="button"
                className="mail-batch-btn is-danger"
                disabled={Boolean(batchProgress)}
                onClick={() => void runBatch('delete')}
                title="Xoá hàng loạt"
              >
                Xoá
              </button>
            </div>
          )}
          {batchProgress && (
            <div className="mail-batch-progress">
              <div className="mail-batch-progress-label">
                <span>{batchProgress.label}</span>
                <span>
                  {batchProgress.done}/{batchProgress.total}
                </span>
              </div>
              <div className="mail-batch-progress-track">
                <div
                  className="mail-batch-progress-fill"
                  style={{
                    width: `${Math.min(
                      100,
                      Math.round(
                        (batchProgress.done / Math.max(1, batchProgress.total)) * 100,
                      ),
                    )}%`,
                  }}
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* Email Items Grouped by 6-Tier Date Buckets or Conversation Threads */}
      <div className="mail-list-scroll">
        {filtered.length === 0 ? (
          <div className="mail-list-empty">Không tìm thấy email nào</div>
        ) : conversationView ? (
          sortBy === 'date' ? (
            <>
              {pinnedConversations.length > 0 && (
                <>
                  <div className="mail-date-group-header">
                    Đã ghim ({pinnedConversations.length})
                  </div>
                  {pinnedConversations.map((group, idx) => {
                    const isExpanded = Boolean(expandedThreads[group.key])
                    return (
                      <div key={group.key}>
                        {renderEmailCard(group.latest, idx, {
                          count: group.messages.length,
                          key: group.key,
                          expanded: isExpanded,
                        })}
                        {isExpanded && group.messages.length > 1 && (
                          <div className="mail-thread-children">
                            {group.messages.slice(1).map((child, childIdx) =>
                              renderEmailCard(child, idx + childIdx + 1),
                            )}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </>
              )}
              {conversationDateBuckets.map((bucket) => (
                <React.Fragment key={bucket.key}>
                  <div className="mail-date-group-header">
                    {bucket.label} ({bucket.items.length})
                  </div>
                  {bucket.items.map((group, idx) => {
                    const isExpanded = Boolean(expandedThreads[group.key])
                    return (
                      <div key={group.key}>
                        {renderEmailCard(group.latest, idx, {
                          count: group.messages.length,
                          key: group.key,
                          expanded: isExpanded,
                        })}
                        {isExpanded && group.messages.length > 1 && (
                          <div className="mail-thread-children">
                            {group.messages.slice(1).map((child, childIdx) =>
                              renderEmailCard(child, idx + childIdx + 1),
                            )}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </React.Fragment>
              ))}
            </>
          ) : (
            conversationGroups.map((group, idx) => {
              const isExpanded = Boolean(expandedThreads[group.key])
              return (
                <div key={group.key}>
                  {renderEmailCard(group.latest, idx, {
                    count: group.messages.length,
                    key: group.key,
                    expanded: isExpanded,
                  })}
                  {isExpanded && group.messages.length > 1 && (
                    <div className="mail-thread-children">
                      {group.messages.slice(1).map((child, childIdx) =>
                        renderEmailCard(child, idx + childIdx + 1),
                      )}
                    </div>
                  )}
                </div>
              )
            })
          )
        ) : sortBy === 'date' ? (
          <>
            {pinnedEmails.length > 0 && (
              <>
                <div className="mail-date-group-header">Đã ghim ({pinnedEmails.length})</div>
                {pinnedEmails.map((msg, idx) => renderEmailCard(msg, idx))}
              </>
            )}
            {flatDateBuckets.map((bucket) => (
              <React.Fragment key={bucket.key}>
                <div className="mail-date-group-header">
                  {bucket.label} ({bucket.items.length})
                </div>
                {bucket.items.map((msg, idx) => renderEmailCard(msg, idx))}
              </React.Fragment>
            ))}
          </>
        ) : (
          filtered.map((msg, idx) => renderEmailCard(msg, idx))
        )}

        {onLoadOlder && hasMoreOlder && filtered.length > 0 && (
          <div className="mail-list-load-more">
            <button
              type="button"
              className="mail-list-load-more-btn"
              disabled={isLoadingOlder}
              onClick={onLoadOlder}
            >
              {isLoadingOlder ? 'Đang tải thêm thư cũ từ máy chủ...' : 'Tải thêm thư cũ hơn từ máy chủ'}
            </button>
          </div>
        )}
      </div>

      {/* Outlook Standard Context Menu (Right Click on Email) */}
      {contextMenu && (
        <div
          className="mail-ctx-menu"
          style={{
            top: Math.min(contextMenu.y, window.innerHeight - 440),
            left: Math.min(contextMenu.x, window.innerWidth - 240),
          }}
          onClick={(e) => e.stopPropagation()}
        >
          {contextMenu.email.sendStatus === 'failed' && onRetrySendEmail && (
            <>
              <button
                type="button"
                className="ctx-menu-item"
                onClick={(e) => {
                  onRetrySendEmail(contextMenu.email.id, e)
                  setContextMenu(null)
                }}
              >
                <IconRefresh size={14} color="var(--accent)" />
                <span>Gửi lại ngay</span>
              </button>
              <div className="mail-ctx-sep" />
            </>
          )}

          <button
            type="button"
            className="ctx-menu-item"
            onClick={() => {
              onOpenInNewWindow?.(contextMenu.email.id)
              setContextMenu(null)
            }}
          >
            <IconExternalLink size={14} color="var(--accent)" />
            <span>Mở trong cửa sổ mới</span>
          </button>

          <div className="mail-ctx-sep" />

          <button
            type="button"
            className="ctx-menu-item"
            onClick={() => {
              onReplyEmail?.(contextMenu.email.id)
              setContextMenu(null)
            }}
          >
            <IconReply size={14} color="var(--accent)" />
            <span>Trả lời (Ctrl+R)</span>
          </button>

          <button
            type="button"
            className="ctx-menu-item"
            onClick={() => {
              onReplyAllEmail?.(contextMenu.email.id)
              setContextMenu(null)
            }}
          >
            <IconReplyAll size={14} color="var(--accent)" />
            <span>Trả lời tất cả</span>
          </button>

          <button
            type="button"
            className="ctx-menu-item"
            onClick={() => {
              onForwardEmail?.(contextMenu.email.id)
              setContextMenu(null)
            }}
          >
            <IconForward size={14} color="var(--accent)" />
            <span>Chuyển tiếp (Ctrl+F)</span>
          </button>

          <div className="mail-ctx-sep" />

          {onTogglePinEmail && (
            <button
              type="button"
              className="ctx-menu-item"
              onClick={(e) => {
                onTogglePinEmail(contextMenu.email.id, e)
                setContextMenu(null)
              }}
            >
              <span style={{ fontSize: '13px', width: '14px', textAlign: 'center' }}>📌</span>
              <span>{contextMenu.email.isPinned ? 'Bỏ ghim thư' : 'Ghim lên đầu danh sách'}</span>
            </button>
          )}

          <button
            type="button"
            className="ctx-menu-item"
            onClick={(e) => {
              onToggleReadEmail?.(contextMenu.email.id, e)
              setContextMenu(null)
            }}
          >
            {contextMenu.email.isRead ? <IconMailUnread size={14} /> : <IconMail size={14} />}
            <span>{contextMenu.email.isRead ? 'Đánh dấu Chưa đọc' : 'Đánh dấu Đã đọc'}</span>
          </button>

          <button
            type="button"
            className="ctx-menu-item"
            onClick={(e) => {
              if (onSetFlagStatus) {
                const cur =
                  contextMenu.email.flagStatus ||
                  (contextMenu.email.isStarred ? 'flagged' : 'none')
                const next: EmailFlagStatus =
                  cur === 'none' ? 'flagged' : cur === 'flagged' ? 'completed' : 'none'
                onSetFlagStatus(contextMenu.email.id, next)
              } else {
                onToggleFlagEmail?.(contextMenu.email.id, e)
              }
              setContextMenu(null)
            }}
          >
            <IconFlag
              size={14}
              active={
                contextMenu.email.flagStatus === 'flagged' || Boolean(contextMenu.email.isStarred)
              }
            />
            <span>
              {contextMenu.email.flagStatus === 'flagged' || contextMenu.email.isStarred
                ? 'Đánh dấu Hoàn tất (✓)'
                : contextMenu.email.flagStatus === 'completed'
                  ? 'Bỏ cờ theo dõi'
                  : 'Gắn cờ theo dõi'}
            </span>
          </button>

          {onToggleCategoryEmail && (
            <div style={{ padding: '4px 10px' }}>
              <div style={{ fontSize: '10.5px', color: 'var(--text-muted)', marginBottom: '4px' }}>
                Nhãn màu sắc:
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                {allCategories.map((cat) => {
                  const active = (contextMenu.email.categories || []).includes(cat.id)
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      className="mail-cat-pill"
                      style={{
                        cursor: 'pointer',
                        backgroundColor: active ? cat.softBgVar : 'var(--surface)',
                        color: cat.colorVar,
                        borderColor: active ? cat.colorVar : 'var(--border)',
                      }}
                      onClick={() => {
                        onToggleCategoryEmail(contextMenu.email.id, cat.id)
                        setContextMenu(null)
                      }}
                    >
                      <span className="mail-cat-dot" style={{ backgroundColor: cat.colorVar }} />
                      <span>{cat.label}</span>
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          <button
            type="button"
            className="ctx-menu-item"
            onClick={(e) => {
              onArchiveEmail?.(contextMenu.email.id, e)
              setContextMenu(null)
            }}
          >
            <IconArchive size={14} />
            <span>Lưu trữ (Archive)</span>
          </button>

          {onJunkEmail && (
            <button
              type="button"
              className="ctx-menu-item"
              onClick={(e) => {
                onJunkEmail(contextMenu.email.id, e)
                setContextMenu(null)
              }}
            >
              <IconJunk size={14} color="var(--mail-junk-color)" />
              <span>Chuyển vào Thư rác (Junk)</span>
            </button>
          )}

          {onSnoozeEmail && (
            <button
              type="button"
              className="ctx-menu-item"
              onClick={() => {
                const tomorrow8 = new Date()
                tomorrow8.setDate(tomorrow8.getDate() + 1)
                tomorrow8.setHours(8, 0, 0, 0)
                onSnoozeEmail(
                  contextMenu.email.id,
                  contextMenu.email.snoozedUntilIso ? null : tomorrow8.toISOString(),
                )
                setContextMenu(null)
              }}
            >
              <span style={{ fontSize: '13px', width: '14px', textAlign: 'center' }}>⏰</span>
              <span>
                {contextMenu.email.snoozedUntilIso ? 'Bỏ tạm ẩn (Unsnooze)' : 'Tạm ẩn đến 8h sáng mai'}
              </span>
            </button>
          )}

          {onMuteThread && (
            <button
              type="button"
              className="ctx-menu-item"
              onClick={() => {
                const tid = contextMenu.email.threadId || contextMenu.email.id
                onMuteThread(tid, !contextMenu.email.isMuted)
                setContextMenu(null)
              }}
            >
              <span style={{ fontSize: '13px', width: '14px', textAlign: 'center' }}>🔇</span>
              <span>{contextMenu.email.isMuted ? 'Bỏ ẩn chuỗi hội thoại' : 'Bỏ qua chuỗi hội thoại (Ignore)'}</span>
            </button>
          )}

          {onCleanUpThread && (
            <button
              type="button"
              className="ctx-menu-item"
              onClick={() => {
                onCleanUpThread(contextMenu.email.threadId || contextMenu.email.id)
                setContextMenu(null)
              }}
            >
              <span style={{ fontSize: '13px', width: '14px', textAlign: 'center' }}>🧹</span>
              <span>Dọn thư trích dẫn thừa trong chuỗi</span>
            </button>
          )}

          {onSweepSender && contextMenu.email.senderEmail && (
            <button
              type="button"
              className="ctx-menu-item"
              onClick={() => {
                onSweepSender(contextMenu.email.senderEmail, 'keep_latest')
                setContextMenu(null)
              }}
            >
              <span style={{ fontSize: '13px', width: '14px', textAlign: 'center' }}>⚡</span>
              <span>Quét Sweep: Chỉ giữ thư mới nhất của người này</span>
            </button>
          )}

          {onBlockSender && contextMenu.email.senderEmail && (
            <button
              type="button"
              className="ctx-menu-item"
              onClick={() => {
                onBlockSender(contextMenu.email.senderEmail)
                setContextMenu(null)
              }}
            >
              <span style={{ fontSize: '13px', width: '14px', textAlign: 'center' }}>🚫</span>
              <span>Chặn người gửi này</span>
            </button>
          )}

          {quickSteps.length > 0 && onRunQuickStep && (
            <>
              <div className="mail-ctx-sep" />
              <div style={{ padding: '3px 10px', fontSize: '10.5px', color: 'var(--text-muted)' }}>
                Thao tác nhanh (Quick Steps):
              </div>
              {quickSteps.slice(0, 5).map((step) => (
                <button
                  key={step.id}
                  type="button"
                  className="ctx-menu-item"
                  onClick={() => {
                    onRunQuickStep(step.id, contextMenu.email.id)
                    setContextMenu(null)
                  }}
                >
                  <span style={{ fontSize: '12px', width: '14px', textAlign: 'center' }}>⚡</span>
                  <span>{step.name}</span>
                </button>
              ))}
            </>
          )}

          <div className="mail-ctx-sep" />

          <button
            type="button"
            className="ctx-menu-item"
            onClick={() => {
              onPrintEmail?.(contextMenu.email.id)
              setContextMenu(null)
            }}
          >
            <IconPrinter size={14} />
            <span>In email (Ctrl+P)</span>
          </button>

          <button
            type="button"
            className="ctx-menu-item"
            onClick={() => {
              onSaveEml?.(contextMenu.email.id)
              setContextMenu(null)
            }}
          >
            <IconDownload size={14} />
            <span>Lưu tệp thư (.eml)...</span>
          </button>

          <div className="mail-ctx-sep" />

          <button
            type="button"
            className="ctx-menu-item delete-item"
            onClick={(e) => {
              onDeleteEmail?.(contextMenu.email.id, e)
              setContextMenu(null)
            }}
          >
            <IconTrash size={14} color="var(--danger)" />
            <span>Xoá thư (Delete)</span>
          </button>
        </div>
      )}
    </div>
  )
}

