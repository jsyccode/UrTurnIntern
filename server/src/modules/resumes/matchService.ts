// ─── JD requirement compilation + shared match types ─────────────────────────
// compileRequirements turns a parsed JobContext into the scored, de-duplicated Requirement[]
// the LLM judge (llmMatchService.ts) grades the résumé against, and this file owns the public
// match types (Requirement, RequirementRow, MatchAnalysis, the user truth ledger). Weighting,
// eligibility routing, and the hallucination guard all live here so scoring stays deterministic
// up to the single judge call.

import type { JobContext, JobSignal } from "../jobContexts/jobContextTypes.js";
import { canonical } from "../../lib/skillNormalize.js";
import { classifyEligibility, type EligibilityFamily } from "../../lib/eligibility.js";

// ─── Exported public types ────────────────────────────────────────────────────

export type RequirementRow = {
  key: string; // canonical requirement key — stable id used by the user truth ledger
  label: string;
  importance: "high" | "medium" | "low";
  origin: "required" | "preferred" | "technical";
  // The requirement's nature — drives which resume section a gap is filed under on the
  // client (e.g. "qualification" → Education). Sourced from the JD signal, not the resume.
  category: JobSignal["category"];
  // The requirement's contribution weight to the overall score (tier_base × importance × category).
  // Emitted so the client can build a mutually-exclusive, weight-reconciling score breakdown.
  weight: number;
  // The requirement's FIXED marks out of 100 (the exam-style marking scheme): weight normalised
  // across all groups so Σ mark = 100 and the headline = Σ(mark × credit). Allocated once per JD.
  mark: number;
  credit: number;
  state: "explicit" | "demonstrated" | "partial" | "unverified" | "missing";
  evidenceQuote: string;
  // Plain-English, one-line justification for the verdict (LLM-judged matcher).
  reason?: string;
  evidenceSection?: string; // e.g. "experience" | "project" | "education" | "skills" | "summary" | "none"
  // The user's own accept/reject for this requirement (the truth ledger).
  userVerdict?: "accepted" | "rejected";
};

// ─── User truth ledger ───────────────────────────────────────────────────────

export type UserVerdict = "accepted" | "rejected";
/** One human decision about a requirement. snippet = "where did you use it?" evidence. */
export type UserLedgerEntry = { verdict: UserVerdict; snippet?: string };
/** Keyed by canonical requirement key — the human's accept/reject decisions. */
export type UserLedger = Map<string, UserLedgerEntry>;

/** An eligibility/knockout clause (work-auth, GPA, enrollment, on-site …) the candidate
 *  self-confirms. NOT scored against the résumé — surfaced for a yes/no eligibility panel. */
export type EligibilityCheck = {
  family: EligibilityFamily;
  label: string;
  evidence: string;
};

export type MatchAnalysis = {
  overallMatchScore: number;
  strongMatches: string[];
  missingSignals: string[];
  recommendedActions: string[];
  band?: "strong" | "moderate" | "emerging" | "low";
  requirementRows?: RequirementRow[];
  // Knockouts pulled out of the score (see extractEligibilityChecks). The client shows these as
  // self-confirm checks rather than letting them deflate the skill-match percentage.
  eligibilityChecks?: EligibilityCheck[];
};

/** Compiled JD requirement — what the LLM judge is asked to score the résumé against. */
export type Requirement = {
  key: string;
  label: string;
  importance: "high" | "medium" | "low";
  weight: number;
  origin: "required" | "preferred" | "technical";
  category: JobSignal["category"];
  evidence: string;
  alternativeGroup?: string; // members sharing this id are interchangeable ("X or Y or Z")
};

// ─── Compile JD requirements ─────────────────────────────────────────────────

// Requirement weight = TIER_BASE × IMPORTANCE_MUL × CATEGORY_MUL. Each factor maps to one
// real-world hiring signal so the calibration is traceable, not a ballpark:
//
//  • TIER_BASE — must-have vs nice-to-have. Structured-hiring scorecards weight a must-have
//    2–3× a nice-to-have (4 Corner Resources / SeekOut / Aivy). required:preferred = 2.5×.
//  • IMPORTANCE_MUL — the JD's own emphasis/frequency on a requirement (Jobscan weights skills
//    that recur in the posting higher).
//  • CATEGORY_MUL — hard vs soft discriminativeness. Jobscan + academic matchers weight a
//    concrete hard skill ("Python") far above a generic soft skill ("communication").
const LIST_BASE: Record<string, number> = {
  required: 1.0,
  technical: 0.7, // keyword fallback tier (between must-have and nice-to-have)
  preferred: 0.4, // nice-to-have → required:preferred = 2.5× at equal importance
};

const IMPORTANCE_MUL: Record<string, number> = {
  high: 1.0,
  medium: 0.8,
  low: 0.6,
};

