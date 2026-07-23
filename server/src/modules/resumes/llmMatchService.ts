// ─── LLM-judged résumé ↔ JD matcher (the live scorer) ─────────────────────────
// A single Gemini call judges every JD requirement against the whole résumé as met /
// partial / missing with a one-line reason. Each verdict is cached per (requirement +
// relevant résumé content + model + prompt) so the score is STABLE — it only changes when
// the résumé or JD changes. compileRequirements (matchService) turns the parsed JobContext
// into the Requirement[] this judges against.

import { createHash } from "node:crypto";
import { z } from "zod";
import { env } from "../../config/env.js";
import { supabaseAdmin } from "../../lib/supabase.js";
import { withAiRetry } from "../ai/aiRetryService.js";
import { generateContentGoverned } from "../ai/aiGateway.js";
import { thinkingLevel } from "../ai/thinkingLevel.js";
import { parseAiJson } from "../ai/aiJsonService.js";
import { compileRequirements, extractEligibilityChecks } from "./matchService.js";
import type { Requirement, MatchAnalysis, RequirementRow, UserLedger } from "./matchService.js";
import type { JobContext } from "../jobContexts/jobContextTypes.js";
import type { ResumeJson } from "./resumeTypes.js";
import { stripToWords } from "./resumeTextUtils.js";

// Folded into every verdict cache key: change it to invalidate all cached scores after editing the
// judge prompt (old rows are then simply never read again). Runs on GEMINI_JUDGE_MODEL (default
// gemini-3.1-flash-lite) at GEMINI_JUDGE_THINKING_LEVEL (default MEDIUM — HIGH made the judge slow
// enough to 504).
const PROMPT_VERSION = "judge";
const MAX_RESUME_CHARS = 6000;

export type Verdict = "met" | "partial" | "missing";
// ─── Credit rubric (Met = full credit) ────────────────────────────────────────
// A requirement earns credit purely by its verdict — NOT by where the evidence lives. "Met is Met":
// a skill only listed in the skills section scores the same as one demonstrated in a project, so the
// badge (the verdict) and the marks always agree. Partial is transferable/adjacent work; missing is
// nothing.
//
//   Met     → 1.00
//   Partial → 0.50
//   Missing → 0.00
const CREDIT: Record<Verdict, number> = { met: 1, partial: 0.5, missing: 0 };

// ─── Résumé → plain text (what the LLM judges against) ────────────────────────

// The canonical résumé-section tokens. The cache projection (requirementCacheKeys) and the client's
// section routing (sectionFor) both key off these exact strings.
type SectionToken = "summary" | "education" | "experience" | "project" | "skills" | "none";

const SECTION_ORDER: SectionToken[] = ["summary", "education", "experience", "project", "skills"];

// The résumé serialised one block per section. Built separately (rather than one flat string) so a
// requirement's verdict can be cache-keyed on JUST the section its evidence lives in — an edit to an
// untouched section then leaves a solid match's key unchanged, so it is never needlessly re-graded
// (see requirementCacheKeys). Joining the blocks in SECTION_ORDER is exactly what resumeToText emits,
// so the judge prompt and groundVerdicts see one coherent résumé.
type ResumeSections = Record<SectionToken, string>;

function resumeSections(resume: ResumeJson): ResumeSections {
  const out: ResumeSections = {
    summary: "",
    education: "",
    experience: "",
    project: "",
    skills: "",
    none: "",
  };
  if (resume.summary.text.trim()) out.summary = `SUMMARY: ${resume.summary.text.trim()}`;

  if (resume.education.length > 0) {
    const lines = ["EDUCATION:"];
    for (const e of resume.education) {
      lines.push(`- ${[e.qualification, e.institution, e.grade].filter(Boolean).join(", ")}`);
      for (const b of e.bullets) if (b.text.trim()) lines.push(`  • ${b.text.trim()}`);
    }
    out.education = lines.join("\n");
  }

  const exp = resume.professionalExperience.filter((x) => x.isIncluded);
  if (exp.length > 0) {
    const lines = ["PROFESSIONAL EXPERIENCE:"];
    for (const x of exp) {
      lines.push(`- ${[x.role, x.organisation].filter(Boolean).join(" at ")}`);
      for (const b of x.bullets) if (b.text.trim()) lines.push(`  • ${b.text.trim()}`);
    }
    out.experience = lines.join("\n");
  }

  const proj = resume.personalProjects.filter((p) => p.isIncluded);
  if (proj.length > 0) {
    const lines = ["PERSONAL PROJECTS:"];
    for (const p of proj) {
      lines.push(`- ${p.name}${p.technologies.length ? ` (${p.technologies.join(", ")})` : ""}`);
      for (const b of p.bullets) if (b.text.trim()) lines.push(`  • ${b.text.trim()}`);
    }
    out.project = lines.join("\n");
  }

  const s = resume.skillsInterests;
  const skillBits = [
    s.technicalSkills.length ? `Technical: ${s.technicalSkills.join(", ")}` : "",
    s.tools.length ? `Tools: ${s.tools.join(", ")}` : "",
  ].filter(Boolean);
  if (skillBits.length) out.skills = `SKILLS: ${skillBits.join("; ")}`;

  return out;
}

// NOTE: tailorChatService.ts has its own resumeToText with a similar shape but genuinely different
// formatting (section labels/order, education omits grade, a different MAX_RESUME_CHARS budget) — it
// serialises for the tailoring prompt rather than the judge prompt, so the two are intentionally not
// shared.
export function resumeToText(resume: ResumeJson): string {
  const s = resumeSections(resume);
  const text = SECTION_ORDER.map((k) => s[k]).filter(Boolean).join("\n");
  return text.length > MAX_RESUME_CHARS ? text.slice(0, MAX_RESUME_CHARS) : text;
}

// ─── LLM call ─────────────────────────────────────────────────────────────────

// The judge is asked for one of the canonical tokens, but models reliably drift to human labels
// ("personal projects", "professional experience", "skills & interests"). Coerce anything to the
// canonical token instead of throwing a ZodError that 500s the whole score request.
export function normaliseSection(raw: string): SectionToken {
  const s = raw.toLowerCase().trim();
  if (s.includes("summary") || s.includes("objective") || s.includes("profile")) return "summary";
  if (s.includes("educat") || s.includes("academic") || s.includes("degree")) return "education";
  if (s.includes("experi") || s.includes("employ") || s.includes("work")) return "experience";
  if (s.includes("project")) return "project";
  if (s.includes("skill") || s.includes("tool") || s.includes("technolog")) return "skills";
  return "none";
}

export type Judged = { verdict: Verdict; reason: string; section: string; evidence: string };
type JudgeRow = { index: number; verdict: Verdict; reason: string; section: string; evidence: string };

// Map the model's verdict text onto the three tokens we score on, tolerating the ordinary ways a model
// drifts from the contract: case, whitespace, and elaborations ("Met", "fully met", "partially met",
// "partial credit", "not met"/"none"/"absent"). Returns null only when the text names no recognisable
// verdict at all. Order matters — "not met" contains "met", so missing is tested before met.
function normaliseVerdict(v: unknown): Verdict | null {
  if (typeof v !== "string") return null;
  const s = v.toLowerCase();
  if (s.includes("partial")) return "partial";
  if (s.includes("miss") || s.includes("not met") || s.includes("none") || s.includes("absent")) return "missing";
  if (s.includes("met") || s.includes("satisf") || s.includes("yes")) return "met";
  return null;
}

