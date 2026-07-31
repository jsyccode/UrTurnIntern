import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { FileText } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { AppLogo } from '@/components/AppLogo'
import { ThemeSwitcher } from '@/components/theme/ThemeSwitcher'
import { api, ApiError } from '@/lib/api'
import { useResume } from '@/features/resumes/hooks/useResume'
import { useResumes } from '@/features/resumes/hooks/useResumes'
import { useApplications } from '@/features/applications/hooks/useApplications'
import { useJobContext } from '@/features/applications/hooks/useJobContext'
import { ScoreReport } from '@/features/resumeBuilder/components/ScoreReport'
import { ResumeSectionsPanel } from '@/features/resumeBuilder/components/ResumeSectionsPanel'
import { TailorPanel, type RightPanelKey } from '@/features/resumeBuilder/components/TailorSidebars'
import type { SaveResumeChoice } from '@/features/resumeBuilder/components/SaveResumeModal'
import {
  buildScoringViewModel,
  SECTION_ORDER,
  type ResumeSectionKey,
  type ScoringViewModel,
} from '@/features/resumeBuilder/scoringViewModel'
import type { MatchAnalysis, RequirementRow, TailorSuggestion, TailorTarget } from '@/features/resumeBuilder/types'
import { createEmptyResumeBullet, type ResumeJson } from '@/features/resumes/types'

interface AIResumeBuilderPageProps {
  accessToken: string
  onBack: () => void
  onOpenResumes: () => void
  // Optional: when opened for a specific resume from the library. If absent, a picker is shown.
  resumeId?: string | null
}

type MobileTab = 'report' | 'resume' | 'chat' | 'preview'

// User truth-ledger wire entry (matches the server's ledgerEntrySchema).
type LedgerEntry = { reqKey: string; verdict: 'accepted' | 'rejected'; snippet?: string }

// Wire shape (a subset of RequirementRow) sent back on a post-tailoring re-score. Each prior verdict
// carries the verbatim evidence snippet it cited, so the server can keep a solid match whose evidence
// is still present (preserveMetVerdicts), keep a gap whose "new" evidence in fact pre-existed the
// edit (preserveGapVerdicts, using previousResumeJson), and only re-grade what the user actually
// changed (the per-requirement cache projection). A verdict only moves when the résumé does.
type PriorVerdict = {
  key: string
  state: RequirementRow['state']
  section?: string
  evidence?: string
  reason?: string
  userVerdict?: 'accepted' | 'rejected'
}

function deriveLedger(analysis: MatchAnalysis): LedgerEntry[] {
  return (analysis.requirementRows ?? [])
    .filter((r): r is typeof r & { userVerdict: 'accepted' | 'rejected' } => r.userVerdict !== undefined)
    .map((r) => ({ reqKey: r.key, verdict: r.userVerdict }))
}

// The current verdicts, sent back on a post-tailoring re-score so the server can preserve a match
// whose evidence is still present (an evidence-still-present match can't be noisily lowered by a
// helpful edit) and choose each requirement's cache projection.
function toPriorVerdicts(rows: RequirementRow[] | undefined): PriorVerdict[] {
  return (rows ?? []).map((r) => ({
    key: r.key,
    state: r.state,
    ...(r.evidenceSection ? { section: r.evidenceSection } : {}),
    ...(r.evidenceQuote ? { evidence: r.evidenceQuote } : {}),
    ...(r.reason ? { reason: r.reason } : {}),
    ...(r.userVerdict ? { userVerdict: r.userVerdict } : {}),
  }))
}

