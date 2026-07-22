import type { ApplicationStatus } from "../applications/applicationTypes.js";
import type { EmailNotificationKind, SuggestedStatus } from "./googleMailTypes.js";

// Pure matching logic that links a classified email to one of the user's
// applications and proposes a status move. Kept dependency-free (no DB, no
// AI calls) so it's easy to unit test — see applicationMatcher.test.ts.

const LEGAL_SUFFIXES = [
  "pte ltd",
  "pte",
  "inc",
  "llc",
  "ltd",
  "corp",
  "company",
  "co",
  "limited",
];

// Lowercase, strip punctuation, collapse whitespace, and drop a single
// trailing legal suffix (e.g. "Shopee Pte Ltd" -> "shopee").
export function normalizeCompany(input: string): string {
  const cleaned = input
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

  for (const suffix of LEGAL_SUFFIXES) {
    if (cleaned === suffix) continue;
    if (cleaned.endsWith(` ${suffix}`)) {
      return cleaned.slice(0, cleaned.length - suffix.length - 1).trim();
    }
  }
  return cleaned;
}

// True if `a` and `b` are equal, or one contains the other, once both sides
// are at least 3 characters (guards against trivial substrings like "a").
function looselyMatches(a: string, b: string): boolean {
  if (!a || !b) return false;
  if (a === b) return true;
  if (a.length < 3 || b.length < 3) return false;
  return a.includes(b) || b.includes(a);
}

export type MatchableApplication = {
  id: string;
  company: string;
  role: string;
  status: ApplicationStatus;
};

// Finds exactly one application whose company (and, if ambiguous, role)
// matches the classification. Never guesses: if company matching leaves more
// than one candidate and role can't disambiguate down to exactly one, returns
// null.
export function matchApplication(
  classification: { company: string | null; role: string | null },
  apps: MatchableApplication[]
): MatchableApplication | null {
  if (!classification.company) return null;
  const normalizedCompany = normalizeCompany(classification.company);
  if (!normalizedCompany) return null;

  const companyMatches = apps.filter((app) =>
    looselyMatches(normalizeCompany(app.company), normalizedCompany)
  );

  if (companyMatches.length === 0) return null;
  if (companyMatches.length === 1) {
    const [only] = companyMatches;
    // Even a single company match shouldn't be accepted blindly if the
    // classification includes a role that clearly contradicts it — same
    // "never guess" philosophy as the multi-match disambiguation below.
    // No role in the classification means no contradicting signal, so the
    // company-only match still stands.
    if (classification.role) {
      const normalizedRole = normalizeCompany(classification.role);
      if (normalizedRole && !looselyMatches(normalizeCompany(only.role), normalizedRole)) {
        return null;
      }
    }
    return only;
  }

  // Ambiguous on company alone — try to disambiguate using role.
  if (!classification.role) return null;
  const normalizedRole = normalizeCompany(classification.role);
  if (!normalizedRole) return null;

  const roleMatches = companyMatches.filter((app) =>
    looselyMatches(normalizeCompany(app.role), normalizedRole)
  );

  return roleMatches.length === 1 ? roleMatches[0] : null;
}

// Maps a classified email "kind" to the application status it implies.
// `recruiter_reply` and `other` don't imply any specific board move.
export function kindToSuggestedStatus(kind: EmailNotificationKind): SuggestedStatus | null {
  switch (kind) {
    case "oa":
      return "oa";
    case "interview":
      return "interview";
    case "acceptance":
      return "offer";
    case "rejection":
      return "rejected";
    default:
      return null;
  }
}

export type SuggestionResult = {
  applicationId: string;
  suggestedStatus: SuggestedStatus;
} | null;

// Combines matching + status mapping into the single decision the scan loop
// needs: which application (if any) to suggest moving, and to what status.
// Returns null whenever there's no match, no status implication, or the
// application is already at the suggested status (nothing to suggest).
export function buildSuggestion(
  classification: { company: string | null; role: string | null; kind: EmailNotificationKind },
  apps: MatchableApplication[]
): SuggestionResult {
  const suggestedStatus = kindToSuggestedStatus(classification.kind);
  if (!suggestedStatus) return null;

  const match = matchApplication(classification, apps);
  if (!match) return null;

  if (match.status === suggestedStatus) return null;

  return { applicationId: match.id, suggestedStatus };
}
