import { useState } from 'react'
import type {
  BreakdownGroup,
  FitState,
  ReqItem,
  ResumeSectionKey,
  ScoringViewModel,
} from '@/features/resumeBuilder/scoringViewModel'
import { SECTION_LABELS } from '@/features/resumeBuilder/scoringViewModel'
import { Button } from '@/components/ui/button'

interface Props {
  vm: ScoringViewModel
  onVerdict: (reqKey: string, verdict: 'accepted' | 'rejected') => void
  /** Flag (highlight + scroll to) the résumé section a partial match came from. */
  onFlagSection: (section: ResumeSectionKey, reqKey: string) => void
  selectedReqKey?: string
}

const STATE_PILL: Record<FitState, string> = {
  met: 'border-emerald-400/30 bg-emerald-400/10 text-app-success',
  weak: 'border-amber-400/30 bg-amber-400/10 text-app-warning',
  missing: 'border-rose-400/30 bg-rose-400/10 text-app-danger',
}
const STATE_LABEL: Record<FitState, string> = { met: 'Met', weak: 'Partial', missing: 'Preferred' }

// A missing must-have (a required requirement the résumé doesn't meet) is the most critical gap, so it
// carries a distinct, stronger sign — a solid red "Critical" pill — to set it apart from the lighter
// "Preferred" badge used for non-required (nice-to-have) gaps. Kept as a literal rose fill (rather than
// the app-danger token) because app-danger resolves to a pale pastel in dark mode — fine for text, but
// too low-contrast for white-on-fill emphasis where this pill needs to read as unmistakably urgent.
function reqPill(item: Pick<ReqItem, 'state' | 'origin'>): { className: string; label: string } {
  if (item.state === 'missing' && item.origin === 'required') {
    return { className: 'bg-rose-600 text-white border-rose-600', label: 'Critical' }
  }
  return { className: STATE_PILL[item.state], label: STATE_LABEL[item.state] }
}

const SCORE_TONE = (pct: number) =>
  pct >= 66 ? 'text-app-success' : pct >= 33 ? 'text-app-warning' : 'text-app-danger'
const BAR_TONE = (pct: number) =>
  pct >= 66 ? 'bg-app-success' : pct >= 33 ? 'bg-app-warning' : 'bg-app-danger'
// The status label as a soft pill, mirroring the chip styling used across the board and analytics pages.
const STATUS_CHIP = (pct: number) =>
  pct >= 66
    ? 'border-emerald-400/30 bg-emerald-400/10 text-app-success'
    : pct >= 33
      ? 'border-amber-400/30 bg-amber-400/10 text-app-warning'
      : 'border-rose-400/30 bg-rose-400/10 text-app-danger'

function Bar({ pct, tall }: { pct: number; tall?: boolean }) {
  return (
    <div className={`${tall ? 'h-2.5' : 'h-2'} w-full rounded-full bg-app-soft overflow-hidden`}>
      <div
        className={`h-full rounded-full ${BAR_TONE(pct)} transition-all duration-500`}
        style={{ width: `${pct}%` }}
      />
    </div>
  )
}

// Explain why the band reads the way it does — most importantly, why a high percentage can still show
// "Moderate". The server caps a would-be Strong match (score ≥ 75) down to Moderate while any must-have
// is unmet (see bandFor in llmMatchService), so a strong-looking score with a missing deal-breaker is
// the case worth spelling out for the user.
function bandExplanation(vm: ScoringViewModel): string | null {
  const missing = vm.mustHavesTotal - vm.mustHavesMet
  if (vm.status === 'good' && vm.overallScore >= 75 && missing > 0) {
    const n = missing === 1 ? 'a must-have requirement' : `${missing} must-have requirements`
    return `Your ${vm.overallScore}% would be a Strong match, but ${n} ${missing === 1 ? 'is' : 'are'} still unmet. Must-haves are deal-breakers for most recruiters, so the match is held at Moderate until you meet ${missing === 1 ? 'it' : 'them'}.`
  }
  if (missing > 0) {
    return `${missing} must-have requirement${missing === 1 ? '' : 's'} still unmet — must-haves weigh most and are deal-breakers for most recruiters.`
  }
  return 'You meet every must-have. This band reflects your overall coverage of the job’s requirements.'
}