// Hard skills dominate; soft skills are kept but down-weighted (Jobscan keeps soft skills in a
// separate, low-impact breakdown rather than dropping them).
const CATEGORY_MUL: Record<JobSignal["category"], number> = {
  technical: 1.0,
  domain: 1.0,
  qualification: 1.0,
  responsibility: 0.6,
  other: 0.5,
  soft_skill: 0.3,
};

// "3+ years", "5 years", "3-5 years" … — an experience-DURATION phrase, not a skill.
const EXPERIENCE_DURATION_RE = /\d+\s*\+?\s*years?/i;

// Tokens that pad a bare duration phrase. If stripping the duration AND this filler leaves no
// real skill word, the label is a pure "N years of experience" phrase → drop it. If a skill word
// REMAINS (e.g. "3+ years of Python"), the label bundles a real requirement that must NOT be lost
// just because it also mentions a duration.
const DURATION_FILLER_RE =
  /\b(\d+\s*\+?|years?|of|experience|exp|minimum|min|plus|hands-?on|professional|relevant|industry|work|over|at least|in)\b/gi;

// True when the label is a pure experience-DURATION phrase ("3+ years") — only a duration remains
// after stripping the filler — so it is not scored as a skill.
export function isExperienceDuration(label: string): boolean {
  if (!EXPERIENCE_DURATION_RE.test(label)) return false;
  const remainder = label.replace(DURATION_FILLER_RE, " ").replace(/[^a-z0-9]+/gi, " ").trim();
  return remainder.length === 0; // nothing but a duration phrase ⇒ drop; a leftover skill ⇒ keep
}

// Importance is DERIVED, not taken from the LLM: the parser collapses essentially every must-have
// to "high" (measured: 18/0/0, 11/0/0, 5/0/0 across JDs, stable over reruns), so the model's tag
// carries no signal and makes the soft-knockout a hair-trigger. We key importance off the signals
// we DO trust — tier (required vs preferred) and category (hard vs soft) — so the multiplier varies
// and the knockout fires only on a missing required HARD skill.
function deriveImportance(
  origin: "required" | "preferred" | "technical",
  category: JobSignal["category"]
): "high" | "medium" | "low" {
  if (origin === "preferred") return "low";
  const isHardSkill = category === "technical" || category === "domain" || category === "qualification";
  return isHardSkill ? "high" : "medium"; // required soft-skills/responsibilities don't trip the knockout
}

// Every JD category is scored: soft skills and responsibilities count at low weight via
// CATEGORY_MUL, so the score reflects the whole posting (Jobscan). Kept as a predicate so a
// category can be excluded again in one place if that ever changes.
function isScoredCategory(_category: JobSignal["category"]): boolean {
  return true;
}

/**
 * Hallucination guard: an extracted JD evidence quote must appear in the original job text.
 * When sourceText is omitted the check is a no-op (returns true).
 */
