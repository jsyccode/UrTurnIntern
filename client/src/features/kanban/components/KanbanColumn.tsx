import { useState } from 'react'
import { useDraggable, useDroppable } from '@dnd-kit/core'
import { AnimatePresence, motion } from 'motion/react'
import {
  ArchiveX,
  Bookmark,
  CheckCircle2,
  ClipboardCheck,
  Send,
  Trophy,
  Users,
  type LucideIcon,
} from 'lucide-react'
import type { Application, ApplicationStatus } from '@/features/applications/types'
import type { CalendarEvent } from '@/features/calendar/types'
import { ApplicationCard } from '@/features/applications/components/ApplicationCard'
import { ProgressiveBlur } from '@/components/ui/progressive-blur'

const COLUMN_STYLES: Record<ApplicationStatus, {
  label: string
  phase: string
  icon: LucideIcon
  shell: string
  header: string
  iconStyle: string
  count: string
  active: string
}> = {
  wishlist: {
    label: 'Wishlist',
    phase: 'Saved',
    icon: Bookmark,
    shell: 'border-amber-300/35 bg-[linear-gradient(180deg,rgba(245,158,11,0.18),var(--app-column-surface)_34%)] shadow-[0_16px_45px_-32px_rgba(245,158,11,0.35)]',
    header: 'border-amber-200/15',
    iconStyle: 'border-amber-300/35 bg-amber-300/12 text-app-wishlist',
    count: 'bg-amber-300/18 text-app-wishlist ring-amber-300/35',
    active: 'border-amber-300/60 shadow-[0_0_35px_rgba(245,158,11,0.12)]',
  },
  applied: {
    label: 'Applied',
    phase: 'Submitted',
    icon: Send,
    shell: 'border-sky-300/35 bg-[linear-gradient(180deg,rgba(14,165,233,0.19),var(--app-column-surface)_34%)] shadow-[0_16px_45px_-32px_rgba(14,165,233,0.35)]',
    header: 'border-sky-200/15',
    iconStyle: 'border-sky-300/35 bg-sky-300/12 text-app-applied',
    count: 'bg-sky-300/18 text-app-applied ring-sky-300/35',
    active: 'border-sky-300/60 shadow-[0_0_35px_rgba(14,165,233,0.13)]',
  },
  oa: {
    label: 'Assessment',
    phase: 'Evaluating',
    icon: ClipboardCheck,
    shell: 'border-orange-300/25 bg-[linear-gradient(180deg,rgba(251,146,60,0.13),var(--app-column-surface)_31%)]',
    header: 'border-orange-200/10',
    iconStyle: 'border-orange-300/30 bg-orange-300/10 text-app-assessment',
    count: 'bg-orange-300/18 text-app-assessment ring-orange-300/30',
    active: 'border-orange-300/55 shadow-[0_0_30px_rgba(251,146,60,0.1)]',
  },
  interview: {
    label: 'Interview',
    phase: 'In conversation',
    icon: Users,
    shell: 'border-cyan-300/25 bg-[linear-gradient(180deg,rgba(34,211,238,0.13),var(--app-column-surface)_31%)]',
    header: 'border-cyan-200/10',
    iconStyle: 'border-cyan-300/30 bg-cyan-300/10 text-app-interview',
    count: 'bg-cyan-300/18 text-app-interview ring-cyan-300/30',
    active: 'border-cyan-300/55 shadow-[0_0_30px_rgba(34,211,238,0.1)]',
  },
  offer: {
    label: 'Offer',
    phase: 'Success',
    icon: Trophy,
    shell: 'border-emerald-300/25 bg-[linear-gradient(180deg,rgba(52,211,153,0.14),var(--app-column-surface)_31%)]',
    header: 'border-emerald-200/10',
    iconStyle: 'border-emerald-300/30 bg-emerald-300/10 text-app-offer',
    count: 'bg-emerald-300/18 text-app-offer ring-emerald-300/30',
    active: 'border-emerald-300/55 shadow-[0_0_30px_rgba(52,211,153,0.1)]',
  },
  rejected: {
    label: 'Rejected',
    phase: 'Closed',
    icon: ArchiveX,
    shell: 'border-rose-300/20 bg-[linear-gradient(180deg,rgba(251,113,133,0.09),var(--app-column-surface)_30%)]',
    header: 'border-rose-200/10',
    iconStyle: 'border-rose-300/25 bg-rose-300/8 text-app-rejected',
    count: 'bg-rose-300/16 text-app-rejected ring-rose-300/25',
    active: 'border-rose-300/45',
  },
  ghosted: {
    label: 'Ghosted',
    phase: 'Archived',
    icon: CheckCircle2,
    shell: 'border-slate-300/20 bg-[linear-gradient(180deg,rgba(148,163,184,0.08),var(--app-column-surface)_30%)]',
    header: 'border-slate-300/10',
    iconStyle: 'border-slate-300/25 bg-slate-300/8 text-app-muted',
    count: 'bg-slate-300/16 text-app-muted ring-slate-300/25',
    active: 'border-slate-300/40',
  },
}

