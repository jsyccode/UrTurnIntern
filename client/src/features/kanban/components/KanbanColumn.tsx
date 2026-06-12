import { useDraggable, useDroppable } from '@dnd-kit/core'
import type { Application, ApplicationStatus } from '@/features/applications/types'
import { ApplicationCard } from '@/features/applications/components/ApplicationCard'
import { useState } from 'react';

const COLUMN_STYLES: Record<ApplicationStatus, { header: string; title: string; count: string; label: string }> = {
  wishlist:  { header: 'bg-violet-50',  title: 'text-violet-900', count: 'bg-violet-200 text-violet-900', label: 'Wishlist' },
  applied:   { header: 'bg-blue-50',    title: 'text-blue-900',   count: 'bg-blue-200 text-blue-900',     label: 'Applied' },
  oa:        { header: 'bg-amber-50',   title: 'text-amber-900',  count: 'bg-amber-200 text-amber-900',   label: 'OA' },
  interview: { header: 'bg-cyan-50',    title: 'text-cyan-900',  count: 'bg-cyan-200 text-cyan-900',     label: 'Interview' },
  offer:     { header: 'bg-green-50',   title: 'text-green-900',  count: 'bg-green-200 text-green-900',   label: 'Offer' },
  rejected:  { header: 'bg-red-50',     title: 'text-red-900',    count: 'bg-red-200 text-red-900',       label: 'Rejected' },
  ghosted:   { header: 'bg-slate-50',   title: 'text-slate-900',  count: 'bg-slate-200 text-slate-900',   label: 'Ghosted' },
}

interface Props {
  status: ApplicationStatus
  applications: Application[]
  onCardClick?: (app: Application) => void
  onEdit?: (app: Application) => void
  onDelete?: (app: Application) => void
}

export function KanbanColumn({
  status,
  applications,
  onCardClick,
  onEdit,
  onDelete
}: Props) {
  const s = COLUMN_STYLES[status]
  const { isOver, setNodeRef } = useDroppable({ id: status })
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

  return (
    <div className="w-52 h-full flex-shrink-0 flex flex-col min-h-0">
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
        className={`bg-gray-50 rounded-b-xl p-2 flex-1 min-h-0 overflow-y-auto flex flex-col gap-2 transition-colors ${
          isOver ? 'bg-gray-100' : ''
        }`}
      >
        {applications.length === 0 ? (
          <div className="text-xs text-gray-400 text-center border border-dashed border-gray-200 rounded-lg p-3">
            No applications yet
          </div>
        ) : filteredApplications.length === 0 ? (
          <div className="text-xs text-gray-400 text-center border border-dashed border-gray-200 rounded-lg p-3">
            No matching applications
          </div>
        ) : (
          filteredApplications.map((app) => (
            <DraggableApplicationCard
              key={app.id}
              application={app}
              onClick={() => onCardClick?.(app)}
              onEdit={() => onEdit?.(app)}
              onDelete={() => onDelete?.(app)}
              documentCount={app.documentCount ?? 0}
            />
          ))
        )}
      </div>
    </div>
  )
}

function DraggableApplicationCard({
  application,
  onClick,
  onEdit,
  onDelete,
  documentCount,
}: {
  application: Application
  onClick?: () => void
  onEdit?: () => void
  onDelete?: () => void
  documentCount?: number
}) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: application.id,
  })

  return (
    <div
      ref={setNodeRef}
      style={{
        opacity: isDragging ? 0.55 : 1,
        transform: transform
          ? `translate3d(${transform.x}px, ${transform.y}px, 0)`
          : undefined,
      }}
      {...listeners}
      {...attributes}
    >
      <ApplicationCard
        application={application}
        onClick={onClick}
        onEdit={onEdit}
        onDelete={onDelete}
        documentCount={documentCount}
      />
    </div>
  )
}
