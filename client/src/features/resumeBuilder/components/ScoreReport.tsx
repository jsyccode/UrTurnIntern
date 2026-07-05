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
  met: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  weak: 'bg-amber-50 text-amber-700 border-amber-200',
  missing: 'bg-red-50 text-red-700 border-red-200',
}
const STATE_LABEL: Record<FitState, string> = { met: 'Met', weak: 'Partial', missing: 'Missing' }

// A missing must-have (a required requirement the résumé doesn't meet) is the most critical gap,
// so it carries a distinct, stronger sign — a solid red "✕ Must-have" pill — to set it apart from
// the lighter "Missing" badge used for non-required (preferred / nice-to-have) gaps.
function reqPill(item: Pick<ReqItem, 'state' | 'origin'>): { className: string; label: string } {
  if (item.state === 'missing' && item.origin === 'required') {
    return { className: 'bg-red-600 text-white border-red-600', label: '✕ Must-have' }
  }
  return { className: STATE_PILL[item.state], label: STATE_LABEL[item.state] }
}

const SCORE_TONE = (pct: number) =>
  pct >= 66 ? 'text-emerald-600' : pct >= 33 ? 'text-amber-600' : 'text-red-600'
const BAR_TONE = (pct: number) =>
  pct >= 66 ? 'bg-emerald-500' : pct >= 33 ? 'bg-amber-500' : 'bg-red-500'

function Bar({ pct }: { pct: number }) {
  return (
    <div className="h-2 w-full rounded-full bg-gray-100 overflow-hidden">
      <div className={`h-full rounded-full ${BAR_TONE(pct)}`} style={{ width: `${pct}%` }} />
    </div>
  )
}

