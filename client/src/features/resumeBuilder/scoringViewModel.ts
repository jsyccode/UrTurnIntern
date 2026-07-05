// ─── Scoring view-model layer ────────────────────────────────────────────────
// Adapts the server `MatchAnalysis` (LLM-judged matcher) into a small, UI-friendly
// model for the simplified score report: a headline score, the missing must-haves,
// an explainable breakdown (each row expands to the requirements that constitute it),
// and the weak matches that AI tailoring can improve.

import type { MatchAnalysis, RequirementRow } from '@/features/resumeBuilder/types'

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

function categoryToSection(category: ReqCategory): ResumeSectionKey {
  switch (category) {
    case 'qualification':
      return 'education'
    case 'domain':
    case 'responsibility':
      return 'professionalExperience'
    case 'technical':
      return 'skillsInterests'
    default:
      return 'skillsInterests'
  }
}

// Prefer where the LLM said the evidence is (or should go); fall back to the requirement's
// nature when it could not place it ("none").
function sectionFor(row: RequirementRow): ResumeSectionKey {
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
      return categoryToSection(row.category)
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

function toItem(row: RequirementRow, totalWeight: number): ReqItem {
  const state = stateOf(row)
  return {
    reqKey: row.key,
    label: row.label,
    state,
    reason: row.reason ?? '',
    evidence: row.evidenceQuote ?? '',
    origin: row.origin,
    category: row.category,
    section: sectionFor(row),
    userVerdict: row.userVerdict,
    canTailor: state !== 'met',
    points: totalWeight > 0 ? Math.round((100 * row.weight * row.credit) / totalWeight) : 0,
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

export function buildScoringViewModel(analysis: MatchAnalysis | null): ScoringViewModel | null {
  if (!analysis) return null

  const rows = analysis.requirementRows ?? []
  const totalWeight = rows.reduce((s, r) => s + r.weight, 0)
  const items = rows.map((r) => toItem(r, totalWeight))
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

  // ── Score breakdown: a weight-reconciling, mutually-exclusive decomposition ──
  // Partition every requirement into exactly one competency category, then for each:
  //   coverage  = Σ(weight·credit) / Σ(weight)        — how complete the category is (0–1)
  //   weightPct = Σ(weight) / Σ(all weight)            — the category's share of the score
  //   points    = coverage · weightPct                 — its contribution to the overall
  // Because the categories partition the requirements, Σ points == the overall score and the
  // weight shares sum to 100 — so the breakdown literally adds up to the headline, with no
  // requirement counted twice. (Uses the same weight·credit the server's overall score uses.)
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
      const bucketRows = rowsByBucket.get(id)!
      const bucketWeight = bucketRows.reduce((s, r) => s + r.weight, 0)
      const earned = bucketRows.reduce((s, r) => s + r.weight * r.credit, 0)
      const coverage = bucketWeight > 0 ? Math.round((100 * earned) / bucketWeight) : 0
      const weightPct = totalWeight > 0 ? Math.round((100 * bucketWeight) / totalWeight) : 0
      const points = totalWeight > 0 ? Math.round((100 * earned) / totalWeight) : 0
      return {
        id,
        label: BUCKET_META[id].label,
        coverage,
        weightPct,
        points,
        maxPoints: weightPct,
        explanation: BUCKET_META[id].explanation,
        // Met first (highest score at the top), then Partial, then Missing — see byStateThenScore.
        items: bucketRows.map((r) => itemByKey.get(r.key)!).sort(byStateThenScore),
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
  }
}