// Turn a raw judge response into scored rows, REPAIRING the common drifts instead of rejecting the
// whole batch for one stray field. A strict all-or-nothing schema check meant a single row with
// "verdict":"Met" or "index":"3" failed the ENTIRE parse — and because the judge runs at temperature 0,
// every retry reproduced the identical bad row (≈23s of backoff for nothing). Here each row is coerced
// independently: unwrap {results:[…]} or a bare […], accept a numeric-string index, normalise the
// verdict, default the free-text fields. Only a row with no usable index or verdict is dropped — its
// requirement then reads as ungraded and is caught by the completeness check in callJudge.
function coerceJudgeRows(raw: unknown): JudgeRow[] {
  const arr: unknown[] = Array.isArray(raw)
    ? raw
    : Array.isArray((raw as { results?: unknown })?.results)
      ? (raw as { results: unknown[] }).results
      : [];
  const rows: JudgeRow[] = [];
  for (const item of arr) {
    if (!item || typeof item !== "object") continue;
    const r = item as Record<string, unknown>;
    const index = Number(r.index);
    const verdict = normaliseVerdict(r.verdict);
    if (!Number.isInteger(index) || index < 0 || !verdict) continue;
    rows.push({
      index,
      verdict,
      reason: typeof r.reason === "string" ? r.reason : "",
      section: typeof r.section === "string" ? r.section : "none",
      evidence: typeof r.evidence === "string" ? r.evidence : "",
    });
  }
  return rows;
}

// A requirement the model didn't return a usable verdict for, even after coercion. It is NOT scored
// as "missing" — llmJudgeMatch drops these from the run and tells the user to Re-analyse — so one
// straggler can neither tank nor fail the whole score. The marker rides in `reason` because it never
// reaches the client (these rows are excluded before requirement rows are built).
const UNGRADED_REASON = "__ungraded__";
const UNGRADED: Judged = { verdict: "missing", reason: UNGRADED_REASON, section: "none", evidence: "" };

