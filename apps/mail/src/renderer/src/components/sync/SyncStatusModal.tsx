import React, { useEffect, useState } from 'react'
import type { EmailAccount, SyncProgressEvent, SyncStatus } from '../../../../shared/types'
import {
  IconCheck,
  IconCloudCheck,
  IconRefresh,
  IconSendReceive,
  IconWifiOff,
  IconX,
} from '../common/MailIcons'

export interface SyncLogEntry {
  id: string
  timeIso: string
  phase: SyncProgressEvent['phase']
  accountEmail?: string
  message: string
}

export interface SyncAccountTask {
  accountId: string
  email: string
  provider: string
  state: 'idle' | 'running' | 'completed' | 'error' | 'offline'
  detail: string
  idleActive: boolean
  updatedAtIso?: string
}

interface SyncStatusModalProps {
  isOpen: boolean
  onClose: () => void
  accounts: EmailAccount[]
  syncStatus: SyncStatus | null
  syncProgress: SyncProgressEvent | null
  syncLogs: SyncLogEntry[]
  accountTaskStates: Record<
    string,
    { state: SyncAccountTask['state']; detail: string; updatedAtIso?: string }
  >
  workOffline: boolean
  autoCloseOnComplete: boolean
  onToggleAutoClose: (next: boolean) => void
  onSyncNow: () => void
  onToggleWorkOffline: () => void
  onClearLogs: () => void
}

function formatClock(iso?: string | null): string {
  if (!iso) return 'Chưa có'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return 'Chưa có'
  return d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
}