export function AIResumeBuilderPage({ accessToken, onBack, onOpenResumes, resumeId }: AIResumeBuilderPageProps) {
  const { resumes, createResume } = useResumes(accessToken)
  const { applications } = useApplications(accessToken)
  // A top-bar résumé picker lets the user switch résumés on the same page. Its selection (once made)
  // overrides the résumé this page was opened with, so it works whether opened from the library
  // (resumeId prop) or via the initial picker.
  const [pickedResumeId, setPickedResumeId] = useState('')
  const effectiveResumeId = pickedResumeId || resumeId || null

  const { resume, loading, saving, save } = useResume(effectiveResumeId, accessToken)
  const [applicationId, setApplicationId] = useState('')

  // ── Working draft ──────────────────────────────────────────────────────────
  // The middle panel is live-editable. Edits and applied AI suggestions mutate a local draft
  // that the centre panel and right-hand preview both read — instant, no round-trip.
  // Nothing is persisted until the user explicitly clicks "Save to résumé".
  const [draft, setDraft] = useState<ResumeJson | null>(null)
  const draftRef = useRef<ResumeJson | null>(null)
  useEffect(() => {
    draftRef.current = draft
  }, [draft])
  // The résumé as first loaded for this id — the baseline the Changes view diffs against.
  const [originalJson, setOriginalJson] = useState<ResumeJson | null>(null)
  const [dirty, setDirty] = useState(false)
  // Seed the draft + baseline when a different résumé loads. Keyed on id so a save (which
  // returns the same id) never clobbers in-progress edits.
  const loadedIdRef = useRef<string | null>(null)
  useEffect(() => {
    if (resume && resume.id !== loadedIdRef.current) {
      loadedIdRef.current = resume.id
      setDraft(resume.resumeJson)
      setOriginalJson(resume.resumeJson)
      setDirty(false)
    }
  }, [resume])

  const { jobContext } = useJobContext(applicationId, applicationId ? accessToken : null)
  const jobReady = jobContext?.status === 'ready'

  const [analysis, setAnalysis] = useState<MatchAnalysis | null>(null)
  const [fitLoading, setFitLoading] = useState(false)
  // Carry the server's machine-readable `code` alongside the message so the panel can show the right
  // reason AND the right call-to-action (e.g. no "Try again" when the daily quota is spent).
  const [fitError, setFitError] = useState<{ message: string; code?: string } | null>(null)
  const [analysed, setAnalysed] = useState(false)
  const [ledger, setLedger] = useState<LedgerEntry[]>([])
  const [mobileTab, setMobileTab] = useState<MobileTab>('report')

  // ── Right panel (AI chat OR live preview) ───────────────────────────────────
  // A single collapsible slot on the right edge showing at most one panel at a time — collapsed by
  // default so the page opens as just Score + Résumé. `chatSection` is the section the AI chat is
  // tailoring — set from the résumé panel's "Tailor with AI" buttons (or switched inside the chat).
  const [rightPanel, setRightPanel] = useState<RightPanelKey>(null)
  const [chatSection, setChatSection] = useState<ResumeSectionKey | null>(null)
  const onTailorSection = useCallback((section: ResumeSectionKey) => {
    setChatSection(section)
    setRightPanel('chat')
    setMobileTab('chat') // on mobile the chat lives under its own "AI" tab
  }, [])

  // The in-session ledger and the latest verdicts are the source of truth for re-scores —
  // mirrored into refs so a re-score can read them without re-subscribing the effect.
  const ledgerRef = useRef<LedgerEntry[]>([])
  const rowsRef = useRef<RequirementRow[]>([])
  useEffect(() => {
    ledgerRef.current = ledger
  }, [ledger])
  useEffect(() => {
    rowsRef.current = analysis?.requirementRows ?? []
  }, [analysis])

  // Cross-panel flag: a partial match on the left points to the résumé section it came from.
  const [flaggedSection, setFlaggedSection] = useState<ResumeSectionKey | undefined>()
  const [selectedReqKey, setSelectedReqKey] = useState<string | undefined>()
  const sectionRefs = useRef<Partial<Record<ResumeSectionKey, HTMLElement | null>>>({})
  const registerSectionRef = useCallback((key: ResumeSectionKey, el: HTMLElement | null) => {
    sectionRefs.current[key] = el
  }, [])

  // ── Scroll-sync (centre → preview) ──────────────────────────────────────────
  // As the user scrolls the résumé in the centre panel, track which section sits at the top of
  // its viewport and mirror it in the live preview, so the right panel always shows where you are.
  const middleScrollRef = useRef<HTMLElement | null>(null)
  const [activeSection, setActiveSection] = useState<ResumeSectionKey>('summary')
  const scrollRaf = useRef<number | null>(null)
  const onMiddleScroll = useCallback(() => {
    if (scrollRaf.current !== null) return
    scrollRaf.current = window.requestAnimationFrame(() => {
      scrollRaf.current = null
      const container = middleScrollRef.current
      if (!container) return
      const containerTop = container.getBoundingClientRect().top
      // The active section is the last one whose top has scrolled to/above a small threshold below
      // the container's top edge — i.e. the section currently filling the top of the viewport.
      let active: ResumeSectionKey | null = null
      for (const key of SECTION_ORDER) {
        const el = sectionRefs.current[key]
        if (!el) continue
        if (el.getBoundingClientRect().top - containerTop <= 80) active = key
      }
      if (active) setActiveSection(active)
    })
  }, [])
  useEffect(
    () => () => {
      if (scrollRaf.current !== null) window.cancelAnimationFrame(scrollRaf.current)
    },
    []
  )

  // ── Draft persistence ───────────────────────────────────────────────────────
  const persistDraft = useCallback(async () => {
    const d = draftRef.current
    if (!d) return
    await save({ resumeJson: d })
    setDirty(false)
    setOriginalJson(d)
  }, [save])

  // Explicit "Save to résumé": either overwrite the résumé being edited, or fork the draft off into
  // a brand-new résumé (e.g. tailoring a copy for one job without touching a master résumé) —
  // the user picks which via the save-choice modal. "New" switches the page onto the new résumé,
  // exactly as if it had been picked from the library.
  const onSaveToResume = useCallback(
    async (choice: SaveResumeChoice) => {
      if (choice.mode === 'replace') {
        await persistDraft()
        return
      }
      const d = draftRef.current
      if (!d) return
      const created = await createResume({
        title: choice.title,
        resumeJson: d,
        sourceDocumentId: resume?.sourceDocumentId ?? null,
      })
      setDirty(false)
      setOriginalJson(d)
      setPickedResumeId(created.id)
    },
    [persistDraft, createResume, resume]
  )

  // Single re-score path. The in-session decisions are ALWAYS carried so they can never be
  // dropped by a re-score (the bug where applying a suggestion silently reverted "I have this").
  //  • ledger === undefined  → first/target load: omit it so the server reloads persisted decisions.
  //  • ledger provided        → send it (and persist it server-side).
  //  • priorVerdicts provided → reconcile against them (post-tailoring re-score). The résumé those
  //    verdicts were judged against (lastScoredResumeRef) rides along so the server can tell an
  //    upgrade earned by the edit from judge re-roll noise (preserveGapVerdicts).
  // A sequence guard discards responses from a superseded call.
  const reqSeq = useRef(0)
  // The résumé exactly as it was sent with the last analysis that produced the current verdicts.
  const lastScoredResumeRef = useRef<ResumeJson | null>(null)
  const runAnalysis = useCallback(
    async (opts?: { ledger?: LedgerEntry[]; priorVerdicts?: PriorVerdict[]; force?: boolean }) => {
      if (!effectiveResumeId || !applicationId || !jobReady) return
      const seq = ++reqSeq.current
      setFitLoading(true)
      setFitError(null)
      // Score the current draft so unsaved edits are reflected without persisting them.
      const scoredResume = draftRef.current
      const previousResume = lastScoredResumeRef.current
      try {
        const body: Record<string, unknown> = { applicationId }
        if (scoredResume) body.resumeJson = scoredResume
        if (opts?.ledger !== undefined) body.userLedger = opts.ledger
        if (opts?.priorVerdicts !== undefined) {
          body.priorVerdicts = opts.priorVerdicts
          if (previousResume) body.previousResumeJson = previousResume
        }
        if (opts?.force) body.forceRescore = true
        const data = await api<{ analysis: MatchAnalysis }>(
          `/api/resumes/${effectiveResumeId}/match-analysis`,
          { method: 'POST', accessToken, body }
        )
        if (seq !== reqSeq.current) return // a newer request superseded this one
        lastScoredResumeRef.current = scoredResume ?? draftRef.current
        setAnalysis(data.analysis)
        setAnalysed(true)
        setLedger(deriveLedger(data.analysis))
      } catch (err) {
        if (seq === reqSeq.current) {
          setFitError({
            message: err instanceof Error ? err.message : 'Failed to analyze fit',
            code: err instanceof ApiError ? err.code : undefined,
          })
        }
      } finally {
        if (seq === reqSeq.current) setFitLoading(false)
      }
    },
    [effectiveResumeId, applicationId, jobReady, accessToken]
  )

  // Re-scoring is quota-bound (one Gemini judge call per run), so coalesce rapid content
  // changes — e.g. applying several AI suggestions in a row — into a single trailing re-score
  // that carries the ledger and the latest verdicts (the server's memoization hint — see
  // preserveMetVerdicts — so a helpful edit can't noisily lower an untouched match).
  const rescoreTimer = useRef<number | null>(null)
  // delayMs: applied AI suggestions land in bursts → coalesce tightly (1.2s); manual typing needs a
  // longer settle so we don't fire a judge call mid-word (2.5s). Either way the trailing call carries
  // the ledger + prior verdicts so untouched matches stay stable instead of resurfacing judge noise.
  const scheduleRescore = useCallback(
    (delayMs = 1200) => {
      if (rescoreTimer.current !== null) window.clearTimeout(rescoreTimer.current)
      rescoreTimer.current = window.setTimeout(() => {
        rescoreTimer.current = null
        void runAnalysis({
          ledger: ledgerRef.current,
          priorVerdicts: toPriorVerdicts(rowsRef.current),
        })
      }, delayMs)
    },
    [runAnalysis]
  )

  // Live edit from the centre panel: update the draft + preview instantly, then re-score once the
  // user pauses typing (2.5s) so the score reflects their own edits — not just applied AI suggestions.
  // runAnalysis no-ops until an application target is selected, so idle edits cost no Gemini quota.
  const onResumeChange = useCallback(
    (next: ResumeJson) => {
      setDraft(next)
      draftRef.current = next
      setDirty(true)
      scheduleRescore(2500)
    },
    [scheduleRescore]
  )

  useEffect(
    () => () => {
      if (rescoreTimer.current !== null) window.clearTimeout(rescoreTimer.current)
    },
    []
  )

  // First load / target change: clear when prerequisites are missing, else run a fresh analysis
  // (omit the ledger so the server reloads the user's previously-saved decisions for this pair).
  // setState lives in an inner async fn so it isn't called synchronously in the effect body.
  useEffect(() => {
    const run = async () => {
      if (!effectiveResumeId || !applicationId || !jobReady) {
        setAnalysis(null)
        setFitError(null)
        setAnalysed(false)
        setLedger([])
        return
      }
      await runAnalysis()
    }
    void run()
  }, [effectiveResumeId, applicationId, jobReady, runAnalysis])

  const submitVerdict = useCallback(
    async (reqKey: string, verdict: 'accepted' | 'rejected') => {
      // The résumé text is unchanged, so every prior verdict's evidence is still present — toggling a
      // decision only re-applies the ledger (cache hits, no re-judge) and never resurfaces judge
      // noise. The ledger is still the final authority in scoreFromVerdicts.
      const next: LedgerEntry[] = [...ledgerRef.current.filter((e) => e.reqKey !== reqKey), { reqKey, verdict }]
      setLedger(next)
      await runAnalysis({
        ledger: next,
        priorVerdicts: toPriorVerdicts(rowsRef.current),
      })
    },
    [runAnalysis]
  )

  // One conversational tailoring turn for a résumé section. `targetRequirements` are the specific
  // weak/missing JD requirements for this section (from the score report) so the assistant can
  // target the exact bullet to rewrite and aim it at full credit.
  const onChatSend = useCallback(
    async (
      section: ResumeSectionKey,
      messages: { role: 'user' | 'assistant'; content: string }[],
      targetRequirements?: TailorTarget[]
    ) => {
      if (!effectiveResumeId) throw new Error('No resume selected')
      return api<{ reply: string; suggestions: TailorSuggestion[] }>(
        `/api/resumes/${effectiveResumeId}/tailor-chat`,
        {
          method: 'POST',
          accessToken,
          body: {
            section,
            messages,
            ...(applicationId ? { applicationId } : {}),
            ...(targetRequirements && targetRequirements.length ? { targetRequirements } : {}),
          },
        }
      )
    },
    [effectiveResumeId, accessToken, applicationId]
  )

  // Apply an AI suggestion into the draft, persist it, then re-score. When `replaces` is set
  // the suggestion is a contextual rewrite of an existing line (swapped in place) rather than
  // a new bullet, so the tailored phrasing reads naturally inside the sentence.
  const onApplySuggestion = useCallback(
    async (section: ResumeSectionKey, text: string, targetId: string | null, replaces?: string) => {
      const base = draftRef.current
      if (!base) throw new Error('Resume not loaded')
      const next = applySuggestionToResume(base, section, text, targetId, replaces)
      setDraft(next)
      draftRef.current = next
      setDirty(true)
      scheduleRescore()
    },
    [scheduleRescore]
  )

  const vm: ScoringViewModel | null = useMemo(() => buildScoringViewModel(analysis, draft), [analysis, draft])

  // Flag (highlight + scroll to) the résumé section a partial match came from, and point the AI
  // assistant at that same section so all three panes stay in sync — the left row highlights, the
  // centre section highlights/scrolls, and the right pane (when open) is scoped to the target.
  const flagSection = useCallback((section: ResumeSectionKey, reqKey: string) => {
    setFlaggedSection(section)
    setSelectedReqKey(reqKey)
    setChatSection(section)
    setMobileTab('resume')
    window.setTimeout(() => {
      sectionRefs.current[section]?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }, 60)
  }, [])

  // Back to the applications/kanban board — pinned to the very top-left as a clean arrow icon.
  const backButton = (
    <Button
      type="button"
      variant="ghost"
      onClick={onBack}
      title="Back to applications"
      aria-label="Back to applications"
      className="h-auto w-auto shrink-0 -ml-1 flex items-center justify-center w-8 h-8 rounded-lg text-app-muted hover:bg-app-soft hover:text-app-ink"
    >
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <line x1="19" y1="12" x2="5" y2="12" />
        <polyline points="12 19 5 12 12 5" />
      </svg>
    </Button>
  )

  const topbarRight = (
    <div className="flex items-center gap-3">
      <Button
        type="button"
        variant="ghost"
        onClick={onOpenResumes}
        className="h-auto w-auto inline-flex items-center gap-1.5 text-xs px-3 py-1.5 border border-app-border rounded-lg hover:bg-app-bg transition-colors"
      >
        <FileText size={14} />
        Resumes
      </Button>
    </div>
  )

  const canReanalyse = Boolean(applicationId && jobReady && !fitLoading)

  return (
    <div className="min-h-screen lg:h-screen lg:overflow-hidden bg-app-bg flex flex-col">
      {/* Top bar */}
      <div className="bg-app-panel border-b border-app-border px-5 py-2 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-1 min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            {backButton}
            <AppLogo size={28} />
            <div className="min-w-0">
              <span className="block truncate text-sm font-semibold text-app-ink">Job Fit Tailoring</span>
              <span className="hidden text-[10px] text-app-faint sm:block">Score and tailor your résumé to a job</span>
            </div>
          </div>
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-app-body shrink-0">Résumé</span>
            <select
              value={effectiveResumeId ?? ''}
              onChange={(e) => setPickedResumeId(e.target.value)}
              className="border border-app-border bg-app-panel rounded-lg px-2.5 py-1.5 text-xs font-medium text-app-ink shadow-sm max-w-56 cursor-pointer hover:border-app-accent focus:outline-none focus:ring-2 focus:ring-app-accent/30 focus:border-app-accent transition-colors"
            >
              <option value="">Choose a résumé…</option>
              {resumes.map((r) => <option key={r.id} value={r.id}>{r.title}</option>)}
            </select>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-app-body shrink-0">Target job</span>
            <select
              value={applicationId}
              onChange={(e) => setApplicationId(e.target.value)}
              className="border border-app-border bg-app-panel rounded-lg px-2.5 py-1.5 text-xs font-medium text-app-ink shadow-sm max-w-56 cursor-pointer hover:border-app-accent focus:outline-none focus:ring-2 focus:ring-app-accent/30 focus:border-app-accent transition-colors"
            >
              <option value="">Choose the job…</option>
              {applications.map((a) => <option key={a.id} value={a.id}>{a.company} — {a.role}</option>)}
            </select>
          </div>
          {analysed && <span className="text-[11px] text-app-faint">Last analysed: just now</span>}
        </div>
        <div className="flex items-center gap-3">
          <ThemeSwitcher />
          {canReanalyse && (
            <Button
              type="button"
              variant="ghost"
              onClick={() => void runAnalysis({ ledger: ledgerRef.current, force: true })}
              className="h-auto w-auto text-xs px-3 py-1.5 border border-app-accent-strong/20 bg-app-accent-soft text-app-accent-strong rounded-lg hover:bg-app-accent-soft/70"
              title="Re-judge every requirement from scratch, ignoring cached verdicts (keeps your I-have-this decisions). Uses one AI request."
            >
              Re-analyse
            </Button>
          )}
          {topbarRight}
        </div>
      </div>

      {!effectiveResumeId ? (
        <div className="flex-1 flex items-center justify-center p-8">
          {resumes.length === 0 ? (
            <div className="text-center max-w-sm">
              <p className="text-sm font-medium text-app-body">You don't have a résumé yet</p>
              <p className="mt-1 text-xs text-app-muted leading-relaxed">
                Create one in your resume library, then come back here to score it against a job.
              </p>
              <Button
                type="button"
                variant="ghost"
                onClick={onOpenResumes}
                className="h-auto w-auto mt-3 text-xs font-semibold px-3 py-1.5 rounded-lg bg-app-accent text-white hover:bg-app-accent-strong"
              >
                Go to Resumes
              </Button>
            </div>
          ) : (
            <EmptyState
              title="Choose a résumé to analyse"
              body="Pick a résumé above, then choose a target job to score its fit against the job description."
            />
          )}
        </div>
      ) : loading || !resume || !draft || !originalJson ? (
        <div className="p-8 text-sm text-app-muted">Loading resume…</div>
      ) : (
        <>
          {/* Mobile tab switcher */}
          <div className="lg:hidden flex border-b border-app-border bg-app-panel">
            {(['report', 'resume', 'chat', 'preview'] as MobileTab[]).map((t) => (
              <Button
                key={t}
                type="button"
                variant="ghost"
                onClick={() => setMobileTab(t)}
                className={`h-auto w-auto flex-1 rounded-none text-xs py-2 ${
                  mobileTab === t ? 'text-app-ink border-b-2 border-app-ink font-medium' : 'text-app-muted'
                }`}
              >
                {t === 'report' ? 'Score' : t === 'resume' ? 'Résumé' : t === 'chat' ? 'AI' : 'Preview'}
              </Button>
            ))}
          </div>

          {/* Score + Résumé fill the width; the AI-chat / preview bubbles float over the top-right corner. */}
          <div className="flex-1 relative flex min-h-0">
            {/* Score report */}
            <main className={`flex-1 min-w-0 lg:overflow-y-auto bg-app-bg lg:border-r border-app-border ${mobileTab === 'report' ? 'block' : 'hidden'} lg:block`}>
              <ReportPane
                vm={vm}
                applicationId={applicationId}
                jobReady={jobReady}
                fitLoading={fitLoading}
                fitError={fitError}
                onRetry={() => void runAnalysis({ ledger: ledgerRef.current })}
                onVerdict={submitVerdict}
                onFlagSection={flagSection}
                selectedReqKey={selectedReqKey}
              />
            </main>

            {/* The résumé, by section — live editable; each section opens the AI chat sidebar */}
            <section
              ref={middleScrollRef}
              onScroll={onMiddleScroll}
              className={`flex-1 lg:grow-[1.4] min-w-0 lg:overflow-y-auto bg-app-bg lg:border-r border-app-border ${mobileTab === 'resume' ? 'block' : 'hidden'} lg:block`}
            >
              <ResumeSectionsPanel
                resumeJson={draft}
                vm={vm}
                flaggedSection={flaggedSection}
                selectedReqKey={selectedReqKey}
                registerSectionRef={registerSectionRef}
                onResumeChange={onResumeChange}
                onFlagSection={flagSection}
                onTailorSection={onTailorSection}
                activeChatSection={rightPanel === 'chat' || mobileTab === 'chat' ? chatSection : null}
              />
            </section>

            {/* Single collapsible right panel: AI chat OR live preview, switched by a vertical tab rail */}
            <TailorPanel
              active={rightPanel}
              onActiveChange={setRightPanel}
              mobileVisible={mobileTab === 'chat' ? 'chat' : mobileTab === 'preview' ? 'preview' : null}
              chatSection={chatSection}
              onChatSectionChange={setChatSection}
              selectedReqKey={selectedReqKey}
              vm={vm}
              resumeJson={draft}
              onChatSend={onChatSend}
              onApplySuggestion={onApplySuggestion}
              originalJson={originalJson}
              resumeTitle={resume.title}
              dirty={dirty}
              saving={saving}
              onSave={onSaveToResume}
              activeSection={activeSection}
            />
          </div>
        </>
      )}
    </div>
  )
}

