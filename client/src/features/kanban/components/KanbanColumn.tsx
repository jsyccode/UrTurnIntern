import { useDraggable, useDroppable } from '@dnd-kit/core'
import type { Application, ApplicationStatus } from '@/features/applications/types'
import type { CalendarEvent } from '@/features/calendar/types'
import { ApplicationCard } from '@/features/applications/components/ApplicationCard'
import { Search } from 'lucide-react'
import { useState } from 'react'

const COLUMN_STYLES: Record<ApplicationStatus, { header: string; title: string; count: string; label: string }> = {
  wishlist:  { header: 'bg-status-wishlist-soft',  title: 'text-status-wishlist',  count: 'bg-status-wishlist-badge text-status-wishlist',   label: 'Wishlist' },
  applied:   { header: 'bg-status-applied-soft',   title: 'text-status-applied',   count: 'bg-status-applied-badge text-status-applied',     label: 'Applied' },
  oa:        { header: 'bg-status-oa-soft',        title: 'text-status-oa',        count: 'bg-status-oa-badge text-status-oa',                label: 'OA' },
  interview: { header: 'bg-status-interview-soft', title: 'text-status-interview', count: 'bg-status-interview-badge text-status-interview',  label: 'Interview' },
  offer:     { header: 'bg-status-offer-soft',     title: 'text-status-offer',     count: 'bg-status-offer-badge text-status-offer',          label: 'Offer' },
  rejected:  { header: 'bg-status-rejected-soft',  title: 'text-status-rejected',  count: 'bg-status-rejected-badge text-status-rejected',    label: 'Rejected' },
  ghosted:   { header: 'bg-status-ghosted-soft',   title: 'text-status-ghosted',   count: 'bg-status-ghosted-badge text-status-ghosted',      label: 'Ghosted' },
}

// Drag-over / drop-target highlight is primary-tinted rather than per-status,
// so it reads as "this is a drop zone" regardless of which column it is.
const DRAG_OVER_CLASS = 'bg-primary/10 ring-2 ring-inset ring-primary/30'

interface Props {
  status: ApplicationStatus
  applications: Application[]
  layout?: 'stack' | 'grid'
  draggingApplicationId?: string | null
  dragOverStatus?: ApplicationStatus | null
  onCardClick?: (app: Application) => void
  onEdit?: (app: Application) => void
  onDelete?: (app: Application) => void
  onMoveToGhosted?: (app: Application) => void
  interviewEventsByApplication?: Map<string, CalendarEvent>
}

export function KanbanColumn({
  status,
  applications,
  layout = 'stack',
  draggingApplicationId,
  dragOverStatus,
  onCardClick,
  onEdit,
  onDelete,
  onMoveToGhosted,
  interviewEventsByApplication,
}: Props) {
  const s = COLUMN_STYLES[status]
  const { isOver, setNodeRef } = useDroppable({ id: status })
  const isDropTarget = dragOverStatus === status || isOver
  const [searchCard, setSearchCard] = useState("")
  const searchBarData = searchCard.toLowerCase().trim()
  const filteredApplications = applications.filter((application) => {
    const haystack = [
      application.company,
      application.role,
      application.platform
    ]
      .join(" ")
      .toLowerCase()

    return haystack.includes(searchBarData)
  })
  const showsDraggedPlaceholder = filteredApplications.some((app) => app.id === draggingApplicationId)
  const showFallbackPlaceholder = Boolean(isDropTarget && draggingApplicationId && !showsDraggedPlaceholder)

  return (
    <div className={`${layout === 'grid' ? 'w-full' : 'w-52 flex-shrink-0'} h-full flex flex-col min-h-0`}>
      <div className={`${s.header} rounded-t-xl border border-b-0 border-border px-3 py-2 flex-shrink-0`}>
        <div className="flex items-center justify-between gap-2">
          <span className={`text-xs font-semibold ${s.title}`}>{s.label}</span>
          <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${s.count}`}>
            {filteredApplications.length}
          </span>
        </div>
        <div className="relative mt-2">
          <Search className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <input
            type="search"
            value={searchCard}
            onChange={(e) => setSearchCard(e.target.value)}
            placeholder="Search this column"
            className="w-full rounded-md border border-border bg-card/70 py-1 pl-7 pr-2 text-xs text-foreground shadow-sm outline-none transition-colors focus:border-ring focus:ring-2 focus:ring-ring/40"
          />
        </div>
      </div>
      <div
        ref={setNodeRef}
        className={`rounded-b-xl border border-t-0 border-border bg-muted/40 dark:bg-muted p-2 flex-1 min-h-0 overflow-y-auto transition-colors duration-150 ${
          isDropTarget ? DRAG_OVER_CLASS : ''
        } ${layout === 'grid' ? 'grid auto-rows-max grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] gap-2' : 'flex flex-col gap-2'}`}
      >
        {applications.length === 0 && !showFallbackPlaceholder ? (
          <div className="rounded-lg border border-dashed border-border p-3 text-center text-xs text-muted-foreground">
            No applications yet
          </div>
        ) : filteredApplications.length === 0 && !showFallbackPlaceholder ? (
          <div className="rounded-lg border border-dashed border-border p-3 text-center text-xs text-muted-foreground">
            No matching applications
          </div>
        ) : (
          <>
            {filteredApplications.map((app) => (
              <DraggableApplicationCard
                key={app.id}
                application={app}
                showPlaceholder={app.id === draggingApplicationId}
                onClick={() => onCardClick?.(app)}
                onEdit={() => onEdit?.(app)}
                onDelete={() => onDelete?.(app)}
                onMoveToGhosted={() => onMoveToGhosted?.(app)}
                interviewEvent={interviewEventsByApplication?.get(app.id)}
                documentCount={app.documentCount ?? 0}
              />
            ))}
            {showFallbackPlaceholder && <DropPlaceholder />}
          </>
        )}
      </div>
    </div>
  )
}

function DropPlaceholder() {
  return (
    <div className="min-h-[132px] rounded-xl border-2 border-dashed border-primary/40 bg-primary/10 transition-colors" />
  )
}

function DraggableApplicationCard({
  application,
  showPlaceholder,
  onClick,
  onEdit,
  onDelete,
  onMoveToGhosted,
  interviewEvent,
  documentCount,
}: {
  application: Application
  showPlaceholder?: boolean
  onClick?: () => void
  onEdit?: () => void
  onDelete?: () => void
  onMoveToGhosted?: () => void
  interviewEvent?: CalendarEvent
  documentCount?: number
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: application.id,
  })

  return (
    <div
      ref={setNodeRef}
      style={{
        opacity: isDragging ? 0.35 : 1,
        cursor: isDragging ? 'grabbing' : 'grab',
        touchAction: 'none',
      }}
      className="rounded-xl transition-opacity duration-150"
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
          interviewEvent={interviewEvent}
          documentCount={documentCount}
        />
      )}
    </div>
  )
}
