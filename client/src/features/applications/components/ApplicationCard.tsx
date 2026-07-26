import { CalendarClock, Edit3, EyeOff, FileText, MoreHorizontal, Paperclip, Trash2 } from 'lucide-react'
import { motion } from 'motion/react'
import type { Application, ApplicationStatus } from '../types'
import type { CalendarEvent } from '@/features/calendar/types'
import { formatLocalDate, isLocalDateBefore } from '../deadlineUtils'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Button } from '@/components/ui/button'

const STATUS_STYLES: Record<ApplicationStatus, { border: string; bg: string; color: string }> = {
  wishlist:  { border: '#fbbf24', bg: 'rgba(251, 191, 36, 0.10)', color: 'var(--app-wishlist)' },
  applied:   { border: '#38bdf8', bg: 'rgba(56, 189, 248, 0.10)', color: 'var(--app-applied)' },
  oa:        { border: '#fb923c', bg: 'rgba(251, 146, 60, 0.10)', color: 'var(--app-assessment)' },
  interview: { border: '#22d3ee', bg: 'rgba(34, 211, 238, 0.10)', color: 'var(--app-interview)' },
  offer:     { border: '#34d399', bg: 'rgba(52, 211, 153, 0.10)', color: 'var(--app-offer)' },
  rejected:  { border: '#fb7185', bg: 'rgba(251, 113, 133, 0.09)', color: 'var(--app-rejected)' },
  ghosted:   { border: '#94a3b8', bg: 'rgba(148, 163, 184, 0.08)', color: 'var(--app-muted)' },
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
  onStartPractice?: () => void
  interviewEvent?: CalendarEvent
}

export function ApplicationCard({
  application,
  onClick,
  onEdit,
  onDelete,
  onMoveToGhosted,
  onStartPractice,
  interviewEvent,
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
  const resume = application.resume
  const resumeLabel = resume ? (resume.source === 'library' ? resume.title : resume.fileName) : null
  const otherDocumentCount = application.otherDocuments?.length ?? 0

  return (
    <motion.div
      onClick={onClick}
      whileHover={{ y: -4 }}
      whileTap={{ scale: 0.97 }}
      transition={{ type: 'spring', stiffness: 420, damping: 28 }}
      className="group relative cursor-pointer rounded-xl border border-app-border/85 bg-[linear-gradient(145deg,var(--app-card-from),var(--app-card-to))] p-3 shadow-[0_10px_30px_-22px_rgba(0,0,0,0.35)] transition-colors duration-200 hover:border-app-accent/45 hover:shadow-[0_16px_38px_-22px_rgba(var(--app-accent-rgb),0.28)]"
      style={showOverdue ? {
        background: 'linear-gradient(145deg, var(--app-overdue-from), var(--app-overdue-to))',
        borderColor: 'rgba(251, 113, 133, 0.35)',
      } : undefined}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-[10px] font-semibold uppercase tracking-[0.13em] text-app-muted">
            {application.company}
          </p>
          <p className="mt-1 line-clamp-2 text-sm font-semibold leading-5 text-app-ink">{application.role}</p>
        </div>
        {(onEdit || onDelete) && (
          <div
            className="flex-shrink-0 opacity-60 transition group-hover:opacity-100"
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => event.stopPropagation()}
          >
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    type="button"
                    variant="ghost"
                    className="h-auto w-auto rounded-lg p-1.5 text-app-muted transition hover:bg-app-soft hover:text-app-ink"
                    aria-label={`Actions for ${application.company} application`}
                  />
                }
              >
                <MoreHorizontal size={15} />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-36 rounded-xl border border-app-border bg-app-panel p-1.5 shadow-xl">
                {onEdit && (
                  <DropdownMenuItem
                    onClick={(event) => {
                      event.stopPropagation()
                      onEdit()
                    }}
                    className="gap-2 px-2.5 py-2 text-xs"
                  >
                    <Edit3 size={14} />
                    Edit
                  </DropdownMenuItem>
                )}
                {showOverdue && canMoveToGhosted && onMoveToGhosted && (
                  <DropdownMenuItem
                    onClick={(event) => {
                      event.stopPropagation()
                      onMoveToGhosted()
                    }}
                    className="gap-2 px-2.5 py-2 text-xs"
                  >
                    <EyeOff size={14} />
                    Move to Ghosted
                  </DropdownMenuItem>
                )}
                {onDelete && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      variant="destructive"
                      onClick={(event) => {
                        event.stopPropagation()
                        onDelete()
                      }}
                      className="gap-2 px-2.5 py-2 text-xs"
                    >
                      <Trash2 size={14} />
                      Delete
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        )}
      </div>

      <div className="mt-2 flex items-center gap-1.5">
        <span
          className="inline-flex shrink-0 max-w-[108px] items-center truncate rounded-full border px-2 py-0.5 text-[11px] font-semibold"
          style={{ backgroundColor: s.bg, borderColor: `${s.border}55`, color: s.color }}
        >
          {application.platform}
        </span>
        {resumeLabel && (
          <span
            className="flex min-w-0 items-center gap-1 truncate text-[11px] font-medium text-app-muted"
            title={`Resume: ${resumeLabel}`}
          >
            <FileText size={11} className="shrink-0" />
            <span className="truncate">{resumeLabel}</span>
          </span>
        )}
        {otherDocumentCount > 0 && (
          <span
            className="ml-auto flex shrink-0 items-center gap-1 text-[11px] font-medium text-app-muted"
            title={`${otherDocumentCount} other document${otherDocumentCount === 1 ? '' : 's'}`}
          >
            <Paperclip size={12} />
            {otherDocumentCount}
          </span>
        )}
      </div>

      {application.status !== 'interview' && application.deadline && (
        <div className="mt-1.5">
          <p className={`flex items-center gap-1 text-[11px] font-semibold ${showOverdue ? 'text-app-danger' : 'text-app-muted'}`}>
            <CalendarClock size={12} />
            {showOverdue
              ? `Overdue · ${formatLocalDate(application.deadline)}`
              : formatLocalDate(application.deadline)}
          </p>
        </div>
      )}

      {application.status === 'interview' && interviewEvent && (
        <p className="mt-1.5 flex items-center gap-1 truncate text-[11px] font-semibold text-app-interview">
          <CalendarClock size={12} />
          {formatInterviewDate(interviewEvent.startsAt)}
        </p>
      )}

      {application.status === 'interview' && onStartPractice && (
        <button
          type="button"
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => {
            event.stopPropagation()
            onStartPractice()
          }}
          className="mt-2 w-full rounded-lg bg-app-accent px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-app-accent-strong"
        >
          Start practice session
        </button>
      )}
    </motion.div>
  )
}
