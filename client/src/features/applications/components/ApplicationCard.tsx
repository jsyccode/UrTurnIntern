import { CalendarClock, MoreHorizontal, Paperclip } from 'lucide-react'
import { useState } from 'react'
import type { Application, ApplicationStatus } from '../types'
import type { CalendarEvent } from '@/features/calendar/types'
import { formatLocalDate, isLocalDateBefore } from '../deadlineUtils'

const STATUS_STYLES: Record<ApplicationStatus, { border: string; bg: string; color: string; label: string }> = {
  wishlist:  { border: '#7F77DD', bg: '#EEEDFE', color: '#3C3489', label: 'Wishlist' },
  applied:   { border: '#378ADD', bg: '#E6F1FB', color: '#0C447C', label: 'Applied' },
  oa:        { border: '#BA7517', bg: '#FAEEDA', color: '#633806', label: 'OA' },
  interview: { border: '#0891B2', bg: '#E0F7FE', color: '#155E75', label: 'Interview' },
  offer:     { border: '#639922', bg: '#EAF3DE', color: '#27500A', label: 'Offer' },
  rejected:  { border: '#E24B4A', bg: '#FCEBEB', color: '#791F1F', label: 'Rejected' },
  ghosted:   { border: '#64748B', bg: '#F1F5F9', color: '#334155', label: 'Ghosted' },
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
  onMoveToGhosted?: () => void
  interviewEvent?: CalendarEvent
  documentCount?: number
}

export function ApplicationCard({
  application,
  onClick,
  onEdit,
  onDelete,
  onMoveToGhosted,
  interviewEvent,
  documentCount = 0,
}: Props) {
  const [showMenu, setShowMenu] = useState(false)
  const s = STATUS_STYLES[application.status]
  const canMoveToGhosted = (
    application.status === 'wishlist' ||
    application.status === 'applied' ||
    application.status === 'oa'
  )
  const isOverdue = application.deadline
    ? isLocalDateBefore(application.deadline)
    : false
  const showOverdue = application.status !== 'ghosted' && isOverdue

  return (
    <div
      onClick={onClick}
      className="relative bg-white rounded-xl border-l-4 border border-gray-100 p-2.5 cursor-pointer hover:border-gray-300 hover:shadow-sm transition"
      style={{ borderLeftColor: s.border, backgroundColor: showOverdue ? '#FFF5F5' : '#FFFFFF', borderColor: showOverdue ? '#FECACA' : '#F3F4F6' }}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-gray-900 truncate">{application.role}</p>
          <p className="text-xs text-gray-500 truncate">{application.company}</p>
        </div>
        {(onEdit || onDelete) && (
          <div className="relative flex-shrink-0">
            <button
              type="button"
              onPointerDown={(event) => event.stopPropagation()}
              onClick={(event) => {
                event.stopPropagation()
                setShowMenu((current) => !current)
              }}
              className="rounded-md p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-700"
              aria-label={`Actions for ${application.company} application`}
            >
              <MoreHorizontal size={15} />
            </button>
            {showMenu && (
              <div className="absolute right-0 top-7 z-20 w-24 rounded-lg border border-gray-200 bg-white p-1 shadow-lg">
                {onEdit && (
                  <button
                    type="button"
                    onPointerDown={(event) => event.stopPropagation()}
                    onClick={(event) => {
                      event.stopPropagation()
                      setShowMenu(false)
                      onEdit()
                    }}
                    className="w-full rounded-md px-2 py-1.5 text-left text-xs text-gray-700 hover:bg-gray-50"
                  >
                    Edit
                  </button>
                )}
                {onDelete && (
                  <button
                    type="button"
                    onPointerDown={(event) => event.stopPropagation()}
                    onClick={(event) => {
                      event.stopPropagation()
                      setShowMenu(false)
                      onDelete()
                    }}
                    className="w-full rounded-md px-2 py-1.5 text-left text-xs text-red-600 hover:bg-red-50"
                  >
                    Delete
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      <div className="mt-2 flex items-center gap-1.5">
        <span className="text-[11px] px-2 py-0.5 rounded-full bg-gray-100 text-gray-500 truncate max-w-[88px]">
          {application.platform}
        </span>
        {documentCount > 0 && (
          <span className="ml-auto flex items-center gap-1 text-[11px] text-gray-400" title={`${documentCount} documents`}>
            <Paperclip size={12} />
            {documentCount}
          </span>
        )}
      </div>

      {application.status !== 'interview' && application.deadline && (
        <div className="mt-1.5">
          <p className={`flex items-center gap-1 text-[11px] font-medium ${showOverdue ? 'text-red-600' : 'text-gray-400'}`}>
            <CalendarClock size={12} />
            {showOverdue
              ? `Overdue · ${formatLocalDate(application.deadline)}`
              : formatLocalDate(application.deadline)}
          </p>
          {showOverdue && canMoveToGhosted && onMoveToGhosted && (
            <button
              type="button"
              onPointerDown={(event) => event.stopPropagation()}
              onClick={(event) => {
                event.stopPropagation()
                onMoveToGhosted()
              }}
              className="mt-1 text-[11px] font-semibold text-red-600 hover:text-red-800"
            >
              Move to Ghosted →
            </button>
          )}
        </div>
      )}

      {application.status === 'interview' && interviewEvent && (
        <p className="mt-1.5 flex items-center gap-1 truncate text-[11px] font-medium text-cyan-700">
          <CalendarClock size={12} />
          {formatInterviewDate(interviewEvent.startsAt)}
        </p>
      )}
    </div>
  )
}
