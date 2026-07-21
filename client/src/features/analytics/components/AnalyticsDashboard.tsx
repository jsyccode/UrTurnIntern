import {
  ArrowLeft,
  ArrowUpRight,
  BarChart3,
  BriefcaseBusiness,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  FileText,
  LayoutDashboard,
  ListChecks,
  Sparkles,
  TrendingUp,
} from 'lucide-react'
import { useState } from 'react'
import type { ReactNode } from 'react'
import { motion } from 'motion/react'
import type { Application, ApplicationStatus } from '@/features/applications/types'
import { NumberTicker } from '@/components/ui/number-ticker'
import { AnimatedTabs } from '@/components/ui/tabs'
import { ThemeSwitcher } from '@/components/theme/ThemeSwitcher'
import { AppLogo } from '@/components/AppLogo'
import { Button } from '@/components/ui/button'
import {
  APPLICATION_STATUS_LABELS,
  APPLICATION_STATUS_ORDER,
} from '@/features/applications/uiOptions'

const STATUS_LABELS = APPLICATION_STATUS_LABELS

const STATUS_COLORS: Record<ApplicationStatus, string> = {
  wishlist: '#7c3aed',
  applied: '#2563eb',
  oa: '#d97706',
  interview: '#0891b2',
  offer: '#16a34a',
  rejected: '#dc2626',
  ghosted: '#64748b',
}