export function ScoreReport({ vm, onVerdict, onFlagSection, selectedReqKey }: Props) {
  return (
    <div className="p-4 space-y-4">
      {/* 1 ── Match score */}
      <section className="rounded-2xl border border-gray-200 bg-white p-5">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-400">Match score</p>
        <div className="mt-1 flex items-end gap-3">
          <span className={`text-4xl font-bold ${SCORE_TONE(vm.overallScore)}`}>{vm.overallScore}%</span>
          <span className="mb-1 text-sm font-medium text-gray-600">{vm.statusLabel}</span>
        </div>
        <div className="mt-3">
          <Bar pct={vm.overallScore} />
        </div>
        <p className="mt-3 text-xs leading-relaxed text-gray-600">{vm.summary}</p>
      </section>

      {/* 2 ── Score breakdown */}
      <Dropdown title="Score breakdown" defaultOpen>
        <p className="mb-2 text-[11px] leading-snug text-gray-500">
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
          <p className="text-sm text-emerald-700">🎉 You meet every requirement.</p>
        ) : (
          <>
            <p className="mb-2 text-[11px] leading-snug text-gray-500">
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
          <p className="text-sm text-gray-500">No partial matches.</p>
        ) : (
          <>
            <p className="mb-2 text-[11px] text-gray-500">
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
        <p className="text-center text-xs text-gray-400">
          ✓ {vm.strongMatches.length} requirement{vm.strongMatches.length === 1 ? '' : 's'} already met.
        </p>
      )}
    </div>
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
  const dot = tone === 'bad' ? 'bg-red-500' : tone === 'warn' ? 'bg-amber-500' : ''
  return (
    <section className="rounded-2xl border border-gray-200 bg-white">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between px-5 py-3 text-left"
      >
        <span className="flex items-center gap-2">
          {dot && <span className={`inline-block h-2 w-2 rounded-full ${dot}`} />}
          <span className="text-sm font-bold text-gray-900">{title}</span>
          {count !== undefined && <span className="text-xs text-gray-400">({count})</span>}
        </span>
        <span className="text-gray-400">{open ? '▾' : '▸'}</span>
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
  const [open, setOpen] = useState(false)
  return (
    <div className="rounded-xl border border-gray-200">
      <button type="button" onClick={() => setOpen((v) => !v)} className="w-full px-3 py-2.5 text-left hover:bg-gray-50 rounded-xl">
        <div className="flex items-center justify-between gap-3">
          <span className="flex items-center gap-2 min-w-0">
            <span className="text-xs font-medium text-gray-700 truncate">{group.label}</span>
            <span className="text-[10px] tabular-nums text-gray-400 shrink-0">{group.weightPct}% of score</span>
          </span>
          <span className="flex items-center gap-2 shrink-0">
            <span className="text-xs tabular-nums font-medium text-gray-700">
              {group.points} <span className="font-normal text-gray-400">/ {group.maxPoints} pts</span>
            </span>
            <span className="text-gray-400">{open ? '▾' : '▸'}</span>
          </span>
        </div>
        <div className="mt-1.5">
          <Bar pct={group.coverage} />
        </div>
        <p className="mt-1 text-[10px] text-gray-400">{group.coverage}% covered</p>
      </button>
      {open && (
        <div className="border-t border-gray-100 p-3 space-y-1">
          <p className="mb-1 text-[11px] text-gray-500">{group.explanation}</p>
          <p className="mb-1 text-[10px] text-gray-400">Tap a requirement to find it in your résumé.</p>
          {group.items.map((item) => {
            const pill = reqPill(item)
            return (
            <button
              key={item.reqKey}
              type="button"
              onClick={() => onFlagSection(item.section, item.reqKey)}
              className={`w-full flex items-center justify-between gap-2 rounded-lg px-1.5 py-1 -mx-1.5 text-left transition-colors ${
                item.reqKey === selectedReqKey ? 'bg-emerald-50 ring-1 ring-emerald-200' : 'hover:bg-gray-50'
              }`}
            >
              <span className="flex items-center gap-2 min-w-0">
                <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border shrink-0 ${pill.className}`}>
                  {pill.label}
                </span>
                <span className="text-[12px] text-gray-700 truncate">{item.label}</span>
              </span>
              <span className="text-[10px] tabular-nums text-gray-400 shrink-0">
                {item.points} <span className="text-gray-300">/ {item.mark} marks</span>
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
  // A missing must-have is a deal-breaker, so its row is shaded a stronger red tone to set it apart
  // from the plain-white nice-to-have rows sitting alongside it in the same list.
  const isMustHave = item.state === 'missing' && item.origin === 'required'
  const restTone = isMustHave ? 'border-red-200 bg-red-50/60' : 'border-gray-200 bg-white'
  return (
    <div
      className={`rounded-lg border p-2.5 transition-colors ${
        selected ? 'border-emerald-400 ring-1 ring-emerald-200 bg-emerald-50/40' : restTone
      }`}
    >
      <button type="button" onClick={() => onFlagSection(item.section, item.reqKey)} className="w-full text-left">
        <div className="flex items-center gap-2">
          <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border ${reqPill(item).className}`}>
            {reqPill(item).label}
          </span>
          <span className="text-sm font-medium text-gray-800">{item.label}</span>
        </div>
        {item.reason && <p className="mt-1 text-[11px] leading-snug text-gray-500">{item.reason}</p>}
        <p className="mt-1 text-[11px] font-medium text-emerald-600">→ Tailor in {SECTION_LABELS[item.section]}</p>
      </button>

      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        {item.userVerdict === 'accepted' ? (
          <span className="text-[11px] text-emerald-600 font-medium">✓ You confirmed you have this</span>
        ) : item.userVerdict === 'rejected' ? (
          <span className="text-[11px] text-gray-500">✗ Marked as not yours</span>
        ) : (
          <>
            <span className="text-[11px] text-gray-400">Wrong?</span>
            <button type="button" onClick={() => onVerdict(item.reqKey, 'accepted')} className="text-[11px] px-2 py-0.5 rounded border border-gray-200 text-gray-600 hover:bg-emerald-50">
              I have this
            </button>
            <button type="button" onClick={() => onVerdict(item.reqKey, 'rejected')} className="text-[11px] px-2 py-0.5 rounded border border-gray-200 text-gray-600 hover:bg-gray-100">
              I don’t
            </button>
          </>
        )}
      </div>
    </div>
  )
}