const COLUMN_GUIDANCE: Record<ApplicationStatus, string> = {
  wishlist: 'Roles you’re considering',
  applied: 'Waiting to hear back',
  oa: 'Assessments in progress',
  interview: 'Upcoming conversations',
  offer: 'Decisions to make',
  rejected: 'Didn’t move forward',
  ghosted: 'No response — archived',
}

function emptyStateText(status: ApplicationStatus) {
  switch (status) {
    case 'wishlist':
      return 'Add a role you’re excited about.'
    case 'applied':
      return 'Applications you submit will show up here.'
    case 'oa':
      return 'No assessments right now.'
    case 'interview':
      return 'No interviews scheduled.'
    case 'offer':
      return 'Offers will appear here.'
    case 'rejected':
      return 'Nothing here — nice.'
    case 'ghosted':
    default:
      return 'No ghosted applications.'
  }
}

interface Props {
  status: ApplicationStatus
  applications: Application[]
  // Whether this status has any applications before the board's search/status/
  // platform filters are applied — lets the empty state tell "genuinely no
  // applications here" apart from "filtered out", which otherwise look
  // identical from this component's perspective (both are `applications: []`).
  hasUnfilteredApplications?: boolean
  layout?: 'stack' | 'grid'
  draggingApplicationId?: string | null
  dragOverStatus?: ApplicationStatus | null
  onCardClick?: (app: Application) => void
  onEdit?: (app: Application) => void
  onDelete?: (app: Application) => void
  onMoveToGhosted?: (app: Application) => void
  onStartPractice?: (app: Application) => void
  interviewEventsByApplication?: Map<string, CalendarEvent>
}

