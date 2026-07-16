// ─── Scoring view-model layer ────────────────────────────────────────────────
// Adapts the server `MatchAnalysis` (LLM-judged matcher) into a small, UI-friendly
// model for the simplified score report: a headline score, the missing must-haves,
// an explainable breakdown (each row expands to the requirements that constitute it),
// and the weak matches that AI tailoring can improve.

import type { MatchAnalysis, RequirementRow } from '@/features/resumeBuilder/types'
import type { ResumeJson } from '@/features/resumes/types'

export type FitState = 'met' | 'weak' | 'missing'
export type FitStatus = 'low' | 'partial' | 'good' | 'strong'

export type ReqCategory = RequirementRow['category']

// ── Résumé sections (the "which part of my resume" axis) ──
export type ResumeSectionKey =
  | 'summary'
  | 'education'
  | 'personalProjects'
  | 'professionalExperience'
  | 'skillsInterests'

export const SECTION_ORDER: ResumeSectionKey[] = [
  'summary',
  'education',
  'personalProjects',
  'professionalExperience',
  'skillsInterests',
]

export const SECTION_LABELS: Record<ResumeSectionKey, string> = {
  summary: 'Summary',
  education: 'Education',
  personalProjects: 'Personal Projects',
  professionalExperience: 'Professional Experience',
  skillsInterests: 'Skills & Interests',
}

/** One JD requirement as the UI shows it. */
export interface ReqItem {
  reqKey: string
  label: string
  state: FitState
  /** Plain-English justification from the LLM judge. */
  reason: string
  /** Verbatim résumé snippet the judge used as evidence (met/partial only; '' otherwise). */
  evidence: string
  origin: 'required' | 'preferred' | 'technical'
  category: ReqCategory
  /** The résumé section this requirement maps to — drives the tailoring panel grouping. */
  section: ResumeSectionKey
  userVerdict?: 'accepted' | 'rejected'
  /** Anything not fully met can be improved with AI tailoring. */
  canTailor: boolean
  /** This requirement's contribution to the overall score (weight × credit, same 0–100 point
   *  units as BreakdownGroup.points) — what it's actually earning you right now. */
  points: number
  /** The FIXED marks this requirement is worth out of 100 (the exam-style allocation set when the
   *  JD was parsed). `points` is what you've earned of this. */
  mark: number
}

/** Tailorable gaps grouped by the résumé section they belong to. */
export interface SectionTailoring {
  section: ResumeSectionKey
  label: string
  items: ReqItem[]
}

// A lightweight read of which résumé sections actually hold content the candidate can extend.
// Only INCLUDED entries count, matching what the scorer and preview actually show.
export interface ResumeShape {
  hasProjects: boolean
  hasExperience: boolean
}

function resumeShape(resume: ResumeJson | null | undefined): ResumeShape {
  return {
    hasProjects: (resume?.personalProjects ?? []).some((p) => p.isIncluded),
    hasExperience: (resume?.professionalExperience ?? []).some((x) => x.isIncluded),
  }
}

// Route a WORKPLACE-flavoured gap (a broad production competency or a role duty) to where it reads
// most naturally: Professional Experience if the résumé has any, else a Project, else the Skills list.
// We never point at a section the résumé doesn't actually have.
function experienceFirst(shape: ResumeShape): ResumeSectionKey {
  if (shape.hasExperience) return 'professionalExperience'
  if (shape.hasProjects) return 'personalProjects'
  return 'skillsInterests'
}

// Stage 2 (the fallback) — reached ONLY when the judge could not place a gap ("none", the usual case
// for a MISSING requirement, which has no evidence to anchor on). The section is chosen by the
// requirement's NATURE, not a single blanket order:
//   • qualification            → Education.
//   • domain / responsibility  → a workplace competency (scalable/distributed systems, payments,
//                                compliance, on-call…) reads as WORK → Professional Experience first,
//                                then a project, then Skills (see experienceFirst).
//   • technical                → a concrete, named tool can simply be LISTED for full credit
//                                ("Met is Met"), so the always-available Skills list is its home.
//   • soft_skill / other       → likewise best expressed in Skills.
function fallbackSection(category: ReqCategory, shape: ResumeShape): ResumeSectionKey {
  switch (category) {
    case 'qualification':
      return 'education'
    case 'domain':
    case 'responsibility':
      return experienceFirst(shape)
    default:
      // technical, soft_skill, other → the Skills list.
      return 'skillsInterests'
  }
}

// Stage 1: prefer where the LLM grounded the evidence (or said a fix should go). Stage 2
// (fallbackSection, résumé-aware) only runs when the judge returned "none".
function sectionFor(row: RequirementRow, shape: ResumeShape): ResumeSectionKey {
  switch (row.evidenceSection) {
    case 'summary':
      return 'summary'
    case 'education':
      return 'education'
    case 'experience':
      return 'professionalExperience'
    case 'project':
      return 'personalProjects'
    case 'skills':
      return 'skillsInterests'
    default:
      return fallbackSection(row.category, shape)
  }
}

