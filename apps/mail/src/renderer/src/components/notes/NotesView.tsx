import React, { useEffect, useMemo, useState } from 'react'
import type { MailNote } from '../../../../shared/types'
import { IconPin, IconEdit, IconTrash } from '../common/MailIcons'

type MailNoteColor = NonNullable<MailNote['color']>

interface NotesViewProps {
  onOpenEmailById?: (emailId: string) => void
}

const NOTE_COLORS: { id: MailNoteColor; label: string; swatchClass: string }[] = [
  { id: 'yellow', label: 'Vàng', swatchClass: 'is-yellow' },
  { id: 'blue', label: 'Xanh dương', swatchClass: 'is-blue' },
  { id: 'green', label: 'Xanh lá', swatchClass: 'is-green' },
  { id: 'rose', label: 'Hồng', swatchClass: 'is-pink' },
  { id: 'purple', label: 'Tím', swatchClass: 'is-purple' },
]

export const NotesView: React.FC<NotesViewProps> = ({ onOpenEmailById }) => {
  const [notes, setNotes] = useState<MailNote[]>([])
  const [search, setSearch] = useState('')
  const [colorFilter, setColorFilter] = useState<MailNoteColor | 'all'>('all')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [titleInput, setTitleInput] = useState('')
  const [contentInput, setContentInput] = useState('')
  const [colorInput, setColorInput] = useState<MailNoteColor>('yellow')
  const [tagsInput, setTagsInput] = useState('')
  const [pinnedInput, setPinnedInput] = useState(false)
  const [saving, setSaving] = useState(false)

  const loadNotes = async () => {
    if (!window.vuaMail?.getNotes) return
    const list = await window.vuaMail.getNotes()
    setNotes(list || [])
  }

  useEffect(() => {
    void loadNotes()
  }, [])

  const filteredNotes = useMemo(() => {
    const q = search.trim().toLowerCase()
    return notes
      .filter((n) => (colorFilter === 'all' ? true : n.color === colorFilter))
      .filter((n) => {
        if (!q) return true
        return (
          (n.title || '').toLowerCase().includes(q) ||
          (n.content || '').toLowerCase().includes(q) ||
          (n.tags || []).some((t) => t.toLowerCase().includes(q))
        )
      })
      .sort((a, b) => {
        if (Boolean(a.isPinned) !== Boolean(b.isPinned)) return a.isPinned ? -1 : 1
        return new Date(b.updatedAtIso).getTime() - new Date(a.updatedAtIso).getTime()
      })
  }, [notes, search, colorFilter])

  const resetForm = () => {
    setEditingId(null)
    setTitleInput('')
    setContentInput('')
    setColorInput('yellow')
    setTagsInput('')
    setPinnedInput(false)
  }

  const startEdit = (note: MailNote) => {
    setEditingId(note.id)
    setTitleInput(note.title)
    setContentInput(note.content)
    setColorInput(note.color || 'yellow')
    setTagsInput((note.tags || []).join(', '))
    setPinnedInput(Boolean(note.isPinned))
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!titleInput.trim() && !contentInput.trim()) return
    if (!window.vuaMail?.upsertNote) return
    setSaving(true)
    try {
      const now = new Date().toISOString()
      const existing = editingId ? notes.find((n) => n.id === editingId) : undefined
      const tags = tagsInput
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean)
      const note: MailNote = {
        id: existing?.id || `note_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        title: titleInput.trim() || 'Ghi chú nhanh',
        content: contentInput,
        color: colorInput,
        isPinned: pinnedInput,
        tags,
        sourceEmailId: existing?.sourceEmailId,
        updatedAtIso: now,
      }
      await window.vuaMail.upsertNote(note)
      await loadNotes()
      resetForm()
    } finally {
      setSaving(false)
    }
  }

  const handleTogglePin = async (note: MailNote) => {
    if (!window.vuaMail?.upsertNote) return
    await window.vuaMail.upsertNote({
      ...note,
      isPinned: !note.isPinned,
      updatedAtIso: new Date().toISOString(),
    })
    await loadNotes()
  }

  const handleDelete = async (id: string) => {
    if (!window.vuaMail?.deleteNote) return
    await window.vuaMail.deleteNote(id)
    if (editingId === id) resetForm()
    await loadNotes()
  }

  return (
    <div className="mail-notes-view">
      <div className="mail-notes-header">
        <div>
          <h2 className="mail-notes-title">📝 Ghi chú (Sticky Notes)</h2>
          <p className="mail-notes-sub">
            Lưu nhanh ý tưởng, đoạn trích từ thư và phân loại theo màu sắc
          </p>
        </div>
        <div className="mail-notes-filters">
          <input
            type="text"
            className="mail-inline-input"
            placeholder="Tìm ghi chú hoặc thẻ..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select
            className="mail-inline-input"
            aria-label="Lọc màu ghi chú"
            value={colorFilter}
            onChange={(e) => setColorFilter(e.target.value as MailNoteColor | 'all')}
          >
            <option value="all">Tất cả màu</option>
            {NOTE_COLORS.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="mail-notes-layout">
        <form className="mail-notes-editor" onSubmit={(e) => void handleSave(e)}>
          <div className="mail-notes-editor-title">
            {editingId ? 'Chỉnh sửa ghi chú' : 'Tạo ghi chú mới'}
          </div>
          <input
            type="text"
            className="mail-inline-input"
            placeholder="Tiêu đề ghi chú..."
            value={titleInput}
            onChange={(e) => setTitleInput(e.target.value)}
          />
          <textarea
            className="mail-notes-textarea"
            rows={6}
            placeholder="Nội dung ghi chú..."
            value={contentInput}
            onChange={(e) => setContentInput(e.target.value)}
          />
          <input
            type="text"
            className="mail-inline-input"
            placeholder="Thẻ (cách nhau bằng dấu phẩy: dự án, khách hàng...)"
            value={tagsInput}
            onChange={(e) => setTagsInput(e.target.value)}
          />
          <div className="mail-notes-editor-row">
            <div className="mail-notes-color-picker">
              {NOTE_COLORS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className={`mail-note-swatch ${c.swatchClass}${colorInput === c.id ? ' is-active' : ''}`}
                  title={c.label}
                  onClick={() => setColorInput(c.id)}
                />
              ))}
            </div>
            <label style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '12px' }}>
              <input
                type="checkbox"
                checked={pinnedInput}
                onChange={(e) => setPinnedInput(e.target.checked)}
              />
              <span>Ghim lên đầu</span>
            </label>
          </div>
          <div className="mail-notes-editor-actions">
            {editingId && (
              <button type="button" className="mail-banner-btn" onClick={resetForm}>
                Huỷ sửa
              </button>
            )}
            <button type="submit" className="mail-primary-btn" disabled={saving}>
              {saving ? 'Đang lưu...' : editingId ? 'Cập nhật ghi chú' : 'Lưu ghi chú'}
            </button>
          </div>
        </form>

        <div className="mail-notes-grid">
          {filteredNotes.length === 0 ? (
            <div className="mail-notes-empty">
              Chưa có ghi chú nào. Hãy tạo ghi chú mới hoặc bấm 📝 ngay trên thanh đọc thư để lưu từ email.
            </div>
          ) : (
            filteredNotes.map((note) => (
              <div key={note.id} className={`mail-note-card is-${note.color || 'yellow'}`}>
                <div className="mail-note-card-head">
                  <strong>{note.title || 'Ghi chú nhanh'}</strong>
                  <div className="mail-note-card-actions">
                    <button
                      type="button"
                      className="mail-note-icon-btn"
                      title={note.isPinned ? 'Bỏ ghim' : 'Ghim lên đầu'}
                      onClick={() => void handleTogglePin(note)}
                    >
                      <IconPin size={13} active={Boolean(note.isPinned)} />
                    </button>
                    <button
                      type="button"
                      className="mail-note-icon-btn"
                      title="Sửa ghi chú"
                      onClick={() => startEdit(note)}
                    >
                      <IconEdit size={13} />
                    </button>
                    <button
                      type="button"
                      className="mail-note-icon-btn"
                      title="Xoá ghi chú"
                      onClick={() => void handleDelete(note.id)}
                    >
                      <IconTrash size={13} />
                    </button>
                  </div>
                </div>
                <div className="mail-note-card-body">{note.content}</div>
                {note.tags && note.tags.length > 0 && (
                  <div className="mail-note-tags">
                    {note.tags.map((t) => (
                      <span key={t} className="mail-note-tag">
                        #{t}
                      </span>
                    ))}
                  </div>
                )}
                <div className="mail-note-card-foot">
                  <span>{new Date(note.updatedAtIso).toLocaleString('vi-VN')}</span>
                  {note.sourceEmailId && onOpenEmailById && (
                    <button
                      type="button"
                      className="mail-note-link-btn"
                      onClick={() => onOpenEmailById(note.sourceEmailId!)}
                    >
                      Mở thư gốc →
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  )
}