export function KanbanColumn({
  status,
  applications,
  hasUnfilteredApplications = false,
  layout = 'stack',
  draggingApplicationId,
  dragOverStatus,
  onCardClick,
  onEdit,
  onDelete,
  onMoveToGhosted,
  onStartPractice,
  interviewEventsByApplication,
}: Props) {
  const s = COLUMN_STYLES[status]
  const Icon = s.icon
  const { isOver, setNodeRef } = useDroppable({ id: status })
  const isDropTarget = dragOverStatus === status || isOver
  const [searchCard, setSearchCard] = useState('')
  const searchBarData = searchCard.toLowerCase().trim()
  const filteredApplications = applications.filter((application) => {
    const haystack = [application.company, application.role, application.platform]
      .join(' ')
      .toLowerCase()
    return haystack.includes(searchBarData)
  })
  const showsDraggedPlaceholder = filteredApplications.some((app) => app.id === draggingApplicationId)
  const showFallbackPlaceholder = Boolean(isDropTarget && draggingApplicationId && !showsDraggedPlaceholder)

  return (
    <section
      className={`flex h-full min-h-0 w-full flex-shrink-0 flex-col overflow-hidden rounded-2xl border backdrop-blur-sm transition duration-200 md:w-64 ${s.shell} ${
        isDropTarget ? s.active : ''
      }`}
    >
      <header className={`flex-shrink-0 border-b px-3 py-3 ${s.header}`}>
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border ${s.iconStyle}`}>
              <Icon size={15} aria-hidden="true" />
            </span>
            <span className="min-w-0">
              <span className="block truncate text-xs font-semibold text-app-ink">{s.label}</span>
              <span className="block text-[10px] font-semibold uppercase tracking-[0.12em] text-app-muted">
                {s.phase}
              </span>
            </span>
          </div>
          <span className={`min-w-6 rounded-full px-2 py-0.5 text-center text-[11px] font-bold ring-1 ${s.count}`}>
            {filteredApplications.length}
          </span>
        </div>
        <p className="mt-2 truncate text-[11px] font-medium text-app-muted">{COLUMN_GUIDANCE[status]}</p>
        <div className="mt-2">
          <input
            type="search"
            value={searchCard}
            onChange={(e) => setSearchCard(e.target.value)}
            placeholder="Search this column…"
            className="w-full rounded-lg border border-app-border bg-app-input-bg px-2.5 py-1 text-[11px] text-app-ink shadow-sm outline-none transition placeholder:text-app-faint focus:border-app-accent focus:ring-1 focus:ring-app-accent/30"
          />
        </div>
      </header>
      <div className="relative min-h-0 flex-1">
        <div
          ref={setNodeRef}
          className={`h-full min-h-0 overflow-y-auto overscroll-y-contain p-2.5 pb-8 ${
            layout === 'grid'
              ? 'grid auto-rows-max grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] gap-2'
              : 'flex flex-col gap-2'
          }`}
        >
          {applications.length === 0 && !showFallbackPlaceholder ? (
            <div className="rounded-xl border border-dashed border-app-border bg-app-deep/20 p-4 text-center text-[11px] font-medium leading-4 text-app-muted">
              {hasUnfilteredApplications ? 'No matching applications.' : emptyStateText(status)}
            </div>
          ) : filteredApplications.length === 0 && !showFallbackPlaceholder ? (
            <div className="rounded-xl border border-dashed border-app-border bg-app-deep/20 p-4 text-center text-[11px] font-medium leading-4 text-app-muted">
              No matching applications.
            </div>
          ) : (
            <>
              <AnimatePresence mode="popLayout" initial={false}>
                {filteredApplications.map((app) => (
                  <DraggableApplicationCard
                    key={app.id}
                    application={app}
                    showPlaceholder={app.id === draggingApplicationId}
                    onClick={() => onCardClick?.(app)}
                    onEdit={() => onEdit?.(app)}
                    onDelete={() => onDelete?.(app)}
                    onMoveToGhosted={() => onMoveToGhosted?.(app)}
                    onStartPractice={() => onStartPractice?.(app)}
                    interviewEvent={interviewEventsByApplication?.get(app.id)}
                    documentCount={app.documentCount ?? 0}
                  />
                ))}
              </AnimatePresence>
              {showFallbackPlaceholder && <DropPlaceholder />}
            </>
          )}
        </div>
        {applications.length > 2 && (
          <ProgressiveBlur height={48} blur={10} />
        )}
      </div>
    </section>
  )
}

function DropPlaceholder() {
  return (
    <div className="min-h-[132px] rounded-xl border border-dashed border-emerald-300/50 bg-emerald-300/5 shadow-[inset_0_0_24px_rgba(52,211,153,0.05)] transition-colors" />
  )
}

function DraggableApplicationCard({
  application,
  showPlaceholder,
  onClick,
  onEdit,
  onDelete,
  onMoveToGhosted,
  onStartPractice,
  interviewEvent,
  documentCount,
}: {
  application: Application
  showPlaceholder?: boolean
  onClick?: () => void
  onEdit?: () => void
  onDelete?: () => void
  onMoveToGhosted?: () => void
  onStartPractice?: () => void
  interviewEvent?: CalendarEvent
  documentCount?: number
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: application.id,
  })

  return (
    <motion.div
      ref={setNodeRef}
      layout
      initial={{ opacity: 0, y: -10, scale: 0.94 }}
      animate={{ opacity: isDragging ? 0.35 : 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, scale: 0.9, transition: { duration: 0.15 } }}
      transition={{ type: 'spring', stiffness: 500, damping: 38 }}
      style={{ cursor: isDragging ? 'grabbing' : 'grab' }}
      className="touch-pan-y rounded-xl md:touch-none"
      {...listeners}
      {...attributes}
    >
      {showPlaceholder ? (
        <DropPlaceholder />
      ) : (
        <ApplicationCard
          application={application}
          onClick={onClick}
          onEdit={onEdit}
          onDelete={onDelete}
          onMoveToGhosted={onMoveToGhosted}
          onStartPractice={onStartPractice}
          interviewEvent={interviewEvent}
          documentCount={documentCount}
        />
      )}
    </motion.div>
  )
}