/**
 * One competency category in the score breakdown. Each JD requirement belongs to exactly
 * ONE category (a mutually-exclusive partition), so nothing is double-counted. Importance
 * (must-have vs nice-to-have) is expressed through `weight`, not as a separate category —
 * mirroring how structured-hiring scorecards and ATS matchers actually score.
 */
export interface BreakdownGroup {
  id: string
  label: string
  /** How much of this category the résumé satisfies (0–100). */
  coverage: number
  /** This category's share of the overall score, by weight (0–100). The shares sum to 100. */
  weightPct: number
  /** Points this category contributes to the overall score (= coverage × weightPct). */
  points: number
  /** Max points available from this category (= weightPct). */
  maxPoints: number
  explanation: string
  items: ReqItem[]
}

export interface ScoringViewModel {
  overallScore: number
  status: FitStatus
  statusLabel: string
  summary: string
  mustHavesTotal: number
  mustHavesMet: number
  missingMustHaves: ReqItem[]
  /** Missing requirements that are NOT must-haves (preferred / nice-to-have gaps). */
  missingNiceToHaves: ReqItem[]
  weakMatches: ReqItem[]
  strongMatches: ReqItem[]
  breakdown: BreakdownGroup[]
  /** All tailorable gaps (weak + missing) grouped by résumé section, in section order. */
  tailoringBySection: SectionTailoring[]
  /** JD eligibility rules (GPA, citizenship, commitment…) — self-confirm items, never scored. */
  eligibilityChecks: { family: string; label: string; evidence: string }[]
  /** Requirements the judge couldn't grade this run (left out of the score). 0 in the normal case. */
  ungradedCount: number
}

// ── Score-breakdown categories (a mutually-exclusive partition of requirements) ──
// Each requirement maps to exactly one bucket by its nature, so a requirement is never
// counted in two components. (The server already drops soft_skill/responsibility from
// scoring; the mappings below are kept exhaustive for safety.)
type BucketId = 'technical' | 'experience' | 'education' | 'soft' | 'other'

const BUCKET_ORDER: BucketId[] = ['technical', 'experience', 'education', 'soft', 'other']

const BUCKET_META: Record<BucketId, { label: string; explanation: string }> = {
  technical: {
    label: 'Technical skills',
    explanation: 'The specific technologies, languages, and tools the job asks for.',
  },
  experience: {
    label: 'Experience & domain',
    explanation: 'Hands-on experience and domain knowledge the role expects you to bring.',
  },
  education: {
    label: 'Education & eligibility',
    explanation: 'Degree, qualification, and eligibility requirements.',
  },
  soft: {
    label: 'Soft skills & ways of working',
    explanation: 'Communication, teamwork, and other interpersonal qualities — weighted lightly, as recruiters do.',
  },
  other: {
    label: 'Other requirements',
    explanation: 'Requirements that don’t fall under the categories above.',
  },
}

function bucketForCategory(category: ReqCategory): BucketId {
  switch (category) {
    case 'technical':
      return 'technical'
    case 'domain':
    case 'responsibility':
      return 'experience'
    case 'qualification':
      return 'education'
    case 'soft_skill':
      return 'soft'
    default:
      return 'other'
  }
}

const BAND_VIEW: Record<NonNullable<MatchAnalysis['band']>, { status: FitStatus; label: string }> = {
  strong: { status: 'strong', label: 'Strong match' },
  moderate: { status: 'good', label: 'Moderate match' },
  emerging: { status: 'partial', label: 'Emerging match' },
  low: { status: 'low', label: 'Low match' },
}

// Score-breakdown reading order: Met at the top, Partial in the middle, Missing at the bottom,
// and within each band the highest-scoring requirement first (so the strongest Met sits at the
// very top). Used to sort the items inside each breakdown category.
const STATE_RANK: Record<FitState, number> = { met: 0, weak: 1, missing: 2 }
function byStateThenScore(a: ReqItem, b: ReqItem): number {
  if (STATE_RANK[a.state] !== STATE_RANK[b.state]) return STATE_RANK[a.state] - STATE_RANK[b.state]
  return b.points - a.points
}

function clampPct(n: number): number {
  return Math.max(0, Math.min(100, Math.round(n)))
}

function stateOf(row: RequirementRow): FitState {
  if (row.state === 'missing') return 'missing'
  if (row.state === 'partial' || row.state === 'unverified') return 'weak'
  return 'met'
}

function toItem(row: RequirementRow, shape: ResumeShape): ReqItem {
  const state = stateOf(row)
  return {
    reqKey: row.key,
    label: row.label,
    state,
    reason: row.reason ?? '',
    evidence: row.evidenceQuote ?? '',
    origin: row.origin,
    category: row.category,
    section: sectionFor(row, shape),
    userVerdict: row.userVerdict,
    canTailor: state !== 'met',
    // Earned marks = mark × credit, kept EXACT (no rounding). With credit ∈ {0, 0.5, 1} this is always
    // a whole or half mark, so it displays cleanly and rows reconcile exactly to each category subtotal
    // and to the server's headline (which rounds only the final total). Matches the server's earnedOf.
    points: row.mark * row.credit,
    mark: row.mark,
  }
}

