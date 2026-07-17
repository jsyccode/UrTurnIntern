import type { Application, ApplicationStatus } from '../types'
import type { CalendarEvent } from '@/features/calendar/types'
import { formatLocalDate, isLocalDateBefore } from '../deadlineUtils'
import { ArrowRight, Clock3, Hourglass, Pencil, Snowflake, Trash2 } from 'lucide-react'
import { cn } from '@/lib/utils'

const STATUS_STYLES: Record<ApplicationStatus, { border: string; badge: string; label: string }> = {
  wishlist:  { border: 'border-l-status-wishlist',  badge: 'bg-status-wishlist-badge text-status-wishlist',   label: 'Wishlist' },
  applied:   { border: 'border-l-status-applied',   badge: 'bg-status-applied-badge text-status-applied',     label: 'Applied' },
  oa:        { border: 'border-l-status-oa',        badge: 'bg-status-oa-badge text-status-oa',               label: 'OA' },
  interview: { border: 'border-l-status-interview', badge: 'bg-status-interview-badge text-status-interview', label: 'Interview' },
  offer:     { border: 'border-l-status-offer',     badge: 'bg-status-offer-badge text-status-offer',         label: 'Offer' },
  rejected:  { border: 'border-l-status-rejected',  badge: 'bg-status-rejected-badge text-status-rejected',   label: 'Rejected' },
  ghosted:   { border: 'border-l-status-ghosted',   badge: 'bg-status-ghosted-badge text-status-ghosted',     label: 'Ghosted' },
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
  const s = STATUS_STYLES[application.status]
  const canMoveToGhosted = (
    application.status === 'wishlist' ||
    application.status === 'applied' ||
    application.status === 'oa'
  )
  const isOverdue = application.deadline
    ? isLocalDateBefore(application.deadline)
    : false
  const showOverdue = isOverdue && application.status !== 'ghosted'
  const DeadlineIcon = application.status === 'ghosted' ? Snowflake : Hourglass

  return (
    <div
      onClick={onClick}
      className={cn(
        'cursor-pointer rounded-xl border border-l-4 bg-card p-3 transition-colors duration-150',
        s.border,
        showOverdue
          ? 'border-destructive/30 bg-destructive/5 hover:border-destructive/50'
          : 'border-border hover:border-primary/40'
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="mb-0.5 truncate text-sm font-medium text-foreground">{application.role}</p>
          <p className="mb-2 truncate text-xs text-muted-foreground">{application.company}</p>
        </div>
        {(onEdit || onDelete) && (
          <div className="flex flex-shrink-0 gap-1">
            {onEdit && (
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation()
                  onEdit()
                }}
                className="inline-flex items-center justify-center rounded-md p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                aria-label={`Edit ${application.company} application`}
              >
                <Pencil className="size-3.5" />
              </button>
            )}
            {onDelete && (
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation()
                  onDelete()
                }}
                className="inline-flex items-center justify-center rounded-md p-2 text-destructive/70 transition-colors hover:bg-destructive/10 hover:text-destructive"
                aria-label={`Delete ${application.company} application`}
              >
                <Trash2 className="size-3.5" />
              </button>
            )}
          </div>
        )}
      </div>

      <div className="flex items-center justify-between gap-1">
        <span className="max-w-[90px] truncate rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
          {application.platform}
        </span>
        <span className={cn('flex-shrink-0 rounded-full px-2 py-0.5 text-xs font-medium', s.badge)}>
          {s.label}
        </span>
      </div>

      {application.status !== 'interview' && application.deadline && (
        <div className="mt-1.5">
          <p
            className={cn(
              'flex items-center gap-1 text-xs font-medium',
              showOverdue ? 'text-destructive' : 'text-muted-foreground'
            )}
          >
            <DeadlineIcon className="size-3" />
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
              className="mt-1 inline-flex items-center gap-0.5 text-[11px] font-semibold text-destructive transition-colors hover:text-destructive/80"
            >
              Move to Ghosted
              <ArrowRight className="size-3" />
            </button>
          )}
        </div>
      )}

      {application.status === 'interview' && interviewEvent && (
        <p className="mt-1.5 flex items-center gap-1 truncate text-xs font-medium text-status-interview">
          <Clock3 className="size-3" />
          {formatInterviewDate(interviewEvent.startsAt)}
        </p>
      )}

      <div className="mt-2 border-t border-border pt-2">
        <span className="text-xs text-muted-foreground">
          Documents: {documentCount}
        </span>
      </div>
    </div>
  )
}
