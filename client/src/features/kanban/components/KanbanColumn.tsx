import { useDraggable, useDroppable } from '@dnd-kit/core'
import type { Application, ApplicationStatus } from '@/features/applications/types'
import type { CalendarEvent } from '@/features/calendar/types'
import { ApplicationCard } from '@/features/applications/components/ApplicationCard'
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
  onStartPractice?: (app: Application) => void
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
  onStartPractice,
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
        className={`bg-gray-50 rounded-b-xl p-2 flex-1 min-h-0 overflow-y-auto transition-colors duration-150 ${
          isDropTarget ? s.active : ''
        } ${layout === 'grid' ? 'grid auto-rows-max grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] gap-2' : 'flex flex-col gap-2'}`}
      >
        {applications.length === 0 && !showFallbackPlaceholder ? (
          <div className="text-xs text-gray-400 text-center border border-dashed border-gray-200 rounded-lg p-3">
            No applications yet
          </div>
        ) : filteredApplications.length === 0 && !showFallbackPlaceholder ? (
          <div className="text-xs text-gray-400 text-center border border-dashed border-gray-200 rounded-lg p-3">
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
                onStartPractice={() => onStartPractice?.(app)}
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
          onStartPractice={onStartPractice}
          interviewEvent={interviewEvent}
          documentCount={documentCount}
        />
      )}
    </div>
  )
}