function buildSummary(status: FitStatus, mustHavesMet: number, mustHavesTotal: number, weak: number): string {
  if (mustHavesTotal === 0) return 'No must-have requirements were detected for this job.'
  const lead =
    status === 'strong'
      ? 'Strong fit.'
      : status === 'good'
        ? 'Solid fit with room to sharpen.'
        : status === 'partial'
          ? 'Emerging fit — close some gaps to compete.'
          : 'Low fit right now — focus on the must-haves below.'
  const weakBit = weak > 0 ? ` ${weak} partial match${weak === 1 ? '' : 'es'} can be improved with AI tailoring.` : ''
  return `${lead} You meet ${mustHavesMet} of ${mustHavesTotal} must-have requirements.${weakBit}`
}

export function buildScoringViewModel(
  analysis: MatchAnalysis | null,
  resume?: ResumeJson | null
): ScoringViewModel | null {
  if (!analysis) return null

  // Résumé shape drives the Stage-2 (fallback) section routing — computed once, passed to every row.
  const shape = resumeShape(resume)
  const rows = analysis.requirementRows ?? []
  const items = rows.map((r) => toItem(r, shape))
  const overallScore = clampPct(analysis.overallMatchScore ?? 0)
  const { status, label } = BAND_VIEW[analysis.band ?? 'low']

  const required = items.filter((i) => i.origin === 'required')

  const mustHavesTotal = required.length
  const mustHavesMet = required.filter((i) => i.state === 'met').length
  const missingMustHaves = required.filter((i) => i.state === 'missing')
  const missingNiceToHaves = items.filter((i) => i.state === 'missing' && i.origin !== 'required')
  const weakMatches = items.filter((i) => i.state === 'weak')
  const strongMatches = items.filter((i) => i.state === 'met')

  // Group everything that can be improved by the résumé section it targets. A requirement the user
  // REJECTED ("I don't have this") is NOT a tailoring target — you can't truthfully strengthen
  // evidence for something you've confirmed you lack — so it's excluded from every tailoring surface
  // (gap cards, the AI target list, the prefilled prompt). It still appears in the missing lists.
  const tailorable = items.filter((i) => i.canTailor && i.userVerdict !== 'rejected')
  const tailoringBySection: SectionTailoring[] = SECTION_ORDER.map((section) => ({
    section,
    label: SECTION_LABELS[section],
    // Missing first (bigger wins), then weak; required before preferred within each.
    items: tailorable
      .filter((i) => i.section === section)
      .sort((a, b) => {
        if (a.state !== b.state) return a.state === 'missing' ? -1 : 1
        if (a.origin !== b.origin) return a.origin === 'required' ? -1 : 1
        return 0
      }),
  })).filter((g) => g.items.length > 0)

  // ── Score breakdown: a mutually-exclusive, exactly-reconciling decomposition ──
  // Partition every requirement into exactly one competency category, then build each category's
  // totals by SUMMING the per-row integers the UI shows: maxPoints = Σ mark, points = Σ earned
  // (earned = round(mark·credit)). Because the server apportions marks so Σ mark === 100 across all
  // requirements and each requirement lives in exactly one category, the rows add up to their category
  // total, the categories' maxPoints sum to 100, and Σ points == the overall score — so the breakdown
  // literally adds up to the headline, with nothing counted twice.
  const itemByKey = new Map(items.map((i) => [i.reqKey, i]))
  const rowsByBucket = new Map<BucketId, typeof rows>()
  for (const r of rows) {
    const b = bucketForCategory(r.category)
    const arr = rowsByBucket.get(b) ?? []
    arr.push(r)
    rowsByBucket.set(b, arr)
  }
  const breakdown: BreakdownGroup[] = BUCKET_ORDER.filter((id) => (rowsByBucket.get(id)?.length ?? 0) > 0).map(
    (id) => {
      const bucketItems = rowsByBucket.get(id)!.map((r) => itemByKey.get(r.key)!)
      const maxPoints = bucketItems.reduce((s, it) => s + it.mark, 0)
      const points = bucketItems.reduce((s, it) => s + it.points, 0)
      const coverage = maxPoints > 0 ? Math.round((100 * points) / maxPoints) : 0
      return {
        id,
        label: BUCKET_META[id].label,
        coverage,
        // With Σ mark === 100, a category's total marks ARE its share of the overall score.
        weightPct: maxPoints,
        points,
        maxPoints,
        explanation: BUCKET_META[id].explanation,
        // Met first (highest score at the top), then Partial, then Missing — see byStateThenScore.
        items: bucketItems.sort(byStateThenScore),
      }
    }
  )

  return {
    overallScore,
    status,
    statusLabel: label,
    summary: buildSummary(status, mustHavesMet, mustHavesTotal, weakMatches.length),
    mustHavesTotal,
    mustHavesMet,
    missingMustHaves,
    missingNiceToHaves,
    weakMatches,
    strongMatches,
    breakdown,
    tailoringBySection,
    eligibilityChecks: analysis.eligibilityChecks ?? [],
    ungradedCount: analysis.ungradedCount ?? 0,
  }
}
