import React, { useEffect, useState } from 'react'
import type {
  BrainFactCategory,
  BrainIdentity,
  BrainProfile,
  EmailAccount,
} from '../../../../shared/types'
import { IconPlus, IconRefresh, IconSparkles, IconTrash } from '../common/MailIcons'

interface BrainViewProps {
  activeAccountId: string
  accounts: EmailAccount[]
}

const CATEGORY_LABELS: Record<BrainFactCategory, string> = {
  relationship: 'Mối quan hệ',
  project: 'Chủ đề & Dự án',
  rhythm: 'Nhịp làm việc',
  style: 'Phong cách',
  custom: 'Ghi chú riêng',
}

function formatRelativeTime(iso?: string): string {
  if (!iso) return 'chưa cập nhật'
  const diffSec = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 1000))
  if (diffSec < 60) return 'vừa xong'
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)} phút trước`
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} giờ trước`
  return `${Math.floor(diffSec / 86400)} ngày trước`
}

export const BrainView: React.FC<BrainViewProps> = ({ activeAccountId, accounts }) => {
  const [selectedAccountId, setSelectedAccountId] = useState<string>(() =>
    activeAccountId !== 'all_accounts'
      ? activeAccountId
      : accounts.find((a) => a.isDefault)?.id || accounts[0]?.id || 'acc_primary',
  )
  const [profile, setProfile] = useState<BrainProfile | null>(null)
  const [loading, setLoading] = useState(false)
  const [aiBusy, setAiBusy] = useState(false)
  const [statusMsg, setStatusMsg] = useState<string | null>(null)

  const [newFactText, setNewFactText] = useState('')
  const [newFactCategory, setNewFactCategory] = useState<BrainFactCategory>('custom')
  const [editingIdentity, setEditingIdentity] = useState(false)
  const [identityDraft, setIdentityDraft] = useState<BrainIdentity>({
    name: '',
    role: '',
    company: '',
    languages: '',
    workingHours: '',
    communicationStyle: '',
  })

  useEffect(() => {
    if (activeAccountId !== 'all_accounts') {
      setSelectedAccountId(activeAccountId)
    } else if (accounts.length > 0 && !accounts.some((a) => a.id === selectedAccountId)) {
      setSelectedAccountId(accounts.find((a) => a.isDefault)?.id || accounts[0].id)
    }
  }, [activeAccountId, accounts])

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      if (!window.vuaMail?.getBrainProfile) return
      setLoading(true)
      try {
        const p = await window.vuaMail.getBrainProfile(selectedAccountId)
        if (!cancelled && p) {
          setProfile(p)
          setIdentityDraft(p.identity)
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [selectedAccountId])

  const handleReanalyze = async () => {
    if (!window.vuaMail?.analyzeBrain) return
    setLoading(true)
    setStatusMsg(null)
    try {
      const updated = await window.vuaMail.analyzeBrain(selectedAccountId)
      if (updated) {
        setProfile(updated)
        setIdentityDraft(updated.identity)
        setStatusMsg(`Đã phân tích lại ${updated.analyzedEmailCount} email thật từ hộp thư.`)
      }
    } finally {
      setLoading(false)
    }
  }

  const handleEnrichWithAi = async () => {
    if (!window.vuaMail?.aiChat || !window.vuaMail?.upsertBrainFact || !profile) return
    setAiBusy(true)
    setStatusMsg(null)
    try {
      const contextLines = [
        `Tài khoản: ${profile.identity.name} (${profile.identity.company})`,
        `Số email đã quét: ${profile.analyzedEmailCount}`,
        `Các điểm đã phát hiện:`,
        ...profile.facts.slice(0, 10).map((f) => `- [${f.category}] ${f.text}`),
      ].join('\n')
      const aiSettings = await window.vuaMail.getAiSettings?.()
      if (!aiSettings) {
        setStatusMsg('Chưa cấu hình Genspark AI. Vui lòng thiết lập mô hình AI trong Cài đặt.')
        return
      }
      const res = await window.vuaMail.aiChat({
        settings: aiSettings,
        system:
          'Bạn là trợ lý phân tích hộp thư Genspark AI. Dựa trên dữ liệu thống kê hộp thư bên dưới, hãy rút ra đúng 3 nhận định ngắn gọn (mỗi dòng 1 câu, bắt đầu bằng "- ") về ưu tiên công việc, phong cách giao tiếp hoặc gợi ý tối ưu xử lý email bằng tiếng Việt.',
        user: contextLines,
      })
      const raw = res?.content || ''
      const lines = raw
        .split('\n')
        .map((l: string) => l.replace(/^[-*•\d.)\s]+/, '').trim())
        .filter((l: string) => l.length >= 12)
        .slice(0, 3)

      if (lines.length === 0) {
        setStatusMsg('Genspark AI chưa trả về nhận định mới. Hãy kiểm tra cấu hình AI trong Cài đặt.')
        return
      }
      let latest: BrainProfile | null = profile
      for (const line of lines) {
        latest = await window.vuaMail.upsertBrainFact(selectedAccountId, {
          category: 'style',
          text: line,
          source: 'ai',
        })
      }
      if (latest) setProfile(latest)
      setStatusMsg(`Genspark AI đã bổ sung ${lines.length} nhận định mới vào Email Brain.`)
    } catch (err: any) {
      setStatusMsg(`Không gọi được Genspark AI: ${err?.message || 'kiểm tra kết nối AI'}`)
    } finally {
      setAiBusy(false)
    }
  }

  const handleAddFact = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newFactText.trim() || !window.vuaMail?.upsertBrainFact) return
    const updated = await window.vuaMail.upsertBrainFact(selectedAccountId, {
      category: newFactCategory,
      text: newFactText.trim(),
      source: 'manual',
    })
    if (updated) {
      setProfile(updated)
      setNewFactText('')
    }
  }

  const handleDeleteFact = async (factId: string) => {
    if (!window.vuaMail?.deleteBrainFact) return
    const updated = await window.vuaMail.deleteBrainFact(selectedAccountId, factId)
    if (updated) setProfile(updated)
  }

  const handleSaveIdentity = async () => {
    if (!window.vuaMail?.updateBrainIdentity) return
    const updated = await window.vuaMail.updateBrainIdentity(selectedAccountId, identityDraft)
    if (updated) {
      setProfile(updated)
      setEditingIdentity(false)
      setStatusMsg('Đã lưu hồ sơ nhận diện cá nhân.')
    }
  }

  const activeAcc = accounts.find((a) => a.id === selectedAccountId)

  const identityFields: Array<{ key: keyof BrainIdentity; label: string }> = [
    { key: 'name', label: 'Tên hiển thị' },
    { key: 'role', label: 'Vai trò / Chức danh' },
    { key: 'company', label: 'Tổ chức / Công ty' },
    { key: 'languages', label: 'Ngôn ngữ sử dụng' },
    { key: 'workingHours', label: 'Nhịp & khung giờ làm việc' },
    { key: 'communicationStyle', label: 'Phong cách giao tiếp' },
  ]

  return (
    <div className="brain-container">
      <div className="brain-scroll-area">
        {/* Header */}
        <div className="brain-header">
          <div className="brain-header-main">
            <h1 className="brain-title">Email Brain</h1>
            <div className="brain-subtitle">
              Phân tích ngữ cảnh thật từ hộp thư {activeAcc ? `${activeAcc.name} (${activeAcc.email})` : 'của bạn'}
            </div>
          </div>
          <div className="brain-badge-group" style={{ flexWrap: 'wrap', gap: '8px' }}>
            {accounts.length > 1 && (
              <select
                value={selectedAccountId}
                onChange={(e) => setSelectedAccountId(e.target.value)}
                aria-label="Chọn tài khoản phân tích Email Brain"
                style={{
                  padding: '5px 10px',
                  borderRadius: '6px',
                  border: '1px solid var(--border)',
                  backgroundColor: 'var(--surface)',
                  color: 'var(--text)',
                  fontSize: '12px',
                }}
              >
                {accounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.email}
                  </option>
                ))}
              </select>
            )}
            <span className="brain-badge highlight">
              {profile ? `${profile.facts.length} ghi nhận` : 'Đang tải...'}
            </span>
            <span className="brain-badge">
              cập nhật {formatRelativeTime(profile?.updatedAtIso)}
            </span>
            <button
              type="button"
              onClick={handleReanalyze}
              disabled={loading}
              className="ribbon-btn"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                padding: '5px 10px',
                borderRadius: '6px',
                border: '1px solid var(--border)',
                backgroundColor: 'var(--surface)',
                color: 'var(--text)',
                fontSize: '12px',
                cursor: 'pointer',
              }}
            >
              <IconRefresh size={13} />
              <span>{loading ? 'Đang quét...' : 'Phân tích lại'}</span>
            </button>
            <button
              type="button"
              onClick={handleEnrichWithAi}
              disabled={aiBusy || !profile}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                padding: '5px 10px',
                borderRadius: '6px',
                border: '1px solid var(--mail-primary-blue)',
                backgroundColor: 'var(--mail-primary-blue-soft)',
                color: 'var(--mail-primary-blue)',
                fontSize: '12px',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              <IconSparkles size={13} />
              <span>{aiBusy ? 'VuaAI đang suy luận...' : 'Làm giàu bằng Genspark AI'}</span>
            </button>
          </div>
        </div>

        {statusMsg && (
          <div
            style={{
              padding: '8px 12px',
              marginBottom: '12px',
              borderRadius: '6px',
              backgroundColor: 'var(--mail-primary-blue-soft)',
              color: 'var(--mail-primary-blue)',
              fontSize: '12.5px',
            }}
          >
            {statusMsg}
          </div>
        )}

        {/* Facts Card */}
        <div className="brain-card hero-card">
          <div className="brain-card-title">Tri thức & Ngữ cảnh đã học từ hộp thư thật</div>
          {profile && profile.facts.length > 0 ? (
            <ul className="brain-facts-list">
              {profile.facts.map((fact) => (
                <li
                  key={fact.id}
                  className="brain-fact-item"
                  style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '10px' }}
                >
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', flex: 1 }}>
                    <span className="brain-bullet">•</span>
                    <div>
                      <span
                        style={{
                          fontSize: '10.5px',
                          fontWeight: 600,
                          padding: '1px 6px',
                          borderRadius: '4px',
                          marginRight: '6px',
                          backgroundColor:
                            fact.source === 'ai'
                              ? 'var(--mail-cat-purple-soft)'
                              : fact.source === 'manual'
                                ? 'var(--mail-cat-green-soft)'
                                : 'var(--mail-primary-blue-soft)',
                          color:
                            fact.source === 'ai'
                              ? 'var(--mail-cat-purple)'
                              : fact.source === 'manual'
                                ? 'var(--mail-cat-green)'
                                : 'var(--mail-primary-blue)',
                        }}
                      >
                        {CATEGORY_LABELS[fact.category] || fact.category}
                      </span>
                      <span>{fact.text}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteFact(fact.id)}
                    title="Xoá ghi nhận này"
                    style={{
                      background: 'none',
                      border: 'none',
                      cursor: 'pointer',
                      color: 'var(--text-muted)',
                      padding: '2px',
                      flexShrink: 0,
                    }}
                  >
                    <IconTrash size={13} />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <div style={{ fontSize: '13px', color: 'var(--text-muted)', padding: '8px 0' }}>
              Chưa có dữ liệu phân tích. Hãy bấm "Phân tích lại" hoặc thêm ghi chú ngữ cảnh bên dưới.
            </div>
          )}

          {/* Add manual fact */}
          <form
            onSubmit={handleAddFact}
            style={{
              display: 'flex',
              gap: '8px',
              marginTop: '12px',
              paddingTop: '12px',
              borderTop: '1px solid var(--border)',
            }}
          >
            <select
              value={newFactCategory}
              onChange={(e) => setNewFactCategory(e.target.value as BrainFactCategory)}
              style={{
                padding: '6px 8px',
                borderRadius: '6px',
                border: '1px solid var(--border)',
                backgroundColor: 'var(--surface)',
                color: 'var(--text)',
                fontSize: '12px',
              }}
            >
              {Object.entries(CATEGORY_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={newFactText}
              onChange={(e) => setNewFactText(e.target.value)}
              placeholder="Thêm quy tắc hoặc ngữ cảnh cho VuaAI (VD: Luôn chào 'Kính gửi Quý đối tác'...)"
              style={{
                flex: 1,
                padding: '6px 10px',
                borderRadius: '6px',
                border: '1px solid var(--border)',
                backgroundColor: 'var(--surface)',
                color: 'var(--text)',
                fontSize: '12.5px',
              }}
            />
            <button
              type="submit"
              disabled={!newFactText.trim()}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
                padding: '6px 12px',
                borderRadius: '6px',
                border: 'none',
                backgroundColor: 'var(--mail-primary-blue)',
                color: 'var(--surface)',
                fontSize: '12px',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              <IconPlus size={13} />
              <span>Thêm</span>
            </button>
          </form>

          <div className="brain-card-footer">
            <span className="brain-read-count">
              Đã quét trực tiếp {profile?.analyzedEmailCount ?? 0} email cục bộ của tài khoản này
            </span>
          </div>
        </div>

        {/* Identity Section */}
        <div
          className="brain-section-title"
          style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
        >
          <span>Hồ sơ nhận diện & Phong cách gửi thư</span>
          {!editingIdentity ? (
            <button
              type="button"
              onClick={() => setEditingIdentity(true)}
              style={{
                padding: '4px 10px',
                borderRadius: '5px',
                border: '1px solid var(--border)',
                backgroundColor: 'var(--surface)',
                color: 'var(--text)',
                fontSize: '12px',
                cursor: 'pointer',
              }}
            >
              Chỉnh sửa hồ sơ
            </button>
          ) : (
            <div style={{ display: 'flex', gap: '6px' }}>
              <button
                type="button"
                onClick={() => {
                  if (profile) setIdentityDraft(profile.identity)
                  setEditingIdentity(false)
                }}
                style={{
                  padding: '4px 10px',
                  borderRadius: '5px',
                  border: '1px solid var(--border)',
                  backgroundColor: 'var(--surface)',
                  color: 'var(--text)',
                  fontSize: '12px',
                  cursor: 'pointer',
                }}
              >
                Huỷ
              </button>
              <button
                type="button"
                onClick={handleSaveIdentity}
                style={{
                  padding: '4px 12px',
                  borderRadius: '5px',
                  border: 'none',
                  backgroundColor: 'var(--mail-primary-blue)',
                  color: 'var(--surface)',
                  fontSize: '12px',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Lưu hồ sơ
              </button>
            </div>
          )}
        </div>

        <div className="brain-identity-grid">
          {identityFields.map((field) => (
            <div key={field.key} className="brain-card identity-card">
              <div className="identity-label">{field.label}</div>
              {editingIdentity ? (
                <input
                  type="text"
                  value={identityDraft[field.key]}
                  onChange={(e) =>
                    setIdentityDraft((prev) => ({ ...prev, [field.key]: e.target.value }))
                  }
                  style={{
                    width: '100%',
                    padding: '6px 8px',
                    borderRadius: '5px',
                    border: '1px solid var(--border)',
                    backgroundColor: 'var(--surface)',
                    color: 'var(--text)',
                    fontSize: '12.5px',
                  }}
                />
              ) : (
                <div className="identity-value">
                  {profile?.identity[field.key] || 'Chưa cập nhật'}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
