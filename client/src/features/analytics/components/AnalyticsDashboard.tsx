import {
  ArrowLeft,
  BarChart3,
  BriefcaseBusiness,
  CalendarDays,
  FileText,
  LayoutDashboard,
  TrendingUp,
} from 'lucide-react'
import { useState } from 'react'
import type { ReactNode } from 'react'
import type { Application, ApplicationStatus } from '@/features/applications/types'

const STATUS_LABELS: Record<ApplicationStatus, string> = {
  wishlist: 'Wishlist',
  applied: 'Applied',
  oa: 'OA',
  interview: 'Interview',
  offer: 'Offer',
  rejected: 'Rejected',
  ghosted: 'Ghosted',
}

const STATUS_COLORS: Record<ApplicationStatus, string> = {
  wishlist: 'var(--status-wishlist)',
  applied: 'var(--status-applied)',
  oa: 'var(--status-oa)',
  interview: 'var(--status-interview)',
  offer: 'var(--status-offer)',
  rejected: 'var(--status-rejected)',
  ghosted: 'var(--status-ghosted)',
}

const STATUS_ORDER: ApplicationStatus[] = ['wishlist', 'applied', 'oa', 'interview', 'offer', 'rejected', 'ghosted']

type TreemapGroup = 'role' | 'industry' | 'platform'

const TREEMAP_GROUPS: { value: TreemapGroup; label: string }[] = [
  { value: 'role', label: 'Role' },
  { value: 'industry', label: 'Industry' },
  { value: 'platform', label: 'Platform' },
]

interface Props {
  applications: Application[]
  userEmail: string
  onBack: () => void
  onOpenBoard: () => void
  onOpenResumes: () => void
  onLogout: () => void | Promise<void>
}

export function AnalyticsDashboard({
  applications,
  userEmail,
  onBack,
  onOpenBoard,
  onOpenResumes,
  onLogout,
}: Props) {
  const displayedApplications = applications
  const statusCounts = countByStatus(displayedApplications)
  const total = displayedApplications.length
  const activeCount = total - statusCounts.rejected - statusCounts.offer
  const interviewRate = percent(statusCounts.interview + statusCounts.offer, Math.max(total, 1))
  const offerRate = percent(statusCounts.offer, Math.max(total, 1))

  return (
    <div className="min-h-screen bg-muted">
      <div className="bg-card border-b border-border px-5 h-12 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onBack}
            className="p-1.5 rounded-md hover:bg-accent text-muted-foreground hover:text-foreground"
            aria-label="Back to board"
            title="Back to board"
          >
            <ArrowLeft size={16} />
          </button>
          <div className="w-2 h-2 rounded-full bg-primary" />
          <span className="text-sm font-semibold">InternshipTracker</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground hidden sm:inline">{userEmail}</span>
          <button
            type="button"
            onClick={onOpenBoard}
            className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 border border-border rounded-lg hover:bg-muted transition-colors"
          >
            <LayoutDashboard size={14} />
            Board
          </button>
          <button
            type="button"
            onClick={onOpenResumes}
            className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 border border-border rounded-lg hover:bg-muted transition-colors"
          >
            <FileText size={14} />
            Resumes
          </button>
          <button
            type="button"
            onClick={() => onLogout()}
            className="text-xs px-3 py-1.5 border border-border rounded-lg hover:bg-muted transition-colors text-muted-foreground"
          >
            Sign out
          </button>
        </div>
      </div>

      <main className="max-w-7xl mx-auto px-4 py-5 space-y-5">
        <section className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-primary">Analytics preview</p>
            <h1 className="text-2xl font-semibold text-foreground">Internship application insights</h1>
            <p className="text-sm text-muted-foreground mt-1">
              Showing analytics from your current application board.
            </p>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <MetricTile label="Applications" value={total.toString()} icon={<BriefcaseBusiness size={16} />} />
            <MetricTile label="Active" value={activeCount.toString()} icon={<TrendingUp size={16} />} />
            <MetricTile label="Interview rate" value={`${interviewRate}%`} icon={<BarChart3 size={16} />} />
            <MetricTile label="Offer rate" value={`${offerRate}%`} icon={<CalendarDays size={16} />} />
          </div>
        </section>

        <section className="grid grid-cols-1 lg:grid-cols-[1.25fr_0.75fr] gap-4">
          <AnalyticsPanel title="Application Pipeline" subtitle="Current number of applications in each active stage">
            <FunnelChart statusCounts={statusCounts} />
          </AnalyticsPanel>
          <AnalyticsPanel title="Status Breakdown" subtitle="Current distribution across your board">
            <StatusDonut statusCounts={statusCounts} total={total} />
          </AnalyticsPanel>
        </section>

        <section>
          <AnalyticsPanel title="Treemap by Role Performance" subtitle="Box area shows application volume. Color shows interview-to-offer momentum.">
            <RolePerformanceTreemap applications={displayedApplications} />
          </AnalyticsPanel>
        </section>

        <section>
          <AnalyticsPanel title="Application Activity" subtitle="Calendar heatmap of recent submissions">
            <ActivityHeatmap applications={displayedApplications} />
          </AnalyticsPanel>
        </section>
      </main>
    </div>
  )
}

