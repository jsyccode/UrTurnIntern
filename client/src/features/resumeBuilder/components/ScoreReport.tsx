import { useState } from 'react'
import type {
  BreakdownGroup,
  FitState,
  ReqItem,
  ResumeSectionKey,
  ScoringViewModel,
} from '@/features/resumeBuilder/scoringViewModel'
import { SECTION_LABELS } from '@/features/resumeBuilder/scoringViewModel'

interface Props {
  vm: ScoringViewModel
  onVerdict: (reqKey: string, verdict: 'accepted' | 'rejected') => void
  /** Flag (highlight + scroll to) the résumé section a partial match came from. */
  onFlagSection: (section: ResumeSectionKey, reqKey: string) => void
  selectedReqKey?: string
}

const STATE_PILL: Record<FitState, string> = {
  met: 'bg-status-offer-soft text-status-offer border-status-offer-badge',
  weak: 'bg-status-oa-soft text-status-oa border-status-oa-badge',
  missing: 'bg-destructive/10 text-destructive border-destructive/30',
}
const STATE_LABEL: Record<FitState, string> = { met: 'Met', weak: 'Partial', missing: 'Preferred' }

// A missing must-have (a required requirement the résumé doesn't meet) is the most critical gap, so it
// carries a distinct, stronger sign — a solid red "Critical" pill — to set it apart from the lighter
// "Preferred" badge used for non-required (nice-to-have) gaps.
function reqPill(item: Pick<ReqItem, 'state' | 'origin'>): { className: string; label: string } {
  if (item.state === 'missing' && item.origin === 'required') {
    return { className: 'bg-destructive text-destructive-foreground border-destructive', label: 'Critical' }
  }
  return { className: STATE_PILL[item.state], label: STATE_LABEL[item.state] }
}

const SCORE_TONE = (pct: number) =>
  pct >= 66 ? 'text-status-offer' : pct >= 33 ? 'text-status-oa' : 'text-destructive'
const BAR_TONE = (pct: number) =>
  pct >= 66 ? 'bg-status-offer' : pct >= 33 ? 'bg-status-oa' : 'bg-destructive'
// The status label as a soft pill, mirroring the chip styling used across the board and analytics pages.
const STATUS_CHIP = (pct: number) =>
  pct >= 66
    ? 'bg-status-offer-soft text-status-offer border-status-offer-badge'
    : pct >= 33
      ? 'bg-status-oa-soft text-status-oa border-status-oa-badge'
      : 'bg-destructive/10 text-destructive border-destructive/30'