export const SyncStatusModal: React.FC<SyncStatusModalProps> = ({
  isOpen,
  onClose,
  accounts,
  syncStatus,
  syncProgress,
  syncLogs,
  accountTaskStates,
  workOffline,
  autoCloseOnComplete,
  onToggleAutoClose,
  onSyncNow,
  onToggleWorkOffline,
  onClearLogs,
}) => {
  const [activeTab, setActiveTab] = useState<'tasks' | 'errors'>('tasks')
  const [copiedNotice, setCopiedNotice] = useState(false)

  useEffect(() => {
    if (!isOpen) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isOpen, onClose])

  if (!isOpen) return null

  const isSyncing = Boolean(
    syncStatus?.isSyncing ||
      syncProgress?.phase === 'sending' ||
      syncProgress?.phase === 'receiving',
  )
  const pendingOps = syncProgress?.pendingOpsCount ?? syncStatus?.pendingOpsCount ?? 0
  const idleSet = new Set(syncStatus?.idleActiveAccounts || [])
  const errorLogs = syncLogs.filter((l) => l.phase === 'error')
  const hasError = Boolean(syncStatus?.error || syncProgress?.phase === 'error' || errorLogs.length > 0)

  const totalAccounts = Math.max(accounts.length, syncProgress?.total || 0)
  const completedCount = syncProgress?.completed ?? (isSyncing ? 0 : totalAccounts)
  const progressPercent = workOffline
    ? 0
    : isSyncing
      ? totalAccounts > 0
        ? Math.min(95, Math.max(12, Math.round((completedCount / totalAccounts) * 100)))
        : 35
      : 100

  const tasks: SyncAccountTask[] = accounts.map((acc) => {
    const tracked = accountTaskStates[acc.email]
    const defaultState: SyncAccountTask['state'] = workOffline
      ? 'offline'
      : tracked?.state || (syncStatus?.lastSyncTimeIso ? 'completed' : 'idle')
    const defaultDetail = workOffline
      ? 'Tạm dừng — đang làm việc ngoại tuyến'
      : tracked?.detail ||
        (idleSet.has(acc.id)
          ? 'Đã đồng bộ • Đang lắng nghe thư mới tức thì (IMAP IDLE)'
          : syncStatus?.lastSyncTimeIso
            ? 'Tất cả thư mục đã được cập nhật'
            : 'Sẵn sàng đồng bộ')
    return {
      accountId: acc.id,
      email: acc.email,
      provider: acc.provider,
      state: defaultState,
      detail: defaultDetail,
      idleActive: idleSet.has(acc.id) && !workOffline,
      updatedAtIso: tracked?.updatedAtIso || syncStatus?.lastSyncTimeIso || undefined,
    }
  })

  const handleCopyLogs = async () => {
    const lines = [
      `VuaOffice Mail — Tiến trình Gửi / Nhận (${new Date().toLocaleString('vi-VN')})`,
      `Trạng thái: ${workOffline ? 'Ngoại tuyến' : isSyncing ? 'Đang đồng bộ' : syncStatus?.error ? `Lỗi: ${syncStatus.error}` : 'Hoàn tất'}`,
      `Tác vụ chờ: ${pendingOps}`,
      '--- Chi tiết tài khoản ---',
      ...tasks.map((t) => `[${t.state.toUpperCase()}] ${t.email}: ${t.detail}`),
      '--- Nhật ký gần đây ---',
      ...syncLogs.map(
        (l) => `[${formatClock(l.timeIso)}] [${l.phase}] ${l.accountEmail ? `${l.accountEmail} — ` : ''}${l.message}`,
      ),
    ]
    try {
      await navigator.clipboard.writeText(lines.join('\n'))
      setCopiedNotice(true)
      setTimeout(() => setCopiedNotice(false), 1800)
    } catch {}
  }

  const headerStatusText = workOffline
    ? 'Đang ở chế độ Ngoại tuyến'
    : isSyncing
      ? syncProgress?.message || 'Đang gửi và nhận thư...'
      : syncStatus?.error
        ? `Hoàn tất có lỗi: ${syncStatus.error}`
        : syncProgress?.message || 'Tất cả thư mục đã được cập nhật'

  return (
    <div
      className="mail-sync-modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Tiến trình Gửi / Nhận thư"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="mail-sync-modal">
        {/* Title bar (Outlook Send/Receive Progress) */}
        <div className="mail-sync-modal-header">
          <div className="mail-sync-modal-title-wrap">
            <IconSendReceive size={16} color="var(--accent)" />
            <span className="mail-sync-modal-title">Tiến trình Gửi / Nhận (VuaOffice Mail)</span>
          </div>
          <button
            type="button"
            className="compose-header-icon-btn"
            onClick={onClose}
            title="Đóng (Esc)"
            aria-label="Đóng cửa sổ Tiến trình Gửi / Nhận"
          >
            <IconX size={15} />
          </button>
        </div>

        {/* Overall Progress Summary */}
        <div className="mail-sync-summary">
          <div className="mail-sync-summary-top">
            <div className="mail-sync-summary-status">
              <span
                className={`mail-sync-state-dot ${
                  workOffline
                    ? 'is-offline'
                    : hasError && !isSyncing
                      ? 'is-error'
                      : isSyncing
                        ? 'is-running'
                        : 'is-ok'
                }`}
              />
              <span className="mail-sync-summary-msg" title={headerStatusText}>
                {headerStatusText}
              </span>
            </div>
            <span className="mail-sync-summary-counter">
              {isSyncing
                ? `${completedCount}/${Math.max(1, totalAccounts)} tài khoản`
                : pendingOps > 0
                  ? `${pendingOps} tác vụ chờ`
                  : `${accounts.length} tài khoản`}
            </span>
          </div>

          <div className="mail-sync-progress-track" aria-label="Tiến độ đồng bộ tổng thể">
            <div
              className={`mail-sync-progress-fill ${
                isSyncing ? 'is-active' : hasError ? 'is-error' : workOffline ? 'is-offline' : 'is-done'
              }`}
              style={{ width: `${progressPercent}%` }}
            />
          </div>

          <div className="mail-sync-summary-actions">
            <button
              type="button"
              className="mail-sync-action-btn is-primary"
              disabled={isSyncing || workOffline}
              onClick={onSyncNow}
            >
              <IconRefresh size={13} className={isSyncing ? 'spinning' : ''} />
              <span>{isSyncing ? 'Đang đồng bộ...' : 'Gửi / Nhận tất cả'}</span>
            </button>
            <button
              type="button"
              className={`mail-sync-action-btn ${workOffline ? 'is-offline-active' : ''}`}
              onClick={onToggleWorkOffline}
            >
              {workOffline ? <IconCloudCheck size={13} /> : <IconWifiOff size={13} />}
              <span>{workOffline ? 'Kết nối lại (Trực tuyến)' : 'Làm việc ngoại tuyến'}</span>
            </button>
          </div>
        </div>

        {/* Outlook Tabs: Tasks & Errors/Log */}
        <div className="mail-sync-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'tasks'}
            className={`mail-sync-tab ${activeTab === 'tasks' ? 'active' : ''}`}
            onClick={() => setActiveTab('tasks')}
          >
            Tác vụ ({tasks.length + (pendingOps > 0 ? 1 : 0)})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'errors'}
            className={`mail-sync-tab ${activeTab === 'errors' ? 'active' : ''}`}
            onClick={() => setActiveTab('errors')}
          >
            <span>Lỗi &amp; Nhật ký</span>
            {errorLogs.length > 0 && (
              <span className="mail-sync-tab-badge is-error">{errorLogs.length}</span>
            )}
          </button>
        </div>

        {/* Tab Body */}
        <div className="mail-sync-body">
          {activeTab === 'tasks' ? (
            <div className="mail-sync-task-list">
              {/* Pending Outbox / 2-way IMAP Ops Row */}
              <div className="mail-sync-task-row">
                <div className="mail-sync-task-icon">
                  {pendingOps > 0 ? (
                    <IconRefresh
                      size={14}
                      className={isSyncing && syncProgress?.phase === 'sending' ? 'spinning' : ''}
                      color="var(--accent)"
                    />
                  ) : (
                    <IconCheck size={14} color="var(--mail-success)" />
                  )}
                </div>
                <div className="mail-sync-task-main">
                  <div className="mail-sync-task-name">
                    Hàng đợi Gửi thư &amp; Đồng bộ 2 chiều IMAP
                  </div>
                  <div className="mail-sync-task-detail">
                    {pendingOps > 0
                      ? `Còn ${pendingOps} tác vụ đang chờ đẩy lên máy chủ`
                      : 'Không có thư hoặc tác vụ nào đang chờ xử lý'}
                  </div>
                </div>
                <div className="mail-sync-task-status">
                  <span className={`mail-sync-pill ${pendingOps > 0 ? 'is-running' : 'is-ok'}`}>
                    {pendingOps > 0 ? `${pendingOps} đang chờ` : 'Hoàn tất'}
                  </span>
                </div>
              </div>

              {/* Per-Account Tasks */}
              {tasks.length === 0 ? (
                <div className="mail-sync-empty">
                  Chưa có tài khoản email nào được cấu hình để đồng bộ.
                </div>
              ) : (
                tasks.map((task) => (
                  <div key={task.accountId} className="mail-sync-task-row">
                    <div className="mail-sync-task-icon">
                      {task.state === 'running' ? (
                        <IconRefresh size={14} className="spinning" color="var(--accent)" />
                      ) : task.state === 'error' ? (
                        <span className="mail-sync-error-mark">!</span>
                      ) : task.state === 'offline' ? (
                        <IconWifiOff size={14} color="var(--text-muted)" />
                      ) : (
                        <IconCheck size={14} color="var(--mail-success)" />
                      )}
                    </div>
                    <div className="mail-sync-task-main">
                      <div className="mail-sync-task-name">
                        <span>{task.email}</span>
                        {task.idleActive && (
                          <span className="mail-sync-idle-tag">IMAP IDLE</span>
                        )}
                      </div>
                      <div
                        className={`mail-sync-task-detail ${task.state === 'error' ? 'is-error' : ''}`}
                      >
                        {task.detail}
                      </div>
                    </div>
                    <div className="mail-sync-task-status">
                      <span className={`mail-sync-pill is-${task.state}`}>
                        {task.state === 'running'
                          ? 'Đang nhận'
                          : task.state === 'error'
                            ? 'Lỗi'
                            : task.state === 'offline'
                              ? 'Ngoại tuyến'
                              : task.state === 'completed'
                                ? 'Hoàn tất'
                                : 'Sẵn sàng'}
                      </span>
                      {task.updatedAtIso && (
                        <span className="mail-sync-task-time">{formatClock(task.updatedAtIso)}</span>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          ) : (
            <div className="mail-sync-log-panel">
              <div className="mail-sync-log-toolbar">
                <span className="mail-sync-log-count">
                  {errorLogs.length > 0
                    ? `${errorLogs.length} lỗi • ${syncLogs.length} sự kiện gần nhất`
                    : `Không có lỗi • ${syncLogs.length} sự kiện gần nhất`}
                </span>
                <div style={{ display: 'flex', gap: '6px' }}>
                  <button
                    type="button"
                    className="mail-sync-mini-btn"
                    onClick={() => void handleCopyLogs()}
                  >
                    {copiedNotice ? 'Đã sao chép' : 'Sao chép chi tiết'}
                  </button>
                  {syncLogs.length > 0 && (
                    <button type="button" className="mail-sync-mini-btn" onClick={onClearLogs}>
                      Xoá nhật ký
                    </button>
                  )}
                </div>
              </div>
              {syncLogs.length === 0 ? (
                <div className="mail-sync-empty">
                  Chưa có nhật ký đồng bộ nào trong phiên làm việc hiện tại.
                </div>
              ) : (
                <div className="mail-sync-log-list">
                  {syncLogs.map((entry) => (
                    <div
                      key={entry.id}
                      className={`mail-sync-log-item ${entry.phase === 'error' ? 'is-error' : ''}`}
                    >
                      <span className="mail-sync-log-time">{formatClock(entry.timeIso)}</span>
                      <span className={`mail-sync-log-phase is-${entry.phase}`}>
                        {entry.phase === 'error'
                          ? 'LỖI'
                          : entry.phase === 'sending'
                            ? 'GỬI'
                            : entry.phase === 'receiving'
                              ? 'NHẬN'
                              : 'XONG'}
                      </span>
                      <span className="mail-sync-log-msg">
                        {entry.accountEmail ? <strong>{entry.accountEmail}: </strong> : null}
                        {entry.message}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer (Outlook auto-close option + Close) */}
        <div className="mail-sync-modal-footer">
          <label className="mail-sync-autoclose-label">
            <input
              type="checkbox"
              checked={autoCloseOnComplete}
              onChange={(e) => onToggleAutoClose(e.target.checked)}
            />
            <span>Tự động đóng hộp thoại khi đồng bộ xong</span>
          </label>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <span className="mail-sync-last-time">
              Lần cuối: {formatClock(syncStatus?.lastSyncTimeIso)}
            </span>
            <button type="button" className="mail-sync-action-btn" onClick={onClose}>
              Đóng
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