// A verbatim quote from the model rarely matches the JD byte-for-byte: it lower-cases, swaps smart
// quotes/dashes for ASCII, and re-wraps whitespace. A raw `.includes` therefore false-dropped real
// must-haves (measured: 5 of 6 drops on an unstructured JD — Pandas, Looker, Snowflake … — were
// recoverable by normalising). We compare on a loosened form: lowercase + unify quotes/dashes +
// collapse whitespace. Still strict enough to drop a genuinely fabricated quote.
function loosenForGuard(s: string): string {
  return s
    .toLowerCase()
    .replace(/[‘’‛′]/g, "'")
    .replace(/[“”″]/g, '"')
    .replace(/[‐-―−]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}

// True when the JD evidence quote actually appears in the source text (loosened, punctuation-tolerant
// match); a no-op returning true when sourceText is omitted. A fabricated quote fails and is dropped.
export function evidenceQuoteIsSupported(evidence: string, sourceText?: string): boolean {
  if (!sourceText || evidence.trim().length === 0) return true;
  return loosenForGuard(sourceText).includes(loosenForGuard(evidence));
}

// A candidate holds exactly ONE degree, so when a JD lists several acceptable degrees ("a degree in
// Computer Science, Software Engineering, Information Systems, or a related field") those are
// ALTERNATIVES — one requirement satisfied once, not N requirements each carrying full weight. The
// parser is asked to tag them with a shared alternativeGroup, but that contract is LLM-dependent and
// silently fails (an old analysis predating the tag, or the model tagging the items inconsistently).
// When the tag is missing, groupMembership() drops each degree into its own `__solo_` group and
// counts them independently — the reported bug where one degree showed as "Education & eligibility
// 34/34" built from 5 × "+7 Met". We don't trust the tag: every scored qualification requirement is
// forced into ONE deterministic group here, unifying both field variants ("CS or SE or IS") and
// level variants ("Bachelor's or Master's"). Eligibility clauses (GPA, work-auth, enrollment) are
// already pulled out of the scored set before this runs, so the survivors with category
// "qualification" are degree/education requirements — safe to coalesce.
const DEGREE_GROUP = "degree";

export function coalesceDegreeAlternatives(reqs: Requirement[]): Requirement[] {
  return reqs.map((r) =>
    r.category === "qualification" ? { ...r, alternativeGroup: DEGREE_GROUP } : r
  );
}

export function compileRequirements(jobContext: JobContext, sourceText?: string): Requirement[] {
  const byKey = new Map<string, Requirement>();

  function upsert(input: {
    label: string;
    category: JobSignal["category"];
    importance: JobSignal["importance"];
    evidence: string;
    origin: "required" | "preferred" | "technical";
    alternativeGroup?: string;
  }): void {
    if (!isScoredCategory(input.category)) return;
    // Eligibility/knockouts (work-auth, GPA, enrollment, on-site …) are not skills — they're pulled
    // out of the scored set and surfaced separately via extractEligibilityChecks. Scoring them as
    // must-haves the résumé "lacks" deflated genuinely strong candidates (measured: a strong résumé
    // capped at 74 by "Work authorization" + "on-site" missing).
    if (classifyEligibility(`${input.label} ${input.evidence}`) !== null) return;
    if (!evidenceQuoteIsSupported(input.evidence, sourceText)) return;
    // Experience-duration phrases ("3+ years") are not skills — not scored.
    if (isExperienceDuration(input.label)) return;

    const key = canonical(input.label);
    if (key.length === 0) return;

    const importance = deriveImportance(input.origin, input.category);
    const weight =
      (LIST_BASE[input.origin] ?? 0.4) *
      (IMPORTANCE_MUL[importance] ?? 0.8) *
      (CATEGORY_MUL[input.category] ?? 0.5);
    const existing = byKey.get(key);
    if (existing === undefined || weight > existing.weight) {
      byKey.set(key, {
        key,
        label: input.label,
        importance,
        weight,
        origin: input.origin,
        category: input.category,
        evidence: input.evidence,
        ...(input.alternativeGroup !== undefined && { alternativeGroup: input.alternativeGroup }),
      });
    }
  }

  const atomicRequirements = jobContext.requirements?.filter((req) => {
    if (!isScoredCategory(req.category)) return false;
    if (req.label.trim().length === 0) return false;
    return evidenceQuoteIsSupported(req.evidenceQuote, sourceText);
  });

  if (atomicRequirements !== undefined && atomicRequirements.length > 0) {
    for (const req of atomicRequirements) {
      upsert({
        label: req.label,
        category: req.category,
        importance: req.importance,
        evidence: req.evidenceQuote,
        origin: req.tier === "must" ? "required" : "preferred",
        alternativeGroup: req.alternativeGroup,
      });
    }
    return coalesceDegreeAlternatives(Array.from(byKey.values()));
  }

  function process(signals: JobSignal[], origin: "required" | "preferred" | "technical"): void {
    for (const sig of signals) {
      upsert({
        label: sig.label,
        category: sig.category,
        importance: sig.importance,
        evidence: sig.evidence,
        origin,
      });
    }
  }

  process(jobContext.requiredSkills, "required");
  process(jobContext.technicalKeywords, "technical");
  process(jobContext.preferredSkills, "preferred");

  return coalesceDegreeAlternatives(Array.from(byKey.values()));
}

/**
 * The mirror of compileRequirements for KNOCKOUTS: pull every eligibility clause out of the JD so
 * the client can show it as a self-confirm check instead of a scored requirement. Deterministic
 * (classifyEligibility), de-duplicated by canonical label, and gated by the same hallucination
 * guard so a fabricated clause isn't surfaced.
 */
export function extractEligibilityChecks(jobContext: JobContext, sourceText?: string): EligibilityCheck[] {
  const seen = new Set<string>();
  const out: EligibilityCheck[] = [];

  function add(label: string, evidence: string): void {
    if (label.trim().length === 0) return;
    if (!evidenceQuoteIsSupported(evidence, sourceText)) return;
    const family = classifyEligibility(`${label} ${evidence}`);
    if (family === null) return;
    const key = canonical(label);
    if (key.length === 0 || seen.has(key)) return;
    seen.add(key);
    out.push({ family, label, evidence });
  }

  const atomic = jobContext.requirements ?? [];
  if (atomic.length > 0) {
    for (const req of atomic) add(req.label, req.evidenceQuote);
  } else {
    for (const sig of [...jobContext.requiredSkills, ...jobContext.preferredSkills]) add(sig.label, sig.evidence);
  }
  return out;
}