// The status pill ("Strong / Moderate / …") with a hover/focus tooltip explaining the band — so a high
// score that still shows "Moderate" (because a must-have is missing) is self-explanatory.
function StatusBadge({ vm }: { vm: ScoringViewModel }) {
  const note = bandExplanation(vm)
  return (
    <span className="group relative inline-flex">
      <span
        tabIndex={0}
        role="button"
        aria-label={`${vm.statusLabel}. ${note ?? ''}`}
        className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full border cursor-help outline-none focus-visible:ring-2 focus-visible:ring-app-accent/30 ${STATUS_CHIP(vm.overallScore)}`}
      >
        {vm.statusLabel}
        <svg
          aria-hidden
          viewBox="0 0 24 24"
          className="h-3.5 w-3.5 shrink-0"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <circle cx="12" cy="12" r="10" />
          <line x1="12" y1="11" x2="12" y2="16" />
          <circle cx="12" cy="7.5" r="1.3" fill="currentColor" stroke="none" />
        </svg>
      </span>
      {note && (
        <span
          role="tooltip"
          className="pointer-events-none absolute right-0 top-full z-20 mt-2 w-64 rounded-lg bg-app-deep px-3 py-2 text-[11px] font-normal leading-snug text-white opacity-0 shadow-lg transition-opacity duration-150 group-hover:opacity-100 group-focus-within:opacity-100"
        >
          {note}
          <span aria-hidden className="absolute -top-1 right-5 h-2 w-2 rotate-45 bg-app-deep" />
        </span>
      )}
    </span>
  )
}

export function ScoreReport({ vm, onVerdict, onFlagSection, selectedReqKey }: Props) {
  return (
    <div className="p-4 space-y-4">
      {/* 1 ── Match score */}
      <section className="rounded-2xl border border-app-border bg-app-panel p-5 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-app-faint">Match score</p>
          <StatusBadge vm={vm} />
        </div>
        <div className="mt-1 flex items-baseline gap-0.5">
          <span className={`text-5xl font-bold tracking-tight tabular-nums ${SCORE_TONE(vm.overallScore)}`}>
            {vm.overallScore}
          </span>
          <span className={`text-2xl font-semibold ${SCORE_TONE(vm.overallScore)}`}>%</span>
        </div>
        <div className="mt-3">
          <Bar pct={vm.overallScore} tall />
        </div>
        <p className="mt-3 text-xs leading-relaxed text-app-body">{vm.summary}</p>
        {vm.ungradedCount > 0 && (
          <p className="mt-2 rounded-lg border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-xs text-app-warning">
            {vm.ungradedCount} requirement{vm.ungradedCount === 1 ? '' : 's'} couldn’t be graded this time and{' '}
            {vm.ungradedCount === 1 ? 'is' : 'are'} left out of the score. Tap Re-analyse to try again.
          </p>
        )}
      </section>

      {/* 1b ── Eligibility checklist (yes/no rules from the JD — never scored) */}
      {vm.eligibilityChecks.length > 0 && <EligibilityChecklist checks={vm.eligibilityChecks} />}

      {/* 2 ── Score breakdown */}
      <Dropdown title="Score breakdown" defaultOpen>
        <p className="mb-2 text-[11px] leading-snug text-app-muted">
          Each requirement counts once. Categories are weighted by importance (must-haves weigh more) and the
          points add up to your overall score.
        </p>
        <div className="space-y-2">
          {vm.breakdown.map((g) => (
            <BreakdownRow key={g.id} group={g} onFlagSection={onFlagSection} selectedReqKey={selectedReqKey} />
          ))}
        </div>
      </Dropdown>

      {/* 3 ── Missing requirements (must-haves + nice-to-haves in one tab; must-haves are shaded stronger) */}
      <Dropdown
        title="Missing requirements"
        count={vm.missingMustHaves.length + vm.missingNiceToHaves.length}
        tone={vm.missingMustHaves.length > 0 ? 'bad' : 'warn'}
        defaultOpen={vm.missingMustHaves.length + vm.missingNiceToHaves.length > 0}
      >
        {vm.missingMustHaves.length + vm.missingNiceToHaves.length === 0 ? (
          <p className="text-sm text-app-success">🎉 You meet every requirement.</p>
        ) : (
          <>
            <p className="mb-2 text-[11px] leading-snug text-app-muted">
              Shaded rows are must-haves (deal-breakers); the rest are nice-to-haves that still lift your score. Tap
              one to jump to the résumé section it belongs in.
            </p>
            <div className="space-y-2">
              {/* Must-haves first, then nice-to-haves — both rendered as ReqRow, which shades must-haves. */}
              {[...vm.missingMustHaves, ...vm.missingNiceToHaves].map((item) => (
                <ReqRow
                  key={item.reqKey}
                  item={item}
                  onVerdict={onVerdict}
                  onFlagSection={onFlagSection}
                  selected={item.reqKey === selectedReqKey}
                />
              ))}
            </div>
          </>
        )}
      </Dropdown>

      {/* 4 ── Partial matches (AI-tailorable) */}
      <Dropdown
        title="Partial matches — tailor with AI"
        count={vm.weakMatches.length}
        tone="warn"
        defaultOpen={vm.weakMatches.length > 0}
      >
        {vm.weakMatches.length === 0 ? (
          <p className="text-sm text-app-muted">No partial matches.</p>
        ) : (
          <>
            <p className="mb-2 text-[11px] text-app-muted">
              Tap one to jump to the résumé section it came from, then tailor it there.
            </p>
            <div className="space-y-2">
              {vm.weakMatches.map((item) => (
                <ReqRow
                  key={item.reqKey}
                  item={item}
                  onVerdict={onVerdict}
                  onFlagSection={onFlagSection}
                  selected={item.reqKey === selectedReqKey}
                />
              ))}
            </div>
          </>
        )}
      </Dropdown>

      {vm.strongMatches.length > 0 && (
        <p className="text-center text-xs text-app-faint">
          ✓ {vm.strongMatches.length} requirement{vm.strongMatches.length === 1 ? '' : 's'} already met.
        </p>
      )}
    </div>
  )
}

// ── Eligibility checklist ─────────────────────────────────────────────────────
// The JD's hard yes/no rules (GPA cutoff, citizenship, internship-period commitment…). These are
// deliberately NOT scored against the résumé — no résumé "proves" them — so they're surfaced here
// for the user to self-confirm before applying. The ✓/✕ state is session-local: it's a personal
// go/no-go aid, not data the scorer uses.
function EligibilityChecklist({ checks }: { checks: { family: string; label: string; evidence: string }[] }) {
  const [answers, setAnswers] = useState<Record<string, 'yes' | 'no'>>({})
  const noCount = Object.values(answers).filter((a) => a === 'no').length
  return (
    <Dropdown title="Eligibility checklist" count={checks.length} tone={noCount > 0 ? 'bad' : undefined} defaultOpen>
      <p className="mb-2 text-[11px] leading-snug text-app-muted">
        Hard yes/no rules from the posting. They are not part of your match score — a résumé can't prove
        them — but recruiters filter on them, so confirm each one before you apply.
      </p>
      <div className="space-y-2">
        {checks.map((c) => {
          const a = answers[c.label]
          return (
            <div
              key={c.label}
              className={`rounded-xl border p-3 ${a === 'no' ? 'border-rose-400/30 bg-rose-400/10' : a === 'yes' ? 'border-emerald-400/30 bg-emerald-400/10' : 'border-app-border bg-app-panel'}`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-app-ink break-words">{c.label}</p>
                  {c.evidence && <p className="mt-0.5 text-[11px] italic text-app-muted break-words">“{c.evidence}”</p>}
                </div>
                <div className="flex gap-1 shrink-0">
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => setAnswers((s) => ({ ...s, [c.label]: 'yes' }))}
                    className={`h-auto w-auto text-[11px] px-2 py-1 rounded-lg border ${a === 'yes' ? 'bg-emerald-600 text-white border-emerald-600' : 'border-app-border text-app-body hover:bg-app-bg'}`}
                  >
                    ✓ I meet this
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => setAnswers((s) => ({ ...s, [c.label]: 'no' }))}
                    className={`h-auto w-auto text-[11px] px-2 py-1 rounded-lg border ${a === 'no' ? 'bg-rose-600 text-white border-rose-600' : 'border-app-border text-app-body hover:bg-app-bg'}`}
                  >
                    ✕ I don't
                  </Button>
                </div>
              </div>
              {a === 'no' && (
                <p className="mt-1.5 text-[11px] text-app-danger">
                  This is usually a hard filter — applying anyway may waste an application.
                </p>
              )}
            </div>
          )
        })}
      </div>
    </Dropdown>
  )
}

function Dropdown({
  title,
  count,
  tone,
  defaultOpen,
  children,
}: {
  title: string
  count?: number
  tone?: 'bad' | 'warn'
  defaultOpen?: boolean
  children: React.ReactNode
}) {
  const [open, setOpen] = useState(Boolean(defaultOpen))
  const dot = tone === 'bad' ? 'bg-app-danger' : tone === 'warn' ? 'bg-app-warning' : ''
  return (
    <section className="rounded-2xl border border-app-border bg-app-panel shadow-sm">
      <Button
        type="button"
        variant="ghost"
        onClick={() => setOpen((v) => !v)}
        className="h-auto w-full flex items-center justify-between px-5 py-3 text-left"
      >
        <span className="flex items-center gap-2">
          {dot && <span className={`inline-block h-2 w-2 rounded-full ${dot}`} />}
          <span className="text-sm font-bold text-app-ink">{title}</span>
          {count !== undefined && <span className="text-xs text-app-faint">({count})</span>}
        </span>
        <span className="text-app-faint">{open ? '▾' : '▸'}</span>
      </Button>
      {open && <div className="px-5 pb-4">{children}</div>}
    </section>
  )
}

function BreakdownRow({
  group,
  onFlagSection,
  selectedReqKey,
}: {
  group: BreakdownGroup
  onFlagSection: (section: ResumeSectionKey, reqKey: string) => void
  selectedReqKey?: string
}) {
  // Every category stays collapsed by default; the header carries a status chip summarising its gaps
  // so the user can see what needs work without expanding.
  const missingCount = group.items.filter((i) => i.state === 'missing').length
  const partialCount = group.items.filter((i) => i.state === 'weak').length
  const hasGaps = missingCount + partialCount > 0
  const [open, setOpen] = useState(false)

  const statusChip = missingCount > 0
    ? { className: 'border-rose-400/30 bg-rose-400/10 text-app-danger', label: `${missingCount} missing` }
    : partialCount > 0
      ? { className: 'border-amber-400/30 bg-amber-400/10 text-app-warning', label: `${partialCount} to improve` }
      : { className: 'border-emerald-400/30 bg-emerald-400/10 text-app-success', label: '✓ All met' }

  return (
    <div className="rounded-xl border border-app-border bg-app-panel">
      <Button
        type="button"
        variant="ghost"
        onClick={() => setOpen((v) => !v)}
        className="h-auto w-full block px-3 py-2.5 text-left hover:bg-app-bg/70 rounded-xl"
      >
        <div className="flex items-center justify-between gap-3">
          <span className="flex items-center gap-2 min-w-0">
            <span className={`text-xs truncate ${hasGaps ? 'font-semibold text-app-ink' : 'font-medium text-app-muted'}`}>{group.label}</span>
            <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full border shrink-0 ${statusChip.className}`}>
              {statusChip.label}
            </span>
          </span>
          <span className="flex items-center gap-2 shrink-0">
            <span className="text-xs tabular-nums font-medium text-app-body">
              {group.points} <span className="font-normal text-app-faint">/ {group.maxPoints} pts</span>
            </span>
            <span className="text-app-faint">{open ? '▾' : '▸'}</span>
          </span>
        </div>
        <div className="mt-1.5">
          <Bar pct={group.coverage} />
        </div>
        <p className="mt-1 text-[10px] text-app-faint">{group.coverage}% covered · {group.weightPct}% of score</p>
      </Button>
      {open && (
        <div className="border-t border-app-border p-3 space-y-1">
          <p className="mb-1 text-[11px] text-app-muted">{group.explanation}</p>
          <p className="mb-1 text-[10px] text-app-faint">Tap a requirement to find it in your résumé.</p>
          {group.items.map((item) => {
            const pill = reqPill(item)
            // Met rows stay subtle; missing/partial rows carry a soft warning tint so gaps stand out.
            const rowTone =
              item.reqKey === selectedReqKey
                ? 'bg-app-accent-soft ring-1 ring-app-accent-strong/30'
                : item.state === 'missing'
                  ? 'bg-rose-400/10 hover:bg-rose-400/15'
                  : item.state === 'weak'
                    ? 'bg-amber-400/10 hover:bg-amber-400/15'
                    : 'hover:bg-app-bg'
            return (
            <Button
              key={item.reqKey}
              type="button"
              variant="ghost"
              onClick={() => onFlagSection(item.section, item.reqKey)}
              className={`h-auto w-full flex items-center justify-between gap-2 rounded-lg px-1.5 py-1.5 text-left transition-colors ${rowTone}`}
            >
              <span className="flex items-center gap-2 min-w-0">
                <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border shrink-0 ${pill.className}`}>
                  {pill.label}
                </span>
                <span className="text-[12px] text-app-body truncate">{item.label}</span>
              </span>
              <span className="text-[10px] tabular-nums text-app-faint shrink-0">
                {item.points} <span className="text-app-faint">/ {item.mark} marks</span>
              </span>
            </Button>
            )
          })}
        </div>
      )}
    </div>
  )
}

function ReqRow({
  item,
  onVerdict,
  onFlagSection,
  selected,
}: {
  item: ReqItem
  onVerdict: (reqKey: string, verdict: 'accepted' | 'rejected') => void
  onFlagSection: (section: ResumeSectionKey, reqKey: string) => void
  selected?: boolean
}) {
  // Every missing row is red, but the two grades differ in intensity: a Critical (missing must-have)
  // gets a deeper red fill + border, while a Preferred (missing nice-to-have) gets a lighter red — so
  // the deal-breaker stands out without either reading as an amber "partial". Weak rows stay amber.
  const isCritical = item.state === 'missing' && item.origin === 'required'
  const restTone = isCritical
    ? 'border-rose-400/50 bg-rose-400/20'
    : item.state === 'missing'
      ? 'border-rose-400/30 bg-rose-400/10'
      : item.state === 'weak'
        ? 'border-amber-400/30 bg-amber-400/10'
        : 'border-app-border bg-app-panel'
  return (
    <div
      className={`rounded-lg border p-2.5 transition-colors ${
        selected ? 'border-app-accent-strong ring-1 ring-app-accent-strong/30 bg-app-accent-soft/60' : restTone
      }`}
    >
      <Button
        type="button"
        variant="ghost"
        onClick={() => onFlagSection(item.section, item.reqKey)}
        className="h-auto w-full block whitespace-normal text-left"
      >
        <div className="flex items-start gap-2">
          <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border shrink-0 ${reqPill(item).className}`}>
            {reqPill(item).label}
          </span>
          <span className="min-w-0 text-sm font-medium text-app-ink break-words">{item.label}</span>
        </div>
        {item.reason && <p className="mt-1 text-[11px] leading-snug text-app-muted break-words">{item.reason}</p>}
        <p className="mt-1 text-[11px] font-medium text-app-accent">→ Tailor in {SECTION_LABELS[item.section]}</p>
      </Button>

      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        {item.userVerdict === 'accepted' ? (
          <span className="text-[11px] text-app-success font-medium">✓ You confirmed you have this</span>
        ) : item.userVerdict === 'rejected' ? (
          <span className="text-[11px] text-app-muted">✗ Marked as not yours</span>
        ) : (
          <>
            <span className="text-[11px] text-app-faint">Wrong?</span>
            <Button
              type="button"
              variant="ghost"
              onClick={() => onVerdict(item.reqKey, 'accepted')}
              className="h-auto w-auto text-[11px] px-2 py-0.5 rounded border border-app-border text-app-body hover:bg-emerald-400/10"
            >
              I have this
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => onVerdict(item.reqKey, 'rejected')}
              className="h-auto w-auto text-[11px] px-2 py-0.5 rounded border border-app-border text-app-body hover:bg-app-soft"
            >
              I don’t
            </Button>
          </>
        )}
      </div>
    </div>
  )
}