function MetricTile({ label, value, icon }: { label: string; value: string; icon: ReactNode }) {
  return (
    <div className="bg-card border border-border rounded-lg px-3 py-2 min-w-28">
      <div className="flex items-center justify-between gap-3 text-muted-foreground/70">
        <span className="text-xs">{label}</span>
        {icon}
      </div>
      <p className="text-xl font-semibold text-foreground mt-1">{value}</p>
    </div>
  )
}

function AnalyticsPanel({
  title,
  subtitle,
  children,
}: {
  title: string
  subtitle: string
  children: ReactNode
}) {
  return (
    <section className="bg-card border border-border rounded-lg p-4">
      <div className="mb-4">
        <h2 className="text-sm font-semibold text-foreground">{title}</h2>
        <p className="text-xs text-muted-foreground mt-0.5">{subtitle}</p>
      </div>
      {children}
    </section>
  )
}

function FunnelChart({ statusCounts }: { statusCounts: Record<ApplicationStatus, number> }) {
  const stages: ApplicationStatus[] = ['wishlist', 'applied', 'oa', 'interview', 'offer']
  const max = Math.max(...stages.map(status => statusCounts[status]), 1)

  return (
    <div className="space-y-3">
      {stages.map(status => {
        const width = Math.max(18, (statusCounts[status] / max) * 100)

        return (
          <div key={status} className="grid grid-cols-[6.5rem_1fr] items-center gap-3">
            <span className="text-xs font-medium text-muted-foreground">{STATUS_LABELS[status]}</span>
            <div className="h-9 rounded-lg bg-muted overflow-hidden">
              <div
                className="h-full rounded-lg flex items-center justify-end pr-3 text-xs font-semibold text-primary-foreground"
                style={{ width: `${width}%`, backgroundColor: STATUS_COLORS[status] }}
              >
                {statusCounts[status]}
              </div>
            </div>
          </div>
        )
      })}
    </div>
  )
}

