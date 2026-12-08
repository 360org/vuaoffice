import React, { useEffect, useMemo, useState } from 'react'
import { parseEml, PstContainerReader } from '@genoffice/mail-engine'
import type {
  EmailAccount,
  ExchangeMigrationFolderOption,
  ExchangeMigrationProgress,
  ExchangeMigrationResult,
  ExchangeMigrationSourceMode,
  ImapEndpointConfig,
  MailboxSanitizeReport,
} from '../../../../shared/types'
import { IconX } from '../common/MailIcons'

interface ImportExportModalProps {
  isOpen: boolean
  initialTab?: 'exchange' | 'eml' | 'pst'
  accounts?: EmailAccount[]
  activeAccountId?: string
  onClose: () => void
  onImportEml: (parsedEmail: any) => void
  onMigrationCompleted?: () => void
}

function parseManualAddressMap(text: string): Record<string, string> {
  const map: Record<string, string> = {}
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) continue
    const sep = line.indexOf('=') >= 0 ? '=' : line.indexOf('->') >= 0 ? '->' : ':'
    const idx = line.indexOf(sep)
    if (idx <= 0) continue
    const left = line.slice(0, idx).trim()
    const right = line.slice(idx + sep.length).trim()
    if (left && right.includes('@')) {
      map[left] = right
    }
  }
  return map
}

