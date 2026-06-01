import { useDraggable, useDroppable } from '@dnd-kit/core'
import type { Application, ApplicationStatus } from '@/features/applications/types'
import { ApplicationCard } from '@/features/applications/components/ApplicationCard'

const COLUMN_STYLES: Record<ApplicationStatus, { header: string; title: string; count: string; label: string }> = {
  wishlist:  { header: 'bg-violet-50',  title: 'text-violet-900', count: 'bg-violet-200 text-violet-900', label: 'Wishlist' },
  applied:   { header: 'bg-blue-50',    title: 'text-blue-900',   count: 'bg-blue-200 text-blue-900',     label: 'Applied' },
  oa:        { header: 'bg-amber-50',   title: 'text-amber-900',  count: 'bg-amber-200 text-amber-900',   label: 'OA' },
  interview: { header: 'bg-cyan-50',    title: 'text-cyan-900',  count: 'bg-cyan-200 text-cyan-900',     label: 'Interview' },
  offer:     { header: 'bg-green-50',   title: 'text-green-900',  count: 'bg-green-200 text-green-900',   label: 'Offer' },
  rejected:  { header: 'bg-red-50',     title: 'text-red-900',    count: 'bg-red-200 text-red-900',       label: 'Rejected' },
}

interface Props {
  status: ApplicationStatus
  applications: Application[]
  onCardClick?: (app: Application) => void
  onEdit?: (app: Application) => void
  onDelete?: (app: Application) => void
  getDocumentCount?: (appId: string) => number
}

export function KanbanColumn({
  status,
  applications,
  onCardClick,
  onEdit,
  onDelete,
  getDocumentCount,
}: Props) {
  const s = COLUMN_STYLES[status]
  const { isOver, setNodeRef } = useDroppable({ id: status })

  return (
    <div className="w-52 flex-shrink-0">
      <div className={`${s.header} rounded-t-xl px-3 py-2 flex items-center justify-between`}>
        <span className={`text-xs font-semibold ${s.title}`}>{s.label}</span>
        <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${s.count}`}>
          {applications.length}
        </span>
      </div>
      <div
        ref={setNodeRef}
        className={`bg-gray-50 rounded-b-xl p-2 flex flex-col gap-2 min-h-64 transition-colors ${
          isOver ? 'bg-gray-100' : ''
        }`}
      >
        {applications.length === 0 ? (
          <div className="text-xs text-gray-400 text-center border border-dashed border-gray-200 rounded-lg p-3">
            No applications yet
          </div>
        ) : (
          applications.map(app => (
            <DraggableApplicationCard
              key={app.id}
              application={app}
              onClick={() => onCardClick?.(app)}
              onEdit={() => onEdit?.(app)}
              onDelete={() => onDelete?.(app)}
              documentCount={getDocumentCount?.(app.id) ?? 0}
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