// The single production judge call: grades a batch of requirements against the whole résumé in ONE
// Gemini request. Called by gradeAll for every cache-miss.
export async function callJudge(
  resumeText: string,
  reqs: Requirement[],
  seniority: string
): Promise<Judged[]> {
  const reqList = reqs
    .map((r, i) => {
      const tier = r.origin === "required" ? "must-have" : "preferred";
      const alt = r.alternativeGroup ? ` · alt:${r.alternativeGroup}` : "";
      const dur = r.durationBounded ? " · duration-bundled" : "";
      const jd = r.evidence ? ` (JD: "${r.evidence}")` : "";
      return `${i}. [${tier} · ${r.category}${alt}${dur}] ${r.label}${jd}`;
    })
    .join("\n");

  const prompt = `You are an experienced technical recruiter scoring a résumé against a job's requirements. Judge like a fair human who READS BETWEEN THE LINES — not a keyword matcher.

ROLE SENIORITY: ${seniority}  (e.g. "internship"/"graduate" ⇒ the candidate is a current/recent student; "currently pursuing a degree" is satisfied by an in-progress degree.)

RÉSUMÉ:
${resumeText}

REQUIREMENTS — each line: "index. [tier · category · (alt:group)] label (JD: "evidence")"
${reqList}

DECIDE one verdict per requirement:
• "met" — the résumé contains DIRECT evidence the candidate has this: a bullet, project, or skills entry that NAMES or DEMONSTRATES it. These legitimate equivalences still count as direct evidence:
   – Synonyms/instances: Git = version control; Golang = Go; Postgres = PostgreSQL; building REST APIs / React / Node = web-application & API experience.
   – SUPERSET / seniority: a higher or broader credential satisfies a lower one — a Master's satisfies a "Bachelor's"; strong experience satisfies "familiarity with".
   – DEGREE/QUALIFICATION requirements ONLY: a candidate holds ONLY ONE degree. If the requirement names a field and the candidate's degree is EXACTLY that field, or a clear naming variant of it (e.g. "CS" = "Computer Science"; "Software Engineering" = "Computer/Software Engineering") → "met". If the requirement's OWN WORDING explicitly opens up a broader category ("...or a related field", "...or a related quantitative discipline", "...or equivalent") and the candidate's degree plausibly falls within that stated category → "met" (state why it qualifies). Do NOT treat separate computing disciplines as automatically interchangeable — Computer Science, Software/Computer Engineering, Information Systems/IT, and Electrical Engineering are RELATED but are NOT the same field; a degree in one does not "met" a requirement specifically naming another unless the requirement's wording allows it (see the ADJACENT-DEGREE rule below).
   – ALTERNATIVES: requirements sharing the same "alt:group" are INTERCHANGEABLE — satisfying any ONE satisfies the group; mark each satisfied alternative "met".
• "partial" — REAL, concrete work on the résumé that is transferable or adjacent to the requirement but is not a direct demonstration (e.g. Docker for a "cloud platforms" ask; an N-tier backend for "distributed systems"; a neighbouring but different tool). This also covers an ADJACENT-DEGREE: the candidate's degree is a genuinely different field from every field named/allowed by the requirement's own wording, but is a related computing/technical discipline (e.g. Information Systems/IT résumé against a Computer-Science-named requirement, or vice versa) — that is "partial", NOT "met", because it is a different degree, not the one asked for. Be GENEROUS and CONSISTENT here: if any genuine adjacent work or adjacent degree exists, it is "partial", not "missing" — that is the whole purpose of partial credit.
• "missing" — genuinely absent: AFTER scanning the WHOLE résumé you find NO synonym, superset, allowed-category match, alternative, adjacent degree, OR adjacent work. (A bare credential like a degree, with no concrete work, is also "missing" for a specific non-qualification competency — see the degree rule.) Do not conclude "missing" until you have ruled out "partial".

STRICT EVIDENCE — a degree does NOT prove a specific skill (THIS IS THE MOST IMPORTANT RULE):
- Holding a relevant degree does NOT, by itself, satisfy a specific technical or domain COMPETENCY — e.g. "understanding of data structures", "knowledge of algorithms", "object-oriented programming", "experience with <tool>". Students finish degrees without evidencing each topic on a résumé, so inferring the skill from the degree is a FALSE positive.
- For such a competency, return "met" ONLY when a bullet, project, or skills entry actually NAMES or DEMONSTRATES it (or a clear synonym/instance). If your only basis would be "they study/studied a related field, so they probably know it" → return "missing" (or "partial" only if a neighbouring, genuinely-demonstrated skill plausibly transfers).
- The "evidence" you quote for a "met"/"partial" verdict MUST be that naming/demonstrating snippet — NEVER the degree/education header line. If you cannot quote such a snippet, it is NOT "met".

met / PARTIAL / missing for a SPECIFIC technical area ("distributed systems", "databases", "networking", "cloud computing", etc.) — apply this CONSISTENTLY so the SAME evidence always lands the same verdict on every run:
- "met": a CONCRETE mechanism for the area is NAMED or demonstrated — a real database/ORM (Postgres, MongoDB, Redis, SQL, DynamoDB), a distributed mechanism (message queue, sharding, replication, consensus, multiple services communicating over a network), a networking concept/tool (sockets, gRPC, load balancing, WebSockets), or a cloud platform (AWS, GCP, Azure, a named managed service).
- "partial": the résumé shows REAL, concrete work that is ADJACENT to the area but stops short of naming/demonstrating that specific mechanism. CREDIT THIS as partial (do NOT drop it to missing) — adjacency that rests on actual work is exactly what "partial" is for — and put the GAP in "reason": what's missing for full credit. These should reliably be PARTIAL on EVERY run, not appear only sometimes:
  - "Built an N-tier backend" → PARTIAL "distributed systems". reason: "Multi-tier architecture is adjacent, but no distributed mechanism (queue, sharding, replication) is named."
  - "Built a backend with event logs and analytics" → PARTIAL "databases". reason: "Real data-handling work, but no database engine is named."
  - "Built a web platform with FastAPI" → PARTIAL "networking". reason: "A networked web service, but no networking concept (sockets, gRPC, load balancing) is named."
- "missing": ONLY when there is NO relevant work for the area anywhere in the résumé — OR the sole basis is a bare CREDENTIAL (a degree) with no concrete work. A degree never even partially satisfies a specific competency (see the degree rule above); that is the ONE inference that earns nothing, precisely because it is a credential, not work.
The principle: real adjacent WORK earns PARTIAL with a gap reason; a NAMED mechanism earns MET; only genuine absence or a credential-only inference is MISSING. Other ordinary adjacencies follow the same shape: CI/CD pipeline work → partial for "familiarity with Git"; Docker → partial (or met) for "cloud platforms"; a message queue → met for "distributed systems".
- CROSS-CREDIT — a single named mechanism can satisfy MORE THAN ONE area; credit EVERY area whose mechanism is named, do NOT force-pick just one. Most importantly: sharding, partitioning, replication, or a consensus protocol is a DISTRIBUTED-SYSTEMS mechanism EVEN when it is applied to a database. So "MongoDB with sharding for scalability" is BOTH "databases" MET (engine named: MongoDB) AND "distributed systems" MET (distributed mechanism named: sharding). Do NOT call sharding/replication "adjacent but no distributed mechanism named" — the mechanism IS named. Likewise WebSockets/gRPC/sockets → "networking" MET even when they also power an application feature.

CRITICAL — but do NOT over-penalise actual DEGREE requirements (the one place inference is valid), while still respecting the EXACT-FIELD rule above:
- A person can hold only ONE degree at a time, so NEVER mark a DEGREE/QUALIFICATION requirement "missing" outright just because the candidate's degree differs from what's named. Instead: exact field (or naming variant) → "met"; a field the requirement's own wording opens up ("or a related field", etc.) → "met"; a genuinely different-but-adjacent computing/technical field NOT covered by the requirement's wording → "partial" (never "missing" — see ADJACENT-DEGREE above). A LEVEL mismatch (e.g. Bachelor's held vs. Master's asked) on an otherwise-matching field is "partial" at worst, never "missing". Do not expect multiple alternative degrees.
- "Bachelor's or Master's" is satisfied by EITHER. An internship "currently pursuing a degree" is satisfied by a current undergraduate.

STILL be strict where it genuinely matters:
- Genuinely different technologies are NOT equivalent: Java ≠ JavaScript, AWS ≠ GCP ≠ Azure, React ≠ Angular, SQL ≠ NoSQL — unless the JD itself says "or similar".
- Honour negation ("limited exposure to X" → missing/partial).
- Requirements tagged "duration-bundled" ask for a LENGTH of experience with a skill ("1 year of hands-on programming"). Judge ONLY whether the SKILL is demonstrated, by the normal rules above. NEVER return "missing" merely because the résumé does not state how long the candidate has done it — the scorer accounts for the unverifiable duration separately.

For each requirement also return:
- "reason": ≤ 20 words. If met indirectly, STATE THE BASIS (e.g. "BSc Computer Science satisfies CS-or-related degree"). If PARTIAL, state the GAP — name the adjacent work AND what's missing for full credit (e.g. "N-tier backend is adjacent, but no distributed mechanism is named").
- "section": where the evidence is, or where a fix should go — summary|education|experience|project|skills ("none" only if truly unclear). IMPORTANT: when the SAME skill appears in more than one place, cite the STRONGEST evidence — prefer a bullet in experience/project (a skill demonstrated in an achievement) over skills/summary (a skill merely listed or named). For a specific competency, NEVER cite the degree/education header line as evidence.
- "evidence": for a "met" or "partial" verdict, copy the EXACT verbatim substring from the RÉSUMÉ above that NAMES or DEMONSTRATES the skill (a phrase or a whole bullet, copied character-for-character so it can be located in the text) — it must come from the SAME section you named above, and it must be a real bullet/skill, NOT a degree line standing in for an inferred skill. Use "" for "missing".

WORKED EXAMPLES — each shows the CORRECT verdict/reason/section/evidence for a case that is easy to get wrong. Grade the SAME way on every run:

1. A NAMED mechanism ⇒ "met", and ONE mechanism can satisfy SEVERAL areas (cross-credit — do not force-pick one):
   Résumé (project bullet): "Scaled the messaging backend with MongoDB sharding and a Kafka queue"
   • Req "Databases"           → {"verdict":"met","reason":"MongoDB is a named database engine","section":"project","evidence":"Scaled the messaging backend with MongoDB sharding and a Kafka queue"}
   • Req "Distributed systems" → {"verdict":"met","reason":"Sharding and a message queue are named distributed mechanisms","section":"project","evidence":"Scaled the messaging backend with MongoDB sharding and a Kafka queue"}

2. REAL adjacent work but NO specific mechanism named ⇒ "partial" (never silently "missing"); put the gap in the reason:
   Résumé (project bullet): "Built an N-tier REST backend with FastAPI"
   • Req "Distributed systems" → {"verdict":"partial","reason":"Multi-tier backend is adjacent, but no distributed mechanism (queue, sharding, replication) is named","section":"project","evidence":"Built an N-tier REST backend with FastAPI"}

3. Synonyms and instances ARE direct evidence ⇒ "met":
   Résumé (skills): "Golang, Git, PostgreSQL"
   • Req "Go"              → {"verdict":"met","reason":"Golang is Go","section":"skills","evidence":"Golang"}
   • Req "Version control" → {"verdict":"met","reason":"Git is a version-control system","section":"skills","evidence":"Git"}

4. A specific COMPETENCY supported ONLY by a degree ⇒ "missing" (THE most important rule); evidence must be "" — NEVER the degree line:
   Résumé: education "BSc Computer Science"; no bullet mentions algorithms anywhere.
   • Req "Strong understanding of algorithms" → {"verdict":"missing","reason":"No bullet demonstrates algorithms; a degree does not prove a specific competency","section":"none","evidence":""}

5. A DEGREE / QUALIFICATION requirement ⇒ "met" by an EXACT (or wording-allowed) field match; state the relation:
   Résumé: education "BSc Computer Science".
   • Req "Bachelor's in Computer Science or a related field" → {"verdict":"met","reason":"BSc Computer Science satisfies the CS-or-related-degree requirement","section":"education","evidence":"BSc Computer Science"}

5b. An ADJACENT-but-different degree field NOT covered by the requirement's own wording ⇒ "partial", NOT "met" (different computing disciplines are related, not interchangeable):
   Résumé: education "BSc Information Systems".
   • Req "Field of study: Computer Science" → {"verdict":"partial","reason":"Information Systems is a related but different discipline from Computer Science; not an exact or wording-allowed match","section":"education","evidence":"BSc Information Systems"}

6. Genuinely DIFFERENT technologies are NOT equivalent ⇒ "missing" (a degree cannot rescue it):
   Résumé (project bullet): "Containerised the app with Docker"; education "BSc Computer Science".
   • Req "Kubernetes" → {"verdict":"missing","reason":"Docker is containerisation, not Kubernetes orchestration; a degree does not prove the tool","section":"none","evidence":""}

SELF-CHECK BEFORE YOU RETURN (do this reasoning first, then output ONLY the final JSON):
1. For EVERY "met"/"partial", re-scan the RÉSUMÉ and confirm the exact "evidence" snippet you quoted is physically present there, character-for-character. If you cannot find it verbatim, change the verdict to "missing" and set evidence to "".
2. For EVERY specific technical/domain competency you marked "met", confirm the evidence is a real bullet or skills entry that NAMES/DEMONSTRATES it — NOT an education/degree header line. If the only support is the degree, it is "missing" (this is the STRICT EVIDENCE rule above; degrees never prove a specific skill).
3. Consistency: the SAME evidence must yield the SAME verdict on every requirement and every run — real adjacent WORK is "partial" with a gap reason (never silently "missing"), a NAMED mechanism is "met".
Only after passing all three checks, emit the JSON.

Return JSON only:
{ "results": [ { "index": <int>, "verdict": "met"|"partial"|"missing", "reason": "<text>", "section": "summary"|"education"|"experience"|"project"|"skills"|"none", "evidence": "<verbatim résumé snippet or empty>" } ] }`;

  // Parsing lives INSIDE withAiRetry so only a GENUINELY unrecoverable response is retried. Field-level
  // drift (a capitalised verdict, a numeric-string index, a bare top-level array instead of {results})
  // is REPAIRED by coerceJudgeRows, not retried — at temperature 0 a retry would reproduce it exactly.
  // The one thing still worth a retry is a TRUNCATED response that never graded some requirements: that
  // is missing DATA, so we require a verdict for every requirement index and retry if any is absent
  // (never silently score an ungraded requirement as "missing", which would wrongly tank the score).
  const validated = await withAiRetry(async () => {
    const response = await generateContentGoverned({
      model: env.GEMINI_JUDGE_MODEL,
      contents: prompt,
      config: {
        temperature: 0,
        responseMimeType: "application/json",
        // gemini-3.1-flash-lite is a thinking model: reasoning depth trades verdict quality for latency,
        // and this judge is the dominant cost of "analyse score". Thinking tokens are FREE for us (the
        // free tier's binding limit is requests-per-day/-minute, not tokens), so the ceiling is time, not
        // cost — the model still runs the self-check below before emitting. Depth is env-tunable
        // (GEMINI_JUDGE_THINKING_LEVEL, default MEDIUM); HIGH made it slow enough to 504, so don't raise it.
        thinkingConfig: { thinkingLevel: thinkingLevel(env.GEMINI_JUDGE_THINKING_LEVEL) },
      },
    });
    if (!response.text) throw new Error("Empty judge response");
    const rows = coerceJudgeRows(parseAiJson(response.text));
    const covered = new Set(rows.map((r) => r.index));
    const ungraded = reqs.map((_, i) => i).filter((i) => !covered.has(i));
    // Retry ONLY a badly-broken response — MOST requirements ungraded, usually a truncated batch. A
    // handful of stragglers is NOT worth a whole-batch retry (at temperature 0 it just reproduces the
    // same gap): accept the response and mark those rows UNGRADED. llmJudgeMatch then drops them from
    // the score with a "tap Re-analyse" note, instead of failing everything or scoring them missing.
    if (ungraded.length > reqs.length / 2) {
      throw new Error(
        `AI did not return valid JSON (incomplete judge response — ${ungraded.length} of ${reqs.length} requirements ungraded)`
      );
    }
    return rows;
  });

  return reqs.map((_, i) => {
    const row = validated.find((r) => r.index === i);
    return row
      ? { verdict: row.verdict, reason: row.reason, section: normaliseSection(row.section), evidence: row.evidence }
      : UNGRADED;
  });
}