function Bar({ pct, tall }: { pct: number; tall?: boolean }) {
  return (
    <div className={`${tall ? 'h-2.5' : 'h-2'} w-full rounded-full bg-muted overflow-hidden`}>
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
        className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full border cursor-help outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${STATUS_CHIP(vm.overallScore)}`}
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
          className="pointer-events-none absolute right-0 top-full z-20 mt-2 w-64 rounded-lg bg-foreground px-3 py-2 text-[11px] font-normal leading-snug text-background opacity-0 shadow-lg transition-opacity duration-150 group-hover:opacity-100 group-focus-within:opacity-100"
        >
          {note}
          <span aria-hidden className="absolute -top-1 right-5 h-2 w-2 rotate-45 bg-foreground" />
        </span>
      )}
    </span>
  )
}

export function ScoreReport({ vm, onVerdict, onFlagSection, selectedReqKey }: Props) {
  return (
    <div className="p-4 space-y-4">
      {/* 1 ── Match score */}
      <section className="rounded-2xl border border-input bg-card p-5 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground/70">Match score</p>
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
        <p className="mt-3 text-xs leading-relaxed text-muted-foreground">{vm.summary}</p>
        {vm.ungradedCount > 0 && (
          <p className="mt-2 rounded-lg border border-status-oa-badge bg-status-oa-soft px-3 py-2 text-xs text-status-oa">
            {vm.ungradedCount} requirement{vm.ungradedCount === 1 ? '' : 's'} couldn’t be graded this time and{' '}
            {vm.ungradedCount === 1 ? 'is' : 'are'} left out of the score. Tap Re-analyse to try again.
          </p>
        )}
      </section>

      {/* 1b ── Eligibility checklist (yes/no rules from the JD — never scored) */}
      {vm.eligibilityChecks.length > 0 && <EligibilityChecklist checks={vm.eligibilityChecks} />}

      {/* 2 ── Score breakdown */}
      <Dropdown title="Score breakdown" defaultOpen>
        <p className="mb-2 text-[11px] leading-snug text-muted-foreground">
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
          <p className="text-sm text-status-offer">🎉 You meet every requirement.</p>
        ) : (
          <>
            <p className="mb-2 text-[11px] leading-snug text-muted-foreground">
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
          <p className="text-sm text-muted-foreground">No partial matches.</p>
        ) : (
          <>
            <p className="mb-2 text-[11px] text-muted-foreground">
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
        <p className="text-center text-xs text-muted-foreground/70">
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
      <p className="mb-2 text-[11px] leading-snug text-muted-foreground">
        Hard yes/no rules from the posting. They are not part of your match score — a résumé can't prove
        them — but recruiters filter on them, so confirm each one before you apply.
      </p>
      <div className="space-y-2">
        {checks.map((c) => {
          const a = answers[c.label]
          return (
            <div
              key={c.label}
              className={`rounded-xl border p-3 ${a === 'no' ? 'border-destructive/30 bg-destructive/10' : a === 'yes' ? 'border-status-offer-badge bg-status-offer-soft/60' : 'border-border bg-card'}`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-foreground">{c.label}</p>
                  {c.evidence && <p className="mt-0.5 text-[11px] italic text-muted-foreground">“{c.evidence}”</p>}
                </div>
                <div className="flex gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => setAnswers((s) => ({ ...s, [c.label]: 'yes' }))}
                    className={`text-[11px] px-2 py-1 rounded-lg border ${a === 'yes' ? 'bg-status-offer text-primary-foreground border-status-offer' : 'border-border text-muted-foreground hover:bg-muted'}`}
                  >
                    ✓ I meet this
                  </button>
                  <button
                    type="button"
                    onClick={() => setAnswers((s) => ({ ...s, [c.label]: 'no' }))}
                    className={`text-[11px] px-2 py-1 rounded-lg border ${a === 'no' ? 'bg-destructive text-destructive-foreground border-destructive' : 'border-border text-muted-foreground hover:bg-muted'}`}
                  >
                    ✕ I don't
                  </button>
                </div>
              </div>
              {a === 'no' && (
                <p className="mt-1.5 text-[11px] text-destructive">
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
  const dot = tone === 'bad' ? 'bg-destructive' : tone === 'warn' ? 'bg-status-oa' : ''
  return (
    <section className="rounded-2xl border border-input bg-card shadow-sm">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between px-5 py-3 text-left"
      >
        <span className="flex items-center gap-2">
          {dot && <span className={`inline-block h-2 w-2 rounded-full ${dot}`} />}
          <span className="text-sm font-bold text-foreground">{title}</span>
          {count !== undefined && <span className="text-xs text-muted-foreground/70">({count})</span>}
        </span>
        <span className="text-muted-foreground/70">{open ? '▾' : '▸'}</span>
      </button>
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
    ? { className: 'bg-destructive/10 text-destructive border-destructive/30', label: `${missingCount} missing` }
    : partialCount > 0
      ? { className: 'bg-status-oa-soft text-status-oa border-status-oa-badge', label: `${partialCount} to improve` }
      : { className: 'bg-status-offer-soft text-status-offer border-status-offer-badge', label: '✓ All met' }

  return (
    <div className="rounded-xl border border-border bg-card">
      <button type="button" onClick={() => setOpen((v) => !v)} className="w-full px-3 py-2.5 text-left hover:bg-muted/70 rounded-xl">
        <div className="flex items-center justify-between gap-3">
          <span className="flex items-center gap-2 min-w-0">
            <span className={`text-xs truncate ${hasGaps ? 'font-semibold text-foreground' : 'font-medium text-muted-foreground'}`}>{group.label}</span>
            <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full border shrink-0 ${statusChip.className}`}>
              {statusChip.label}
            </span>
          </span>
          <span className="flex items-center gap-2 shrink-0">
            <span className="text-xs tabular-nums font-medium text-foreground">
              {group.points} <span className="font-normal text-muted-foreground/70">/ {group.maxPoints} pts</span>
            </span>
            <span className="text-muted-foreground/70">{open ? '▾' : '▸'}</span>
          </span>
        </div>
        <div className="mt-1.5">
          <Bar pct={group.coverage} />
        </div>
        <p className="mt-1 text-[10px] text-muted-foreground/70">{group.coverage}% covered · {group.weightPct}% of score</p>
      </button>
      {open && (
        <div className="border-t border-border p-3 space-y-1">
          <p className="mb-1 text-[11px] text-muted-foreground">{group.explanation}</p>
          <p className="mb-1 text-[10px] text-muted-foreground/70">Tap a requirement to find it in your résumé.</p>
          {group.items.map((item) => {
            const pill = reqPill(item)
            // Met rows stay subtle; missing/partial rows carry a soft warning tint so gaps stand out.
            const rowTone =
              item.reqKey === selectedReqKey
                ? 'bg-primary/10 ring-1 ring-primary/30'
                : item.state === 'missing'
                  ? 'bg-destructive/[0.12] hover:bg-destructive/10'
                  : item.state === 'weak'
                    ? 'bg-status-oa-soft/80 hover:bg-status-oa-soft'
                    : 'hover:bg-muted'
            return (
            <button
              key={item.reqKey}
              type="button"
              onClick={() => onFlagSection(item.section, item.reqKey)}
              className={`w-full flex items-center justify-between gap-2 rounded-lg px-1.5 py-1.5 text-left transition-colors ${rowTone}`}
            >
              <span className="flex items-center gap-2 min-w-0">
                <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border shrink-0 ${pill.className}`}>
                  {pill.label}
                </span>
                <span className="text-[12px] text-foreground truncate">{item.label}</span>
              </span>
              <span className="text-[10px] tabular-nums text-muted-foreground/70 shrink-0">
                {item.points} <span className="text-muted-foreground/50">/ {item.mark} marks</span>
              </span>
            </button>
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
    ? 'border-destructive/40 bg-destructive/15'
    : item.state === 'missing'
      ? 'border-destructive/30 bg-destructive/10'
      : item.state === 'weak'
        ? 'border-status-oa-badge bg-status-oa-soft/60'
        : 'border-border bg-card'
  return (
    <div
      className={`rounded-lg border p-2.5 transition-colors ${
        selected ? 'border-primary ring-1 ring-primary/30 bg-primary/[0.06]' : restTone
      }`}
    >
      <button type="button" onClick={() => onFlagSection(item.section, item.reqKey)} className="w-full text-left">
        <div className="flex items-center gap-2">
          <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border ${reqPill(item).className}`}>
            {reqPill(item).label}
          </span>
          <span className="text-sm font-medium text-foreground">{item.label}</span>
        </div>
        {item.reason && <p className="mt-1 text-[11px] leading-snug text-muted-foreground">{item.reason}</p>}
        <p className="mt-1 text-[11px] font-medium text-primary">→ Tailor in {SECTION_LABELS[item.section]}</p>
      </button>

      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        {item.userVerdict === 'accepted' ? (
          <span className="text-[11px] text-status-offer font-medium">✓ You confirmed you have this</span>
        ) : item.userVerdict === 'rejected' ? (
          <span className="text-[11px] text-muted-foreground">✗ Marked as not yours</span>
        ) : (
          <>
            <span className="text-[11px] text-muted-foreground/70">Wrong?</span>
            <button type="button" onClick={() => onVerdict(item.reqKey, 'accepted')} className="text-[11px] px-2 py-0.5 rounded border border-border text-muted-foreground hover:bg-status-offer-soft">
              I have this
            </button>
            <button type="button" onClick={() => onVerdict(item.reqKey, 'rejected')} className="text-[11px] px-2 py-0.5 rounded border border-border text-muted-foreground hover:bg-muted">
              I don’t
            </button>
          </>
        )}
      </div>
    </div>
  )
}
