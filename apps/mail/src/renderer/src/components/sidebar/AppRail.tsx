import React, { useState } from 'react'
import {
  IconBrain,
  IconMail,
  IconCalendar,
  IconUsers,
  IconCheckSquare,
  IconEdit,
} from '../common/MailIcons'

export type AppRailTab = 'brain' | 'mail' | 'calendar' | 'people' | 'todo' | 'notes'

interface AppRailProps {
  activeTab: AppRailTab
  onTabChange: (tab: AppRailTab) => void
  onDropEmailToCalendar?: (emailId: string) => void
  onDropEmailToTodo?: (emailId: string) => void
  onDropEmailToNotes?: (emailId: string) => void
}

function extractDraggedEmailId(e: React.DragEvent): string | null {
  const raw =
    e.dataTransfer.getData('application/x-vuamail-email-id') ||
    e.dataTransfer.getData('text/plain') ||
    ''
  const trimmed = raw.trim()
  return trimmed.startsWith('msg_') || trimmed.startsWith('em_') || trimmed.length > 4
    ? trimmed
    : null
}

export const AppRail: React.FC<AppRailProps> = ({
  activeTab,
  onTabChange,
  onDropEmailToCalendar,
  onDropEmailToTodo,
  onDropEmailToNotes,
}) => {
  const [dropHover, setDropHover] = useState<'calendar' | 'todo' | 'notes' | null>(null)

  const handleDropTarget = (
    target: 'calendar' | 'todo' | 'notes',
    e: React.DragEvent,
    cb?: (emailId: string) => void,
  ) => {
    e.preventDefault()
    setDropHover(null)
    if (!cb) return
    const id = extractDraggedEmailId(e)
    if (id) cb(id)
  }

  return (
    <div className="mail-apprail">
      {/* 1. Email Brain */}
      <button
        type="button"
        className={`apprail-btn ${activeTab === 'brain' ? 'active' : ''}`}
        title="Trí tuệ nhân tạo (Email Brain)"
        onClick={() => onTabChange('brain')}
      >
        <IconBrain size={20} />
      </button>

      {/* 2. Mail (Inbox) */}
      <button
        type="button"
        className={`apprail-btn ${activeTab === 'mail' ? 'active' : ''}`}
        title="Hộp thư (Mail)"
        onClick={() => onTabChange('mail')}
      >
        <IconMail size={20} />
      </button>

      {/* 3. Calendar (G1: thả email để tạo cuộc họp nhanh) */}
      <button
        type="button"
        className={`apprail-btn ${activeTab === 'calendar' ? 'active' : ''} ${dropHover === 'calendar' ? 'is-drop-target' : ''}`}
        title="Lịch biểu (Calendar) — Kéo thả email vào đây để đặt lịch"
        onClick={() => onTabChange('calendar')}
        onDragOver={(e) => {
          e.preventDefault()
          setDropHover('calendar')
        }}
        onDragLeave={() => setDropHover(null)}
        onDrop={(e) => handleDropTarget('calendar', e, onDropEmailToCalendar)}
      >
        <IconCalendar size={20} />
      </button>

      {/* 4. People */}
      <button
        type="button"
        className={`apprail-btn ${activeTab === 'people' ? 'active' : ''}`}
        title="Danh bạ (People)"
        onClick={() => onTabChange('people')}
      >
        <IconUsers size={20} />
      </button>

      {/* 5. To-Do (G1: thả email để tạo công việc nhanh) */}
      <button
        type="button"
        className={`apprail-btn ${activeTab === 'todo' ? 'active' : ''} ${dropHover === 'todo' ? 'is-drop-target' : ''}`}
        title="Việc cần làm (To-Do) — Kéo thả email vào đây để tạo việc"
        onClick={() => onTabChange('todo')}
        onDragOver={(e) => {
          e.preventDefault()
          setDropHover('todo')
        }}
        onDragLeave={() => setDropHover(null)}
        onDrop={(e) => handleDropTarget('todo', e, onDropEmailToTodo)}
      >
        <IconCheckSquare size={20} />
      </button>

      {/* 6. Notes (G2: Sticky Notes) */}
      <button
        type="button"
        className={`apprail-btn ${activeTab === 'notes' ? 'active' : ''} ${dropHover === 'notes' ? 'is-drop-target' : ''}`}
        title="Ghi chú nhanh (Sticky Notes) — Kéo thả email để tạo ghi chú"
        onClick={() => onTabChange('notes')}
        onDragOver={(e) => {
          e.preventDefault()
          setDropHover('notes')
        }}
        onDragLeave={() => setDropHover(null)}
        onDrop={(e) => handleDropTarget('notes', e, onDropEmailToNotes)}
      >
        <IconEdit size={19} />
      </button>
    </div>
  )
}