// ─── Per-requirement memoized cache (reuses ai_match_verdicts: hash → jsonb) ──────────────────
// One row PER REQUIREMENT, not per whole-résumé. The key folds in a "relevant projection" of the
// résumé (see requirementCacheKeys) so re-grading happens only for requirements whose relevant
// content actually changed — pure memoization of an independent grader, never a freeze. The value is
// a single Judged object; old whole-résumé rows had a {judged:[...]} shape and simply fail to parse
// here → treated as a miss and recomputed (harmless).

function perReqHash(req: Requirement, projection: string): string {
  // durationBounded is folded in so flipping the flag (a compile-rule change) re-grades exactly the
  // affected requirements instead of serving verdicts judged under the old duration semantics.
  const sig = `${req.key}:${req.origin}:${req.category}:${req.evidence}${req.durationBounded ? ":durationBounded" : ""}`;
  return createHash("sha256")
    .update(`${sig}||${projection}||${env.GEMINI_JUDGE_MODEL}||${PROMPT_VERSION}`)
    .digest("hex");
}

// A requirement's verdict depends only on the résumé content RELEVANT to it. We project that
// relevance into the cache key:
//   • ANY "met" is already worth full marks (Met = full credit), so it has no improvement headroom →
//     pin it to JUST its evidence section. An edit elsewhere leaves the key unchanged → memoized, and
//     it can NEVER be flipped into a new flag by an untouched-section edit. (Deleting the evidence
//     itself changes the pinned section's text → re-grade; groundVerdicts is the further backstop.)
//   • missing / partial → key on the WHOLE résumé, so any edit re-grades it and a genuine improvement
//     is always caught.
// Prior verdicts are keyed by the GROUP (displayed) key, so the projection is decided per group and
// shared by its alternative members. A no-change re-score reproduces identical keys → all cache hits
// → zero grade calls → identical result (stability by determinism, not by freezing).
// The résumé projection a MET verdict is cache-keyed on: pinned to JUST its evidence section (an edit
// elsewhere then leaves the key unchanged → a full-credit match is memoized, never re-graded), and the
// whole résumé when the section is unknown/empty. The READER (requirementCacheKeys, from the prior
// verdict) and the WRITER (llmJudgeMatch's mirror-write, from the fresh verdict) BOTH derive the key
// through this, so a met verdict is stored under the EXACT key the next prior-carrying re-score reads.
function metSectionProjection(
  section: string | undefined,
  sections: ResumeSections,
  resumeText: string
): string {
  if (!section) return resumeText;
  const token = normaliseSection(section);
  return token !== "none" && sections[token] ? `@${token}:${sections[token]}` : resumeText;
}

export function requirementCacheKeys(
  reqs: Requirement[],
  resume: ResumeJson,
  resumeText: string,
  priorVerdicts?: PriorVerdict[]
): string[] {
  const sections = resumeSections(resume);
  const priorByKey = new Map((priorVerdicts ?? []).map((p) => [p.key, p]));
  const keys: string[] = new Array(reqs.length);
  for (const { memberIdx, repKey } of groupMembership(reqs)) {
    const p = priorByKey.get(repKey);
    // A prior MET pins to its evidence section (memoized across untouched-section edits); everything
    // else keys on the whole résumé so any change re-grades it. Same helper the mirror-write uses, so
    // the read key on a re-score matches the write key from the cold analysis.
    const projection =
      p && p.userVerdict === undefined && VERDICT_FOR_STATE[p.state] === "met"
        ? metSectionProjection(p.section, sections, resumeText)
        : resumeText;
    for (const i of memberIdx) keys[i] = perReqHash(reqs[i]!, projection);
  }
  return keys;
}

const cachedVerdictSchema = z.object({
  verdict: z.enum(["met", "partial", "missing"]),
  reason: z.string(),
  section: z.string(),
  evidence: z.string().optional().default(""),
});

async function loadVerdict(hash: string): Promise<Judged | null> {
  try {
    const { data } = await supabaseAdmin
      .from("ai_match_verdicts")
      .select("verdict")
      .eq("hash", hash)
      .maybeSingle();
    if (!data) return null;
    const parsed = cachedVerdictSchema.safeParse((data as { verdict: unknown }).verdict);
    return parsed.success ? (parsed.data as Judged) : null;
  } catch {
    return null;
  }
}

