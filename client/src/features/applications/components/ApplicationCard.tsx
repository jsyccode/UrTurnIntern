import type { Application, ApplicationStatus } from '../types'
import type { CalendarEvent } from '@/features/calendar/types'

const STATUS_STYLES: Record<ApplicationStatus, { border: string; bg: string; color: string; label: string }> = {
  wishlist:  { border: '#7F77DD', bg: '#EEEDFE', color: '#3C3489', label: 'Wishlist' },
  applied:   { border: '#378ADD', bg: '#E6F1FB', color: '#0C447C', label: 'Applied' },
  oa:        { border: '#BA7517', bg: '#FAEEDA', color: '#633806', label: 'OA' },
  interview: { border: '#0891B2', bg: '#E0F7FE', color: '#155E75', label: 'Interview' },
  offer:     { border: '#639922', bg: '#EAF3DE', color: '#27500A', label: 'Offer' },
  rejected:  { border: '#E24B4A', bg: '#FCEBEB', color: '#791F1F', label: 'Rejected' },
  ghosted:   { border: '#64748B', bg: '#F1F5F9', color: '#334155', label: 'Ghosted' },
}

function formatDate(dateStr: string) {
  const date = new Date(dateStr)
  return date.toLocaleDateString('en-SG', { day: 'numeric', month: 'short', year: 'numeric' })
}

function formatInterviewDate(iso: string) {
  return new Date(iso).toLocaleString('en-SG', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  })
}

interface Props {
  application: Application
  onClick?: () => void
  onEdit?: () => void
  onDelete?: () => void
  interviewEvent?: CalendarEvent
  documentCount?: number
}

export function ApplicationCard({
  application,
  onClick,
  onEdit,
  onDelete,
  interviewEvent,
  documentCount = 0,
}: Props) {
  const s = STATUS_STYLES[application.status]
  const isOverdue = (() => {
    if (!application.deadline) return false

    const deadline = new Date(application.deadline)
    const today = new Date()

    deadline.setHours(0, 0, 0, 0)
    today.setHours(0, 0, 0, 0)

    return deadline < today
  })()

  return (
    <div
      onClick={onClick}
      className="bg-white rounded-xl border-l-4 border border-gray-100 p-3 cursor-pointer hover:border-gray-300 transition-colors"
      style={{ borderLeftColor: s.border, backgroundColor: isOverdue? '#FFF5F5' : '#FFFFFF', borderColor: isOverdue? '#FECACA' : '#F3F4F6' }}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-medium text-gray-900 mb-0.5 truncate">{application.role}</p>
          <p className="text-xs text-gray-500 mb-2 truncate">{application.company}</p>
        </div>
        {(onEdit || onDelete) && (
          <div className="flex gap-1 flex-shrink-0">
            {onEdit && (
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation()
                  onEdit()
                }}
                className="text-[11px] text-gray-500 hover:text-gray-900"
                aria-label={`Edit ${application.company} application`}
              >
                Edit
              </button>
            )}
            {onDelete && (
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation()
                  onDelete()
                }}
                className="text-[11px] text-red-500 hover:text-red-700"
                aria-label={`Delete ${application.company} application`}
              >
                Delete
              </button>
            )}
          </div>
        )}
      </div>

      <div className="flex items-center justify-between gap-1">
        <span className="text-xs px-2 py-0.5 rounded-full bg-gray-100 text-gray-500 truncate max-w-[90px]">
          {application.platform}
        </span>
        <span
          className="text-xs px-2 py-0.5 rounded-full font-medium flex-shrink-0"
          style={{ background: s.bg, color: s.color }}
        > 
          {s.label}
        </span>
      </div>

      {application.status !== 'interview' && application.deadline && (
        <p 
          className={`text-xs mt-1.5 font-medium ${
            isOverdue ? 'text-red-600' : 'text-gray-400'
          }`}
        >
          &#x23F2; {isOverdue ? 'Overdue' : formatDate(application.deadline)}
        </p>
      )}

      {application.status === 'interview' && interviewEvent && (
        <p className="mt-1.5 truncate text-xs font-medium text-cyan-700">
          ◷ {formatInterviewDate(interviewEvent.startsAt)}
        </p>
      )}

      <div className="mt-2 border-t border-gray-100 pt-2">
        <span className="text-xs text-gray-500">
          Documents: {documentCount}
        </span>
      </div>
    </div>
  )
}
