import { useState } from 'react'
import { CalendarClock, Filter, Search } from 'lucide-react'

import { NumberTicker } from '@/components/ui/number-ticker'
import { Button } from '@/components/ui/button'
import type { Application, ApplicationStatus, Platform } from '@/features/applications/types'
import type { CalendarEvent } from '@/features/calendar/types'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  APPLICATION_PLATFORMS,
  APPLICATION_STATUS_ORDER,
  formatApplicationStatus,
} from '@/features/applications/uiOptions'
import { TodayPanel } from './TodayPanel'
import { getTodayActions } from '../todayActions'

const STATUSES: ApplicationStatus[] = APPLICATION_STATUS_ORDER.filter((status) => status !== 'ghosted')

interface Props {
  totalCount: number
  visibleCount: number
  submittedCount: number
  searchQuery: string
  status: 'all' | ApplicationStatus
  platform: 'all' | Platform
  sort: 'newest' | 'oldest' | 'company' | 'role'
  applications: Application[]
  calendarEvents: CalendarEvent[]
  onSearchChange: (value: string) => void
  onStatusChange: (value: 'all' | ApplicationStatus) => void
  onPlatformChange: (value: 'all' | Platform) => void
  onSortChange: (value: 'newest' | 'oldest' | 'company' | 'role') => void
  onOpenApplication: (application: Application) => void
}

export function BoardToolbar({
  totalCount,
  visibleCount,
  submittedCount,
  searchQuery,
  status,
  platform,
  sort,
  applications,
  calendarEvents,
  onSearchChange,
  onStatusChange,
  onPlatformChange,
  onSortChange,
  onOpenApplication,
}: Props) {
  const filtered = visibleCount !== totalCount
  const [todayOpen, setTodayOpen] = useState(false)
  const todayActions = getTodayActions(applications, calendarEvents)
  const overdueCount = todayActions.filter((action) => action.daysAway < 0).length

  return (
    <div className="border-b border-app-border bg-app-panel/75 px-4 py-3 backdrop-blur-xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-4">
          <div>
            <h1 className="text-base font-semibold text-app-ink">Application board</h1>
            <p className="text-xs text-app-muted">
              {filtered
                ? `${visibleCount} of ${totalCount} applications`
                : `${totalCount} role${totalCount === 1 ? '' : 's'} across your pipeline`}
            </p>
          </div>
          <div
            className="hidden items-center gap-2 rounded-xl border border-app-accent-strong/20 bg-app-accent-soft px-3 py-1.5 shadow-[0_8px_26px_-18px_rgba(var(--app-accent-rgb),0.45)] sm:flex"
            aria-label={`${submittedCount} applications submitted so far`}
          >
            <NumberTicker
              value={submittedCount}
              className="text-lg font-bold tracking-tight text-app-success"
            />
            <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-app-success">
              submitted
            </span>
          </div>
        </div>

        <div className="flex flex-1 items-center justify-end gap-2 sm:flex-none">
          <label className="relative min-w-0 flex-1 sm:w-64 sm:flex-none">
            <span className="sr-only">Search applications</span>
            <Search
              size={14}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-app-faint"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(event) => onSearchChange(event.target.value)}
              placeholder="Search applications"
              className="w-full rounded-xl border border-app-border bg-app-bg py-2 pl-9 pr-3 text-xs text-app-ink outline-none transition placeholder:text-app-faint focus:border-app-accent focus:bg-app-panel focus:ring-2 focus:ring-app-accent/20"
            />
          </label>

          <DropdownMenu open={todayOpen} onOpenChange={setTodayOpen}>
            <DropdownMenuTrigger
              render={
                <Button
                  type="button"
                  variant="ghost"
                  aria-label="Today's deadlines and interviews"
                  className={`h-auto w-auto relative flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition ${
                    overdueCount > 0
                      ? 'border-red-400/30 bg-red-400/10 text-app-danger'
                      : todayActions.length > 0
                        ? 'border-amber-400/30 bg-amber-400/10 text-app-warning'
                        : 'border-app-border text-app-muted hover:bg-app-bg'
                  }`}
                />
              }
            >
              <CalendarClock size={14} />
              <span className="hidden sm:inline">Today</span>
              {todayActions.length > 0 && (
                <span
                  className={`grid h-4 min-w-4 place-items-center rounded-full px-1 text-[10px] font-semibold text-white ${
                    overdueCount > 0 ? 'bg-red-600' : 'bg-amber-600'
                  }`}
                >
                  {todayActions.length}
                </span>
              )}
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-80 rounded-xl border border-app-border bg-app-panel p-3 shadow-xl">
              <TodayPanel
                applications={applications}
                events={calendarEvents}
                onOpenApplication={(application) => {
                  setTodayOpen(false)
                  onOpenApplication(application)
                }}
              />
            </DropdownMenuContent>
          </DropdownMenu>

          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  type="button"
                  variant="ghost"
                  aria-label="Filter and sort applications"
                  className={`h-auto w-auto flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition ${
                    status !== 'all' || platform !== 'all'
                      ? 'border-app-accent-strong/30 bg-app-accent-soft text-app-accent-strong'
                      : 'border-app-border text-app-muted hover:bg-app-bg'
                  }`}
                />
              }
            >
              <Filter size={14} />
              <span className="hidden sm:inline">Filter & sort</span>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-72 rounded-xl border border-app-border bg-app-panel p-3 shadow-xl">
              <FilterControls
                status={status}
                platform={platform}
                sort={sort}
                onStatusChange={onStatusChange}
                onPlatformChange={onPlatformChange}
                onSortChange={onSortChange}
              />
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </div>
  )
}