async function saveVerdict(hash: string, judged: Judged): Promise<void> {
  try {
    await supabaseAdmin
      .from("ai_match_verdicts")
      .upsert({ hash, verdict: judged }, { onConflict: "hash" });
  } catch {
    // Best-effort cache; recomputed next run if it fails.
  }
}

// Grade every cache-miss in ONE judge call (see callJudge). A single request per scoring is what fits
// the free-tier per-day request cap. Quality is preserved by the model's private thinking budget
// (heavy reasoning before it emits JSON), the prompt's self-check step, temperature:0, and the
// deterministic groundVerdicts backstop. Verdicts stay aligned to input order (callJudge maps by
// index and fills any gap with "missing").
async function gradeAll(
  resumeText: string,
  reqs: Requirement[],
  seniority: string
): Promise<Judged[]> {
  return callJudge(resumeText, reqs, seniority);
}

// ─── Scoring helpers ──────────────────────────────────────────────────────────

// Largest-remainder (Hamilton) apportionment: hand out `total` WHOLE marks across `weights` so the
// result sums to EXACTLY `total`. Each group first takes floor(share); the leftover marks then go to
// the groups with the largest fractional remainders (ties broken by index, so it's deterministic and
// stable across re-scores). This is what lets the "exam" reconcile — Σ mark === total — instead of
// rounding each group's share on its own, where Σ round(xᵢ) ≠ round(Σ xᵢ) and a category's rows no
// longer add up to its shown total.
//
// `minEach` reserves that many marks for EVERY group before the weighted split of the remainder.
// Without it, a requirement whose exact share (total·w/Σw) is below ~1 floors to 0 — a real
// requirement worth nothing: Met or Missing it earns 0 AND adds 0 to its category's available marks,
// so a genuine gap stops denting coverage and a category can read the contradictory "100% covered ·
// 1 missing". A floor of 1 keeps every requirement meaningful and makes any gap cost something. The
// reserve is applied only when it fits (minEach·n ≤ total); with more groups than marks it falls back
// to a pure weighted split so the sum can never exceed `total`.
function apportionMarks(weights: number[], total: number, minEach = 0): number[] {
  const n = weights.length;
  const sum = weights.reduce((s, w) => s + w, 0);
  if (n === 0) return [];
  if (sum <= 0 || total <= 0) return weights.map(() => 0);
  const floor = minEach > 0 && minEach * n <= total ? minEach : 0;
  const pool = total - floor * n; // marks left to split by weight after the per-group reserve
  const exact = weights.map((w) => floor + (pool * w) / sum);
  const marks = exact.map((e) => Math.floor(e));
  let remaining = total - marks.reduce((s, m) => s + m, 0);
  const byRemainder = exact
    .map((e, i) => ({ i, frac: e - Math.floor(e) }))
    .sort((a, b) => (b.frac !== a.frac ? b.frac - a.frac : a.i - b.i));
  for (let k = 0; remaining > 0 && k < byRemainder.length; k++, remaining--) {
    marks[byRemainder[k]!.i]!++;
  }
  return marks;
}

// Band thresholds match Jobscan's guidance (75+ = strong target). A missing high-importance
// must-have is a soft knockout: you can't be a STRONG match while missing a must-have, so a
// would-be "strong" is capped at "moderate" — honest, but not nuked to "low" for one gap.
function bandFor(score: number, hasUnmetHighMustHave: boolean): NonNullable<MatchAnalysis["band"]> {
  let band: NonNullable<MatchAnalysis["band"]> =
    score >= 75 ? "strong" : score >= 50 ? "moderate" : score >= 25 ? "emerging" : "low";
  if (hasUnmetHighMustHave && band === "strong") band = "moderate";
  return band;
}

// ─── A "group" = one displayed requirement (alternatives collapsed to one) ─────

type Group = {
  key: string;
  label: string;
  origin: Requirement["origin"];
  category: Requirement["category"];
  importance: Requirement["importance"];
  weight: number;
  verdict: Verdict;
  reason: string;
  section: string;
  evidence: string;
};

// Stable grouping. Members sharing an `alternativeGroup` ("X or Y or Z") collapse to one
// displayed requirement. The group's IDENTITY (its key) is the highest-WEIGHT member, tie-broken
// by key — chosen deterministically so the key never shifts between re-judges. (It must not depend
// on verdicts: requirementCacheKeys and preserveMetVerdicts look a group up by this key across runs.)
type GroupMembers = { memberIdx: number[]; repKey: string };

function groupMembership(reqs: Requirement[]): GroupMembers[] {
  const byGroup = new Map<string, number[]>();
  reqs.forEach((req, i) => {
    const gid = req.alternativeGroup ?? `__solo_${req.key}`;
    const arr = byGroup.get(gid) ?? [];
    arr.push(i);
    byGroup.set(gid, arr);
  });
  return Array.from(byGroup.values()).map((memberIdx) => {
    const rep = memberIdx
      .slice()
      .sort((a, b) => {
        const wa = reqs[a]!.weight;
        const wb = reqs[b]!.weight;
        if (wa !== wb) return wb - wa; // highest weight first
        return reqs[a]!.key < reqs[b]!.key ? -1 : 1; // deterministic tiebreak
      })[0]!;
    return { memberIdx, repKey: reqs[rep]!.key };
  });
}

function buildGroups(reqs: Requirement[], judged: Judged[], ledger?: UserLedger): Group[] {
  const groups: Group[] = [];
  for (const { memberIdx, repKey } of groupMembership(reqs)) {
    const members = memberIdx.map((i) => ({ req: reqs[i]!, j: judged[i]! }));
    // Best (highest-credit) member supplies the displayed verdict/evidence; the stable repKey
    // supplies the identity. These differ on purpose: identity must not move with the verdict.
    const best = members.reduce((a, b) => (CREDIT[b.j.verdict] > CREDIT[a.j.verdict] ? b : a));
    const labels = Array.from(new Set(members.map((m) => m.req.label)));
    const anyRequired = members.some((m) => m.req.origin === "required");
    let verdict = best.j.verdict;
    let reason = best.j.reason;

    // User truth ledger is the FINAL authority over the LLM for any member key. An accept
    // anywhere in the group wins (full credit); otherwise a reject forces the group missing,
    // even when the LLM judged it met.
    const accepted = members.some((m) => ledger?.get(m.req.key)?.verdict === "accepted");
    const rejected = members.some((m) => ledger?.get(m.req.key)?.verdict === "rejected");
    if (accepted) {
      verdict = "met";
      reason = "You confirmed you have this.";
    } else if (rejected) {
      verdict = "missing";
      reason = "You marked this as not yours.";
    }

    groups.push({
      key: repKey,
      label: labels.join(" or "),
      origin: anyRequired ? "required" : best.req.origin,
      category: best.req.category,
      importance: members.reduce<Requirement["importance"]>(
        (acc, m) => (m.req.importance === "high" ? "high" : acc),
        best.req.importance
      ),
      weight: Math.max(...members.map((m) => m.req.weight)),
      verdict,
      reason,
      section: best.j.section,
      evidence: best.j.evidence ?? "",
    });
  }
  return groups;
}

const STATE_FOR: Record<Verdict, RequirementRow["state"]> = {
  met: "explicit",
  partial: "partial",
  missing: "missing",
};

