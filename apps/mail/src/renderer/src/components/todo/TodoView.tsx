import React, { useEffect, useState } from 'react'
import type { TodoItem, TodoRecurrence } from '../../../../shared/types'
import { computeNextTodoRecurrence } from '../../../../shared/mail-batch24-utils'
import {
  IconCheckSquare,
  IconStar,
  IconClock,
  IconCheckCircle,
  IconTrash,
  IconCalendar,
  IconFileText,
  IconPlus,
  IconMail,
} from '../common/MailIcons'

interface TodoViewProps {
  activeAccountId: string
  onOpenEmail?: (emailId: string) => void
  refreshTick?: number
}

export const TodoView: React.FC<TodoViewProps> = ({
  activeAccountId,
  onOpenEmail,
  refreshTick = 0,
}) => {
  const [tasks, setTasks] = useState<TodoItem[]>([])
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null)
  const [filter, setFilter] = useState<'all' | 'pending' | 'completed' | 'important' | 'email'>('all')
  const [newTitle, setNewTitle] = useState('')
  const [newDueDate, setNewDueDate] = useState('')
  const [searchQuery, setSearchQuery] = useState('')
  const [newSubtaskTitle, setNewSubtaskTitle] = useState('')

  const loadTasks = async () => {
    if (!window.vuaMail?.getTodos) return
    const list = await window.vuaMail.getTodos(activeAccountId)
    setTasks(list)
    setSelectedTaskId((prev) =>
      prev && list.some((t) => t.id === prev) ? prev : list[0]?.id || null,
    )
  }

  useEffect(() => {
    void loadTasks()
  }, [activeAccountId, refreshTick])

  const selectedTask = tasks.find((t) => t.id === selectedTaskId) || null

  const filteredTasks = tasks.filter((t) => {
    if (filter === 'pending' && t.isCompleted) return false
    if (filter === 'completed' && !t.isCompleted) return false
    if (filter === 'important' && t.priority !== 'high' && t.category !== 'urgent') return false
    if (filter === 'email' && !t.sourceEmailId) return false
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase()
      return t.title.toLowerCase().includes(q) || Boolean(t.notes?.toLowerCase().includes(q))
    }
    return true
  })

  const persistTaskUpdate = async (updated: Partial<TodoItem> & { id: string; title: string }) => {
    setTasks((prev) => prev.map((t) => (t.id === updated.id ? { ...t, ...updated } : t)))
    if (window.vuaMail?.upsertTodo) {
      const saved = await window.vuaMail.upsertTodo(updated)
      setTasks((prev) => prev.map((t) => (t.id === saved.id ? saved : t)))
    }
  }

  const handleToggleComplete = async (task: TodoItem, e: React.MouseEvent) => {
    e.stopPropagation()
    const nextCompleted = !task.isCompleted
    await persistTaskUpdate({ ...task, isCompleted: nextCompleted })
    // G2: Tự động tạo kỳ lặp kế tiếp khi hoàn thành task lặp lại
    if (nextCompleted && task.recurrence && task.recurrence !== 'none' && window.vuaMail?.upsertTodo) {
      const nextDue = computeNextTodoRecurrence(task.dueDateIso, task.recurrence)
      if (nextDue) {
        const nextItem = await window.vuaMail.upsertTodo({
          accountId: task.accountId,
          title: task.title,
          dueDateIso: nextDue,
          priority: task.priority,
          isCompleted: false,
          category: task.category,
          notes: task.notes,
          recurrence: task.recurrence,
          colorTag: task.colorTag,
          subtasks: (task.subtasks || []).map((st) => ({ ...st, done: false })),
        })
        setTasks((prev) => [nextItem, ...prev])
      }
    }
  }

  const handleAddTask = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newTitle.trim() || !window.vuaMail?.upsertTodo) return
    const created = await window.vuaMail.upsertTodo({
      accountId: activeAccountId !== 'all_accounts' ? activeAccountId : undefined,
      title: newTitle.trim(),
      dueDateIso: newDueDate || new Date().toISOString().split('T')[0],
      priority: 'normal',
      isCompleted: false,
      category: 'work',
      notes: '',
    })
    setTasks((prev) => [created, ...prev])
    setSelectedTaskId(created.id)
    setNewTitle('')
    setNewDueDate('')
  }

  const handleDeleteTask = async (id: string) => {
    if (window.vuaMail?.deleteTodo) {
      await window.vuaMail.deleteTodo(id)
    }
    setTasks((prev) => {
      const next = prev.filter((t) => t.id !== id)
      if (selectedTaskId === id) {
        setSelectedTaskId(next[0]?.id || null)
      }
      return next
    })
  }

  const navItemStyle = (active: boolean): React.CSSProperties => ({
    cursor: 'pointer',
    padding: '8px 12px',
    borderRadius: '6px',
    fontSize: '12.5px',
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: active ? 'var(--mail-primary-blue-soft)' : 'transparent',
    color: active ? 'var(--mail-primary-blue)' : 'var(--text)',
    fontWeight: active ? 600 : 400,
  })

  return (
    <div
      style={{
        display: 'flex',
        flex: 1,
        height: '100%',
        overflow: 'hidden',
        backgroundColor: 'var(--surface)',
      }}
    >
      {/* Sidebar */}
      <div
        style={{
          width: '230px',
          borderRight: '1px solid var(--border)',
          backgroundColor: 'var(--surface-subtle)',
          display: 'flex',
          flexDirection: 'column',
          padding: '16px 10px',
          gap: '6px',
          flexShrink: 0,
        }}
      >
        <div
          style={{
            fontSize: '11px',
            fontWeight: 700,
            color: 'var(--text-muted)',
            padding: '4px 8px',
            textTransform: 'uppercase',
            letterSpacing: '0.5px',
          }}
        >
          To Do & Email gắn cờ
        </div>

        <div onClick={() => setFilter('all')} style={navItemStyle(filter === 'all')}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <IconCheckSquare size={15} color="var(--mail-primary-blue)" />
            <span>Tất cả công việc</span>
          </div>
          <span style={{ fontSize: '11px', opacity: 0.8 }}>{tasks.length}</span>
        </div>

        <div onClick={() => setFilter('email')} style={navItemStyle(filter === 'email')}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <IconMail size={15} color="var(--mail-cat-orange)" />
            <span>Email gắn cờ</span>
          </div>
          <span style={{ fontSize: '11px', opacity: 0.8 }}>
            {tasks.filter((t) => Boolean(t.sourceEmailId)).length}
          </span>
        </div>

        <div onClick={() => setFilter('important')} style={navItemStyle(filter === 'important')}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <IconStar size={15} active />
            <span>Quan trọng & Khẩn</span>
          </div>
          <span style={{ fontSize: '11px', opacity: 0.8 }}>
            {tasks.filter((t) => t.priority === 'high' || t.category === 'urgent').length}
          </span>
        </div>

        <div onClick={() => setFilter('pending')} style={navItemStyle(filter === 'pending')}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <IconClock size={15} color="var(--text-secondary)" />
            <span>Đang thực hiện</span>
          </div>
          <span style={{ fontSize: '11px', opacity: 0.8 }}>
            {tasks.filter((t) => !t.isCompleted).length}
          </span>
        </div>

        <div onClick={() => setFilter('completed')} style={navItemStyle(filter === 'completed')}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <IconCheckCircle size={15} color="var(--mail-cat-green)" />
            <span>Đã hoàn thành</span>
          </div>
          <span style={{ fontSize: '11px', opacity: 0.8 }}>
            {tasks.filter((t) => t.isCompleted).length}
          </span>
        </div>
      </div>

      {/* Main Task List */}
      <div
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          borderRight: '1px solid var(--border)',
          minWidth: 0,
        }}
      >
        <div
          style={{
            padding: '14px 18px',
            borderBottom: '1px solid var(--border)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '12px',
          }}
        >
          <div style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text)' }}>
            Danh sách công việc ({filteredTasks.length})
          </div>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Tìm công việc..."
            style={{
              width: '210px',
              padding: '6px 10px',
              borderRadius: '6px',
              border: '1px solid var(--border)',
              backgroundColor: 'var(--surface-subtle)',
              color: 'var(--text)',
              fontSize: '12.5px',
            }}
          />
        </div>

        {/* Add Task Form */}
        <form
          onSubmit={handleAddTask}
          style={{
            padding: '12px 18px',
            borderBottom: '1px solid var(--border)',
            display: 'flex',
            gap: '8px',
            alignItems: 'center',
            backgroundColor: 'var(--surface-subtle)',
          }}
        >
          <input
            type="text"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="Thêm việc cần làm mới và nhấn Enter..."
            style={{
              flex: 1,
              padding: '7px 12px',
              borderRadius: '6px',
              border: '1px solid var(--border)',
              backgroundColor: 'var(--surface)',
              color: 'var(--text)',
              fontSize: '13px',
            }}
          />
          <input
            type="date"
            value={newDueDate}
            onChange={(e) => setNewDueDate(e.target.value)}
            title="Hạn hoàn thành"
            style={{
              padding: '6px 8px',
              borderRadius: '6px',
              border: '1px solid var(--border)',
              backgroundColor: 'var(--surface)',
              color: 'var(--text)',
              fontSize: '12px',
            }}
          />
          <button
            type="submit"
            disabled={!newTitle.trim()}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              padding: '7px 14px',
              borderRadius: '6px',
              border: 'none',
              backgroundColor: 'var(--mail-primary-blue)',
              color: 'var(--surface)',
              fontWeight: 600,
              fontSize: '12.5px',
              cursor: 'pointer',
            }}
          >
            <IconPlus size={14} />
            <span>Thêm</span>
          </button>
        </form>

        {/* List items */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '10px 14px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
          {filteredTasks.length === 0 ? (
            <div
              style={{
                textAlign: 'center',
                padding: '40px 20px',
                color: 'var(--text-muted)',
                fontSize: '13px',
              }}
            >
              Không có công việc nào trong mục này. Gắn cờ bất kỳ email nào hoặc thêm công việc mới ở trên.
            </div>
          ) : (
            filteredTasks.map((task) => {
              const isSelected = task.id === selectedTaskId
              return (
                <div
                  key={task.id}
                  onClick={() => setSelectedTaskId(task.id)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px',
                    padding: '10px 12px',
                    borderRadius: '8px',
                    cursor: 'pointer',
                    border: `1px solid ${isSelected ? 'var(--mail-primary-blue)' : 'var(--border)'}`,
                    backgroundColor: isSelected ? 'var(--mail-primary-blue-soft)' : 'var(--surface)',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={task.isCompleted}
                    onChange={() => {}}
                    onClick={(e) => handleToggleComplete(task, e)}
                    aria-label={`Đánh dấu hoàn thành ${task.title}`}
                    style={{ width: '16px', height: '16px', cursor: 'pointer' }}
                  />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div
                      style={{
                        fontSize: '13px',
                        fontWeight: 600,
                        color: task.isCompleted ? 'var(--text-muted)' : 'var(--text)',
                        textDecoration: task.isCompleted ? 'line-through' : 'none',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {task.title}
                    </div>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px',
                        fontSize: '11px',
                        color: 'var(--text-secondary)',
                        marginTop: '3px',
                      }}
                    >
                      {task.dueDateIso && (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                          <IconCalendar size={11} /> {task.dueDateIso.slice(0, 10)}
                        </span>
                      )}
                      {task.sourceEmailId && (
                        <span
                          style={{
                            padding: '1px 6px',
                            borderRadius: '4px',
                            backgroundColor: 'var(--mail-cat-orange-soft)',
                            color: 'var(--mail-cat-orange)',
                            fontWeight: 600,
                          }}
                        >
                          Email gắn cờ
                        </span>
                      )}
                      {task.recurrence && task.recurrence !== 'none' && (
                        <span
                          style={{
                            padding: '1px 6px',
                            borderRadius: '4px',
                            backgroundColor: 'var(--mail-primary-blue-soft)',
                            color: 'var(--mail-primary-blue)',
                            fontWeight: 600,
                          }}
                        >
                          🔁 {task.recurrence === 'daily' ? 'Hàng ngày' : task.recurrence === 'weekly' ? 'Hàng tuần' : task.recurrence === 'monthly' ? 'Hàng tháng' : 'Ngày làm việc'}
                        </span>
                      )}
                      {task.subtasks && task.subtasks.length > 0 && (
                        <span>
                          ☑ {task.subtasks.filter((s) => s.done).length}/{task.subtasks.length}
                        </span>
                      )}
                      {task.priority === 'high' && (
                        <span
                          style={{
                            padding: '1px 6px',
                            borderRadius: '4px',
                            backgroundColor: 'var(--mail-cat-red-soft)',
                            color: 'var(--mail-cat-red)',
                            fontWeight: 600,
                          }}
                        >
                          Ưu tiên cao
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              )
            })
          )}
        </div>
      </div>

      {/* Detail Panel */}
      <div
        style={{
          width: '320px',
          padding: '18px',
          display: 'flex',
          flexDirection: 'column',
          gap: '14px',
          backgroundColor: 'var(--surface-subtle)',
          flexShrink: 0,
          overflowY: 'auto',
        }}
      >
        {selectedTask ? (
          <>
            <div style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
              Chi tiết công việc
            </div>
            <input
              type="text"
              value={selectedTask.title}
              onChange={(e) => persistTaskUpdate({ ...selectedTask, title: e.target.value })}
              style={{
                width: '100%',
                padding: '8px 10px',
                borderRadius: '6px',
                border: '1px solid var(--border)',
                backgroundColor: 'var(--surface)',
                color: 'var(--text)',
                fontSize: '14px',
                fontWeight: 600,
              }}
            />

            <div style={{ display: 'flex', gap: '8px' }}>
              <div style={{ flex: 1 }}>
                <label style={{ display: 'block', fontSize: '11.5px', color: 'var(--text-secondary)', marginBottom: '4px' }}>
                  Hạn hoàn thành
                </label>
                <input
                  type="date"
                  value={(selectedTask.dueDateIso || '').slice(0, 10)}
                  onChange={(e) =>
                    persistTaskUpdate({ ...selectedTask, dueDateIso: e.target.value || undefined })
                  }
                  style={{
                    width: '100%',
                    padding: '6px 8px',
                    borderRadius: '6px',
                    border: '1px solid var(--border)',
                    backgroundColor: 'var(--surface)',
                    color: 'var(--text)',
                    fontSize: '12px',
                  }}
                />
              </div>
              <div style={{ flex: 1 }}>
                <label style={{ display: 'block', fontSize: '11.5px', color: 'var(--text-secondary)', marginBottom: '4px' }}>
                  Độ ưu tiên
                </label>
                <select
                  value={selectedTask.priority || 'normal'}
                  onChange={(e) =>
                    persistTaskUpdate({
                      ...selectedTask,
                      priority: e.target.value as 'high' | 'normal' | 'low',
                    })
                  }
                  style={{
                    width: '100%',
                    padding: '6px 8px',
                    borderRadius: '6px',
                    border: '1px solid var(--border)',
                    backgroundColor: 'var(--surface)',
                    color: 'var(--text)',
                    fontSize: '12px',
                  }}
                >
                  <option value="high">Cao</option>
                  <option value="normal">Bình thường</option>
                  <option value="low">Thấp</option>
                </select>
              </div>
            </div>

            <div style={{ display: 'flex', gap: '8px' }}>
              <div style={{ flex: 1 }}>
                <label style={{ display: 'block', fontSize: '11.5px', color: 'var(--text-secondary)', marginBottom: '4px' }}>
                  Lặp lại định kỳ (G2)
                </label>
                <select
                  value={selectedTask.recurrence || 'none'}
                  onChange={(e) =>
                    persistTaskUpdate({
                      ...selectedTask,
                      recurrence: e.target.value as TodoRecurrence,
                    })
                  }
                  style={{
                    width: '100%',
                    padding: '6px 8px',
                    borderRadius: '6px',
                    border: '1px solid var(--border)',
                    backgroundColor: 'var(--surface)',
                    color: 'var(--text)',
                    fontSize: '12px',
                  }}
                >
                  <option value="none">Không lặp</option>
                  <option value="daily">Hàng ngày</option>
                  <option value="weekdays">Thứ 2 – Thứ 6</option>
                  <option value="weekly">Hàng tuần</option>
                  <option value="monthly">Hàng tháng</option>
                </select>
              </div>
              <div style={{ flex: 1 }}>
                <label style={{ display: 'block', fontSize: '11.5px', color: 'var(--text-secondary)', marginBottom: '4px' }}>
                  Nhãn màu
                </label>
                <select
                  value={selectedTask.colorTag || ''}
                  onChange={(e) =>
                    persistTaskUpdate({
                      ...selectedTask,
                      colorTag: e.target.value || undefined,
                    })
                  }
                  style={{
                    width: '100%',
                    padding: '6px 8px',
                    borderRadius: '6px',
                    border: '1px solid var(--border)',
                    backgroundColor: 'var(--surface)',
                    color: 'var(--text)',
                    fontSize: '12px',
                  }}
                >
                  <option value="">Mặc định</option>
                  <option value="blue">Xanh dương</option>
                  <option value="green">Xanh lá</option>
                  <option value="orange">Cam</option>
                  <option value="red">Đỏ</option>
                  <option value="purple">Tím</option>
                </select>
              </div>
            </div>

            {/* G2: Subtasks Checklist */}
            <div>
              <label style={{ display: 'block', fontSize: '11.5px', color: 'var(--text-secondary)', marginBottom: '6px' }}>
                Các bước con (Subtasks — {(selectedTask.subtasks || []).filter((s) => s.done).length}/{(selectedTask.subtasks || []).length})
              </label>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', marginBottom: '6px' }}>
                {(selectedTask.subtasks || []).map((st) => (
                  <div
                    key={st.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                      padding: '4px 6px',
                      borderRadius: '5px',
                      backgroundColor: 'var(--surface)',
                      border: '1px solid var(--border)',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={st.done}
                      onChange={() => {
                        const nextSubs = (selectedTask.subtasks || []).map((x) =>
                          x.id === st.id ? { ...x, done: !x.done } : x,
                        )
                        void persistTaskUpdate({ ...selectedTask, subtasks: nextSubs })
                      }}
                    />
                    <span
                      style={{
                        flex: 1,
                        fontSize: '12px',
                        textDecoration: st.done ? 'line-through' : 'none',
                        color: st.done ? 'var(--text-muted)' : 'var(--text)',
                      }}
                    >
                      {st.title}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const nextSubs = (selectedTask.subtasks || []).filter((x) => x.id !== st.id)
                        void persistTaskUpdate({ ...selectedTask, subtasks: nextSubs })
                      }}
                      style={{
                        border: 'none',
                        background: 'none',
                        color: 'var(--text-muted)',
                        cursor: 'pointer',
                      }}
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
              <div style={{ display: 'flex', gap: '4px' }}>
                <input
                  type="text"
                  value={newSubtaskTitle}
                  onChange={(e) => setNewSubtaskTitle(e.target.value)}
                  placeholder="Thêm bước con..."
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && newSubtaskTitle.trim()) {
                      e.preventDefault()
                      const nextSubs = [
                        ...(selectedTask.subtasks || []),
                        { id: `sub_${Date.now()}`, title: newSubtaskTitle.trim(), done: false },
                      ]
                      void persistTaskUpdate({ ...selectedTask, subtasks: nextSubs })
                      setNewSubtaskTitle('')
                    }
                  }}
                  className="mail-inline-input"
                  style={{ flex: 1 }}
                />
                <button
                  type="button"
                  className="mail-banner-btn"
                  onClick={() => {
                    if (!newSubtaskTitle.trim()) return
                    const nextSubs = [
                      ...(selectedTask.subtasks || []),
                      { id: `sub_${Date.now()}`, title: newSubtaskTitle.trim(), done: false },
                    ]
                    void persistTaskUpdate({ ...selectedTask, subtasks: nextSubs })
                    setNewSubtaskTitle('')
                  }}
                >
                  +
                </button>
              </div>
            </div>

            {selectedTask.sourceEmailId && onOpenEmail && (
              <button
                type="button"
                onClick={() => onOpenEmail(selectedTask.sourceEmailId!)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '6px',
                  padding: '8px 12px',
                  borderRadius: '6px',
                  border: '1px solid var(--mail-primary-blue)',
                  backgroundColor: 'var(--mail-primary-blue-soft)',
                  color: 'var(--mail-primary-blue)',
                  fontSize: '12.5px',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                <IconMail size={14} />
                <span>Mở thư gốc trong Hộp thư</span>
              </button>
            )}

            <div>
              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  fontSize: '11.5px',
                  color: 'var(--text-secondary)',
                  marginBottom: '6px',
                }}
              >
                <IconFileText size={13} /> Ghi chú chi tiết
              </label>
              <textarea
                rows={7}
                value={selectedTask.notes || ''}
                onChange={(e) => persistTaskUpdate({ ...selectedTask, notes: e.target.value })}
                placeholder="Ghi chú tiến độ, người liên quan..."
                style={{
                  width: '100%',
                  padding: '8px 10px',
                  borderRadius: '6px',
                  border: '1px solid var(--border)',
                  backgroundColor: 'var(--surface)',
                  color: 'var(--text)',
                  fontSize: '12.5px',
                  resize: 'vertical',
                }}
              />
            </div>

            <div style={{ marginTop: 'auto', display: 'flex', justifyContent: 'space-between', paddingTop: '10px', borderTop: '1px solid var(--border)' }}>
              <button
                type="button"
                onClick={() =>
                  persistTaskUpdate({ ...selectedTask, isCompleted: !selectedTask.isCompleted })
                }
                style={{
                  padding: '7px 12px',
                  borderRadius: '6px',
                  border: '1px solid var(--border)',
                  backgroundColor: 'var(--surface)',
                  color: 'var(--text)',
                  fontSize: '12px',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                {selectedTask.isCompleted ? 'Mở lại công việc' : 'Đánh dấu hoàn thành'}
              </button>
              <button
                type="button"
                onClick={() => handleDeleteTask(selectedTask.id)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                  padding: '7px 12px',
                  borderRadius: '6px',
                  border: '1px solid var(--mail-cat-red)',
                  backgroundColor: 'var(--mail-cat-red-soft)',
                  color: 'var(--mail-cat-red)',
                  fontSize: '12px',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                <IconTrash size={13} />
                <span>Xoá</span>
              </button>
            </div>
          </>
        ) : (
          <div style={{ color: 'var(--text-muted)', fontSize: '13px', margin: 'auto', textAlign: 'center' }}>
            Chọn một công việc để xem hoặc chỉnh sửa chi tiết.
          </div>
        )}
      </div>
    </div>
  )
}