function FilterControls({
  status,
  platform,
  sort,
  onStatusChange,
  onPlatformChange,
  onSortChange,
}: Pick<Props, 'status' | 'platform' | 'sort' | 'onStatusChange' | 'onPlatformChange' | 'onSortChange'>) {
  return (
    <div>
      <div className="mb-3">
        <p className="text-xs font-semibold text-app-ink">Filter applications</p>
        <p className="mt-0.5 text-[11px] text-app-faint">Narrow the board without changing your data.</p>
      </div>
      <div className="space-y-3">
        <FilterSelect
          label="Status"
          value={status}
          onChange={(value) => onStatusChange(value as 'all' | ApplicationStatus)}
          options={[
            { value: 'all', label: 'All statuses' },
            ...STATUSES.map((value) => ({ value, label: statusLabel(value) })),
          ]}
        />
        <FilterSelect
          label="Platform"
          value={platform}
          onChange={(value) => onPlatformChange(value as 'all' | Platform)}
          options={[
            { value: 'all', label: 'All platforms' },
            ...APPLICATION_PLATFORMS.map((value) => ({ value, label: value })),
          ]}
        />
        <FilterSelect
          label="Sort"
          value={sort}
          onChange={(value) => onSortChange(value as Props['sort'])}
          options={[
            { value: 'newest', label: 'Newest first' },
            { value: 'oldest', label: 'Oldest first' },
            { value: 'company', label: 'Company A–Z' },
            { value: 'role', label: 'Role A–Z' },
          ]}
        />
      </div>
      <div className="mt-3 flex items-center justify-between">
        <Button
          type="button"
          variant="ghost"
          onClick={() => {
            onStatusChange('all')
            onPlatformChange('all')
            onSortChange('newest')
          }}
          className="h-auto w-auto text-xs text-app-muted hover:text-app-ink"
        >
          Reset
        </Button>
        <span className="text-[10px] text-app-faint">Updates instantly</span>
      </div>
    </div>
  )
}

function FilterSelect({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: string
  options: { value: string; label: string }[]
  onChange: (value: string) => void
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-app-muted">{label}</span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="w-full rounded-lg border border-app-border bg-app-panel px-2.5 py-2 text-sm"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>{option.label}</option>
        ))}
      </select>
    </label>
  )
}

function statusLabel(status: ApplicationStatus) {
  return formatApplicationStatus(status)
}