function ReportPane({
  vm,
  applicationId,
  jobReady,
  fitLoading,
  fitError,
  onRetry,
  onVerdict,
  onFlagSection,
  selectedReqKey,
}: {
  vm: ScoringViewModel | null
  applicationId: string
  jobReady: boolean
  fitLoading: boolean
  fitError: { message: string; code?: string } | null
  onRetry: () => void
  onVerdict: (reqKey: string, verdict: 'accepted' | 'rejected') => void
  onFlagSection: (section: ResumeSectionKey, reqKey: string) => void
  selectedReqKey?: string
}) {
  if (!applicationId) {
    return <EmptyState title="Pick a target application" body="Select an application above to score this resume against its job description." />
  }
  if (!jobReady) {
    return <EmptyState title="Job description not analysed yet" body="Open this application's Job Context tab and analyse the job description first, then come back." />
  }
  if (fitLoading) {
    return (
      <div className="p-6">
        <p className="text-sm font-medium text-app-body">Scoring your resume with AI…</p>
        <p className="mt-1 text-xs text-app-muted">Judging each requirement as met, partial, or missing.</p>
        <div className="mt-4 space-y-2">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-3 rounded bg-app-soft animate-pulse" style={{ width: `${90 - i * 12}%` }} />
          ))}
        </div>
      </div>
    )
  }
  if (fitError) {
    // A spent DAILY quota won't recover until midnight Pacific, so "Try again" is a dead end — replace
    // it with an honest note. Every other reason (minute quota, overload, timeout, upstream, bad
    // response, network) is transient, so retrying is the right next step.
    const isDailyQuota = fitError.code === 'ai_daily_quota'
    return (
      <div className="p-6">
        <p className="text-sm font-medium text-app-ink">Could not score this resume right now.</p>
        {/* Surface the SPECIFIC server reason (which failure: daily/minute quota, overload, timeout,
            bad response, or network) so a quota hit is never indistinguishable from a transient stall. */}
        <p className="mt-1 text-xs text-app-body">{fitError.message}</p>
        <p className="mt-1 text-xs text-app-muted">Your resume has not been changed.</p>
        {isDailyQuota ? (
          <p className="mt-3 text-xs text-app-muted">The free daily limit resets at midnight Pacific.</p>
        ) : (
          <Button
            type="button"
            variant="ghost"
            onClick={onRetry}
            className="h-auto w-auto mt-3 text-xs font-medium px-3 py-1.5 rounded-lg bg-app-accent text-white hover:bg-app-accent-strong"
          >
            Try again
          </Button>
        )}
      </div>
    )
  }
  if (!vm) {
    return <EmptyState title="No analysis yet" body="The score report will appear here once it completes." />
  }
  return <ScoreReport vm={vm} onVerdict={onVerdict} onFlagSection={onFlagSection} selectedReqKey={selectedReqKey} />
}

