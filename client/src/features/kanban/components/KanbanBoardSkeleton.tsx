import type { ApplicationStatus } from '@/features/applications/types'
import { Skeleton } from '@/components/ui/skeleton'

interface Props {
  statuses: ApplicationStatus[]
}

export function KanbanBoardSkeleton({ statuses }: Props) {
  return (
    <div className="flex h-full min-w-full items-stretch gap-4 md:min-w-max">
      {statuses.map((status, columnIndex) => (
        <div
          key={status}
          className="flex h-full min-h-0 w-full flex-shrink-0 flex-col overflow-hidden rounded-2xl border border-app-border/60 bg-app-panel/50 md:w-64"
        >
          <div className="flex-shrink-0 border-b border-app-border/40 px-3 py-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2.5">
                <Skeleton className="h-8 w-8 shrink-0 rounded-xl" />
                <div className="min-w-0 space-y-1.5">
                  <Skeleton className="h-3 w-16" />
                  <Skeleton className="h-2.5 w-12" />
                </div>
              </div>
              <Skeleton className="h-5 w-6 rounded-full" />
            </div>
          </div>
          <div className="flex flex-1 flex-col gap-2.5 p-2.5">
            {Array.from({ length: cardsFor(columnIndex) }).map((_, cardIndex) => (
              <Skeleton key={cardIndex} className="h-[84px] w-full rounded-xl" />
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

function cardsFor(columnIndex: number) {
  // Vary the count per column so the skeleton doesn't look like a rigid grid.
  return [3, 2, 1, 2, 1, 1][columnIndex % 6]
}
