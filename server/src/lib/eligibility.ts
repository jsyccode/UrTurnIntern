// ─── Eligibility / knockout classification ────────────────────────────────────
// Recruiter KNOCKOUTS (work authorization, visa sponsorship, citizenship/clearance, GPA cutoff,
// graduation window, enrollment status, on-site/location) are NOT skills. If they are scored as
// weighted requirements, the judge looks for résumé evidence of "work authorization" or "returning
// to school", finds none, marks them "missing", and (because the parser tags them must·high)
// DEFLATES the score / trips the knockout — penalising a genuinely strong candidate.
//
// They are eligibility CHECKS the candidate self-confirms, not match dimensions. This module
// deterministically detects them from a requirement's text so the scorer can pull them OUT of the
// scored set and surface them separately. Deterministic (not LLM-tagged) so it's stable regardless
// of how the parser categorised the clause.

export type EligibilityFamily =
  | "Work authorization"
  | "Visa / sponsorship"
  | "Citizenship / clearance"
  | "GPA cutoff"
  | "Graduation window"
  | "Enrollment status"
  | "Onsite / location";

export const ELIGIBILITY_FAMILIES: ReadonlyArray<{ name: EligibilityFamily; re: RegExp }> = [
  { name: "Work authorization", re: /\b(work authoriz|authoriz\w*\s+to work|right to work|employment eligib|legally (?:authoriz|entitled) to work)\b/i },
  { name: "Visa / sponsorship", re: /\b(sponsorship|require[s]?\s+a\s+visa|visa status|h-?1b|opt\b|cpt\b|will not sponsor|unable to (?:provide|offer)\s+(?:visa\s+)?sponsor)\b/i },
  { name: "Citizenship / clearance", re: /\b(u\.?s\.?\s+citizen|citizenship\s+(?:required|status)|permanent resident|security clearance|clearance required)\b/i },
  { name: "GPA cutoff", re: /\b(minimum\s+(?:cumulative\s+)?gpa|gpa\s+of\s+\d|grade point average|cgpa\s+of)\b/i },
  { name: "Graduation window", re: /\b(expected graduation|graduat\w*\s+(?:by|in|between)|class of 20\d\d|anticipated graduation|graduating in)\b/i },
  { name: "Enrollment status", re: /\b(currently enrolled|pursuing a\b|returning to (?:school|university|campus)|rising (?:sophomore|junior|senior)|full-?time student|enrolled in (?:a|an)\b)\b/i },
  { name: "Onsite / location", re: /\b(on-?site|in-?person|must relocat|must be (?:located|based)|relocation required|hybrid (?:role|schedule|work))\b/i },
];

/**
 * If the given text (a requirement's label + evidence, or a raw JD snippet) states an eligibility
 * KNOCKOUT, return its family; otherwise null. Skills that merely share a keyword are avoided by
 * keeping the patterns specific (e.g. "minimum gpa", "authorized to work", "currently enrolled").
 */
export function classifyEligibility(text: string): EligibilityFamily | null {
  for (const fam of ELIGIBILITY_FAMILIES) {
    if (fam.re.test(text)) return fam.name;
  }
  return null;
}