const STATUS_ORDER: ApplicationStatus[] = APPLICATION_STATUS_ORDER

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
  const activeCount = total - statusCounts.rejected - statusCounts.offer - statusCounts.ghosted
  const interviewRate = percent(statusCounts.interview + statusCounts.offer, Math.max(total, 1))
  const offerRate = percent(statusCounts.offer, Math.max(total, 1))
  const topPlatform = mostCommon(displayedApplications.map((application) => application.platform))
  const leadingStage: ApplicationStatus = STATUS_ORDER
    .filter((status) => status !== 'rejected' && status !== 'ghosted')
    .reduce<ApplicationStatus>(
      (best, status) => statusCounts[status] > statusCounts[best] ? status : best,
      'wishlist'
    )
  const nextDeadline = displayedApplications
    .filter((application) => application.deadline && !['offer', 'rejected', 'ghosted'].includes(application.status))
    .sort((a, b) => a.deadline!.localeCompare(b.deadline!))[0]

  return (
    <div className="min-h-screen overflow-x-hidden app-page">
      <div className="sticky top-0 z-30 flex h-14 min-w-0 items-center justify-between gap-3 border-b border-app-border/80 bg-app-panel/85 px-5 backdrop-blur-xl">
        <div className="flex min-w-0 items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            onClick={onBack}
            className="h-auto w-auto p-1.5 rounded-md hover:bg-app-soft text-app-muted hover:text-app-ink"
            aria-label="Back to board"
            title="Back to board"
          >
            <ArrowLeft size={16} />
          </Button>
          <AppLogo size={32} />
          <div className="min-w-0">
            <span className="block text-sm font-semibold text-app-ink">Intern analytics</span>
            <span className="hidden text-[10px] text-app-faint sm:block">Your application signal, not just totals</span>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <ThemeSwitcher />
          <span className="text-xs text-app-muted hidden sm:inline">{userEmail}</span>
          <Button
            type="button"
            variant="ghost"
            onClick={onOpenBoard}
            className="h-auto w-auto inline-flex items-center gap-1.5 text-xs px-3 py-1.5 border border-app-border rounded-lg hover:bg-app-bg transition-colors"
          >
            <LayoutDashboard size={14} />
            Board
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={onOpenResumes}
            className="h-auto w-auto inline-flex items-center gap-1.5 text-xs px-3 py-1.5 border border-app-border rounded-lg hover:bg-app-bg transition-colors"
          >
            <FileText size={14} />
            Resumes
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={() => onLogout()}
            className="h-auto w-auto text-xs px-3 py-1.5 border border-app-border rounded-lg hover:bg-app-bg transition-colors text-app-muted"
          >
            Sign out
          </Button>
        </div>
      </div>

      <main className="mx-auto min-w-0 max-w-7xl space-y-5 px-4 py-6">
        <motion.section
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          className="relative overflow-hidden rounded-3xl border border-app-border bg-app-deep px-6 py-7 text-white shadow-[0_24px_70px_-36px_rgba(15,23,42,0.8)]"
        >
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_1px_1px,rgba(255,255,255,0.13)_1px,transparent_0)] bg-size-[22px_22px]" />
          <div className="pointer-events-none absolute -right-20 -top-24 h-72 w-72 rounded-full bg-emerald-400/15 blur-3xl" />
          <div className="relative grid gap-6 lg:grid-cols-[1fr_auto] lg:items-end">
            <div>
              <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-white/15 bg-app-panel/10 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-200">
                <Sparkles size={12} />
                Live board intelligence
              </div>
              <h1 className="max-w-2xl text-3xl font-semibold tracking-tight">
                See where your search is moving and where it is stuck.
              </h1>
              <p className="mt-2 max-w-xl text-sm leading-6 text-slate-300">
                Every chart is calculated from the applications currently saved on your board.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <MetricTile label="Applications" value={total.toString()} icon={<BriefcaseBusiness size={16} />} dark />
              <MetricTile label="Active" value={activeCount.toString()} icon={<TrendingUp size={16} />} dark />
              <MetricTile label="Interview+" value={`${interviewRate}%`} icon={<BarChart3 size={16} />} dark />
              <MetricTile label="Offers" value={`${offerRate}%`} icon={<CalendarDays size={16} />} dark />
            </div>
          </div>
        </motion.section>

        {total === 0 ? (
          <AnalyticsEmptyState onOpenBoard={onOpenBoard} />
        ) : (
          <>
            <motion.section
              className="grid min-w-0 gap-3 md:grid-cols-3"
              initial="hidden"
              whileInView="visible"
              viewport={{ once: true, amount: 0.2 }}
              variants={{
                hidden: {},
                visible: { transition: { staggerChildren: 0.08 } },
              }}
            >
              <SignalCard
                eyebrow="Strongest source"
                title={topPlatform ?? 'No source data yet'}
                detail={topPlatform ? 'The platform appearing most often on your current board.' : 'Add applications to compare sources.'}
              />
              <SignalCard
                eyebrow="Largest active stage"
                title={STATUS_LABELS[leadingStage]}
                detail={`${statusCounts[leadingStage]} application${statusCounts[leadingStage] === 1 ? '' : 's'} currently sit here.`}
              />
              <SignalCard
                eyebrow="Next deadline"
                title={nextDeadline ? nextDeadline.company : 'Nothing scheduled'}
                detail={nextDeadline ? `${nextDeadline.role} · ${formatShortDate(nextDeadline.deadline!)}` : 'No active application deadlines found.'}
              />
            </motion.section>

            <section className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,0.7fr)]">
              <AnalyticsPanel index={0} title="Application pipeline" subtitle="Current number of applications in each active stage">
                <FunnelChart statusCounts={statusCounts} />
              </AnalyticsPanel>
              <AnalyticsPanel index={1} title="Status breakdown" subtitle="Current distribution across your board">
                <StatusDonut statusCounts={statusCounts} total={total} />
              </AnalyticsPanel>
            </section>

            <section className="min-w-0">
              <AnalyticsPanel index={2} title="Performance map" subtitle="Area represents application volume; color represents progression toward interviews and offers.">
                <RolePerformanceTreemap applications={displayedApplications} />
              </AnalyticsPanel>
            </section>

            <section className="min-w-0">
              <AnalyticsPanel index={3} title="Application activity" subtitle="A calendar heatmap of when you submitted applications.">
                <ActivityHeatmap applications={displayedApplications} />
              </AnalyticsPanel>
            </section>
          </>
        )}
      </main>
    </div>
  )
}

