import React, { useEffect, useState } from 'react'
import type {
  EmailAccount,
  MailFolder,
  SmartSearchCriterion,
  SmartSearchFolder,
} from '../../../../shared/types'
import { STANDARD_FOLDER_LABELS } from '../../../../shared/types'
import { buildSearchQueryFromCriteria } from '../../../../shared/mail-batch24-utils'
import {
  IconInbox,
  IconFileText,
  IconSend,
  IconJunk,
  IconArchive,
  IconTrash,
  IconFolder,
  IconChevronDown,
  IconChevronRight,
  IconPanelLeft,
  IconSearch,
} from '../common/MailIcons'

/**
 * Tính số lượng hiển thị trên badge thư mục:
 * - Thư nháp (`drafts`) và Hộp thư đi (`outbox`) hiển thị tổng số thư đang có (`totalCount`)
 *   vì thư nháp luôn ở trạng thái đã đọc (`unreadCount === 0`).
 * - Các thư mục còn lại hiển thị số thư chưa đọc (`unreadCount`).
 */
export const getFolderBadgeCount = (
  folder: Pick<MailFolder, 'kind' | 'unreadCount' | 'totalCount'>,
): number => (folder.kind === 'drafts' || folder.kind === 'outbox' ? folder.totalCount : folder.unreadCount)

const renderFolderBadge = (f: MailFolder): React.ReactNode => {
  const badgeCount = getFolderBadgeCount(f)
  if (badgeCount <= 0) return null
  const badgeTitle =
    f.kind === 'drafts'
      ? `${badgeCount} thư nháp`
      : f.kind === 'outbox'
        ? `${badgeCount} thư đang chờ gửi`
        : `${badgeCount} thư chưa đọc`
  return (
    <span className="folder-unread" title={badgeTitle}>
      {badgeCount}
    </span>
  )
}

interface FolderTreeProps {
  accounts: EmailAccount[]
  activeAccountId: string
  onSelectAccount: (accountId: string) => void
  folders: MailFolder[]
  activeFolderId: string
  onSelectFolder: (folderId: string, accountId: string) => void
  onDropEmailToFolder?: (emailId: string, targetFolderId: string, targetAccountId?: string) => void
  onDropEmailsToFolder?: (emailIds: string[], targetFolderId: string, targetAccountId?: string) => void
  onToggleFavoriteFolder?: (folderId: string, isFavorite: boolean) => Promise<void> | void
  onCreateFolder?: (accountId: string, name: string) => Promise<void> | void
  onRenameFolder?: (folderId: string, name: string) => Promise<void> | void
  onDeleteFolder?: (folderId: string) => Promise<void> | void
  onMarkAllRead?: (folderId: string) => Promise<void> | void
  onEmptyFolder?: (folderId: string) => Promise<void> | void
  onCollapse?: () => void
  /** D4: Smart Folders (Search Folders) */
  smartFolders?: SmartSearchFolder[]
  activeSmartFolderId?: string | null
  onSelectSmartFolder?: (sf: SmartSearchFolder) => void
  onUpsertSmartFolder?: (sf: SmartSearchFolder) => Promise<void> | void
  onDeleteSmartFolder?: (id: string) => Promise<void> | void
}

