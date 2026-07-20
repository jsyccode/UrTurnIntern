import type { CalendarDisplayEvent } from '../types'
import { WEEKDAYS, eventDateKey, startOfMonth, toDateKey } from '../dateUtils'
import { statusColor } from '../eventColors'
import { Button } from '@/components/ui/button'

interface Props {
  month: Date
  events: CalendarDisplayEvent[]
  selectedDate: string | null
  onSelectDate: (dateKey: string) => void
}

// Month grid: one button per day. A day with one event shows a single dot in
// its application's status colour; a day with several shows a bar segmented by
// each event's status colour (bullet 2).
export function CalendarMonthGrid({ month, events, selectedDate, onSelectDate }: Props) {
  const first = startOfMonth(month)
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate()
  const leadingBlanks = first.getDay() // 0 (Sun) .. 6 (Sat)
  const todayKey = toDateKey(new Date())

  // Collect each day's event colours (one entry per event) for the indicators.
  const colorsByDate = new Map<string, string[]>()
  for (const event of events) {
    const key = eventDateKey(event)
    const colors = colorsByDate.get(key) ?? []
    colors.push(statusColor(event.applicationStatus))
    colorsByDate.set(key, colors)
  }

  const cells: Array<{ day: number; key: string } | null> = []
  for (let i = 0; i < leadingBlanks; i++) cells.push(null)
  for (let day = 1; day <= daysInMonth; day++) {
    cells.push({
      day,
      key: toDateKey(new Date(month.getFullYear(), month.getMonth(), day)),
    })
  }

  return (
    <div>
      <div className="grid grid-cols-7 gap-1 mb-1">
        {WEEKDAYS.map((w) => (
          <div key={w} className="text-center text-[11px] font-medium text-app-faint py-1">
            {w}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {cells.map((cell, idx) => {
          if (!cell) return <div key={`blank-${idx}`} />
          const colors = colorsByDate.get(cell.key) ?? []
          const isToday = cell.key === todayKey
          const isSelected = cell.key === selectedDate
          return (
            <Button
              key={cell.key}
              variant="ghost"
              onClick={() => onSelectDate(cell.key)}
              className={[
                'h-auto w-full relative aspect-square rounded-lg flex items-center justify-center text-sm transition-colors',
                isSelected
                  ? 'bg-emerald-500 text-white font-medium'
                  : 'hover:bg-app-soft text-app-body',
                isToday && !isSelected ? 'ring-1 ring-emerald-400 text-app-accent font-semibold' : '',
              ].join(' ')}
            >
              {cell.day}
              {colors.length > 0 && (
                // On the selected (filled) cell, sit the indicator on a white
                // pill so every colour stays visible.
                <span
                  className={[
                    'absolute bottom-1 left-1/2 -translate-x-1/2 flex items-center justify-center',
                    isSelected ? 'rounded-full bg-app-panel p-0.5' : '',
                  ].join(' ')}
                >
                  {colors.length === 1 ? (
                    <span className={`h-1.5 w-1.5 rounded-full ${colors[0]}`} />
                  ) : (
                    <span className="flex h-1.5 w-5 overflow-hidden rounded-full">
                      {colors.map((color, i) => (
                        <span key={i} className={`flex-1 ${color}`} />
                      ))}
                    </span>
                  )}
                </span>
              )}
            </Button>
          )
        })}
      </div>
    </div>
  )
}
