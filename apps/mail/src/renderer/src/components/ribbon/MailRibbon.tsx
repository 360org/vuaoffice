import React, { useEffect, useRef, useState } from 'react'
import {
  MAIL_COLOR_CATEGORIES,
  type CalendarEvent,
  type ContactInfo,
  type EmailMessage,
  type FocusProfile,
  type MailNote,
  type QuickStep,
  type TodoItem,
} from '../../../../shared/types'
import type { SmartSearchAnythingResult } from '../../utils/mail-search-thread'
import { GensparkMark } from './GensparkMark'
import { SmartSearchBar, type SmartSearchScope } from './SmartSearchBar'
import {
  IconUser,
  IconComposeMail,
  IconCalendarPlus,
  IconTrash,
  IconRestore,
  IconArchive,
  IconJunk,
  IconReply,
  IconReplyAll,
  IconForward,
  IconMail,
  IconMailUnread,
  IconFlag,
  IconTag,
  IconFolderMove,
  IconUsers,
  IconFilter,
  IconAiSummarize,
  IconAiDraft,
  IconRefresh,
  IconSendReceive,
  IconDatabase,
  IconLightning,
  IconImportExport,
  IconLayoutSidebarRight,
  IconPanelLeft,
  IconList,
  IconCaret,
  IconWifiOff,
  IconCloudCheck,
} from '../common/MailIcons'

interface MailRibbonProps {
  onNewMail: () => void
  onNewMeeting?: () => void
  onDelete: () => void
  onRestore?: () => void
  onArchive: () => void
  onJunk?: () => void
  onReply: () => void
  onReplyAll: () => void
  onForward: () => void
  onMarkReadUnread?: () => void
  onToggleFlag?: () => void
  onCategorize?: () => void
  selectedCategories?: string[]
  onToggleCategory?: (categoryId: string) => void
  onMoveToFolder?: () => void
  onOpenAddressBook?: () => void
  onFilterEmails?: () => void
  onAiAssist: () => void
  onAiDraft?: () => void
  onSyncNow?: () => void
  onManageRules?: () => void
  onOpenImportExport?: () => void
  onOpenProfile?: () => void
  onOpenStorageSettings?: () => void
  quickSteps?: QuickStep[]
  onRunQuickStep?: (stepId: string) => void
  onBlockSender?: () => void
  isSyncing?: boolean
  isSending?: boolean
  syncStatusText?: string
  workOffline?: boolean
  onToggleWorkOffline?: () => void
  idleActive?: boolean
  isTrashFolder?: boolean
  hasSelectedEmail: boolean
  isSelectedRead?: boolean
  isSelectedFlagged?: boolean
  aiOpen: boolean
  onToggleAi: () => void
  foldersOpen?: boolean
  onToggleFolders?: () => void
  readingPanePosition?: 'right' | 'bottom' | 'off'
  onChangeReadingPanePosition?: (pos: 'right' | 'bottom' | 'off') => void
  searchQuery: string
  onSearchChange: (q: string) => void
  searchScope?: SmartSearchScope
  onSearchScopeChange?: (scope: SmartSearchScope) => void
  isSearchingFts?: boolean
  smartSearchResults?: SmartSearchAnythingResult
  ftsMatchedIds?: Set<string> | null
  folderNameById?: Record<string, string>
  recentSenders?: Array<{ name: string; email: string }>
  onSearchFocusOpen?: () => void
  onSmartSelectEmail?: (email: EmailMessage) => void
  onSmartSelectContact?: (contact: ContactInfo, action: 'view' | 'filter' | 'compose') => void
  onSmartSelectEvent?: (ev: CalendarEvent) => void
  onSmartSelectTodo?: (todo: TodoItem) => void
  onSmartSelectNote?: (note: MailNote) => void
  onSmartRunAction?: (actionId: string) => void
  activeAccountEmail?: string
  /** H3: Focus Profiles (Hồ sơ tập trung) */
  focusProfiles?: FocusProfile[]
  activeFocusProfileId?: string
  onSelectFocusProfile?: (profileId: string) => void
}