function AnalyticsEmptyState({ onOpenBoard }: { onOpenBoard: () => void }) {
  const previews = [
    {
      icon: TrendingUp,
      title: 'Pipeline movement',
      detail: 'See where applications collect and which stages need attention.',
    },
    {
      icon: BarChart3,
      title: 'Response patterns',
      detail: 'Compare sources, roles, and progression once your board has history.',
    },
    {
      icon: CalendarDays,
      title: 'Application rhythm',
      detail: 'Understand when you apply and what deadlines are coming next.',
    },
  ]

  return (
    <motion.section
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      className="overflow-hidden rounded-3xl border border-app-border bg-app-panel shadow-[0_22px_60px_-44px_rgba(15,23,42,0.75)]"
    >
      <div className="grid gap-8 px-6 py-8 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:items-center lg:px-10 lg:py-12">
        <div>
          <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-app-accent-soft text-app-accent-strong">
            <ListChecks size={20} aria-hidden="true" />
          </span>
          <p className="mt-5 text-xs font-semibold uppercase tracking-[0.16em] text-app-accent-strong">
            Start with your board
          </p>
          <h2 className="mt-2 max-w-lg text-2xl font-semibold tracking-tight text-app-ink">
            Your analytics will become useful after your first application.
          </h2>
          <p className="mt-3 max-w-xl text-sm leading-6 text-app-muted">
            Add a role and keep its status current. This page will turn that history into clear,
            board-driven signals instead of showing empty charts.
          </p>
          <Button
            type="button"
            variant="ghost"
            onClick={onOpenBoard}
            className="h-auto w-auto mt-6 inline-flex items-center gap-2 rounded-xl bg-app-accent px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-app-accent-strong"
          >
            <LayoutDashboard size={16} aria-hidden="true" />
            Go to application board
          </Button>
        </div>
        <div className="grid min-w-0 gap-3">
          {previews.map(({ icon: Icon, title, detail }, index) => (
            <div
              key={title}
              className="flex min-w-0 items-start gap-4 rounded-2xl border border-app-border bg-app-bg p-4"
            >
              <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-app-soft text-app-accent-strong">
                <Icon size={16} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-app-ink">
                  {index + 1}. {title}
                </p>
                <p className="mt-1 text-xs leading-5 text-app-muted">{detail}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </motion.section>
  )
}

function MetricTile({
  label,
  value,
  icon,
  dark = false,
}: {
  label: string
  value: string
  icon: ReactNode
  dark?: boolean
}) {
  return (
    <motion.div
      whileHover={{ y: -3 }}
      className={`min-w-28 rounded-2xl border px-3 py-2.5 ${
        dark
          ? 'border-white/10 bg-app-panel/10 backdrop-blur'
          : 'border-app-border bg-app-panel'
      }`}
    >
      <div className={`flex items-center justify-between gap-3 ${dark ? 'text-slate-300' : 'text-app-faint'}`}>
        <span className="text-xs">{label}</span>
        {icon}
      </div>
      <p className={`mt-1 text-xl font-semibold ${dark ? 'text-white' : 'text-app-ink'}`}>{value}</p>
    </motion.div>
  )
}

function AnalyticsPanel({
  title,
  subtitle,
  children,
  index = 0,
}: {
  title: string
  subtitle: string
  children: ReactNode
  index?: number
}) {
  return (
    <motion.section
      initial={{ opacity: 0, y: 16 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.16 }}
      transition={{ delay: Math.min(0.04 * index, 0.12), duration: 0.45, ease: 'easeOut' }}
      className="min-w-0 overflow-hidden rounded-3xl border border-app-border bg-app-panel p-5 shadow-[0_18px_45px_-36px_rgba(15,23,42,0.55)]"
    >
      <div className="mb-4">
        <h2 className="text-sm font-semibold text-app-ink">{title}</h2>
        <p className="mt-0.5 text-xs leading-5 text-app-muted">{subtitle}</p>
      </div>
      {children}
    </motion.section>
  )
}

function SignalCard({
  eyebrow,
  title,
  detail,
}: {
  eyebrow: string
  title: string
  detail: string
}) {
  return (
    <motion.article
      variants={{
        hidden: { opacity: 0, y: 14 },
        visible: { opacity: 1, y: 0 },
      }}
      transition={{ duration: 0.4, ease: 'easeOut' }}
      whileHover={{ y: -4 }}
      className="group relative overflow-hidden rounded-2xl border border-app-border bg-app-panel p-4 shadow-[0_14px_35px_-30px_rgba(15,23,42,0.65)]"
    >
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(16,185,129,0.12),transparent_44%)] opacity-0 transition group-hover:opacity-100" />
      <div className="relative">
        <div className="flex items-center justify-between">
          <p className="text-[10px] font-semibold uppercase tracking-[0.15em] text-app-faint">{eyebrow}</p>
          <ArrowUpRight size={14} className="text-slate-300 transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-emerald-500" />
        </div>
        <p className="mt-3 truncate text-lg font-semibold tracking-tight text-app-ink">{title}</p>
        <p className="mt-1 text-xs leading-5 text-app-muted">{detail}</p>
      </div>
    </motion.article>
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
            <span className="text-xs font-medium text-app-muted">{STATUS_LABELS[status]}</span>
            <div className="h-9 rounded-lg bg-app-soft overflow-hidden">
              <motion.div
                className="h-full rounded-lg flex items-center justify-end pr-3 text-xs font-semibold text-white"
                style={{
                  width: `${width}%`,
                  backgroundColor: STATUS_COLORS[status],
                  transformOrigin: 'left',
                }}
                initial={{ scaleX: 0 }}
                whileInView={{ scaleX: 1 }}
                viewport={{ once: true, amount: 0.6 }}
                transition={{ duration: 0.55, ease: 'easeOut' }}
              >
                {statusCounts[status]}
              </motion.div>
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
      <div
        className="relative grid h-40 w-40 shrink-0 place-items-center"
        role="img"
        aria-label={`Status breakdown for ${total} applications`}
      >
        <svg viewBox="0 0 120 120" className="h-40 w-40 -rotate-90">
          <circle
            cx="60"
            cy="60"
            r={radius}
            fill="transparent"
            stroke="var(--app-soft)"
            strokeWidth="18"
          />
          {segments.map((segment, index) => (
            <motion.circle
              key={segment.status}
              cx="60"
              cy="60"
              r={radius}
              fill="transparent"
              stroke={STATUS_COLORS[segment.status]}
              strokeWidth="18"
              strokeDashoffset={-segment.offset}
              initial={{ strokeDasharray: `0 ${circumference}` }}
              whileInView={{
                strokeDasharray: `${segment.dash} ${circumference - segment.dash}`,
              }}
              viewport={{ once: true, amount: 0.7 }}
              transition={{
                duration: 0.7,
                delay: index * 0.07,
                ease: [0.22, 1, 0.36, 1],
              }}
            />
          ))}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <NumberTicker
            value={total}
            className="text-2xl font-semibold tracking-tight text-app-ink"
          />
          <span className="text-[10px] font-medium uppercase tracking-[0.12em] text-app-muted">
            total
          </span>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-x-5 gap-y-2 w-full">
        {STATUS_ORDER.map(status => (
          <div key={status} className="flex items-center gap-2 text-xs">
            <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: STATUS_COLORS[status] }} />
            <span className="text-app-muted">{STATUS_LABELS[status]}</span>
            <span className="ml-auto font-semibold text-app-ink">{statusCounts[status]}</span>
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
        <AnimatedTabs
          tabs={TREEMAP_GROUPS.map((group) => ({ label: group.label, value: group.value }))}
          value={groupBy}
          onValueChange={(value) => {
            setGroupBy(value)
            setActiveCategory('')
          }}
        />
        <p className="text-xs text-app-muted">Hover or focus a box for details</p>
      </div>
      <div className="relative h-80 overflow-hidden rounded-2xl bg-app-deep/25 p-1 ring-1 ring-app-border/80 shadow-[inset_0_0_32px_rgba(6,16,31,0.18)]">
        {rects.map(({ stat, rect }) => {
          const color = getPerformanceColor(stat.score)
          const isCompact = rect.height < 18 || rect.width < 18

          return (
            <motion.div
              key={stat.category}
              className={`absolute flex flex-col justify-start overflow-hidden rounded-lg border border-app-border/35 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_12px_28px_-20px_rgba(0,0,0,0.6)] transition hover:brightness-110 focus:outline-none focus:ring-2 focus:ring-app-accent/70 ${
                isCompact ? 'p-2' : 'p-3'
              }`}
              initial={{ opacity: 0, scale: 0.96 }}
              whileInView={{ opacity: 1, scale: 1 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ duration: 0.38, ease: 'easeOut' }}
              onMouseEnter={() => setActiveCategory(stat.category)}
              onFocus={() => setActiveCategory(stat.category)}
              tabIndex={0}
              style={{
                backgroundColor: color,
                left: `calc(${rect.x}% + 2px)`,
                top: `calc(${rect.y}% + 2px)`,
                width: `calc(${rect.width}% - 4px)`,
                height: `calc(${rect.height}% - 4px)`,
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
            </motion.div>
          )
        })}
      </div>
      <div className="mt-3">
        <div className="flex flex-wrap items-center gap-3 text-xs text-app-muted">
          <span>Performance color:</span>
          <span
            className="h-2 w-40 rounded-full"
            style={{ background: 'linear-gradient(90deg, #991b1b, #475569, #15803d)' }}
          />
          <span>low</span>
          <span>strong</span>
        </div>
        {activeStat && (
          <div className="mt-3 rounded-lg border border-app-border/80 bg-app-deep/20 p-3">
            <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
              <div>
                <p className="text-sm font-semibold text-app-ink">{activeStat.category}</p>
                <p className="text-xs text-app-muted">
                  {activeStat.count} applications from {activeStat.companies.length} companies
                </p>
              </div>
              <div className="grid grid-cols-3 gap-2 text-xs">
                <TreemapDetail label="Interview+" value={`${activeStat.interviewRate}%`} />
                <TreemapDetail label="Offer" value={`${activeStat.offerRate}%`} />
                <TreemapDetail label="Rejected" value={activeStat.statusCounts.rejected.toString()} />
              </div>
            </div>
            <p className="mt-2 text-xs text-app-muted truncate">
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
    <div className="rounded-md bg-app-panel/70 px-3 py-2 ring-1 ring-app-border/60">
      <span className="block text-app-muted">{label}</span>
      <span className="block font-semibold text-app-ink">{value}</span>
    </div>
  )
}

function ActivityHeatmap({ applications }: { applications: Application[] }) {
  const [visibleMonth, setVisibleMonth] = useState(() => (
    startOfMonth(getLatestApplicationDate(applications))
  ))
  const cells = buildMonthHeatmapCells(applications, visibleMonth)
  const max = Math.max(...cells.map(cell => cell.count), 1)
  const [activeDate, setActiveDate] = useState('')
  const activeCell = cells.find(cell => cell.date === activeDate)
    ?? cells.find(cell => cell.inMonth && cell.count > 0)
  const summary = buildHeatmapSummary(cells)
  const monthLabel = visibleMonth.toLocaleDateString('en-SG', {
    month: 'long',
    year: 'numeric',
  })

  function changeMonth(offset: number) {
    setVisibleMonth(current => (
      new Date(current.getFullYear(), current.getMonth() + offset, 1)
    ))
    setActiveDate('')
  }

  return (
    <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(12rem,1fr)_auto_minmax(15rem,1fr)] lg:items-stretch">
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1">
        <div className="flex min-h-20 items-center justify-center gap-2 rounded-xl border border-app-border bg-app-bg px-3 py-3">
          <Button
            type="button"
            variant="ghost"
            onClick={() => changeMonth(-1)}
            className="h-7 w-7 grid place-items-center rounded-md border border-app-border text-app-muted transition-colors hover:bg-app-soft hover:text-app-ink"
            aria-label="Previous month"
          >
            <ChevronLeft size={14} />
          </Button>
          <p className="min-w-32 text-center text-xs font-semibold text-app-ink">
            {monthLabel}
          </p>
          <Button
            type="button"
            variant="ghost"
            onClick={() => changeMonth(1)}
            className="h-7 w-7 grid place-items-center rounded-md border border-app-border text-app-muted transition-colors hover:bg-app-soft hover:text-app-ink"
            aria-label="Next month"
          >
            <ChevronRight size={14} />
          </Button>
        </div>
        <ActivitySummaryTile
          label="This month"
          value={`${summary.total} applications`}
          className="min-h-20"
        />
        <ActivitySummaryTile
          label="Active days"
          value={summary.activeDays.toString()}
          className="min-h-20 sm:col-span-2 lg:col-span-1"
        />
      </div>

      <motion.div
        key={monthLabel}
        className="mx-auto flex max-w-full flex-col justify-center overflow-x-auto rounded-xl border border-app-border bg-app-bg px-5 py-4"
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, ease: 'easeOut' }}
      >
        <div className="mb-3 flex items-center justify-center gap-1.5 text-[10px] text-app-muted">
          <span>Less</span>
          {[0, 1, 2, 3].map(level => (
            <span
              key={level}
              className="h-2.5 w-2.5 rounded-[3px] ring-1 ring-app-border"
              style={{ backgroundColor: getActivityColor(level, 3) }}
            />
          ))}
          <span>More</span>
        </div>
        <div className="mb-1 grid grid-cols-[repeat(7,1.5rem)] gap-1 text-center text-[9px] text-app-faint">
          {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((day, index) => (
            <span key={`${day}-${index}`}>{day}</span>
          ))}
        </div>
        <div className="grid grid-cols-[repeat(7,1.5rem)] gap-1">
          {cells.map(cell => (
            <motion.button
              key={cell.date}
              type="button"
              title={`${formatFullDate(cell.date)}: ${cell.count} applications${cell.companies.length > 0 ? ` (${cell.companies.join(', ')})` : ''}`}
              onMouseEnter={() => setActiveDate(cell.date)}
              onFocus={() => setActiveDate(cell.date)}
              whileHover={{ scale: 1.12, zIndex: 2 }}
              transition={{ duration: 0.15 }}
              className={`size-6 rounded-sm ring-1 focus:outline-none focus:ring-2 focus:ring-emerald-500 ${
                cell.inMonth ? 'ring-app-border' : 'opacity-35 ring-transparent'
              }`}
              style={{ backgroundColor: getActivityColor(cell.count, max) }}
              aria-label={`${formatFullDate(cell.date)}: ${cell.count} applications`}
            />
          ))}
        </div>
      </motion.div>

      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1">
        {activeCell && (
          <div className="min-h-36 rounded-xl border border-app-border bg-app-bg p-4 sm:col-span-2 lg:col-span-1">
            <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-app-faint">
              Selected day
            </p>
            <div className="mt-2 flex flex-col gap-1">
              <p className="text-sm font-semibold text-app-ink">
                {formatFullDate(activeCell.date)}
              </p>
              <p className="text-2xl font-semibold tracking-tight text-app-ink">
                {activeCell.count}
                <span className="ml-1.5 text-xs font-normal text-app-muted">
                  {activeCell.count === 1 ? 'application' : 'applications'}
                </span>
              </p>
            </div>
            <p className="mt-2 text-xs leading-5 text-app-muted">
              {activeCell.companies.length > 0
                ? `Companies: ${activeCell.companies.join(', ')}`
                : 'No applications recorded on this day.'}
            </p>
          </div>
        )}
        <ActivitySummaryTile
          label="Most active day"
          value={summary.mostActiveLabel}
          className="min-h-20 sm:col-span-2 lg:col-span-1"
        />
      </div>
    </div>
  )
}

function ActivitySummaryTile({
  label,
  value,
  className = '',
}: {
  label: string
  value: string
  className?: string
}) {
  return (
    <div className={`flex flex-col justify-center rounded-xl border border-app-border bg-app-bg px-4 py-3 ${className}`}>
      <p className="text-xs text-app-muted">{label}</p>
      <p className="text-sm font-semibold text-app-ink mt-0.5">{value}</p>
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
  if (score >= 50) return interpolateHexColor('#475569', '#15803d', (score - 50) / 50)
  return interpolateHexColor('#991b1b', '#475569', score / 50)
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
  inMonth: boolean
}

function buildMonthHeatmapCells(
  applications: Application[],
  visibleMonth: Date,
): HeatmapCell[] {
  const applicationsByDate = applications.reduce<Record<string, Application[]>>((acc, application) => {
    const key = application.createdAt.slice(0, 10)
    acc[key] = [...(acc[key] ?? []), application]
    return acc
  }, {})
  const monthStart = startOfMonth(visibleMonth)
  const start = getMonday(monthStart)

  return Array.from({ length: 42 }, (_, index) => {
    const date = new Date(start)
    date.setDate(start.getDate() + index)
    const key = toLocalDateKey(date)
    const dayApplications = applicationsByDate[key] ?? []

    return {
      date: key,
      count: dayApplications.length,
      companies: [...new Set(dayApplications.map(application => application.company))].sort(),
      inMonth: date.getMonth() === monthStart.getMonth()
        && date.getFullYear() === monthStart.getFullYear(),
    }
  })
}

function buildHeatmapSummary(cells: HeatmapCell[]) {
  const monthCells = cells.filter(cell => cell.inMonth)
  const total = monthCells.reduce((sum, cell) => sum + cell.count, 0)
  const activeDays = monthCells.filter(cell => cell.count > 0).length
  const mostActiveCell = monthCells.reduce<HeatmapCell | null>((best, cell) => {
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
  if (count === 0) return 'var(--app-soft)'
  const intensity = count / Math.max(max, 1)
  if (intensity > 0.66) return '#059669'
  if (intensity > 0.33) return '#34d399'
  return '#a7f3d0'
}

function getLatestApplicationDate(applications: Application[]) {
  const latestDateKey = applications
    .map(application => application.createdAt.slice(0, 10))
    .filter(date => /^\d{4}-\d{2}-\d{2}$/.test(date))
    .sort()
    .at(-1)

  return latestDateKey ? parseLocalDateKey(latestDateKey) : new Date()
}

function startOfMonth(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), 1)
}

function toLocalDateKey(date: Date) {
  const year = date.getFullYear()
  const month = `${date.getMonth() + 1}`.padStart(2, '0')
  const day = `${date.getDate()}`.padStart(2, '0')
  return `${year}-${month}-${day}`
}

function getMonday(date: Date) {
  const next = new Date(date)
  const day = next.getDay()
  const difference = day === 0 ? -6 : 1 - day
  next.setDate(next.getDate() + difference)
  next.setHours(0, 0, 0, 0)
  return next
}

function formatFullDate(date: string) {
  return parseLocalDateKey(date).toLocaleDateString('en-SG', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
}

function formatShortDate(date: string) {
  return parseLocalDateKey(date).toLocaleDateString('en-SG', { day: 'numeric', month: 'short' })
}

function parseLocalDateKey(date: string) {
  const [year, month, day] = date.slice(0, 10).split('-').map(Number)
  return new Date(year, month - 1, day)
}

function percent(value: number, total: number) {
  return Math.round((value / total) * 100)
}

function mostCommon(values: string[]) {
  if (values.length === 0) return null
  const counts = values.reduce<Record<string, number>>((acc, value) => {
    acc[value] = (acc[value] ?? 0) + 1
    return acc
  }, {})

  return Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
}
