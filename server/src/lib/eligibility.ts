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
  | "Onsite / location"
  | "Availability / commitment"
  | "Other eligibility";

// The deterministic BACKSTOP behind the parser's semantic `isEligibility` tag (the primary signal —
// see matchService.isEligibilityRequirement). Each family lists the phrasings real JDs use; still
// keep every pattern anchored to eligibility-specific wording so a skill that merely shares a word
// ("high-availability systems", "communication skills") can never match.
export const ELIGIBILITY_FAMILIES: ReadonlyArray<{ name: EligibilityFamily; re: RegExp }> = [
  { name: "Work authorization", re: /\b(work authori[sz]|authori[sz]\w*\s+to work|right to work|employment eligib|legally (?:authori[sz]|entitled) to work|eligib\w* to work|work permit|valid work pass)\b/i },
  { name: "Visa / sponsorship", re: /\b(sponsorship|require[s]?\s+a\s+visa|visa status|work visa|h-?1b|opt\b|cpt\b|will not sponsor|unable to (?:provide|offer)\s+(?:visa\s+)?sponsor|employment pass|s[- ]pass)\b/i },
  { name: "Citizenship / clearance", re: /\b(u\.?s\.?\s+citizen|singapore(?:an)? citizen|citizens? (?:only|of)|citizenship\s+(?:required|status)|permanent resident|pr holders?|security clearance|clearance required|local (?:citizens?|candidates? only))\b/i },
  { name: "GPA cutoff", re: /\b(minimum\s+(?:cumulative\s+)?(?:gpa|cap)|gpa\s+(?:of|above|at least)\s*\d|cap\s+(?:of|above|at least)\s*\d|grade point average|cgpa\s+(?:of|above|at least)?\s*\d|second[- ]upper|honou?rs (?:degree )?classification)\b/i },
  { name: "Graduation window", re: /\b(expected graduation|graduat\w*\s+(?:by|in|between)|class of 20\d\d|anticipated graduation|graduating in)\b/i },
  { name: "Enrollment status", re: /\b(currently enrolled|must be enrolled|currently (?:pursuing|studying)|pursuing a\b|returning to (?:school|university|campus)|rising (?:sophomore|junior|senior)|full-?time student|enrolled in (?:a|an)\b|penultimate year|matriculated)\b/i },
  { name: "Onsite / location", re: /\b(on-?site|in-?person|must relocat|must be (?:located|based)|based in \w+|relocation required|hybrid (?:role|schedule|work)|work(?:ing)? from (?:the )?office|report(?:ing)? to (?:the )?office)\b/i },
  // Every phrasing of "how much time can you give": "able to commit", "full-time internship
  // commitment", "at least 3 working days a week", "available to start", "internship duration",
  // "commitment of 3 days". The bare word "availability"/"commitment" alone never matches — it must
  // be bound to a time/period/schedule phrase, so "high availability" / "commitment to quality"
  // stay out.
  // NB: "able to work" alone would swallow soft skills ("able to work in a team"), so it is bound
  // to a schedule word (full/part/a number/on-site/from).
  { name: "Availability / commitment", re: /\b(able to (?:commit|start|intern)|able to work (?:full|part|\d|at least|on-?site|from)|commit(?:ment)?s? to (?:a |the |your )?(?:full |entire |required )?(?:\d+[- ]?(?:month|week)|internship|placement|period)|commit (?:full|part)[- ]?time|(?:full|part)[- ]?time (?:internship |work )?commitment|commitment of \d|internship (?:period|duration)|(?:\d+|two|three|four|five) (?:working |full )?days (?:a|per) week|available (?:from|between|to (?:work|start|commit)|for the (?:full|entire))|full-?time availability|immediate availability|start(?:ing)? date)\b/i },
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