// ─── Prior verdicts: the stability baseline, not an override ──────────────────
// On a re-score after a tailoring edit the client sends back its CURRENT verdicts. They serve three
// jobs: (1) choose each requirement's cache projection (requirementCacheKeys) — a full-credit match
// is pinned to its evidence section, a gap is keyed on the whole résumé so a genuine improvement is
// always caught; (2) preserveMetVerdicts — a prior match whose evidence still exists can't be
// noisily re-rolled down; (3) preserveGapVerdicts — a prior gap can't be noisily re-rolled up on
// evidence that pre-existed the edit. Together: a verdict only moves when the résumé text relevant
// to it actually changed. Nothing is frozen — new/removed evidence re-grades honestly, and
// forceRescore ("Re-analyse", sent without priors) is always a fully independent re-grade.
export type PriorVerdict = {
  key: string;
  state: RequirementRow["state"];
  section?: string;
  evidence?: string;
  reason?: string;
  userVerdict?: "accepted" | "rejected";
};

const VERDICT_FOR_STATE: Record<RequirementRow["state"], Verdict> = {
  explicit: "met",
  demonstrated: "met",
  partial: "partial",
  unverified: "missing",
  missing: "missing",
};

// ─── Evidence grounding (strict, deterministic backstop to the judge) ─────────
// The judge is INSTRUCTED to ground every "met"/"partial" in a real résumé snippet, but a model
// can still (a) hallucinate a snippet that isn't actually in the résumé, or (b) credit a specific
// skill to the DEGREE LINE. Both inflate the score with "evidence" the user can't see when they tap
// the requirement (the bug that prompted this: data-structures/algorithms marked Met, pointing at a
// degree that never mentions them). This backstop enforces the contract REGARDLESS of the model:
//   1. A credited verdict whose evidence isn't physically in the résumé → demote to "missing".
//   2. A non-qualification competency whose evidence is merely an education HEADER line (the degree
//      itself, not a bullet that names the skill) → demote to "missing". A degree proves a DEGREE
//      requirement, never a specific technical/domain skill.
// User-accepted verdicts are untouched — the truth ledger (in buildGroups) still has final say.

// Whole-word containment on stripToWords output: does `needle` appear in `haystack` on WORD boundaries?
// Padding both with spaces means a short skill token like "r" or "c" matches only a standalone "r"/"c"
// — never the letter buried inside "science" or "bsc". A raw `.includes` matched those substrings and
// wrongly demoted real one/two-letter skills (R, C) as "degree-only" evidence. Multi-word snippets
// ("n tier backend") still match only when those words appear consecutively. Empty needle → false.
function tokenIncludes(haystack: string, needle: string): boolean {
  if (!needle) return false;
  return ` ${haystack} `.includes(` ${needle} `);
}

// The degree/entry lines of the Education section — the text that must NOT, on its own, satisfy a
// specific competency. Built from the same fields resumeToText serialises for the header line.
function educationHeaderLines(resume: ResumeJson): string[] {
  const out: string[] = [];
  for (const e of resume.education) {
    const parts = [e.qualification, e.institution, e.grade].filter(
      (p): p is string => Boolean(p && p.trim())
    );
    if (parts.length > 0) out.push(parts.join(", "));
    for (const p of parts) out.push(p);
  }
  return out.map(stripToWords).filter((s) => s.length >= 3);
}

const GROUNDING_DEMOTION: Judged = {
  verdict: "missing",
  reason: "No evidence in your résumé demonstrates this — a related degree alone doesn't prove a specific skill.",
  section: "none",
  evidence: "",
};

export function groundVerdicts(
  reqs: Requirement[],
  judged: Judged[],
  resume: ResumeJson,
  resumeText: string
): Judged[] {
  const haystack = stripToWords(resumeText);
  const eduHeaders = educationHeaderLines(resume);
  return judged.map((j, i) => {
    if (j.verdict === "missing") return j;
    const evN = stripToWords(j.evidence ?? "");
    // (1) Grounding: the cited snippet must actually exist in the résumé text, as WHOLE WORDS. Any
    // real mention grounds the verdict — including short skill tokens (SQL, AWS, Go, C, R). Whole-word
    // (tokenIncludes) matches a standalone "r"/"c" but not the letter inside "science", so short skills
    // aren't falsely dropped; an empty snippet (no mention at all) still fails. No length floor.
    if (!tokenIncludes(haystack, evN)) return GROUNDING_DEMOTION;
    // (2) Degree-inference: a specific (non-qualification) competency can't be satisfied by the degree
    //     line itself — only by a bullet/skill that names it. If the evidence is (whole-word) an
    //     education header line, it's degree-inference → demote. Whole-word here is what stops a
    //     one-letter skill like "R"/"C" being demoted just because that letter sits inside "Bachelor".
    const req = reqs[i]!;
    if (req.category !== "qualification" && eduHeaders.some((h) => tokenIncludes(h, evN))) {
      return GROUNDING_DEMOTION;
    }
    return j;
  });
}

// ─── Regression guard: a proven match survives an unrelated edit ───────────────
// A tailoring edit forces a fresh re-grade of every partial/missing AND every match evidenced in the
// edited section (see requirementCacheKeys). Because the judge is not perfectly deterministic, an
// untouched match can wobble down to "partial" on that re-roll — surfacing a baffling "new partial"
// for a requirement the edit never touched. This guard stops that: on a post-tailoring re-score the
// client sends its CURRENT verdicts (with the verbatim snippet each cited); if a requirement was
// previously a MATCH and the EXACT snippet it cited is STILL physically present in the résumé, its
// proof is intact, so we restore that "met" instead of trusting the noisier re-roll. It is NOT a
// freeze: it fires ONLY when the evidence literally still exists — remove or change that line and the
// requirement re-grades honestly. This is the symmetric partner to groundVerdicts (which DEMOTES a
// match whose evidence vanished); run BEFORE grounding so a restored met is still re-validated (a
// degree-line inference is still demoted). Skips user-ledger'd requirements (buildGroups owns those).
export function preserveMetVerdicts(
  reqs: Requirement[],
  judged: Judged[],
  resumeText: string,
  priorVerdicts?: PriorVerdict[]
): Judged[] {
  if (!priorVerdicts || priorVerdicts.length === 0) return judged;
  const priorByKey = new Map(priorVerdicts.map((p) => [p.key, p]));
  const haystack = stripToWords(resumeText);
  const out = judged.slice();
  for (const { memberIdx, repKey } of groupMembership(reqs)) {
    const p = priorByKey.get(repKey);
    if (!p || p.userVerdict !== undefined) continue; // ledger has final say elsewhere
    if (VERDICT_FOR_STATE[p.state] !== "met") continue; // only guard a prior MATCH
    const evN = stripToWords(p.evidence ?? "");
    if (!tokenIncludes(haystack, evN)) continue; // its proof must still be present as whole words (a standalone "r"/"c", not the letter inside a word)
    // If the group already grades as a match on this re-roll, there's nothing to preserve.
    const bestCredit = Math.max(...memberIdx.map((i) => CREDIT[out[i]!.verdict]));
    if (bestCredit >= CREDIT.met) continue;
    // Restore the match on the representative member so the group displays "met" again; grounding
    // (run next) re-checks the restored evidence, so an invalid restore is still caught.
    const repIdx = memberIdx.find((i) => reqs[i]!.key === repKey) ?? memberIdx[0]!;
    out[repIdx] = {
      verdict: "met",
      reason: p.reason?.trim() || "Still matched — the evidence for this remains in your résumé.",
      section: p.section ?? out[repIdx]!.section,
      evidence: p.evidence ?? "",
    };
  }
  return out;
}