function StatusDonut({ statusCounts, total }: { statusCounts: Record<ApplicationStatus, number>; total: number }) {
  const radius = 44
  const circumference = 2 * Math.PI * radius
  const dashes = STATUS_ORDER.map(status => ({
    status,
    dash: total === 0 ? 0 : (statusCounts[status] / total) * circumference,
  }))
  const segments = dashes.map((segment, index) => {
    const offset = dashes.slice(0, index).reduce((sum, previous) => sum + previous.dash, 0)

    return {
      ...segment,
      offset,
    }
  })

  return (
    <div className="flex flex-col sm:flex-row items-center gap-5">
      <svg viewBox="0 0 120 120" className="w-40 h-40 flex-shrink-0" role="img" aria-label="Status breakdown donut chart">
        <circle cx="60" cy="60" r={radius} fill="transparent" stroke="var(--muted)" strokeWidth="18" />
        {segments.map(segment => (
          <circle
            key={segment.status}
            cx="60"
            cy="60"
            r={radius}
            fill="transparent"
            stroke={STATUS_COLORS[segment.status]}
            strokeWidth="18"
            strokeDasharray={`${segment.dash} ${circumference - segment.dash}`}
            strokeDashoffset={-segment.offset}
            transform="rotate(-90 60 60)"
          />
        ))}
        <text x="60" y="56" textAnchor="middle" className="fill-foreground text-lg font-semibold">
          {total}
        </text>
        <text x="60" y="73" textAnchor="middle" className="fill-muted-foreground text-[10px]">
          total
        </text>
      </svg>
      <div className="grid grid-cols-2 gap-x-5 gap-y-2 w-full">
        {STATUS_ORDER.map(status => (
          <div key={status} className="flex items-center gap-2 text-xs">
            <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: STATUS_COLORS[status] }} />
            <span className="text-muted-foreground">{STATUS_LABELS[status]}</span>
            <span className="ml-auto font-semibold text-foreground">{statusCounts[status]}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

function RolePerformanceTreemap({ applications }: { applications: Application[] }) {
  const [groupBy, setGroupBy] = useState<TreemapGroup>('role')
  const groupStats = buildTreemapGroupPerformance(applications, groupBy)
  const rects = buildTreemapRects(groupStats)
  const [activeCategory, setActiveCategory] = useState(groupStats[0]?.category ?? '')
  const activeStat = groupStats.find(stat => stat.category === activeCategory) ?? groupStats[0]

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg border border-border bg-muted p-1">
          {TREEMAP_GROUPS.map(group => (
            <button
              key={group.value}
              type="button"
              onClick={() => {
                setGroupBy(group.value)
                setActiveCategory('')
              }}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                groupBy === group.value
                  ? 'bg-card text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {group.label}
            </button>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">Hover or focus a box for details</p>
      </div>
      <div className="relative h-80 overflow-hidden rounded-lg bg-muted">
        {rects.map(({ stat, rect }) => {
          const color = getPerformanceColor(stat.score)
          const isCompact = rect.height < 18 || rect.width < 18

          return (
            <div
              key={stat.category}
              className={`absolute rounded-md border-2 border-card text-white flex flex-col justify-start overflow-hidden ${
                isCompact ? 'p-2' : 'p-3'
              }`}
              onMouseEnter={() => setActiveCategory(stat.category)}
              onFocus={() => setActiveCategory(stat.category)}
              tabIndex={0}
              style={{
                backgroundColor: color,
                left: `${rect.x}%`,
                top: `${rect.y}%`,
                width: `${rect.width}%`,
                height: `${rect.height}%`,
              }}
              title={`${stat.category}: ${stat.count} applications, ${stat.interviewCount} interviews, ${stat.offerCount} offers`}
            >
              <div>
                <span className={`block font-semibold truncate ${isCompact ? 'text-xs' : 'text-sm'}`}>
                  {stat.category}
                </span>
                <span className="block text-xs truncate">
                  {stat.count} {stat.count === 1 ? 'application' : 'applications'}
                </span>
              </div>
            </div>
          )
        })}
      </div>
      <div className="mt-3">
        <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
          <span>Performance color:</span>
          <span
            className="h-2 w-40 rounded-full"
            style={{ background: 'linear-gradient(90deg, #b0402f, #75695c, #57794e)' }}
          />
          <span>low</span>
          <span>strong</span>
        </div>
        {activeStat && (
          <div className="mt-3 rounded-lg border border-border bg-muted p-3">
            <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
              <div>
                <p className="text-sm font-semibold text-foreground">{activeStat.category}</p>
                <p className="text-xs text-muted-foreground">
                  {activeStat.count} applications from {activeStat.companies.length} companies
                </p>
              </div>
              <div className="grid grid-cols-3 gap-2 text-xs">
                <TreemapDetail label="Interview+" value={`${activeStat.interviewRate}%`} />
                <TreemapDetail label="Offer" value={`${activeStat.offerRate}%`} />
                <TreemapDetail label="Rejected" value={activeStat.statusCounts.rejected.toString()} />
              </div>
            </div>
            <p className="mt-2 text-xs text-muted-foreground truncate">
              Companies: {activeStat.companies.join(', ')}
            </p>
          </div>
        )}
      </div>
    </div>
  )
}

function TreemapDetail({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md bg-card px-3 py-2">
      <span className="block text-muted-foreground">{label}</span>
      <span className="block font-semibold text-foreground">{value}</span>
    </div>
  )
}

function ActivityHeatmap({ applications }: { applications: Application[] }) {
  const cells = buildHeatmapCells(applications)
  const max = Math.max(...cells.map(cell => cell.count), 1)
  const [activeDate, setActiveDate] = useState(cells.find(cell => cell.count > 0)?.date ?? cells[0]?.date ?? '')
  const activeCell = cells.find(cell => cell.date === activeDate) ?? cells[0]
  const summary = buildHeatmapSummary(cells)
  const monthLabel = getHeatmapRangeLabel(cells)

  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-3">
        <p className="text-xs font-medium text-muted-foreground">{monthLabel}</p>
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <span>Less</span>
          {[0, 1, 2, 3].map(level => (
            <span
              key={level}
              className="h-3 w-3 rounded-sm border border-card"
              style={{ backgroundColor: getActivityColor(level, 3) }}
            />
          ))}
          <span>More</span>
        </div>
      </div>

      <div className="grid grid-cols-7 gap-1 text-center text-[11px] text-muted-foreground/70 mb-1">
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(day => (
          <span key={day}>{day}</span>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-1">
        {cells.map(cell => (
          <button
            key={cell.date}
            type="button"
            title={`${formatFullDate(cell.date)}: ${cell.count} applications${cell.companies.length > 0 ? ` (${cell.companies.join(', ')})` : ''}`}
            onMouseEnter={() => setActiveDate(cell.date)}
            onFocus={() => setActiveDate(cell.date)}
            className="aspect-square rounded border border-card focus:outline-none focus:ring-2 focus:ring-ring"
            style={{ backgroundColor: getActivityColor(cell.count, max) }}
            aria-label={`${formatFullDate(cell.date)}: ${cell.count} applications`}
          />
        ))}
      </div>

      {activeCell && (
        <div className="mt-3 rounded-lg border border-border bg-muted p-3">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm font-semibold text-foreground">{formatFullDate(activeCell.date)}</p>
            <p className="text-xs text-muted-foreground">
              {activeCell.count} {activeCell.count === 1 ? 'application' : 'applications'}
            </p>
          </div>
          <p className="mt-1 text-xs text-muted-foreground truncate">
            {activeCell.companies.length > 0 ? `Companies: ${activeCell.companies.join(', ')}` : 'No applications recorded on this day.'}
          </p>
        </div>
      )}

      <div className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
        <ActivitySummaryTile label="This range" value={`${summary.total} applications`} />
        <ActivitySummaryTile label="Active days" value={summary.activeDays.toString()} />
        <ActivitySummaryTile label="Most active day" value={summary.mostActiveLabel} />
      </div>
    </div>
  )
}

function ActivitySummaryTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-border bg-muted px-3 py-2">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-sm font-semibold text-foreground mt-0.5">{value}</p>
    </div>
  )
}

function countByStatus(applications: Application[]) {
  return STATUS_ORDER.reduce((counts, status) => {
    counts[status] = applications.filter(application => application.status === status).length
    return counts
  }, {} as Record<ApplicationStatus, number>)
}

type TreemapGroupStat = {
  category: string
  count: number
  interviewCount: number
  offerCount: number
  interviewRate: number
  offerRate: number
  score: number
  companies: string[]
  statusCounts: Record<ApplicationStatus, number>
}

type TreemapRect = {
  x: number
  y: number
  width: number
  height: number
}

function buildTreemapGroupPerformance(applications: Application[], groupBy: TreemapGroup) {
  const grouped = applications.reduce<Record<string, Application[]>>((groups, application) => {
    const category = getTreemapCategory(application, groupBy)
    groups[category] = [...(groups[category] ?? []), application]
    return groups
  }, {})

  return Object.entries(grouped)
    .map(([category, categoryApplications]) => {
      const count = categoryApplications.length
      const interviewCount = categoryApplications.filter(application => (
        application.status === 'interview' || application.status === 'offer'
      )).length
      const offerCount = categoryApplications.filter(application => application.status === 'offer').length
      const interviewRate = percent(interviewCount, count)
      const offerRate = percent(offerCount, count)
      const score = (interviewRate * 0.7) + (offerRate * 0.3)
      const companies = [...new Set(categoryApplications.map(application => application.company))].sort()
      const statusCounts = countByStatus(categoryApplications)

      return {
        category,
        count,
        interviewCount,
        offerCount,
        interviewRate,
        offerRate,
        score,
        companies,
        statusCounts,
      }
    })
    .sort((a, b) => b.count - a.count || b.score - a.score)
}

function buildTreemapRects(stats: TreemapGroupStat[]) {
  return layoutTreemap(stats, { x: 0, y: 0, width: 100, height: 100 })
}

function layoutTreemap(stats: TreemapGroupStat[], rect: TreemapRect): { stat: TreemapGroupStat; rect: TreemapRect }[] {
  if (stats.length === 0) return []
  if (stats.length === 1) return [{ stat: stats[0], rect }]

  const total = stats.reduce((sum, stat) => sum + stat.count, 0)
  const splitIndex = findBalancedSplitIndex(stats)
  const firstGroup = stats.slice(0, splitIndex)
  const secondGroup = stats.slice(splitIndex)
  const firstTotal = firstGroup.reduce((sum, stat) => sum + stat.count, 0)
  const firstRatio = firstTotal / total

  if (rect.width >= rect.height) {
    const firstWidth = rect.width * firstRatio

    return [
      ...layoutTreemap(firstGroup, { ...rect, width: firstWidth }),
      ...layoutTreemap(secondGroup, {
        x: rect.x + firstWidth,
        y: rect.y,
        width: rect.width - firstWidth,
        height: rect.height,
      }),
    ]
  }

  const firstHeight = rect.height * firstRatio

  return [
    ...layoutTreemap(firstGroup, { ...rect, height: firstHeight }),
    ...layoutTreemap(secondGroup, {
      x: rect.x,
      y: rect.y + firstHeight,
      width: rect.width,
      height: rect.height - firstHeight,
    }),
  ]
}

function findBalancedSplitIndex(stats: TreemapGroupStat[]) {
  const total = stats.reduce((sum, stat) => sum + stat.count, 0)
  let runningTotal = 0
  let bestIndex = 1
  let bestDifference = Number.POSITIVE_INFINITY

  for (let index = 1; index < stats.length; index += 1) {
    runningTotal += stats[index - 1].count
    const difference = Math.abs((total / 2) - runningTotal)
    if (difference < bestDifference) {
      bestDifference = difference
      bestIndex = index
    }
  }

  return bestIndex
}

function getPerformanceColor(score: number) {
  if (score >= 50) return interpolateHexColor('#75695c', '#57794e', (score - 50) / 50)
  return interpolateHexColor('#b0402f', '#75695c', score / 50)
}

function getTreemapCategory(application: Application, groupBy: TreemapGroup) {
  if (groupBy === 'industry') return application.industry ?? getIndustryCategory(application)
  if (groupBy === 'platform') return application.platform
  return application.roleCategory ?? getRoleCategory(application.role)
}

function getApplicationSearchText(application: Application) {
  return [
    application.company,
    application.role,
    application.notes,
    application.url,
  ].filter(Boolean).join(' ').toLowerCase()
}

function getRoleCategory(role: string) {
  const normalizedRole = role.toLowerCase()
  const roleTokens = normalizedRole.split(/[^a-z0-9+]+/).filter(Boolean)
  if (normalizedRole.includes('machine') || normalizedRole.includes('ai')) return 'AI / ML'
  if (normalizedRole.includes('client advisor') || normalizedRole.includes('relationship manager')) return 'Client Advisory'
  if (normalizedRole.includes('finance') || normalizedRole.includes('investment') || normalizedRole.includes('risk')) return 'Investment / Finance'
  if (normalizedRole.includes('data') || normalizedRole.includes('analytics') || normalizedRole.includes('analyst')) return 'Data / Analytics'
  if (normalizedRole.includes('design') || normalizedRole.includes('ux') || normalizedRole.includes('visual')) return 'Design / UX'
  if (normalizedRole.includes('product')) return 'Product'
  if (normalizedRole.includes('cloud') || normalizedRole.includes('devops')) return 'Cloud / DevOps'
  if (normalizedRole.includes('security') || normalizedRole.includes('cyber')) return 'Cybersecurity'
  if (normalizedRole.includes('marketing') || normalizedRole.includes('growth')) return 'Marketing'
  if (normalizedRole.includes('operations')) return 'Operations'
  if (normalizedRole.includes('research')) return 'Research'
  if (
    normalizedRole.includes('software') ||
    normalizedRole.includes('engineering') ||
    normalizedRole.includes('frontend') ||
    normalizedRole.includes('backend') ||
    normalizedRole.includes('platform') ||
    roleTokens.some(token => ['swe', 'sde', 'se'].includes(token))
  ) {
    return 'Software Engineering'
  }
  return 'Other'
}

function getIndustryCategory(application: Application) {
  const text = getApplicationSearchText(application)

  if (matchesAny(text, [
    'teacher', 'teaching', 'tutor', 'tuition', 'education', 'academic',
    'school', 'academy', 'learning', 'student', 'curriculum',
  ])) {
    return 'Education'
  }

  if (matchesAny(text, [
    'hotel', 'hospitality', 'resort', 'tourism', 'guest', 'marina bay sands',
    'casino', 'travel',
  ])) {
    return 'Hospitality & Tourism'
  }

  if (matchesAny(text, [
    'bank', 'banking', 'finance', 'financial', 'investment', 'asset management',
    'wealth', 'insurance', 'fintech', 'capital', 'securities',
  ])) {
    return 'Banking & Finance'
  }

  if (matchesAny(text, [
    'software', 'technology', 'tech', 'saas', 'cloud', 'cyber', 'developer',
    'engineering', 'platform', 'data pipeline', 'dashboard', 'analytics',
  ])) {
    return 'Technology'
  }

  if (matchesAny(text, ['consulting', 'consultant', 'advisory', 'strategy'])) {
    return 'Consulting'
  }

  if (matchesAny(text, ['healthcare', 'health', 'medical', 'clinic', 'hospital', 'pharma'])) {
    return 'Healthcare'
  }

  if (matchesAny(text, ['retail', 'e-commerce', 'commerce', 'consumer', 'fmcg'])) {
    return 'Retail & Consumer'
  }

  if (matchesAny(text, ['government', 'public sector', 'ministry', 'statutory board'])) {
    return 'Government'
  }

  if (matchesAny(text, ['media', 'content', 'advertising', 'marketing', 'campaign'])) {
    return 'Media & Marketing'
  }

  if (matchesAny(text, ['real estate', 'property', 'construction', 'built environment'])) {
    return 'Real Estate'
  }

  return 'Other'
}

function matchesAny(text: string, phrases: string[]) {
  return phrases.some((phrase) => text.includes(phrase))
}

function interpolateHexColor(start: string, end: string, amount: number) {
  const startRgb = hexToRgb(start)
  const endRgb = hexToRgb(end)
  const clampedAmount = Math.min(Math.max(amount, 0), 1)
  const nextRgb = startRgb.map((channel, index) => (
    Math.round(channel + ((endRgb[index] - channel) * clampedAmount))
  ))

  return `rgb(${nextRgb.join(', ')})`
}

function hexToRgb(hex: string) {
  const normalized = hex.replace('#', '')

  return [
    Number.parseInt(normalized.slice(0, 2), 16),
    Number.parseInt(normalized.slice(2, 4), 16),
    Number.parseInt(normalized.slice(4, 6), 16),
  ]
}

type HeatmapCell = {
  date: string
  count: number
  companies: string[]
}

function buildHeatmapCells(applications: Application[]): HeatmapCell[] {
  const applicationsByDate = applications.reduce<Record<string, Application[]>>((acc, application) => {
    const key = application.createdAt.slice(0, 10)
    acc[key] = [...(acc[key] ?? []), application]
    return acc
  }, {})
  const applicationDates = applications.map(application => new Date(application.createdAt))
  const earliestDate = applicationDates.length > 0
    ? new Date(Math.min(...applicationDates.map(date => date.getTime())))
    : new Date()
  const latestDate = applicationDates.length > 0
    ? new Date(Math.max(...applicationDates.map(date => date.getTime())))
    : new Date()
  const start = getMonday(earliestDate)
  const end = getSunday(latestDate)
  const dayCount = daysBetween(start, end) + 1

  return Array.from({ length: dayCount }, (_, index) => {
    const date = new Date(start)
    date.setDate(start.getDate() + index)
    const key = date.toISOString().slice(0, 10)
    const dayApplications = applicationsByDate[key] ?? []

    return {
      date: key,
      count: dayApplications.length,
      companies: [...new Set(dayApplications.map(application => application.company))].sort(),
    }
  })
}

function buildHeatmapSummary(cells: HeatmapCell[]) {
  const total = cells.reduce((sum, cell) => sum + cell.count, 0)
  const activeDays = cells.filter(cell => cell.count > 0).length
  const mostActiveCell = cells.reduce<HeatmapCell | null>((best, cell) => {
    if (!best || cell.count > best.count) return cell
    return best
  }, null)

  return {
    total,
    activeDays,
    mostActiveLabel: mostActiveCell && mostActiveCell.count > 0
      ? `${formatShortDate(mostActiveCell.date)} (${mostActiveCell.count})`
      : 'None yet',
  }
}

function getActivityColor(count: number, max: number) {
  if (count === 0) return 'var(--muted)'
  const intensity = count / Math.max(max, 1)
  if (intensity > 0.66) return 'color-mix(in srgb, var(--primary) 85%, transparent)'
  if (intensity > 0.33) return 'color-mix(in srgb, var(--primary) 55%, transparent)'
  return 'color-mix(in srgb, var(--primary) 28%, transparent)'
}

function getHeatmapRangeLabel(cells: HeatmapCell[]) {
  if (cells.length === 0) return 'Activity'
  const first = new Date(cells[0].date)
  const last = new Date(cells[cells.length - 1].date)
  const firstLabel = first.toLocaleDateString('en-SG', { month: 'short', year: 'numeric' })
  const lastLabel = last.toLocaleDateString('en-SG', { month: 'short', year: 'numeric' })

  return firstLabel === lastLabel ? firstLabel : `${firstLabel} - ${lastLabel}`
}

function getMonday(date: Date) {
  const next = new Date(date)
  const day = next.getDay()
  const difference = day === 0 ? -6 : 1 - day
  next.setDate(next.getDate() + difference)
  next.setHours(0, 0, 0, 0)
  return next
}

function getSunday(date: Date) {
  const next = new Date(date)
  const day = next.getDay()
  const difference = day === 0 ? 0 : 7 - day
  next.setDate(next.getDate() + difference)
  next.setHours(0, 0, 0, 0)
  return next
}

function daysBetween(start: Date, end: Date) {
  return Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24))
}

function formatFullDate(date: string) {
  return new Date(date).toLocaleDateString('en-SG', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
}

function formatShortDate(date: string) {
  return new Date(date).toLocaleDateString('en-SG', { day: 'numeric', month: 'short' })
}

function percent(value: number, total: number) {
  return Math.round((value / total) * 100)
}