export const FolderTree: React.FC<FolderTreeProps> = ({
  accounts,
  activeAccountId,
  onSelectAccount,
  folders,
  activeFolderId,
  onSelectFolder,
  onDropEmailToFolder,
  onDropEmailsToFolder,
  onToggleFavoriteFolder,
  onCreateFolder,
  onRenameFolder,
  onDeleteFolder,
  onMarkAllRead,
  onEmptyFolder,
  onCollapse,
  smartFolders = [],
  activeSmartFolderId = null,
  onSelectSmartFolder,
  onUpsertSmartFolder,
  onDeleteSmartFolder,
}) => {
  const [showSmartBuilder, setShowSmartBuilder] = useState(false)
  const [sfName, setSfName] = useState('')
  const [sfFrom, setSfFrom] = useState('')
  const [sfSubject, setSfSubject] = useState('')
  const [sfUnreadOnly, setSfUnreadOnly] = useState(false)
  const [sfHasAttachment, setSfHasAttachment] = useState(false)
  const [sfFlaggedOnly, setSfFlaggedOnly] = useState(false)
  const [expandedAccounts, setExpandedAccounts] = useState<Record<string, boolean>>({
    all_accounts: true,
    acc_primary: true,
    acc_secondary: true,
  })
  const [dragOverFolderKey, setDragOverFolderKey] = useState<string | null>(null)
  const [folderCtx, setFolderCtx] = useState<{
    x: number
    y: number
    folder: MailFolder
  } | null>(null)
  const [inlineInput, setInlineInput] = useState<{
    mode: 'create' | 'rename'
    accountId: string
    folderId?: string
    value: string
  } | null>(null)

  useEffect(() => {
    if (!folderCtx) return
    const close = () => setFolderCtx(null)
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFolderCtx(null)
    }
    window.addEventListener('click', close)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('click', close)
      window.removeEventListener('keydown', onKey)
    }
  }, [folderCtx])

  const submitInlineInput = async () => {
    if (!inlineInput) return
    const trimmed = inlineInput.value.trim()
    if (!trimmed) {
      setInlineInput(null)
      return
    }
    if (inlineInput.mode === 'create' && onCreateFolder) {
      await onCreateFolder(inlineInput.accountId, trimmed)
    } else if (inlineInput.mode === 'rename' && inlineInput.folderId && onRenameFolder) {
      await onRenameFolder(inlineInput.folderId, trimmed)
    }
    setInlineInput(null)
  }

  const handleEmailDrop = (
    e: React.DragEvent,
    targetFolderId: string,
    targetAccountId?: string,
  ) => {
    e.preventDefault()
    setDragOverFolderKey(null)
    const multiRaw = e.dataTransfer.getData('application/x-vua-email-ids')
    if (multiRaw) {
      try {
        const parsed = JSON.parse(multiRaw)
        if (Array.isArray(parsed) && parsed.length > 0) {
          const ids = parsed.map(String).filter(Boolean)
          if (ids.length > 0) {
            if (onDropEmailsToFolder) {
              onDropEmailsToFolder(ids, targetFolderId, targetAccountId)
            } else if (onDropEmailToFolder) {
              for (const id of ids) onDropEmailToFolder(id, targetFolderId, targetAccountId)
            }
            return
          }
        }
      } catch {
        // Fallback single id below
      }
    }
    const emailId = e.dataTransfer.getData('text/email-id') || e.dataTransfer.getData('text/plain')
    if (emailId) {
      if (onDropEmailsToFolder) onDropEmailsToFolder([emailId], targetFolderId, targetAccountId)
      else if (onDropEmailToFolder) onDropEmailToFolder(emailId, targetFolderId, targetAccountId)
    }
  }

  const toggleExpand = (accId: string, e: React.MouseEvent) => {
    e.stopPropagation()
    setExpandedAccounts((prev) => ({ ...prev, [accId]: !prev[accId] }))
  }

  const getFolderIcon = (kind: string) => {
    switch (kind) {
      case 'inbox':
        return <IconInbox size={15} color="currentColor" />
      case 'drafts':
        return <IconFileText size={15} color="currentColor" />
      case 'sent':
        return <IconSend size={15} color="currentColor" />
      case 'outbox':
        return <IconSend size={15} color="currentColor" />
      case 'junk':
        return <IconJunk size={15} color="currentColor" />
      case 'archive':
        return <IconArchive size={15} color="currentColor" />
      case 'trash':
        return <IconTrash size={15} color="currentColor" />
      default:
        return <IconFolder size={15} color="currentColor" />
    }
  }

  const getFolderLabel = (f: MailFolder) => STANDARD_FOLDER_LABELS[f.kind] ?? f.name

  // Gộp chung All Mailbox & thư mục tuỳ chỉnh được ghim vào 1 khối Tất cả tài khoản duy nhất
  // (không tách riêng khối Favorites và không lặp lại thư mục hệ thống).
  const pinnedCustomFolders = folders.filter(
    (f) => f.accountId !== 'all_accounts' && f.kind === 'custom' && f.isFavorite,
  )

  const allAccountsFolders = folders.filter((f) => f.accountId === 'all_accounts')
  const isAllAccountsExpanded = expandedAccounts['all_accounts'] ?? true

  return (
    <div className="mail-folders">
      <div className="folder-pane-header">
        <span className="folder-pane-title">Thư mục</span>
        {onCollapse && (
          <button
            type="button"
            className="folder-collapse-btn"
            onClick={onCollapse}
            title="Thu gọn cột thư mục"
            aria-label="Thu gọn cột thư mục"
          >
            <IconPanelLeft size={15} />
          </button>
        )}
      </div>
      {/* All Accounts & Smart Folders — Gộp chung 1 khối thống nhất */}
      {(allAccountsFolders.length > 0 || onSelectSmartFolder || onUpsertSmartFolder) && (
        <div className="folder-account-group" style={{ marginBottom: '6px' }}>
          <div
            className={`folder-account-header ${activeAccountId === 'all_accounts' ? 'current-acc' : ''}`}
            onClick={() => {
              if (allAccountsFolders.length > 0) {
                onSelectAccount('all_accounts')
                const inbox =
                  allAccountsFolders.find((f) => f.kind === 'inbox') || allAccountsFolders[0]
                if (inbox) {
                  onSelectFolder(inbox.id, 'all_accounts')
                }
              }
            }}
          >
            <button
              type="button"
              className="expand-btn"
              onClick={(e) => toggleExpand('all_accounts', e)}
              style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}
            >
              {isAllAccountsExpanded ? <IconChevronDown size={12} /> : <IconChevronRight size={12} />}
            </button>
            <div className="account-title-box">
              <span className="account-name unified">Tất cả tài khoản</span>
              <span className="account-email">
                Hợp nhất ({accounts.length} tài khoản)
                {smartFolders.length > 0 ? ` · ${smartFolders.length} thông minh` : ''}
              </span>
            </div>
            {onUpsertSmartFolder && (
              <button
                type="button"
                className="folder-add-btn"
                title="Tạo thư mục thông minh (Smart Folder)"
                onClick={(e) => {
                  e.stopPropagation()
                  setExpandedAccounts((prev) => ({ ...prev, all_accounts: true }))
                  setShowSmartBuilder((v) => !v)
                }}
              >
                +
              </button>
            )}
          </div>

          {isAllAccountsExpanded && (
            <div className="account-folders-list">
              {allAccountsFolders.map((f) => {
                const isActive =
                  !activeSmartFolderId &&
                  activeFolderId === f.id &&
                  activeAccountId === 'all_accounts'
                const isDragOver = dragOverFolderKey === `all_${f.id}`
                return (
                  <div
                    key={f.id}
                    className={`folder-item ${isActive ? 'active' : ''} ${isDragOver ? 'drag-over' : ''}`}
                    onDragOver={(e) => {
                      e.preventDefault()
                      e.dataTransfer.dropEffect = 'move'
                      if (dragOverFolderKey !== `all_${f.id}`) setDragOverFolderKey(`all_${f.id}`)
                    }}
                    onDragLeave={() => {
                      if (dragOverFolderKey === `all_${f.id}`) setDragOverFolderKey(null)
                    }}
                    onDrop={(e) => handleEmailDrop(e, f.id, 'all_accounts')}
                    onClick={() => {
                      onSelectAccount('all_accounts')
                      onSelectFolder(f.id, 'all_accounts')
                    }}
                  >
                    <div className="folder-item-left">
                      {getFolderIcon(f.kind)}
                      <span className="folder-item-label">{getFolderLabel(f)}</span>
                    </div>
                    {renderFolderBadge(f)}
                  </div>
                )
              })}

              {(showSmartBuilder || smartFolders.length > 0 || pinnedCustomFolders.length > 0) && (
                <div className="folder-unified-divider" />
              )}

              {pinnedCustomFolders.map((f) => {
                const isActive = activeFolderId === f.id && activeAccountId === f.accountId
                const isDragOver = dragOverFolderKey === `pin_${f.id}`
                return (
                  <div
                    key={`pin_${f.id}`}
                    className={`folder-item ${isActive ? 'active' : ''} ${isDragOver ? 'drag-over' : ''}`}
                    onDragOver={(e) => {
                      e.preventDefault()
                      e.dataTransfer.dropEffect = 'move'
                      if (dragOverFolderKey !== `pin_${f.id}`) setDragOverFolderKey(`pin_${f.id}`)
                    }}
                    onDragLeave={() => {
                      if (dragOverFolderKey === `pin_${f.id}`) setDragOverFolderKey(null)
                    }}
                    onDrop={(e) => handleEmailDrop(e, f.id, f.accountId)}
                    onContextMenu={(e) => {
                      e.preventDefault()
                      setFolderCtx({ x: e.clientX, y: e.clientY, folder: f })
                    }}
                    onClick={() => {
                      onSelectAccount(f.accountId)
                      onSelectFolder(f.id, f.accountId)
                    }}
                  >
                    <div className="folder-item-left">
                      {getFolderIcon(f.kind)}
                      <span className="folder-item-label">{getFolderLabel(f)}</span>
                    </div>
                    {renderFolderBadge(f)}
                  </div>
                )
              })}

              {showSmartBuilder && onUpsertSmartFolder && (
                <form
                  className="smart-folder-builder"
                  onSubmit={(e) => {
                    e.preventDefault()
                    if (!sfName.trim()) return
                    const criteria: SmartSearchCriterion[] = []
                    if (sfFrom.trim()) criteria.push({ id: 'c_from', field: 'from', value: sfFrom.trim() })
                    if (sfSubject.trim()) criteria.push({ id: 'c_subj', field: 'subject', value: sfSubject.trim() })
                    if (sfUnreadOnly) criteria.push({ id: 'c_unread', field: 'is_unread', value: 'true' })
                    if (sfHasAttachment) criteria.push({ id: 'c_att', field: 'has_attachment', value: 'true' })
                    if (sfFlaggedOnly) criteria.push({ id: 'c_flag', field: 'is_flagged', value: 'true' })
                    const queryText = buildSearchQueryFromCriteria(criteria)
                    void onUpsertSmartFolder({
                      id: `sf_${Date.now()}`,
                      name: sfName.trim(),
                      criteria,
                      queryText,
                      updatedAtIso: new Date().toISOString(),
                    })
                    setSfName('')
                    setSfFrom('')
                    setSfSubject('')
                    setSfUnreadOnly(false)
                    setSfHasAttachment(false)
                    setSfFlaggedOnly(false)
                    setShowSmartBuilder(false)
                  }}
                >
                  <input
                    type="text"
                    className="folder-inline-input"
                    placeholder="Tên thư mục thông minh..."
                    value={sfName}
                    onChange={(e) => setSfName(e.target.value)}
                    required
                  />
                  <input
                    type="text"
                    className="folder-inline-input"
                    placeholder="Từ (from:)"
                    value={sfFrom}
                    onChange={(e) => setSfFrom(e.target.value)}
                  />
                  <input
                    type="text"
                    className="folder-inline-input"
                    placeholder="Tiêu đề chứa..."
                    value={sfSubject}
                    onChange={(e) => setSfSubject(e.target.value)}
                  />
                  <label className="smart-folder-check">
                    <input
                      type="checkbox"
                      checked={sfUnreadOnly}
                      onChange={(e) => setSfUnreadOnly(e.target.checked)}
                    />
                    <span>Chỉ thư chưa đọc</span>
                  </label>
                  <label className="smart-folder-check">
                    <input
                      type="checkbox"
                      checked={sfHasAttachment}
                      onChange={(e) => setSfHasAttachment(e.target.checked)}
                    />
                    <span>Có tệp đính kèm</span>
                  </label>
                  <label className="smart-folder-check">
                    <input
                      type="checkbox"
                      checked={sfFlaggedOnly}
                      onChange={(e) => setSfFlaggedOnly(e.target.checked)}
                    />
                    <span>Đã gắn cờ</span>
                  </label>
                  <div style={{ display: 'flex', gap: '4px', justifyContent: 'flex-end' }}>
                    <button
                      type="button"
                      className="mail-banner-btn"
                      onClick={() => setShowSmartBuilder(false)}
                    >
                      Huỷ
                    </button>
                    <button type="submit" className="mail-primary-btn">
                      Lưu
                    </button>
                  </div>
                </form>
              )}

              {smartFolders.map((sf) => (
                <div
                  key={sf.id}
                  className={`folder-item ${activeSmartFolderId === sf.id ? 'active' : ''}`}
                  onClick={() => onSelectSmartFolder?.(sf)}
                  title={sf.queryText || sf.name}
                >
                  <div className="folder-item-left">
                    <IconSearch size={13} />
                    <span className="folder-item-label">{sf.name}</span>
                  </div>
                  {onDeleteSmartFolder && (
                    <button
                      type="button"
                      className="smart-folder-del-btn"
                      title="Xoá thư mục thông minh"
                      onClick={(e) => {
                        e.stopPropagation()
                        void onDeleteSmartFolder(sf.id)
                      }}
                    >
                      ×
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Account Trees */}
      {accounts.map((acc) => {
        const isExpanded = expandedAccounts[acc.id] ?? true
        const accFolders = folders.filter((f) => f.accountId === acc.id)

        return (
          <div key={acc.id} className="folder-account-group">
            <div
              className={`folder-account-header ${activeAccountId === acc.id ? 'current-acc' : ''}`}
              onClick={() => onSelectAccount(acc.id)}
            >
              <button
                type="button"
                className="expand-btn"
                onClick={(e) => toggleExpand(acc.id, e)}
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}
              >
                {isExpanded ? <IconChevronDown size={12} /> : <IconChevronRight size={12} />}
              </button>
              <div className="account-title-box">
                <span className="account-name">{acc.name}</span>
                <span className="account-email">{acc.email}</span>
              </div>
              {onCreateFolder && (
                <button
                  type="button"
                  className="folder-add-btn"
                  title={`Tạo thư mục mới trong ${acc.email}`}
                  onClick={(e) => {
                    e.stopPropagation()
                    setExpandedAccounts((prev) => ({ ...prev, [acc.id]: true }))
                    setInlineInput({ mode: 'create', accountId: acc.id, value: '' })
                  }}
                >
                  +
                </button>
              )}
            </div>

            {isExpanded && (
              <div className="account-folders-list">
                {inlineInput?.mode === 'create' && inlineInput.accountId === acc.id && (
                  <div className="folder-inline-editor">
                    <input
                      type="text"
                      className="folder-inline-input"
                      placeholder="Tên thư mục mới..."
                      value={inlineInput.value}
                      autoFocus
                      onChange={(e) =>
                        setInlineInput((prev) => (prev ? { ...prev, value: e.target.value } : null))
                      }
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') void submitInlineInput()
                        if (e.key === 'Escape') setInlineInput(null)
                      }}
                      onBlur={() => void submitInlineInput()}
                    />
                  </div>
                )}
                {accFolders.map((f) => {
                  const isActive = activeFolderId === f.id && activeAccountId === acc.id
                  const isDragOver = dragOverFolderKey === `${acc.id}_${f.id}`
                  const isRenaming = inlineInput?.mode === 'rename' && inlineInput.folderId === f.id
                  return (
                    <div
                      key={f.id}
                      className={`folder-item ${isActive ? 'active' : ''} ${isDragOver ? 'drag-over' : ''}`}
                      onDragOver={(e) => {
                        e.preventDefault()
                        e.dataTransfer.dropEffect = 'move'
                        if (dragOverFolderKey !== `${acc.id}_${f.id}`) setDragOverFolderKey(`${acc.id}_${f.id}`)
                      }}
                      onDragLeave={() => {
                        if (dragOverFolderKey === `${acc.id}_${f.id}`) setDragOverFolderKey(null)
                      }}
                      onDrop={(e) => handleEmailDrop(e, f.id, acc.id)}
                      onClick={() => {
                        if (isRenaming) return
                        onSelectAccount(acc.id)
                        onSelectFolder(f.id, acc.id)
                      }}
                      onContextMenu={(e) => {
                        e.preventDefault()
                        setFolderCtx({ x: e.clientX, y: e.clientY, folder: f })
                      }}
                    >
                      {isRenaming ? (
                        <input
                          type="text"
                          className="folder-inline-input"
                          value={inlineInput.value}
                          autoFocus
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) =>
                            setInlineInput((prev) => (prev ? { ...prev, value: e.target.value } : null))
                          }
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') void submitInlineInput()
                            if (e.key === 'Escape') setInlineInput(null)
                          }}
                          onBlur={() => void submitInlineInput()}
                        />
                      ) : (
                        <>
                          <div className="folder-item-left">
                            {getFolderIcon(f.kind)}
                            <span className="folder-item-label">{getFolderLabel(f)}</span>
                          </div>
                          {renderFolderBadge(f)}
                        </>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )
      })}

      {/* Context Menu thư mục (Tạo / Đổi tên / Xoá / Đánh dấu đã đọc / Dọn sạch) */}
      {folderCtx && (
        <div
          className="mail-ctx-menu"
          style={{
            top: Math.min(folderCtx.y, window.innerHeight - 240),
            left: Math.min(folderCtx.x, window.innerWidth - 220),
          }}
          onClick={(e) => e.stopPropagation()}
        >
          {onMarkAllRead && (
            <button
              type="button"
              className="ctx-menu-item"
              onClick={() => {
                void onMarkAllRead(folderCtx.folder.id)
                setFolderCtx(null)
              }}
            >
              <span>✓ Đánh dấu tất cả đã đọc</span>
            </button>
          )}
          {onCreateFolder && folderCtx.folder.accountId !== 'all_accounts' && (
            <button
              type="button"
              className="ctx-menu-item"
              onClick={() => {
                setExpandedAccounts((prev) => ({ ...prev, [folderCtx.folder.accountId]: true }))
                setInlineInput({
                  mode: 'create',
                  accountId: folderCtx.folder.accountId,
                  value: '',
                })
                setFolderCtx(null)
              }}
            >
              <span>+ Tạo thư mục mới...</span>
            </button>
          )}
          {onToggleFavoriteFolder && folderCtx.folder.kind === 'custom' && (
            <button
              type="button"
              className="ctx-menu-item"
              onClick={() => {
                void onToggleFavoriteFolder(folderCtx.folder.id, !folderCtx.folder.isFavorite)
                setFolderCtx(null)
              }}
            >
              <span>
                {folderCtx.folder.isFavorite
                  ? '☆ Bỏ ghim khỏi Tất cả tài khoản'
                  : '★ Ghim lên Tất cả tài khoản'}
              </span>
            </button>
          )}
          {folderCtx.folder.kind === 'custom' && onRenameFolder && (
            <button
              type="button"
              className="ctx-menu-item"
              onClick={() => {
                setInlineInput({
                  mode: 'rename',
                  accountId: folderCtx.folder.accountId,
                  folderId: folderCtx.folder.id,
                  value: folderCtx.folder.name,
                })
                setFolderCtx(null)
              }}
            >
              <span>✎ Đổi tên thư mục</span>
            </button>
          )}
          {folderCtx.folder.kind === 'custom' && onDeleteFolder && (
            <button
              type="button"
              className="ctx-menu-item danger"
              onClick={() => {
                void onDeleteFolder(folderCtx.folder.id)
                setFolderCtx(null)
              }}
            >
              <span>🗑 Xoá thư mục</span>
            </button>
          )}
          {(folderCtx.folder.kind === 'trash' || folderCtx.folder.kind === 'junk') && onEmptyFolder && (
            <>
              <div className="mail-ctx-sep" />
              <button
                type="button"
                className="ctx-menu-item danger"
                onClick={() => {
                  void onEmptyFolder(folderCtx.folder.id)
                  setFolderCtx(null)
                }}
              >
                <span>🧹 Dọn sạch {getFolderLabel(folderCtx.folder)}</span>
              </button>
            </>
          )}
        </div>
      )}
    </div>
  )
}