// ─── Duration cap: a duration-bundled skill maxes out at partial ───────────────
// A requirement like "1 year of hands-on Python" bundles a SKILL (judged against the résumé) with a
// DURATION (which a résumé cannot verify). The judge is told to grade only the skill; this cap then
// deterministically converts a full "met" into "partial": the skill earns its adjacent-work credit,
// the unverifiable duration withholds the rest. partial/missing pass through unchanged. Runs at
// read time (like grounding) so cached verdicts are capped too; the user ledger still overrides in
// buildGroups — an explicit "I have this" is full credit, duration claim included.
export function capDurationBoundedVerdicts(reqs: Requirement[], judged: Judged[]): Judged[] {
  return judged.map((j, i) => {
    if (!reqs[i]!.durationBounded || j.verdict !== "met") return j;
    return {
      ...j,
      verdict: "partial",
      reason: `${j.reason ? j.reason.replace(/\.?\s*$/, ". ") : ""}Capped at partial: the skill is shown, but a résumé can't verify the required duration.`,
    };
  });
}

// ─── Ratchet guard: a gap only upgrades on NEW evidence ────────────────────────
// The symmetric partner to preserveMetVerdicts. Any edit re-keys every partial/missing requirement
// (whole-résumé projection), forcing a fresh judge roll over ALL gaps — and the judge is not
// reproducible run-to-run, so an unrelated gap can flip to met/partial citing evidence that was
// ALREADY in the résumé when the previous roll judged it a gap. preserveMetVerdicts suppresses the
// downward noise but nothing suppressed the upward noise, so every edit harvested random upgrades
// and the score ratcheted up. This guard closes that direction: a prior partial/missing may only
// upgrade when the evidence it now cites contains text that was NOT in the previously-scored résumé
// — i.e. the upgrade was actually earned by the edit. Pre-existing evidence means the previous roll
// saw exactly this text and judged it a gap, so the flip is re-roll noise → the prior verdict is
// restored. Not a freeze: new/changed evidence upgrades immediately, and the explicit "Re-analyse"
// (forceRescore, no priors) plus the user ledger remain the honest escape hatches when the ORIGINAL
// roll under-credited something. Skips user-ledger'd requirements (buildGroups owns those).
export function preserveGapVerdicts(
  reqs: Requirement[],
  judged: Judged[],
  previousResumeText: string | undefined,
  priorVerdicts?: PriorVerdict[]
): Judged[] {
  if (!previousResumeText || !priorVerdicts || priorVerdicts.length === 0) return judged;
  const priorByKey = new Map(priorVerdicts.map((p) => [p.key, p]));
  const prevHaystack = stripToWords(previousResumeText);
  const out = judged.slice();
  for (const { memberIdx, repKey } of groupMembership(reqs)) {
    const p = priorByKey.get(repKey);
    if (!p || p.userVerdict !== undefined) continue; // ledger has final say elsewhere
    const priorVerdict = VERDICT_FOR_STATE[p.state];
    if (priorVerdict === "met") continue; // only guard a prior GAP (preserveMetVerdicts owns mets)
    // Checked per MEMBER: the group displays its best member, so every upgraded member must justify
    // itself — one genuinely-new snippet upgrades the group, pre-existing snippets are reverted.
    for (const i of memberIdx) {
      const j = out[i]!;
      if (CREDIT[j.verdict] <= CREDIT[priorVerdict]) continue; // downgrades/same are not ours to police
      const evN = stripToWords(j.evidence ?? "");
      if (evN && !tokenIncludes(prevHaystack, evN)) continue; // whole-word: earned by new/changed text → accept
      out[i] = {
        verdict: priorVerdict,
        reason: p.reason?.trim() || j.reason,
        section: p.section ?? j.section,
        // A restored partial keeps its prior snippet (grounding re-validates it); missing cites nothing.
        evidence: priorVerdict === "partial" ? (p.evidence ?? "") : "",
      };
    }
  }
  return out;
}

// ─── Public entry point ───────────────────────────────────────────────────────

export async function llmJudgeMatch(
  resume: ResumeJson,
  jobContext: JobContext,
  ledger?: UserLedger,
  sourceText?: string,
  priorVerdicts?: PriorVerdict[],
  forceRescore?: boolean,
  // The résumé as it was at the LAST analysis — what priorVerdicts were judged against. Lets
  // preserveGapVerdicts tell a genuinely-earned upgrade (evidence is new text) from re-roll noise
  // (evidence pre-existed). Sent by the client alongside priorVerdicts; absent → guard is a no-op.
  previousResume?: ResumeJson
): Promise<MatchAnalysis> {
  // sourceText (the original JD text) activates the hallucination guard in compileRequirements:
  // any extracted requirement whose evidence quote is not present in the JD is dropped.
  const reqs = compileRequirements(jobContext, sourceText);
  // Knockouts are surfaced regardless of whether there are scorable skills.
  const eligibilityChecks = extractEligibilityChecks(jobContext, sourceText);
  if (reqs.length === 0) {
    return {
      overallMatchScore: 0,
      strongMatches: [],
      missingSignals: [],
      recommendedActions: ["No scorable requirements were extracted from this job description."],
      band: "low",
      requirementRows: [],
      ...(eligibilityChecks.length > 0 && { eligibilityChecks }),
    };
  }

  const resumeText = resumeToText(resume);

  // Grade each requirement, MEMOIZED per requirement. The cache key folds in a relevant projection of
  // the résumé (requirementCacheKeys): a no-change re-score reproduces identical keys → all cache
  // hits → ZERO grade calls → identical result; an edit re-grades only the requirements whose
  // relevant content changed. All cache misses are graded in a SINGLE thinking call so one scoring
  // costs at most one Gemini request (free-tier friendly). No reconcile, no freeze — re-grading is
  // honest, and groundVerdicts is the deterministic backstop over the judge.
  //
  // forceRescore (the manual "Re-analyse" button) bypasses the cache READ so EVERY requirement is
  // re-judged from scratch in one fresh call — otherwise an unchanged résumé reproduces identical keys
  // and returns byte-identical cached verdicts (the button would appear to do nothing). Fresh verdicts
  // are still WRITTEN back below, so the cache stays warm for subsequent automatic re-scores.
  const keys = requirementCacheKeys(reqs, resume, resumeText, priorVerdicts);
  const cached = forceRescore
    ? (new Array(keys.length).fill(null) as (Judged | null)[])
    : await Promise.all(keys.map((k) => loadVerdict(k)));
  const missIdx = cached.flatMap((v, i) => (v === null ? [i] : []));
  if (missIdx.length > 0) {
    const fresh = await gradeAll(
      resumeText,
      missIdx.map((i) => reqs[i]!),
      jobContext.seniority ?? "unknown"
    );
    missIdx.forEach((i, j) => {
      cached[i] = fresh[j]!;
    });
  }
  let judged = cached as Judged[];

  // Regression guard — restore a prior match whose cited evidence is still physically present, so a
  // helpful edit can't noisily re-roll an untouched requirement down to "partial". Runs BEFORE
  // grounding so any restored verdict is still re-validated below. No-op on first analysis / explicit
  // Re-analyse (no priorVerdicts sent), which stay fully honest re-grades.
  judged = preserveMetVerdicts(reqs, judged, resumeText, priorVerdicts);

  // Ratchet guard (the symmetric partner) — a prior gap only upgrades when its cited evidence is
  // text the previous roll never saw; a flip justified by pre-existing text is re-roll noise and the
  // prior verdict is restored. No-op without previousResume/priorVerdicts.
  judged = preserveGapVerdicts(
    reqs,
    judged,
    previousResume ? resumeToText(previousResume) : undefined,
    priorVerdicts
  );

  // Persist POST-guard verdicts for the requirements actually re-judged this run, so the cache
  // always stores exactly what was scored — a noisy upgrade the guard reverted must never be
  // readable as truth by the next re-score. (Grounding stays read-time, applied to hits too.)
  if (missIdx.length > 0) {
    // Never cache an UNGRADED straggler — leave it a miss so the next run (or Re-analyse) re-grades it.
    await Promise.all(
      missIdx.map((i) =>
        judged[i]!.reason === UNGRADED_REASON ? Promise.resolve() : saveVerdict(keys[i]!, judged[i]!)
      )
    );
    // Mirror-write: a MET verdict's NEXT prior-carrying re-score reads it under the section-pinned key
    // (requirementCacheKeys), but this run stored it under the whole-résumé read key above — so that
    // first re-score would MISS and needlessly re-judge every settled match, letting judge noise
    // (e.g. a degree-line inference) demote it and cancel a real gain. Also store each met under the
    // section-pinned key it will be read by, making that re-score a true hit.
    const sections = resumeSections(resume);
    await Promise.all(
      missIdx.flatMap((i) => {
        const f = judged[i]!;
        if (f.verdict !== "met") return [];
        const pinnedKey = perReqHash(reqs[i]!, metSectionProjection(f.section, sections, resumeText));
        return pinnedKey === keys[i] ? [] : [saveVerdict(pinnedKey, f)];
      })
    );
  }

  // Drop any requirement the judge still didn't grade (a straggler the model omitted that no prior
  // verdict rescued). Excluding it — rather than scoring it "missing" — stops one ungraded row from
  // tanking OR failing the whole score; the count is surfaced below so the user can Re-analyse.
  let scoredReqs = reqs;
  const ungradedCount = judged.filter((j) => j.reason === UNGRADED_REASON).length;
  if (ungradedCount > 0) {
    const keep = judged.map((j) => j.reason !== UNGRADED_REASON);
    scoredReqs = reqs.filter((_, i) => keep[i]!);
    judged = judged.filter((_, i) => keep[i]!);
  }

  // Strict grounding backstop — the FINAL authority over the judge: a credited verdict must quote
  // evidence that physically exists, and a specific competency can't be satisfied by the degree line
  // alone. Re-applied on every read (including cache hits) so it's deterministic. The user ledger
  // still overrides inside scoreFromVerdicts, so an "I have this" confirmation is never demoted.
  judged = groundVerdicts(scoredReqs, judged, resume, resumeText);

  // Duration cap — a duration-bundled requirement's demonstrated skill earns at most partial (the
  // duration itself is unverifiable from a résumé). Read-time and last, so no guard can exceed it.
  judged = capDurationBoundedVerdicts(scoredReqs, judged);

  const analysis = scoreFromVerdicts(scoredReqs, judged, ledger);
  if (ungradedCount > 0) analysis.ungradedCount = ungradedCount;
  return eligibilityChecks.length > 0 ? { ...analysis, eligibilityChecks } : analysis;
}

