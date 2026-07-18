import { useDraggable, useDroppable } from '@dnd-kit/core'
import type { Application, ApplicationStatus } from '@/features/applications/types'
import type { CalendarEvent } from '@/features/calendar/types'
import { ApplicationCard } from '@/features/applications/components/ApplicationCard'
import { Plus } from 'lucide-react'
import { useState } from 'react'

const COLUMN_STYLES: Record<ApplicationStatus, { header: string; title: string; count: string; active: string; label: string }> = {
  wishlist:  { header: 'bg-violet-50',  title: 'text-violet-900', count: 'bg-violet-200 text-violet-900', active: 'bg-violet-50/60', label: 'Wishlist' },
  applied:   { header: 'bg-blue-50',    title: 'text-blue-900',   count: 'bg-blue-200 text-blue-900',     active: 'bg-blue-50/60', label: 'Applied' },
  oa:        { header: 'bg-amber-50',   title: 'text-amber-900',  count: 'bg-amber-200 text-amber-900',   active: 'bg-amber-50/60', label: 'OA' },
  interview: { header: 'bg-cyan-50',    title: 'text-cyan-900',  count: 'bg-cyan-200 text-cyan-900',     active: 'bg-cyan-50/60', label: 'Interview' },
  offer:     { header: 'bg-green-50',   title: 'text-green-900',  count: 'bg-green-200 text-green-900',   active: 'bg-green-50/60', label: 'Offer' },
  rejected:  { header: 'bg-red-50',     title: 'text-red-900',    count: 'bg-red-200 text-red-900',       active: 'bg-red-50/60', label: 'Rejected' },
  ghosted:   { header: 'bg-slate-50',   title: 'text-slate-900',  count: 'bg-slate-200 text-slate-900',   active: 'bg-slate-50/60', label: 'Ghosted' },
}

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
  onAddCard?: (status: ApplicationStatus) => void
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
  onAddCard,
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
  const isEmpty = applications.length === 0
  const hasNoMatches = !isEmpty && filteredApplications.length === 0
  // Persistent "+ Add card" row instead of a filled full-height column — the
  // column shrink-wraps to its content, so this row is the natural bottom
  // edge for a short column instead of empty gray space.
  const showAddRow = layout === 'stack' && Boolean(onAddCard) && !showFallbackPlaceholder

  return (
    <div
      className={`${
        layout === 'grid' ? 'w-full h-full' : 'w-64 max-h-full flex-shrink-0'
      } flex flex-col min-h-0`}
    >
      <div className={`${s.header} rounded-t-xl border-b border-white/70 px-3 py-2 flex-shrink-0`}>
        <div className="flex items-center justify-between gap-2">
          <span className={`text-xs font-semibold ${s.title}`}>{s.label}</span>
          <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${s.count}`}>
            {filteredApplications.length}
          </span>
        </div>
        <div className="mt-2">
          <input
            type="search"
            value={searchCard}
            onChange={(e) => setSearchCard(e.target.value)}
            placeholder="🔍 Search this column..."
            className="w-full rounded-md border border-white/80 bg-white/90 px-2 py-1 text-xs text-gray-700 shadow-sm outline-none transition focus:border-blue-400 focus:ring-1 focus:ring-blue-200"
          />
        </div>
      </div>
      <div
        ref={setNodeRef}
        className={`bg-gray-50 rounded-b-xl p-2 min-h-0 overflow-y-auto transition-colors duration-150 ${
          isDropTarget ? s.active : ''
        } ${
          layout === 'grid'
            ? 'flex-1 grid auto-rows-max grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] gap-2'
            : 'flex flex-col gap-2'
        }`}
      >
        {isEmpty && !showFallbackPlaceholder && !showAddRow && (
          <div className="text-xs text-gray-400 text-center border border-dashed border-gray-200 rounded-lg p-3">
            No applications yet
          </div>
        )}
        {hasNoMatches && !showFallbackPlaceholder && (
          <div className="text-xs text-gray-400 text-center border border-dashed border-gray-200 rounded-lg p-3">
            No matching applications
          </div>
        )}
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
        {showAddRow && <AddCardRow onClick={() => onAddCard!(status)} />}
      </div>
    </div>
  )
}

function AddCardRow({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full flex-shrink-0 items-center justify-center gap-1.5 rounded-lg border border-dashed border-gray-300 py-2 text-xs font-medium text-gray-500 transition-colors hover:border-gray-400 hover:bg-white hover:text-gray-700"
    >
      <Plus className="h-3.5 w-3.5" />
      Add card
    </button>
  )
}

function DropPlaceholder() {
  return (
    <div className="min-h-[132px] rounded-xl border-2 border-dashed border-blue-300 bg-blue-50/70 shadow-inner transition-colors" />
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
