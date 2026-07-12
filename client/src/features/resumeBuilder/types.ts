// ─── Sync rule ────────────────────────────────────────────────────────────────
// This file is the client-side copy of the MatchAnalysis contract.
// Any change here MUST be made in server/src/modules/resumes/matchService.ts
// in the same commit, and vice versa.
// No enums or runtime values — verbatimModuleSyntax/erasableSyntaxOnly require plain type aliases.

export type RequirementRow = {
  key: string // canonical requirement key — stable id used by the user truth ledger
  label: string
  importance: 'high' | 'medium' | 'low'
  origin: 'required' | 'preferred' | 'technical'
  // Requirement nature — drives which resume section a gap is filed under (e.g.
  // 'qualification' → Education). Mirrors JobSignal['category'] on the server.
  category: 'technical' | 'domain' | 'soft_skill' | 'responsibility' | 'qualification' | 'other'
  // Contribution weight to the overall score (origin_base × importance). Powers the
  // mutually-exclusive, weight-reconciling score breakdown.
  weight: number
  // Fixed marks out of 100 (exam-style marking scheme): weight normalised so Σ mark = 100 and the
  // headline = Σ(mark × credit). Allocated once per JD.
  mark: number
  credit: number
  state: 'explicit' | 'demonstrated' | 'partial' | 'unverified' | 'missing'
  evidenceQuote: string
  // Plain-English one-line justification from the LLM-judged matcher (optional).
  reason?: string
  evidenceSection?: string // e.g. "experience" | "project" | "education" | "skills" | "summary" | "none"
  userVerdict?: 'accepted' | 'rejected' // the user's own accept/reject (truth ledger)
}

// ── Inline AI tailoring chat (section-scoped conversation) ──
// A ready-to-apply suggestion. `replaces` (when present) is the exact existing résumé
// line this rewrites — applying it swaps that line in place so the tailored phrasing
// reads naturally inside the sentence rather than being appended. Mirrors the server's
// TailorSuggestion in tailorChatService.ts — keep both in sync.
export type TailorSuggestion = { text: string; replaces?: string }

// A specific weak/missing JD requirement the user is fixing in a section, sent with a tailor-chat
// turn so the assistant targets the exact bullet and aims it at full credit. Mirrors the server's
// TailorTarget in tailorChatService.ts — keep both in sync.
export type TailorTarget = {
  label: string
  evidence: string
  reason: string
  state: 'weak' | 'missing'
}

export type TailorChatMessage = {
  role: 'user' | 'assistant'
  content: string
  // Assistant turns may carry ready-to-paste résumé lines for the section.
  suggestions?: TailorSuggestion[]
}

// An eligibility/knockout clause from the JD (work authorization, GPA cutoff, citizenship,
// internship-period commitment…). NOT scored against the résumé — the candidate self-confirms it.
// Mirrors the server's EligibilityCheck in matchService.ts — keep both in sync.
export type EligibilityCheck = {
  family: string
  label: string
  evidence: string
}

export type MatchAnalysis = {
  overallMatchScore: number
  strongMatches: string[]
  missingSignals: string[]
  recommendedActions: string[]
  band?: 'strong' | 'moderate' | 'emerging' | 'low'
  requirementRows?: RequirementRow[]
  eligibilityChecks?: EligibilityCheck[]
  /** Requirements the judge couldn't grade this run — left out of the score, not scored "missing". */
  ungradedCount?: number
}