export const ImportExportModal: React.FC<ImportExportModalProps> = ({
  isOpen,
  initialTab = 'exchange',
  accounts = [],
  activeAccountId,
  onClose,
  onImportEml,
  onMigrationCompleted,
}) => {
  const [activeTab, setActiveTab] = useState<'exchange' | 'eml' | 'pst'>(initialTab)
  const [emlContent, setEmlContent] = useState('')
  const [statusMsg, setStatusMsg] = useState<string | null>(null)

  // --- Exchange → IMAP Migration Wizard state ---
  const [sourceMode, setSourceMode] = useState<ExchangeMigrationSourceMode>('local_mailbox_to_imap')
  const [useSavedSourceAccount, setUseSavedSourceAccount] = useState(true)
  const [sourceAccountId, setSourceAccountId] = useState('')
  const [sourceServer, setSourceServer] = useState<ImapEndpointConfig>({
    host: 'outlook.office365.com',
    port: 993,
    tls: true,
    user: '',
    pass: '',
    authType: 'password',
  })
  const [sourceFiles, setSourceFiles] = useState<string[]>([])
  const [sourceFolders, setSourceFolders] = useState<ExchangeMigrationFolderOption[]>([])
  const [selectedFolders, setSelectedFolders] = useState<string[]>([])
  const [isScanningFolders, setIsScanningFolders] = useState(false)

  const [useSavedTargetAccount, setUseSavedTargetAccount] = useState(accounts.length > 0)
  const [targetAccountId, setTargetAccountId] = useState('')
  const [targetServer, setTargetServer] = useState<ImapEndpointConfig>({
    host: '',
    port: 993,
    tls: true,
    user: '',
    pass: '',
    authType: 'password',
  })

  const [skipDuplicates, setSkipDuplicates] = useState(true)
  const [preserveFlags, setPreserveFlags] = useState(true)
  const [sanitizeHeaders, setSanitizeHeaders] = useState(true)
  const [manualMapText, setManualMapText] = useState('')
  const [showAdvancedMap, setShowAdvancedMap] = useState(false)

  const [connStatus, setConnStatus] = useState<{ ok: boolean; text: string } | null>(null)
  const [isMigrating, setIsMigrating] = useState(false)
  const [progress, setProgress] = useState<ExchangeMigrationProgress | null>(null)
  const [migrationResult, setMigrationResult] = useState<ExchangeMigrationResult | null>(null)
  const [sanitizeReport, setSanitizeReport] = useState<MailboxSanitizeReport | null>(null)
  const [isSanitizingLocal, setIsSanitizingLocal] = useState(false)
  const [archiveBusy, setArchiveBusy] = useState(false)
  const [exportScope, setExportScope] = useState<'inbox' | 'sent' | 'all'>('inbox')

  useEffect(() => {
    if (!isOpen) return
    setActiveTab(initialTab)
    setStatusMsg(null)
    const defaultAcc =
      accounts.find((a) => a.id === activeAccountId) || accounts[0] || undefined
    if (defaultAcc) {
      setSourceAccountId((prev) => prev || defaultAcc.id)
      setTargetAccountId((prev) => prev || defaultAcc.id)
      setUseSavedTargetAccount(true)
    }
  }, [isOpen, initialTab, accounts, activeAccountId])

  useEffect(() => {
    if (!isOpen || !window.vuaMail?.onMigrateExchangeProgress) return
    return window.vuaMail.onMigrateExchangeProgress((evt) => {
      setProgress(evt)
    })
  }, [isOpen])

  const inputStyle: React.CSSProperties = useMemo(
    () => ({
      width: '100%',
      padding: '6px 8px',
      borderRadius: '4px',
      border: '1px solid var(--border)',
      backgroundColor: 'var(--surface)',
      color: 'var(--text-primary)',
      fontSize: '12px',
      boxSizing: 'border-box',
    }),
    [],
  )

  if (!isOpen) return null

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    const reader = new FileReader()
    if (activeTab === 'eml') {
      reader.onload = (event) => {
        const text = event.target?.result as string
        setEmlContent(text)
        try {
          const parsed = parseEml(text)
          setStatusMsg(
            `Đã nhận diện EML: "${parsed.subject}" từ ${parsed.from.name || parsed.from.address}`,
          )
        } catch {
          setStatusMsg('Lỗi cú pháp EML.')
        }
      }
      reader.readAsText(file)
    } else {
      reader.onload = (event) => {
        const buffer = Buffer.from(event.target?.result as ArrayBuffer)
        const pstReader = new PstContainerReader(buffer)
        if (pstReader.isPstFile()) {
          const folders = pstReader.getFolderTree()
          setStatusMsg(`Nhận diện thành công Outlook PST Container (${folders.length} thư mục).`)
        } else {
          setStatusMsg('File không đúng định dạng chuẩn Outlook PST (!BDN Header).')
        }
      }
      reader.readAsArrayBuffer(file)
    }
  }

  const handleImportMailboxArchive = async () => {
    if (!window.vuaMail?.importMailboxArchive) return
    setArchiveBusy(true)
    setStatusMsg(null)
    try {
      const targetAcc =
        activeAccountId && activeAccountId !== 'all_accounts'
          ? activeAccountId
          : accounts[0]?.id || undefined
      const res = await window.vuaMail.importMailboxArchive({ accountId: targetAcc })
      if (!res.canceled) {
        if (res.error || !res.ok) {
          setStatusMsg(`Lỗi nhập kho lưu trữ: ${res.error || 'Không thể giải mã tệp'}`)
        } else {
          setStatusMsg(
            `Đã nhập ${res.importedCount} thư từ tệp ${res.format?.toUpperCase() || 'ARCHIVE'}.`,
          )
          onMigrationCompleted?.()
        }
      }
    } catch (err: any) {
      setStatusMsg(err?.message || 'Không thể nhập kho lưu trữ email.')
    } finally {
      setArchiveBusy(false)
    }
  }

  const handleExportFolderMbox = async () => {
    if (!window.vuaMail?.exportFolderMbox) return
    setArchiveBusy(true)
    setStatusMsg(null)
    try {
      const targetAcc =
        activeAccountId && activeAccountId !== 'all_accounts'
          ? activeAccountId
          : accounts[0]?.id || 'all_accounts'
      const res = await window.vuaMail.exportFolderMbox(targetAcc, exportScope)
      if (!res.canceled) {
        setStatusMsg(
          res.error || !res.saved
            ? `Lỗi xuất .mbox: ${res.error || 'Chưa lưu tệp'}`
            : `Đã xuất ${res.count} thư ra tệp MBOX chuẩn RFC 4155: ${res.filePath}`,
        )
      }
    } catch (err: any) {
      setStatusMsg(err?.message || 'Không thể xuất tệp MBOX.')
    } finally {
      setArchiveBusy(false)
    }
  }

  const handleCommitImport = () => {
    if (activeTab === 'eml' && emlContent.trim()) {
      try {
        const parsed = parseEml(emlContent)
        onImportEml(parsed)
        setStatusMsg('Import email thành công!')
        setTimeout(() => onClose(), 600)
      } catch {
        setStatusMsg('Lỗi khi lưu email vào database.')
      }
    }
  }

  const handleScanSourceFolders = async () => {
    if (!window.vuaMail?.migrateExchangeListFolders) return
    setIsScanningFolders(true)
    setConnStatus(null)
    try {
      const list = await window.vuaMail.migrateExchangeListFolders(
        useSavedSourceAccount && sourceAccountId
          ? { sourceAccountId }
          : { sourceServer },
      )
      setSourceFolders(list)
      setSelectedFolders(list.map((f) => f.remotePath))
      setConnStatus({
        ok: true,
        text: `Kết nối nguồn thành công — tìm thấy ${list.length} thư mục.`,
      })
    } catch (err: any) {
      setConnStatus({ ok: false, text: err?.message || 'Không thể quét thư mục máy chủ nguồn.' })
    } finally {
      setIsScanningFolders(false)
    }
  }

  const handleTestTargetServer = async () => {
    if (!window.vuaMail?.migrateExchangeTestConn) return
    setConnStatus(null)
    try {
      const res = await window.vuaMail.migrateExchangeTestConn(targetServer)
      setConnStatus({ ok: res.ok, text: res.message })
    } catch (err: any) {
      setConnStatus({ ok: false, text: err?.message || 'Không thể kiểm tra máy chủ IMAP đích.' })
    }
  }

  const handlePickExchangeFiles = async () => {
    if (!window.vuaMail?.migrateExchangePickFiles) return
    const paths = await window.vuaMail.migrateExchangePickFiles()
    if (paths.length > 0) {
      setSourceFiles(paths)
    }
  }

  const handleQuickLocalSanitize = async () => {
    if (!window.vuaMail?.sanitizeMailboxExchange) return
    setIsSanitizingLocal(true)
    setSanitizeReport(null)
    try {
      const report = await window.vuaMail.sanitizeMailboxExchange(sourceAccountId || undefined)
      setSanitizeReport(report)
      onMigrationCompleted?.()
    } catch (err: any) {
      setConnStatus({ ok: false, text: err?.message || 'Không thể làm sạch hộp thư cục bộ.' })
    } finally {
      setIsSanitizingLocal(false)
    }
  }

  const handleStartMigration = async () => {
    if (!window.vuaMail?.migrateExchangeStart) return
    if (sourceMode === 'files_to_imap' && sourceFiles.length === 0) {
      setConnStatus({ ok: false, text: 'Vui lòng chọn ít nhất 1 tệp .eml hoặc .mbox.' })
      return
    }
    if (!useSavedTargetAccount && (!targetServer.host.trim() || !targetServer.user.trim())) {
      setConnStatus({ ok: false, text: 'Vui lòng nhập máy chủ IMAP đích và tài khoản đăng nhập.' })
      return
    }

    setIsMigrating(true)
    setMigrationResult(null)
    setProgress(null)
    setConnStatus(null)
    try {
      const res = await window.vuaMail.migrateExchangeStart({
        mode: sourceMode,
        sourceAccountId:
          sourceMode === 'local_mailbox_to_imap' ||
          (sourceMode === 'exchange_server_to_imap' && useSavedSourceAccount)
            ? sourceAccountId
            : undefined,
        sourceServer:
          sourceMode === 'exchange_server_to_imap' && !useSavedSourceAccount
            ? sourceServer
            : undefined,
        sourceFilePaths: sourceMode === 'files_to_imap' ? sourceFiles : undefined,
        targetAccountId: useSavedTargetAccount ? targetAccountId : undefined,
        targetServer: !useSavedTargetAccount ? targetServer : undefined,
        selectedFolders: selectedFolders.length > 0 ? selectedFolders : undefined,
        skipDuplicates,
        sanitizeExchangeHeaders: sanitizeHeaders,
        explicitAddressMap: parseManualAddressMap(manualMapText),
      })
      setMigrationResult(res)
      if (res.ok) {
        onMigrationCompleted?.()
      }
    } catch (err: any) {
      setConnStatus({ ok: false, text: err?.message || 'Quá trình di chuyển thất bại.' })
    } finally {
      setIsMigrating(false)
    }
  }

  const handleCancelMigration = async () => {
    if (!progress?.jobId || !window.vuaMail?.migrateExchangeCancel) return
    await window.vuaMail.migrateExchangeCancel(progress.jobId)
  }

  const toggleFolderSelection = (remotePath: string) => {
    setSelectedFolders((prev) =>
      prev.includes(remotePath) ? prev.filter((p) => p !== remotePath) : [...prev, remotePath],
    )
  }

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'var(--color-bg-overlay)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 1100,
      }}
    >
      <div
        style={{
          width: activeTab === 'exchange' ? '680px' : '560px',
          maxWidth: '94vw',
          maxHeight: '88vh',
          backgroundColor: 'var(--surface)',
          borderRadius: '8px',
          boxShadow: 'var(--shadow-lg)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          border: '1px solid var(--border)',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '12px 16px',
            backgroundColor: 'var(--surface-subtle)',
            borderBottom: '1px solid var(--border)',
          }}
        >
          <span style={{ fontWeight: 600, fontSize: '14px', color: 'var(--text-primary)' }}>
            Chuyển đổi hộp thư Exchange → IMAP & Import (.eml / .mbox / .pst)
          </span>
          <button
            onClick={onClose}
            style={{
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              color: 'var(--text-muted)',
              display: 'flex',
              alignItems: 'center',
            }}
          >
            <IconX size={16} />
          </button>
        </div>

        <div
          style={{
            padding: '16px',
            display: 'flex',
            flexDirection: 'column',
            gap: '12px',
            overflowY: 'auto',
          }}
        >
          {/* Tab Selection */}
          <div
            style={{
              display: 'flex',
              gap: '8px',
              borderBottom: '1px solid var(--border)',
              paddingBottom: '8px',
            }}
          >
            {(
              [
                { id: 'exchange', label: 'Chuyển Exchange → IMAP' },
                { id: 'eml', label: 'EML (RFC822 MIME)' },
                { id: 'pst', label: 'Outlook PST (.pst)' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                onClick={() => {
                  setActiveTab(tab.id)
                  setStatusMsg(null)
                }}
                style={{
                  background: activeTab === tab.id ? 'var(--accent)' : 'var(--surface-subtle)',
                  color: activeTab === tab.id ? 'var(--mail-on-accent)' : 'var(--text-primary)',
                  border: 'none',
                  borderRadius: '4px',
                  padding: '6px 14px',
                  fontSize: '12px',
                  cursor: 'pointer',
                  fontWeight: 600,
                }}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {activeTab === 'exchange' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div
                style={{
                  padding: '10px 12px',
                  borderRadius: '6px',
                  border: '1px solid var(--border)',
                  backgroundColor: 'var(--surface-subtle)',
                  fontSize: '12px',
                  color: 'var(--text-secondary)',
                  lineHeight: 1.45,
                }}
              >
                Tự động chuẩn hoá địa chỉ nội bộ Exchange (<code>EX:</code>, <code>X.500</code>,{' '}
                <code>LegacyExchangeDN</code>, <code>IMCEAEX-</code> và dấu nháy <code>'...'</code>)
                sang địa chỉ SMTP chuẩn RFC 5322, giữ nguyên tệp đính kèm & trạng thái đọc, chống
                trùng theo <code>Message-ID</code> để bấm <strong>Reply / Reply All</strong> gửi
                thẳng qua IMAP/SMTP không bị lỗi.
              </div>

              {/* Quick 1-click Local Sanitizer */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '10px',
                  padding: '8px 10px',
                  borderRadius: '6px',
                  border: '1px solid var(--border)',
                  backgroundColor: 'var(--surface)',
                }}
              >
                <div style={{ fontSize: '12px', color: 'var(--text-primary)' }}>
                  <strong>Chỉ cần sửa lỗi Reply / Auto-Complete trên máy này?</strong>{' '}
                  <span style={{ color: 'var(--text-muted)' }}>
                    (Dọn sạch địa chỉ Exchange cũ trong SQLite + Danh bạ ngay lập tức)
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleQuickLocalSanitize}
                  disabled={isSanitizingLocal || isMigrating}
                  style={{
                    padding: '5px 10px',
                    borderRadius: '4px',
                    border: '1px solid var(--accent)',
                    backgroundColor: 'var(--surface)',
                    color: 'var(--accent)',
                    fontSize: '11.5px',
                    fontWeight: 600,
                    cursor: isSanitizingLocal || isMigrating ? 'not-allowed' : 'pointer',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {isSanitizingLocal ? 'Đang làm sạch...' : 'Dọn hộp thư cục bộ'}
                </button>
              </div>

              {sanitizeReport && (
                <div
                  style={{
                    padding: '8px 10px',
                    borderRadius: '6px',
                    border: '1px solid var(--mail-brand-green)',
                    backgroundColor: 'var(--mail-brand-green-soft)',
                    color: 'var(--text-primary)',
                    fontSize: '11.5px',
                  }}
                >
                  Đã quét {sanitizeReport.scannedEmails} thư → làm sạch{' '}
                  <strong>{sanitizeReport.cleanedEmails}</strong> thư (
                  {sanitizeReport.resolvedExchangeAddresses + sanitizeReport.cleanedQuotedAddresses}{' '}
                  địa chỉ Exchange/dấu nháy) và <strong>{sanitizeReport.cleanedContacts}</strong>{' '}
                  liên hệ gợi ý.
                </div>
              )}

              {/* Step 1: Source */}
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '8px',
                  padding: '10px 12px',
                  borderRadius: '6px',
                  border: '1px solid var(--border)',
                  backgroundColor: 'var(--surface-subtle)',
                }}
              >
                <div style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-primary)' }}>
                  1. Nguồn dữ liệu hộp thư Exchange / cũ
                </div>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  {(
                    [
                      { id: 'local_mailbox_to_imap', label: 'Hộp thư đang lưu trên GenOffice' },
                      { id: 'exchange_server_to_imap', label: 'Máy chủ Exchange / IMAP cũ' },
                      { id: 'files_to_imap', label: 'Tệp xuất (.eml / .mbox)' },
                    ] as const
                  ).map((m) => (
                    <label
                      key={m.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '5px',
                        fontSize: '12px',
                        color: 'var(--text-primary)',
                        cursor: 'pointer',
                      }}
                    >
                      <input
                        type="radio"
                        name="exchangeSourceMode"
                        checked={sourceMode === m.id}
                        onChange={() => setSourceMode(m.id)}
                      />
                      <span>{m.label}</span>
                    </label>
                  ))}
                </div>

                {sourceMode === 'local_mailbox_to_imap' && (
                  <select
                    value={sourceAccountId}
                    onChange={(e) => setSourceAccountId(e.target.value)}
                    style={inputStyle}
                  >
                    {accounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name} ({acc.email}) — {acc.imapHost || acc.provider}
                      </option>
                    ))}
                  </select>
                )}

                {sourceMode === 'exchange_server_to_imap' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {accounts.length > 0 && (
                      <label
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '6px',
                          fontSize: '12px',
                          color: 'var(--text-primary)',
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={useSavedSourceAccount}
                          onChange={(e) => setUseSavedSourceAccount(e.target.checked)}
                        />
                        <span>Dùng tài khoản Exchange/IMAP đã lưu trên GenOffice</span>
                      </label>
                    )}

                    {useSavedSourceAccount && accounts.length > 0 ? (
                      <select
                        value={sourceAccountId}
                        onChange={(e) => setSourceAccountId(e.target.value)}
                        style={inputStyle}
                      >
                        {accounts.map((acc) => (
                          <option key={acc.id} value={acc.id}>
                            {acc.name} ({acc.email}) — {acc.imapHost || acc.provider}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <div
                        style={{
                          display: 'grid',
                          gridTemplateColumns: '2fr 80px 2fr 2fr',
                          gap: '6px',
                        }}
                      >
                        <input
                          type="text"
                          placeholder="outlook.office365.com"
                          value={sourceServer.host}
                          onChange={(e) =>
                            setSourceServer((s) => ({ ...s, host: e.target.value }))
                          }
                          style={inputStyle}
                        />
                        <input
                          type="number"
                          placeholder="993"
                          value={sourceServer.port}
                          onChange={(e) =>
                            setSourceServer((s) => ({ ...s, port: Number(e.target.value) || 993 }))
                          }
                          style={inputStyle}
                        />
                        <input
                          type="text"
                          placeholder="user@company.com"
                          value={sourceServer.user}
                          onChange={(e) =>
                            setSourceServer((s) => ({ ...s, user: e.target.value }))
                          }
                          style={inputStyle}
                        />
                        <input
                          type="password"
                          placeholder="Mật khẩu / App Password"
                          value={sourceServer.pass || ''}
                          onChange={(e) =>
                            setSourceServer((s) => ({ ...s, pass: e.target.value }))
                          }
                          style={inputStyle}
                        />
                      </div>
                    )}

                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <button
                        type="button"
                        onClick={handleScanSourceFolders}
                        disabled={isScanningFolders || isMigrating}
                        style={{
                          padding: '5px 10px',
                          borderRadius: '4px',
                          border: '1px solid var(--border)',
                          backgroundColor: 'var(--surface)',
                          color: 'var(--text-primary)',
                          fontSize: '11.5px',
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        {isScanningFolders ? 'Đang quét thư mục...' : 'Kiểm tra & quét thư mục nguồn'}
                      </button>
                      {sourceFolders.length > 0 && (
                        <span style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
                          Đã chọn {selectedFolders.length}/{sourceFolders.length} thư mục
                        </span>
                      )}
                    </div>

                    {sourceFolders.length > 0 && (
                      <div
                        style={{
                          display: 'flex',
                          flexWrap: 'wrap',
                          gap: '6px',
                          maxHeight: '84px',
                          overflowY: 'auto',
                          padding: '6px',
                          borderRadius: '4px',
                          border: '1px solid var(--border)',
                          backgroundColor: 'var(--surface)',
                        }}
                      >
                        {sourceFolders.map((f) => (
                          <label
                            key={f.remotePath}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: '4px',
                              fontSize: '11.5px',
                              padding: '2px 6px',
                              borderRadius: '4px',
                              backgroundColor: 'var(--surface-subtle)',
                              color: 'var(--text-primary)',
                              cursor: 'pointer',
                            }}
                          >
                            <input
                              type="checkbox"
                              checked={selectedFolders.includes(f.remotePath)}
                              onChange={() => toggleFolderSelection(f.remotePath)}
                            />
                            <span>{f.remotePath}</span>
                          </label>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {sourceMode === 'files_to_imap' && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      onClick={handlePickExchangeFiles}
                      disabled={isMigrating}
                      style={{
                        padding: '6px 10px',
                        borderRadius: '4px',
                        border: '1px solid var(--border)',
                        backgroundColor: 'var(--surface)',
                        color: 'var(--text-primary)',
                        fontSize: '12px',
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      Chọn tệp .eml / .mbox...
                    </button>
                    <span style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
                      {sourceFiles.length > 0
                        ? `Đã chọn ${sourceFiles.length} tệp`
                        : 'Chưa chọn tệp nào'}
                    </span>
                  </div>
                )}
              </div>

              {/* Step 2: Target IMAP */}
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '8px',
                  padding: '10px 12px',
                  borderRadius: '6px',
                  border: '1px solid var(--border)',
                  backgroundColor: 'var(--surface-subtle)',
                }}
              >
                <div style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-primary)' }}>
                  2. Máy chủ IMAP đích (VD: Stalwart / Dovecot / Mail Server mới)
                </div>
                {accounts.length > 0 && (
                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                      fontSize: '12px',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={useSavedTargetAccount}
                      onChange={(e) => setUseSavedTargetAccount(e.target.checked)}
                    />
                    <span>Đẩy trực tiếp vào tài khoản IMAP đã cấu hình trên GenOffice</span>
                  </label>
                )}

                {useSavedTargetAccount && accounts.length > 0 ? (
                  <select
                    value={targetAccountId}
                    onChange={(e) => setTargetAccountId(e.target.value)}
                    style={inputStyle}
                  >
                    {accounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name} ({acc.email}) — {acc.imapHost || acc.provider}
                      </option>
                    ))}
                  </select>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: '2fr 80px 2fr 2fr',
                        gap: '6px',
                      }}
                    >
                      <input
                        type="text"
                        placeholder="mail.company.vn"
                        value={targetServer.host}
                        onChange={(e) =>
                          setTargetServer((s) => ({ ...s, host: e.target.value }))
                        }
                        style={inputStyle}
                      />
                      <input
                        type="number"
                        placeholder="993"
                        value={targetServer.port}
                        onChange={(e) =>
                          setTargetServer((s) => ({ ...s, port: Number(e.target.value) || 993 }))
                        }
                        style={inputStyle}
                      />
                      <input
                        type="text"
                        placeholder="user@company.vn"
                        value={targetServer.user}
                        onChange={(e) =>
                          setTargetServer((s) => ({ ...s, user: e.target.value }))
                        }
                        style={inputStyle}
                      />
                      <input
                        type="password"
                        placeholder="Mật khẩu IMAP"
                        value={targetServer.pass || ''}
                        onChange={(e) =>
                          setTargetServer((s) => ({ ...s, pass: e.target.value }))
                        }
                        style={inputStyle}
                      />
                    </div>
                    <div>
                      <button
                        type="button"
                        onClick={handleTestTargetServer}
                        disabled={isMigrating}
                        style={{
                          padding: '4px 10px',
                          borderRadius: '4px',
                          border: '1px solid var(--border)',
                          backgroundColor: 'var(--surface)',
                          color: 'var(--text-primary)',
                          fontSize: '11.5px',
                          cursor: 'pointer',
                        }}
                      >
                        Kiểm tra kết nối IMAP đích
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Options */}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', fontSize: '12px' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                  <input
                    type="checkbox"
                    checked={sanitizeHeaders}
                    onChange={(e) => setSanitizeHeaders(e.target.checked)}
                  />
                  <span>Tự động sửa địa chỉ EX:/X.500 & dấu nháy '...'</span>
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                  <input
                    type="checkbox"
                    checked={skipDuplicates}
                    onChange={(e) => setSkipDuplicates(e.target.checked)}
                  />
                  <span>Bỏ qua thư trùng (Message-ID)</span>
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                  <input
                    type="checkbox"
                    checked={preserveFlags}
                    onChange={(e) => setPreserveFlags(e.target.checked)}
                  />
                  <span>Giữ trạng thái Đã đọc / Gắn sao</span>
                </label>
                <button
                  type="button"
                  onClick={() => setShowAdvancedMap((v) => !v)}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: 'var(--accent)',
                    fontSize: '11.5px',
                    cursor: 'pointer',
                    padding: 0,
                  }}
                >
                  {showAdvancedMap ? 'Ẩn bảng ánh xạ tay' : '+ Ánh xạ tay LegacyDN (tuỳ chọn)'}
                </button>
              </div>

              {showAdvancedMap && (
                <textarea
                  rows={3}
                  value={manualMapText}
                  onChange={(e) => setManualMapText(e.target.value)}
                  placeholder="Mỗi dòng 1 cặp, VD:&#10;huentn = huentn@pvtrans.com&#10;/o=ExchangeLabs/.../cn=ducnv = ducnv@vnh.com.vn"
                  style={{ ...inputStyle, fontFamily: 'monospace', fontSize: '11px' }}
                />
              )}

              {connStatus && (
                <div
                  style={{
                    padding: '8px 10px',
                    borderRadius: '6px',
                    border: `1px solid ${connStatus.ok ? 'var(--mail-brand-green)' : 'var(--mail-notice-error-border)'}`,
                    backgroundColor: connStatus.ok
                      ? 'var(--mail-brand-green-soft)'
                      : 'var(--mail-notice-error-bg)',
                    color: connStatus.ok ? 'var(--text-primary)' : 'var(--mail-notice-error-ink)',
                    fontSize: '12px',
                  }}
                >
                  {connStatus.text}
                </div>
              )}

              {progress && (
                <div
                  style={{
                    padding: '10px 12px',
                    borderRadius: '6px',
                    border: '1px solid var(--border)',
                    backgroundColor: 'var(--surface-subtle)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '6px',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      fontSize: '12px',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <span>{progress.message}</span>
                    <strong>{progress.percent}%</strong>
                  </div>
                  <div
                    style={{
                      height: '6px',
                      borderRadius: '999px',
                      backgroundColor: 'var(--border)',
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      style={{
                        width: `${Math.min(100, Math.max(0, progress.percent))}%`,
                        height: '100%',
                        backgroundColor: 'var(--accent)',
                        transition: 'width 150ms ease',
                      }}
                    />
                  </div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                    Đã chuyển: {progress.migratedMessages} • Đã chuẩn hoá địa chỉ:{' '}
                    {progress.sanitizedAddresses} • Bỏ qua trùng: {progress.skippedDuplicates} •
                    Lỗi: {progress.failedMessages}
                  </div>
                </div>
              )}

              {migrationResult && (
                <div
                  style={{
                    padding: '10px 12px',
                    borderRadius: '6px',
                    border: `1px solid ${migrationResult.ok ? 'var(--mail-brand-green)' : 'var(--mail-notice-error-border)'}`,
                    backgroundColor: migrationResult.ok
                      ? 'var(--mail-brand-green-soft)'
                      : 'var(--mail-notice-error-bg)',
                    color: migrationResult.ok
                      ? 'var(--text-primary)'
                      : 'var(--mail-notice-error-ink)',
                    fontSize: '12px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '4px',
                  }}
                >
                  <strong>
                    {migrationResult.cancelled
                      ? 'Đã dừng tiến trình theo yêu cầu.'
                      : migrationResult.ok
                        ? 'Hoàn tất chuyển đổi hộp thư Exchange → IMAP!'
                        : 'Chuyển đổi kết thúc kèm lỗi.'}
                  </strong>
                  <div>
                    Thư mục tạo mới: {migrationResult.foldersCreated} • Thư đã chuyển:{' '}
                    {migrationResult.migratedMessages} • Bỏ qua trùng:{' '}
                    {migrationResult.skippedDuplicates} • Địa chỉ Exchange đã sửa:{' '}
                    {migrationResult.sanitizedAddresses} • Lỗi: {migrationResult.failedMessages}
                  </div>
                  {migrationResult.unresolvedExchange.length > 0 && (
                    <div style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>
                      Lưu ý: {migrationResult.unresolvedExchange.length} địa chỉ nội bộ Exchange
                      chưa có trong danh bạ (VD:{' '}
                      {migrationResult.unresolvedExchange.slice(0, 3).join(', ')}).
                    </div>
                  )}
                  {migrationResult.errors.length > 0 && (
                    <div style={{ fontSize: '11px' }}>
                      Chi tiết lỗi đầu tiên: {migrationResult.errors[0]}
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : activeTab === 'pst' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div
                style={{
                  padding: '12px',
                  borderRadius: '6px',
                  border: '1px solid var(--border)',
                  backgroundColor: 'var(--surface-subtle)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '8px',
                }}
              >
                <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-primary)' }}>
                  Nhập kho lưu trữ Email (.mbox, .olm, .pst, .emltpl)
                </div>
                <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                  Hỗ trợ đọc trực tiếp kho lưu trữ Thunderbird/Apple Mail (.mbox), Outlook for Mac (.olm), Outlook Windows (.pst — nhận diện !BDN & trích xuất nội dung) và mẫu thư (.emltpl).
                </div>
                <div>
                  <button
                    type="button"
                    disabled={archiveBusy}
                    onClick={() => void handleImportMailboxArchive()}
                    style={{
                      padding: '7px 14px',
                      borderRadius: '5px',
                      border: 'none',
                      backgroundColor: 'var(--accent)',
                      color: 'var(--mail-on-accent)',
                      fontSize: '12px',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    {archiveBusy ? 'Đang nhập dữ liệu...' : 'Chọn tệp .mbox / .olm / .pst / .emltpl để nhập'}
                  </button>
                </div>
              </div>

              <div
                style={{
                  padding: '12px',
                  borderRadius: '6px',
                  border: '1px solid var(--border)',
                  backgroundColor: 'var(--surface-subtle)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '8px',
                }}
              >
                <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-primary)' }}>
                  Xuất sao lưu chuẩn MBOX (RFC 4155)
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <select
                    value={exportScope}
                    onChange={(e) => setExportScope(e.target.value as any)}
                    style={{ ...inputStyle, width: '200px' }}
                  >
                    <option value="inbox">Hộp thư đến (Inbox)</option>
                    <option value="sent">Thư đã gửi (Sent)</option>
                    <option value="all">Toàn bộ hộp thư</option>
                  </select>
                  <button
                    type="button"
                    disabled={archiveBusy}
                    onClick={() => void handleExportFolderMbox()}
                    style={{
                      padding: '6px 12px',
                      borderRadius: '5px',
                      border: '1px solid var(--border)',
                      backgroundColor: 'var(--surface)',
                      color: 'var(--text-primary)',
                      fontSize: '12px',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Xuất tệp .mbox
                  </button>
                </div>
              </div>

              {statusMsg && (
                <div
                  style={{
                    padding: '8px 12px',
                    backgroundColor: 'var(--surface-subtle)',
                    borderRadius: '4px',
                    fontSize: '12px',
                    color: 'var(--accent)',
                    fontWeight: 500,
                  }}
                >
                  {statusMsg}
                </div>
              )}
            </div>
          ) : (
            <>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <span style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
                  Chọn file từ máy tính để import vào hộp thư GenOffice Mail:
                </span>
                <input
                  type="file"
                  accept=".eml,.msg"
                  onChange={handleFileUpload}
                  style={{ fontSize: '12px' }}
                />
              </div>

              {activeTab === 'eml' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                    Hoặc dán trực tiếp mã nguồn EML RFC822:
                  </span>
                  <textarea
                    rows={6}
                    value={emlContent}
                    onChange={(e) => setEmlContent(e.target.value)}
                    placeholder="From: sender@example.com&#10;To: recipient@example.com&#10;Subject: Test Email&#10;&#10;Nội dung email..."
                    style={{
                      width: '100%',
                      padding: '8px',
                      borderRadius: '4px',
                      border: '1px solid var(--border)',
                      backgroundColor: 'var(--surface-subtle)',
                      color: 'var(--text-primary)',
                      fontSize: '11px',
                      fontFamily: 'monospace',
                      outline: 'none',
                    }}
                  />
                </div>
              )}

              {statusMsg && (
                <div
                  style={{
                    padding: '8px 12px',
                    backgroundColor: 'var(--surface-subtle)',
                    borderRadius: '4px',
                    fontSize: '12px',
                    color: 'var(--accent)',
                    fontWeight: 500,
                  }}
                >
                  {statusMsg}
                </div>
              )}
            </>
          )}
        </div>

        <div
          style={{
            display: 'flex',
            justifyContent: 'flex-end',
            gap: '8px',
            padding: '12px 16px',
            backgroundColor: 'var(--surface-subtle)',
            borderTop: '1px solid var(--border)',
          }}
        >
          <button
            onClick={onClose}
            style={{
              padding: '6px 14px',
              borderRadius: '4px',
              border: '1px solid var(--border)',
              backgroundColor: 'var(--surface)',
              color: 'var(--text-primary)',
              cursor: 'pointer',
              fontSize: '12px',
            }}
          >
            Đóng
          </button>

          {activeTab === 'exchange' ? (
            isMigrating ? (
              <button
                type="button"
                onClick={handleCancelMigration}
                style={{
                  padding: '6px 14px',
                  borderRadius: '4px',
                  border: '1px solid var(--mail-notice-error-border)',
                  backgroundColor: 'var(--mail-notice-error-bg)',
                  color: 'var(--mail-notice-error-ink)',
                  cursor: 'pointer',
                  fontSize: '12px',
                  fontWeight: 600,
                }}
              >
                Dừng di chuyển
              </button>
            ) : (
              <button
                type="button"
                onClick={handleStartMigration}
                style={{
                  padding: '6px 14px',
                  borderRadius: '4px',
                  border: 'none',
                  backgroundColor: 'var(--accent)',
                  color: 'var(--mail-on-accent)',
                  cursor: 'pointer',
                  fontSize: '12px',
                  fontWeight: 600,
                }}
              >
                Bắt đầu chuyển sang IMAP
              </button>
            )
          ) : activeTab === 'eml' ? (
            <button
              onClick={handleCommitImport}
              disabled={!emlContent.trim()}
              style={{
                padding: '6px 14px',
                borderRadius: '4px',
                border: 'none',
                backgroundColor: emlContent.trim() ? 'var(--accent)' : 'var(--border-strong)',
                color: 'var(--mail-on-accent)',
                cursor: emlContent.trim() ? 'pointer' : 'not-allowed',
                fontSize: '12px',
                fontWeight: 600,
              }}
            >
              Thực hiện Import
            </button>
          ) : null}
        </div>
      </div>
    </div>
  )
}