type RibbonTab = 'home' | 'sendreceive' | 'folder' | 'view'

export const MailRibbon: React.FC<MailRibbonProps> = ({
  onNewMail,
  onNewMeeting,
  onDelete,
  onRestore,
  onArchive,
  onJunk,
  onReply,
  onReplyAll,
  onForward,
  onMarkReadUnread,
  onToggleFlag,
  onCategorize,
  selectedCategories = [],
  onToggleCategory,
  onMoveToFolder,
  onOpenAddressBook,
  onFilterEmails,
  onAiAssist,
  onAiDraft,
  onSyncNow,
  onManageRules,
  onOpenImportExport,
  onOpenProfile,
  onOpenStorageSettings,
  quickSteps = [],
  onRunQuickStep,
  onBlockSender,
  isSyncing,
  isSending,
  syncStatusText,
  workOffline = false,
  onToggleWorkOffline,
  idleActive = false,
  isTrashFolder = false,
  hasSelectedEmail,
  isSelectedRead = true,
  isSelectedFlagged = false,
  aiOpen,
  onToggleAi,
  foldersOpen = true,
  onToggleFolders,
  readingPanePosition = 'right',
  onChangeReadingPanePosition,
  searchQuery,
  onSearchChange,
  searchScope = 'all',
  onSearchScopeChange,
  isSearchingFts = false,
  smartSearchResults,
  ftsMatchedIds,
  folderNameById = {},
  recentSenders = [],
  onSearchFocusOpen,
  onSmartSelectEmail,
  onSmartSelectContact,
  onSmartSelectEvent,
  onSmartSelectTodo,
  onSmartSelectNote,
  onSmartRunAction,
  activeAccountEmail,
  focusProfiles = [],
  activeFocusProfileId = '',
  onSelectFocusProfile,
}) => {
  const [activeTab, setActiveTab] = useState<RibbonTab>('home')
  const [catMenuOpen, setCatMenuOpen] = useState(false)
  const [catMenuPos, setCatMenuPos] = useState<{ top: number; left: number } | null>(null)
  const catBtnRef = useRef<HTMLButtonElement | null>(null)
  const catMenuRef = useRef<HTMLDivElement | null>(null)
  const [qsMenuOpen, setQsMenuOpen] = useState(false)
  const [qsMenuPos, setQsMenuPos] = useState<{ top: number; left: number } | null>(null)
  const qsBtnRef = useRef<HTMLButtonElement | null>(null)
  const qsMenuRef = useRef<HTMLDivElement | null>(null)

  const emptySmartResults: SmartSearchAnythingResult = smartSearchResults || {
    emails: [],
    attachments: [],
    contacts: [],
    events: [],
    todos: [],
    notes: [],
    actions: [],
    totalCount: 0,
  }

  useEffect(() => {
    if (!catMenuOpen && !qsMenuOpen) return
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node
      if (
        catMenuOpen &&
        catMenuRef.current &&
        !catMenuRef.current.contains(target) &&
        catBtnRef.current &&
        !catBtnRef.current.contains(target)
      ) {
        setCatMenuOpen(false)
      }
      if (
        qsMenuOpen &&
        qsMenuRef.current &&
        !qsMenuRef.current.contains(target) &&
        qsBtnRef.current &&
        !qsBtnRef.current.contains(target)
      ) {
        setQsMenuOpen(false)
      }
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setCatMenuOpen(false)
        setQsMenuOpen(false)
      }
    }
    window.addEventListener('mousedown', onPointerDown)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('mousedown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [catMenuOpen, qsMenuOpen])

  const avatarInitial = activeAccountEmail
    ? activeAccountEmail.trim().charAt(0).toUpperCase()
    : null

  return (
    <div className="ribbon">
      {/* Top Tab Strip (VuaOffice Suite Parity: Tabs Left, Search Center, Sync + Status + Account Right) */}
      <div className="ribbon-tabs">
        {/* Standard VuaOffice Ribbon Navigation Tabs */}
        <div className="ribbon-tab-list" role="tablist" aria-label="Thanh công cụ GenOffice Mail">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'home'}
            className={`ribbon-tab-btn ${activeTab === 'home' ? 'active' : ''}`}
            onClick={() => setActiveTab('home')}
          >
            Trang chủ
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'sendreceive'}
            className={`ribbon-tab-btn ${activeTab === 'sendreceive' ? 'active' : ''}`}
            onClick={() => setActiveTab('sendreceive')}
          >
            Gửi / Nhận
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'folder'}
            className={`ribbon-tab-btn ${activeTab === 'folder' ? 'active' : ''}`}
            onClick={() => setActiveTab('folder')}
          >
            Thư mục &amp; Quy tắc
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'view'}
            className={`ribbon-tab-btn ${activeTab === 'view' ? 'active' : ''}`}
            onClick={() => setActiveTab('view')}
          >
            Xem &amp; Bố cục
          </button>
        </div>

        {/* Smart Search — Search Anything Bar & Spotlight Palette */}
        <SmartSearchBar
          searchQuery={searchQuery}
          onSearchChange={onSearchChange}
          searchScope={searchScope}
          onSearchScopeChange={(scope) => onSearchScopeChange?.(scope)}
          isSearchingFts={isSearchingFts}
          results={emptySmartResults}
          ftsMatchedIds={ftsMatchedIds}
          folderNameById={folderNameById}
          recentSenders={recentSenders}
          onFocusOpen={onSearchFocusOpen}
          onSelectEmail={(email) => onSmartSelectEmail?.(email)}
          onSelectContact={(c, act) => onSmartSelectContact?.(c, act)}
          onSelectEvent={(ev) => onSmartSelectEvent?.(ev)}
          onSelectTodo={(todo) => onSmartSelectTodo?.(todo)}
          onSelectNote={(note) => onSmartSelectNote?.(note)}
          onRunAction={(actionId) => onSmartRunAction?.(actionId)}
        />

        {/* Top-right Sync Action, Focus Profile, Connection Pill & Account Badge */}
        <div className="ribbon-tabs-right">
          {focusProfiles.length > 0 && onSelectFocusProfile && (
            <select
              className="ribbon-focus-select"
              aria-label="Hồ sơ tập trung (Focus Profile)"
              title="Chuyển hồ sơ tập trung tài khoản (H3)"
              value={activeFocusProfileId}
              onChange={(e) => onSelectFocusProfile(e.target.value)}
            >
              <option value="">Tất cả hồ sơ</option>
              {focusProfiles.map((fp) => (
                <option key={fp.id} value={fp.id}>
                  🎯 {fp.name}
                </option>
              ))}
            </select>
          )}
          {onSyncNow && (
            <button
              type="button"
              className={`qa-btn ribbon-sync-btn ${isSyncing ? 'is-syncing' : ''}`}
              title={
                workOffline
                  ? 'Đang ở chế độ Ngoại tuyến — chuyển Trực tuyến để đồng bộ'
                  : 'Đồng bộ / Gửi & Nhận thư (F9)'
              }
              aria-label="Đồng bộ thư (F9)"
              disabled={isSyncing || workOffline}
              onClick={onSyncNow}
            >
              <IconRefresh size={15} className={isSyncing ? 'spinning' : ''} />
            </button>
          )}
          {onToggleWorkOffline && (
            <button
              type="button"
              className={`ribbon-conn-btn ${workOffline ? 'is-offline' : ''}`}
              onClick={onToggleWorkOffline}
              title={
                workOffline
                  ? 'Đang làm việc ngoại tuyến — thư mới sẽ xếp hàng chờ gửi khi trực tuyến'
                  : idleActive
                    ? 'Đang kết nối trực tuyến (IMAP IDLE nhận thư tức thì)'
                    : 'Đang trực tuyến — nhấn để chuyển sang Ngoại tuyến'
              }
            >
              <span className={`status-dot ${workOffline ? 'is-offline' : ''}`} />
              <span>{workOffline ? 'Ngoại tuyến' : idleActive ? 'IDLE • Trực tuyến' : 'Trực tuyến'}</span>
            </button>
          )}
          {onOpenProfile && (
            <button
              type="button"
              className="account-badge profile-icon-btn"
              title={
                activeAccountEmail
                  ? `Hồ sơ & Cài đặt (${activeAccountEmail})`
                  : 'Hồ sơ cá nhân & Cài đặt tài khoản'
              }
              onClick={onOpenProfile}
            >
              <span className="profile-icon-avatar">
                {avatarInitial || <IconUser size={12} />}
              </span>
              {activeAccountEmail && (
                <span className="profile-icon-email">{activeAccountEmail}</span>
              )}
              {!onToggleWorkOffline && <span className="status-dot" />}
            </button>
          )}
        </div>
      </div>

      {/* Ribbon Body (80px Band — 100% parity with VuaOffice PDF/Docs/Sheets/Slides) */}
      <div className="ribbon-body">
        {activeTab === 'home' && (
          <>
            {/* Nhóm 1: VuaAI Pro (đồng bộ 100% vị trí & màu xanh thương hiệu như PDF/Docs/Sheets) */}
            <div className="ribbon-group">
              <div className="ribbon-group-items">
                <button
                  type="button"
                  className={`rb-big ai-entry ${aiOpen ? 'active' : ''}`}
                  onClick={onToggleAi}
                  title="Mở bảng trợ lý Genspark AI"
                >
                  <span className="rb-big-icon">
                    <GensparkMark size={26} />
                  </span>
                  <span>Genspark AI</span>
                </button>
                <button
                  type="button"
                  className="rb-big ai-entry"
                  disabled={!hasSelectedEmail}
                  onClick={onAiAssist}
                  title="Tóm tắt nội dung email bằng Genspark AI"
                >
                  <span className="rb-big-icon">
                    <span className="ai-feature-icon" aria-hidden="true">
                      <IconAiSummarize size={24} />
                    </span>
                  </span>
                  <span>Tóm tắt AI</span>
                </button>
                <button
                  type="button"
                  className="rb-big ai-entry"
                  disabled={!hasSelectedEmail}
                  onClick={onAiDraft}
                  title="Soạn thư trả lời thông minh bằng AI"
                >
                  <span className="rb-big-icon">
                    <span className="ai-feature-icon" aria-hidden="true">
                      <IconAiDraft size={24} />
                    </span>
                  </span>
                  <span>Soạn AI</span>
                </button>
              </div>
            </div>

            <div className="ribbon-sep" />

            {/* Nhóm 2: Tạo mới (Soạn thư + Lịch hẹn / Danh bạ — monochrome đồng bộ Suite) */}
            <div className="ribbon-group">
              <div className="ribbon-group-items">
                <button
                  type="button"
                  className="rb-big rb-primary"
                  onClick={onNewMail}
                  title="Soạn thư mới (Ctrl+N)"
                >
                  <span className="rb-big-icon">
                    <IconComposeMail size={28} />
                  </span>
                  <span>Soạn thư</span>
                </button>
                <div className="rb-stack">
                  <button
                    type="button"
                    className="rb-small"
                    onClick={onNewMeeting}
                    title="Tạo lịch hẹn / Cuộc họp mới (Ctrl+Shift+Q)"
                  >
                    <span className="rb-small-icon">
                      <IconCalendarPlus size={15} />
                    </span>
                    <span>Lịch hẹn mới</span>
                  </button>
                  <button
                    type="button"
                    className="rb-small"
                    onClick={onOpenAddressBook}
                    title="Mở Danh bạ / Sổ địa chỉ (Address Book)"
                  >
                    <span className="rb-small-icon">
                      <IconUsers size={15} />
                    </span>
                    <span>Danh bạ</span>
                  </button>
                </div>
              </div>
            </div>

            <div className="ribbon-sep" />

            {/* Nhóm 3: Xử lý (Big Delete + 2-row stack Lưu trữ / Thư rác) */}
            <div className="ribbon-group">
              <div className="ribbon-group-items">
                <button
                  type="button"
                  className="rb-big rb-danger"
                  disabled={!hasSelectedEmail}
                  onClick={onDelete}
                  title="Xoá thư đã chọn (Delete)"
                >
                  <span className="rb-big-icon">
                    <IconTrash size={28} />
                  </span>
                  <span>Xoá</span>
                </button>
                <div className="rb-stack">
                  {isTrashFolder ? (
                    <button
                      type="button"
                      className="rb-small"
                      disabled={!hasSelectedEmail}
                      onClick={onRestore}
                      title="Khôi phục thư về thư mục gốc trước khi xoá (Restore)"
                    >
                      <span className="rb-small-icon">
                        <IconRestore size={15} />
                      </span>
                      <span>Khôi phục</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="rb-small"
                      disabled={!hasSelectedEmail}
                      onClick={onArchive}
                      title="Lưu trữ thư vào Archive (Backspace)"
                    >
                      <span className="rb-small-icon">
                        <IconArchive size={15} />
                      </span>
                      <span>Lưu trữ</span>
                    </button>
                  )}
                  <button
                    type="button"
                    className="rb-small"
                    disabled={!hasSelectedEmail}
                    onClick={onJunk}
                    title="Báo cáo Thư rác / Chặn người gửi (Junk)"
                  >
                    <span className="rb-small-icon">
                      <IconJunk size={15} />
                    </span>
                    <span>Thư rác</span>
                  </button>
                </div>
              </div>
            </div>

            <div className="ribbon-sep" />

            {/* Nhóm 4: Phản hồi (Big Trả lời + 2-row stack Trả lời tất cả / Chuyển tiếp) */}
            <div className="ribbon-group">
              <div className="ribbon-group-items">
                <button
                  type="button"
                  className="rb-big"
                  disabled={!hasSelectedEmail}
                  onClick={onReply}
                  title="Trả lời người gửi (Ctrl+R)"
                >
                  <span className="rb-big-icon">
                    <IconReply size={28} />
                  </span>
                  <span>Trả lời</span>
                </button>
                <div className="rb-stack">
                  <button
                    type="button"
                    className="rb-small"
                    disabled={!hasSelectedEmail}
                    onClick={onReplyAll}
                    title="Trả lời tất cả người nhận (Ctrl+Shift+R)"
                  >
                    <span className="rb-small-icon">
                      <IconReplyAll size={15} />
                    </span>
                    <span>Trả lời tất cả</span>
                  </button>
                  <button
                    type="button"
                    className="rb-small"
                    disabled={!hasSelectedEmail}
                    onClick={onForward}
                    title="Chuyển tiếp email (Ctrl+F)"
                  >
                    <span className="rb-small-icon">
                      <IconForward size={15} />
                    </span>
                    <span>Chuyển tiếp</span>
                  </button>
                </div>
              </div>
            </div>

            <div className="ribbon-sep" />

            {/* Nhóm 5: Thẻ & Tổ chức (2 cặp cột gọn — mật độ chuẩn VuaOffice Sheets) */}
            <div className="ribbon-group">
              <div className="ribbon-group-items">
                <div className="rb-stack">
                  <button
                    type="button"
                    className="rb-small"
                    disabled={!hasSelectedEmail}
                    onClick={onMarkReadUnread}
                    title={
                      isSelectedRead ? 'Đánh dấu Chưa đọc (Ctrl+U)' : 'Đánh dấu Đã đọc (Ctrl+Q)'
                    }
                  >
                    <span className="rb-small-icon">
                      {isSelectedRead ? <IconMailUnread size={15} /> : <IconMail size={15} />}
                    </span>
                    <span>{isSelectedRead ? 'Chưa đọc' : 'Đã đọc'}</span>
                  </button>
                  <button
                    type="button"
                    className={`rb-small ${isSelectedFlagged ? 'is-flagged' : ''}`}
                    disabled={!hasSelectedEmail}
                    onClick={onToggleFlag}
                    title="Gắn cờ theo dõi / Follow Up"
                  >
                    <span className="rb-small-icon">
                      <IconFlag size={15} active={isSelectedFlagged} />
                    </span>
                    <span>Theo dõi</span>
                  </button>
                </div>

                <div className="rb-stack">
                  <div style={{ position: 'relative' }}>
                    <button
                      ref={catBtnRef}
                      type="button"
                      className={`rb-small ${catMenuOpen ? 'active' : ''}`}
                      disabled={!hasSelectedEmail}
                      onClick={() => {
                        if (onToggleCategory) {
                          if (!catMenuOpen && catBtnRef.current) {
                            const rect = catBtnRef.current.getBoundingClientRect()
                            setCatMenuPos({ top: rect.bottom + 4, left: rect.left })
                          }
                          setCatMenuOpen((v) => !v)
                        } else {
                          onCategorize?.()
                        }
                      }}
                      title="Phân loại nhãn màu sắc (Color Categories)"
                      aria-expanded={catMenuOpen}
                      aria-haspopup="menu"
                    >
                      <span className="rb-small-icon">
                        <IconTag size={15} />
                      </span>
                      <span>Phân loại</span>
                      <span className="rb-caret">
                        <IconCaret size={10} />
                      </span>
                    </button>
                    {catMenuOpen && hasSelectedEmail && onToggleCategory && (
                      <div
                        ref={catMenuRef}
                        className="mail-cat-popover"
                        role="menu"
                        style={{
                          position: 'fixed',
                          left: catMenuPos ? `${catMenuPos.left}px` : '12px',
                          top: catMenuPos ? `${catMenuPos.top}px` : '112px',
                          right: 'auto',
                          marginTop: 0,
                          zIndex: 1200,
                        }}
                      >
                        {MAIL_COLOR_CATEGORIES.map((cat) => {
                          const checked = selectedCategories.includes(cat.id)
                          return (
                            <button
                              key={cat.id}
                              type="button"
                              role="menuitemcheckbox"
                              aria-checked={checked}
                              className={`mail-cat-popover-item ${checked ? 'is-selected' : ''}`}
                              onClick={() => {
                                onToggleCategory(cat.id)
                                setCatMenuOpen(false)
                              }}
                            >
                              <span
                                className="mail-cat-dot"
                                style={{
                                  backgroundColor: cat.colorVar,
                                  width: '9px',
                                  height: '9px',
                                }}
                              />
                              <span style={{ flex: 1 }}>{cat.label}</span>
                              {checked && <span>✓</span>}
                            </button>
                          )
                        })}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    className="rb-small"
                    disabled={!hasSelectedEmail}
                    onClick={onMoveToFolder}
                    title="Di chuyển thư sang thư mục khác"
                  >
                    <span className="rb-small-icon">
                      <IconFolderMove size={15} />
                    </span>
                    <span>Di chuyển</span>
                  </button>
                </div>

                {onRunQuickStep && quickSteps.length > 0 && (
                  <div style={{ position: 'relative' }}>
                    <button
                      ref={qsBtnRef}
                      type="button"
                      className={`rb-big ${qsMenuOpen ? 'active' : ''}`}
                      disabled={!hasSelectedEmail}
                      onClick={() => {
                        if (!qsMenuOpen && qsBtnRef.current) {
                          const rect = qsBtnRef.current.getBoundingClientRect()
                          setQsMenuPos({ top: rect.bottom + 4, left: rect.left })
                        }
                        setQsMenuOpen((v) => !v)
                      }}
                      title="Chạy chuỗi thao tác nhanh (Quick Steps)"
                      aria-expanded={qsMenuOpen}
                      aria-haspopup="menu"
                    >
                      <span className="rb-big-icon">
                        <IconLightning size={28} />
                      </span>
                      <span>Quick Steps</span>
                    </button>
                    {qsMenuOpen && hasSelectedEmail && (
                      <div
                        ref={qsMenuRef}
                        className="mail-cat-popover"
                        role="menu"
                        style={{
                          position: 'fixed',
                          left: qsMenuPos ? `${qsMenuPos.left}px` : '12px',
                          top: qsMenuPos ? `${qsMenuPos.top}px` : '112px',
                          right: 'auto',
                          marginTop: 0,
                          zIndex: 1200,
                          minWidth: '210px',
                        }}
                      >
                        {quickSteps.map((step) => (
                          <button
                            key={step.id}
                            type="button"
                            role="menuitem"
                            className="mail-cat-popover-item"
                            onClick={() => {
                              onRunQuickStep(step.id)
                              setQsMenuOpen(false)
                            }}
                          >
                            <IconLightning size={14} />
                            <span style={{ flex: 1 }}>{step.name}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="ribbon-sep" />

            {/* Nhóm 6: Lọc nhanh (nút Đồng bộ nhanh đã nằm trên thanh tab bên phải) */}
            <div className="ribbon-group">
              <div className="ribbon-group-items">
                <button
                  type="button"
                  className="rb-big"
                  onClick={onFilterEmails}
                  title="Lọc nhanh danh sách thư"
                >
                  <span className="rb-big-icon">
                    <IconFilter size={28} />
                  </span>
                  <span>Lọc thư</span>
                </button>
              </div>
            </div>
          </>
        )}

        {activeTab === 'sendreceive' && (
          <>
            {/* Nhóm Gửi & Nhận Toàn bộ (Outlook 365 Parity) */}
            <div className="ribbon-group">
              <div className="ribbon-group-items">
                <button
                  type="button"
                  className="rb-big rb-primary"
                  disabled={isSyncing || workOffline}
                  onClick={onSyncNow}
                  title="Gửi và nhận tất cả thư mục (F9)"
                >
                  <span className="rb-big-icon">
                    <IconRefresh size={28} className={isSyncing ? 'spinning' : ''} />
                  </span>
                  <span>{isSyncing ? 'Đang đồng bộ...' : 'Gửi / Nhận tất cả'}</span>
                </button>
                <div className="rb-stack">
                  <button
                    type="button"
                    className="rb-small"
                    disabled={isSyncing || workOffline}
                    onClick={onSyncNow}
                    title="Cập nhật thư mục hiện tại"
                  >
                    <span className="rb-small-icon">
                      <IconSendReceive size={15} />
                    </span>
                    <span>Cập nhật thư mục</span>
                  </button>
                  <button
                    type="button"
                    className="rb-small"
                    onClick={onOpenStorageSettings || onOpenProfile}
                    title="Kiểm tra CSDL SQLite WAL, FTS5 và dung lượng hộp thư"
                  >
                    <span className="rb-small-icon">
                      <IconDatabase size={15} />
                    </span>
                    <span>CSDL &amp; Dung lượng</span>
                  </button>
                </div>
              </div>
            </div>

            <div className="ribbon-sep" />

            {/* Nhóm Ngoại tuyến & Trạng thái kết nối (Batch 2.1 A3) */}
            <div className="ribbon-group">
              <div className="ribbon-group-items">
                <button
                  type="button"
                  className={`rb-big ${workOffline ? 'rb-offline-active' : ''}`}
                  onClick={onToggleWorkOffline}
                  disabled={!onToggleWorkOffline}
                  title={
                    workOffline
                      ? 'Đang ở chế độ Ngoại tuyến — nhấn để trực tuyến và đồng bộ hàng đợi'
                      : 'Tạm ngắt kết nối máy chủ để làm việc ngoại tuyến'
                  }
                >
                  <span className="rb-big-icon">
                    {workOffline ? <IconWifiOff size={28} /> : <IconCloudCheck size={28} />}
                  </span>
                  <span>{workOffline ? 'Đang ngoại tuyến' : 'Ngoại tuyến'}</span>
                </button>
                <div
                  className={`ribbon-sync-pill${isSyncing || isSending ? ' is-active' : ''}`}
                  title={syncStatusText || 'Trạng thái đồng bộ hộp thư'}
                >
                  <span
                    className={`ribbon-sync-dot${isSyncing || isSending ? ' is-busy' : ''}`}
                    aria-hidden="true"
                  />
                  <span className="ribbon-sync-pill-text">
                    {workOffline
                      ? 'Chế độ ngoại tuyến • Tạm dừng đồng bộ'
                      : isSending
                        ? 'Đang gửi thư...'
                        : isSyncing
                          ? syncStatusText || 'Đang đồng bộ...'
                          : syncStatusText || 'Sẵn sàng • Đã đồng bộ'}
                  </span>
                </div>
              </div>
            </div>
          </>
        )}

        {activeTab === 'folder' && (
          <>
            {/* Nhóm Quy tắc & Dữ liệu */}
            <div className="ribbon-group">
              <div className="ribbon-group-items">
                <button
                  type="button"
                  className="rb-big"
                  onClick={onManageRules}
                  title="Cấu hình bộ lọc & quy tắc tự động xử lý thư"
                >
                  <span className="rb-big-icon">
                    <IconLightning size={28} />
                  </span>
                  <span>Quy tắc &amp; Bộ lọc</span>
                </button>
                <div className="rb-stack">
                  <button
                    type="button"
                    className="rb-small"
                    onClick={onOpenImportExport}
                    title="Nhập / Xuất dữ liệu thư (.pst & .eml)"
                  >
                    <span className="rb-small-icon">
                      <IconImportExport size={15} />
                    </span>
                    <span>Nhập / Xuất (.pst, .eml)</span>
                  </button>
                  {onBlockSender && (
                    <button
                      type="button"
                      className="rb-small"
                      disabled={!hasSelectedEmail}
                      onClick={onBlockSender}
                      title="Chặn vĩnh viễn người gửi của thư đang chọn"
                    >
                      <span className="rb-small-icon">
                        <IconJunk size={15} />
                      </span>
                      <span>Chặn người gửi</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </>
        )}

        {activeTab === 'view' && (
          <>
            {/* Nhóm Bố cục giao diện */}
            <div className="ribbon-group">
              <div className="ribbon-group-items">
                {onToggleFolders && (
                  <button
                    type="button"
                    className={`rb-big ${foldersOpen ? 'active' : ''}`}
                    onClick={onToggleFolders}
                    title="Hiển thị / Thu gọn cột thư mục bên trái"
                  >
                    <span className="rb-big-icon">
                      <IconPanelLeft size={28} />
                    </span>
                    <span>Cột thư mục</span>
                  </button>
                )}
                <button
                  type="button"
                  className={`rb-big ${aiOpen ? 'active' : ''}`}
                  onClick={onToggleAi}
                  title="Hiển thị / Thu gọn bảng AI"
                >
                  <span className="rb-big-icon">
                    <IconLayoutSidebarRight size={28} />
                  </span>
                  <span>Bảng AI Dock</span>
                </button>
              </div>
            </div>

            {onChangeReadingPanePosition && (
              <>
                <div className="ribbon-sep" />
                <div className="ribbon-group">
                  <div className="ribbon-group-items">
                    <button
                      type="button"
                      className={`rb-big ${readingPanePosition === 'right' ? 'active' : ''}`}
                      onClick={() => onChangeReadingPanePosition('right')}
                      title="Đặt khung đọc thư ở bên phải danh sách"
                    >
                      <span className="rb-big-icon">
                        <IconLayoutSidebarRight size={28} />
                      </span>
                      <span>Đọc bên phải</span>
                    </button>
                    <button
                      type="button"
                      className={`rb-big ${readingPanePosition === 'bottom' ? 'active' : ''}`}
                      onClick={() => onChangeReadingPanePosition('bottom')}
                      title="Đặt khung đọc thư ở bên dưới danh sách"
                    >
                      <span className="rb-big-icon">
                        <IconPanelLeft size={28} style={{ transform: 'rotate(-90deg)' }} />
                      </span>
                      <span>Đọc bên dưới</span>
                    </button>
                    <button
                      type="button"
                      className={`rb-big ${readingPanePosition === 'off' ? 'active' : ''}`}
                      onClick={() => onChangeReadingPanePosition('off')}
                      title="Ẩn khung đọc thư — mở rộng toàn bộ danh sách thư"
                    >
                      <span className="rb-big-icon">
                        <IconList size={28} />
                      </span>
                      <span>Ẩn khung đọc</span>
                    </button>
                  </div>
                </div>
              </>
            )}
          </>
        )}
      </div>
    </div>
  )
}