// Normalise a bullet for MATCHING an AI rewrite's `replaces` against the real line. The model is told
// to echo the existing bullet verbatim, but it routinely drifts on punctuation/spacing (a trailing
// full stop, "Telegram-based" ↔ "Telegram based", smart quotes). Comparing only lowercase + collapsed
// spaces made that drift break the match, so the rewrite silently landed nowhere. Strip to words —
// same projection the server uses (stripToWords) — so the swap is robust to punctuation drift.
function normaliseBullet(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

// Apply one AI suggestion into the résumé JSON. Returns a new ResumeJson.
//  • summary — REPLACES the whole summary (the suggestion is a complete rewritten paragraph, so
//    applying it reads naturally rather than appending a fragment).
//  • skills  — merges comma-split items, de-duplicating against existing technical skills.
//  • entry sections (education/projects/experience):
//      · when `replaces` matches an existing bullet → REWRITE that bullet in place, so the
//        tailored phrasing is woven into the sentence rather than tacked on as a new line.
//      · otherwise → add ONE bullet to the target entry, skipping a near-duplicate.
function applySuggestionToResume(
  resume: ResumeJson,
  section: ResumeSectionKey,
  text: string,
  targetId: string | null,
  replaces?: string
): ResumeJson {
  const line = text.replace(/^[•\-*]\s*/, '').trim()
  if (!line) return resume

  if (section === 'summary') {
    return { ...resume, summary: { ...resume.summary, text: line } }
  }

  if (section === 'skillsInterests') {
    const incoming = line.split(',').map((s) => s.trim()).filter(Boolean)
    const have = new Set(resume.skillsInterests.technicalSkills.map((s) => s.toLowerCase()))
    const added = incoming.filter((s) => !have.has(s.toLowerCase()))
    if (added.length === 0) return resume
    return {
      ...resume,
      skillsInterests: {
        ...resume.skillsInterests,
        technicalSkills: [...resume.skillsInterests.technicalSkills, ...added],
      },
    }
  }

  const target = replaces ? normaliseBullet(replaces) : null
  const isDuplicate = (bullets: { text: string }[]) =>
    bullets.some((b) => normaliseBullet(b.text) === normaliseBullet(line))

  // Rewrite the bullet whose text matches `replaces`, in place. Returns the new bullets list,
  // or null when no match exists in this entry (so the caller can fall back to appending).
  const rewriteIn = (bullets: ResumeJson['education'][number]['bullets']) => {
    if (!target) return null
    let hit = false
    const next = bullets.map((b) => {
      if (!hit && normaliseBullet(b.text) === target) {
        hit = true
        return { ...b, text: line }
      }
      return b
    })
    return hit ? next : null
  }

  const applyToEntry = <T extends { id: string; bullets: ResumeJson['education'][number]['bullets'] }>(
    entries: T[]
  ): T[] => {
    // A contextual rewrite targets whichever entry holds the matching bullet, not just the
    // selected target entry — so the swap lands on the right line.
    if (target) {
      const owner = entries.find((e) => rewriteIn(e.bullets) !== null)
      if (owner) return entries.map((e) => (e.id === owner.id ? { ...e, bullets: rewriteIn(e.bullets)! } : e))
      // A rewrite whose target line we can't find anywhere: DON'T silently no-op (the button would
      // still flip to "✓ Applied" while the résumé is untouched — the bug the user hit). Fail loudly
      // so the caller surfaces a message instead of pretending it worked.
      throw new Error("Couldn't find the original line to rewrite — it may have been edited. Use Copy to paste it in manually.")
    }
    const bullet = createEmptyResumeBullet(line)
    return entries.map((e) =>
      e.id === targetId && !isDuplicate(e.bullets) ? { ...e, bullets: [...e.bullets, bullet] } : e
    )
  }

  if (section === 'education') return { ...resume, education: applyToEntry(resume.education) }
  if (section === 'personalProjects') return { ...resume, personalProjects: applyToEntry(resume.personalProjects) }
  if (section === 'professionalExperience')
    return { ...resume, professionalExperience: applyToEntry(resume.professionalExperience) }
  return resume
}

function EmptyState({ title, body }: { title: string; body: string }) {
  return (
    <div className="p-6">
      <p className="text-sm font-medium text-app-body">{title}</p>
      <p className="mt-1 text-xs text-app-muted leading-relaxed">{body}</p>
    </div>
  )
}