/**
 * Pure scoring: turn requirements + per-requirement verdicts into a MatchAnalysis. Holds
 * everything after the LLM call (alternative-group collapse → verdict credit (Met = full) →
 * weighted coverage → band → rows), so the scoring math is testable without a network call.
 */
export function scoreFromVerdicts(
  reqs: Requirement[],
  judged: Judged[],
  ledger?: UserLedger
): MatchAnalysis {
  const groups = buildGroups(reqs, judged, ledger);

  // ── Fixed marking scheme (largest-remainder apportionment) ──────────────────
  // 100 WHOLE marks are apportioned across the groups by weight so Σ mark === 100 EXACTLY; the earned
  // score and every category subtotal are then derived by SUMMING these per-group integers. Rounding
  // each group's fractional share on its own (round(100·wᵢ/Σw)) AND separately rounding the category
  // aggregate made the two disagree — Σ round(xᵢ) ≠ round(Σ xᵢ) — so a category read "/13" while its
  // five rows summed to 15. One canonical integer per group makes the exam reconcile at every level:
  // rows → category → 100. Every group is floored at 1 mark (minEach) so no real requirement is worth
  // 0 (a missing one always dents its coverage), WITHOUT flattening the weight spread the way a
  // 2-mark floor did — must-haves keep the bulk of the marks, so they weigh far more than nice-to-haves.
  const creditOf = (g: Group) => CREDIT[g.verdict]; // met:1, partial:0.5, missing:0
  const marks = apportionMarks(groups.map((g) => g.weight), 100, 1);
  const markByKey = new Map(groups.map((g, i) => [g.key, marks[i]!]));
  const markOf = (g: Group) => markByKey.get(g.key) ?? 0;
  // Earned per group = mark × credit, kept EXACT (no per-group rounding). With credit ∈ {0, 0.5, 1}
  // and integer marks, each group's earned is always a whole or half mark, so rows → category → total
  // reconcile precisely; only the final headline % is rounded, once. Rounding each group on its own
  // instead distorted partial credit (round(mark × 0.5) rounds a 0.5 UP, so an odd-mark partial earned
  // more than half, and a 1-mark partial earned a full mark — indistinguishable from Met).
  const earnedOf = (g: Group) => markOf(g) * creditOf(g);
  const overallMatchScore = Math.round(groups.reduce((s, g) => s + earnedOf(g), 0));

  const required = groups.filter((g) => g.origin === "required");
  const hasUnmetHighMustHave = required.some((g) => g.importance === "high" && g.verdict === "missing");
  // "Not a STRONG match while a must-have is missing" is a BAND concern, enforced once in bandFor
  // (strong→moderate on hasUnmetHighMustHave). We deliberately do NOT clamp the number — a removed
  // Math.min(74, …) once froze the headline at 74 and hid tailoring gains — so it stays the honest
  // earned-marks total.

  // ── Requirement rows (sorted: gaps first, must-haves first) ─────────────────
  const order: Record<Verdict, number> = { missing: 0, partial: 1, met: 2 };
  const rows: RequirementRow[] = groups
    .slice()
    .sort((a, b) => {
      if (a.origin !== b.origin) return a.origin === "required" ? -1 : 1;
      if (order[a.verdict] !== order[b.verdict]) return order[a.verdict] - order[b.verdict];
      return b.weight - a.weight;
    })
    .map((g) => ({
      key: g.key,
      label: g.label,
      importance: g.importance,
      origin: g.origin,
      category: g.category,
      weight: g.weight,
      mark: markOf(g),
      credit: creditOf(g),
      state: STATE_FOR[g.verdict],
      evidenceQuote: g.evidence,
      reason: g.reason,
      evidenceSection: g.section,
      ...(ledger?.get(g.key)?.verdict !== undefined && { userVerdict: ledger.get(g.key)!.verdict }),
    }));

  const missingMustHaves = required.filter((g) => g.verdict === "missing");
  const recommendedActions: string[] = [];
  if (missingMustHaves.length > 0) {
    recommendedActions.push(
      `Add evidence for ${missingMustHaves.slice(0, 3).map((g) => g.label).join(", ")} (required)`
    );
  }
  const weakCount = groups.filter((g) => g.verdict === "partial").length;
  if (weakCount > 0) {
    recommendedActions.push(`Strengthen ${weakCount} partial match${weakCount === 1 ? "" : "es"} with AI tailoring`);
  }
  if (recommendedActions.length === 0) {
    recommendedActions.push("Strong alignment — keep your evidence visible.");
  }

  return {
    overallMatchScore,
    strongMatches: groups.filter((g) => g.verdict === "met").map((g) => g.label),
    missingSignals: missingMustHaves.map((g) => g.label),
    recommendedActions,
    band: bandFor(overallMatchScore, hasUnmetHighMustHave),
    requirementRows: rows,
  };
}
