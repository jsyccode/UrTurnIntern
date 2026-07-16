import { env } from "../../config/env.js";
import type { AtomicRequirement, JobContext, JobSignal } from "../jobContexts/jobContextTypes.js";
import { jobContextSchema } from "../jobContexts/jobContextSchema.js";
import { parseAiJson, parseAiResponse } from "./aiJsonService.js";
import { AiServiceError, withAiRetry } from "./aiRetryService.js";
import { generateContentGoverned } from "./aiGateway.js";
import { thinkingLevel } from "./thinkingLevel.js";
import { canonical } from "../../lib/skillNormalize.js";

// ─── Checklist coverage guard ─────────────────────────────────────────────────
// The atomic-requirements extractor is occasionally unreliable: it can silently drop individual
// checklist items (e.g. keeping "MySQL" and "Java" but dropping "Python", "Algorithms",
// "Computer networks" from the same technical category) while still leaving that category
// non-empty. That's invisible to the user: the JD tab (requiredSkills/preferredSkills) still shows
// every item, but the scorer only ever reads the atomic list — so a dropped item is scored
// against nothing, and a whole breakdown category can even read as a false "All met".
//
// We treat requiredSkills/preferredSkills (the signal lists behind the JD tab's chips) as the
// source of truth and diff them against the atomic list PER REQUIREMENT (by canonical label), not
// per-category: whatever the JD parse shows you must be scored — nothing surfaced in the tab may
// silently sit out of scoring. compileRequirements() already de-dupes by the same canonical key,
// so a backfilled item that turns out to match an atomic one worded slightly differently just
// collapses into it (taking the higher-weight tier) rather than double-counting.
export function backfillMissingMustHaves(ctx: JobContext, sourceText: string): void {
  const requirements = ctx.requirements ?? [];
  // When the extractor produced NO atomic requirements, compileRequirements already falls back to
  // full signal-list scoring (required + technical + preferred). Backfilling here would create a
  // partial atomic list and suppress that fallback — so only act when atomic requirements exist.
  if (requirements.length === 0) return;

  const mustKeys = new Set(requirements.filter((r) => r.tier === "must").map((r) => canonical(r.label)));
  const anyKeys = new Set(requirements.map((r) => canonical(r.label)));

  function toAtomic(sig: JobSignal, tier: "must" | "preferred"): AtomicRequirement {
    // Keep a verbatim quote when the signal's evidence is literally in the JD (so the downstream
    // hallucination guard passes); otherwise use "" (the guard treats an empty quote as a no-op).
    const verbatim = sig.evidence.trim().length > 0 && sourceText.toLowerCase().includes(sig.evidence.toLowerCase());
    return {
      label: sig.label,
      tier,
      importance: sig.importance,
      category: sig.category,
      evidenceQuote: verbatim ? sig.evidence : "",
      confidence: 0.5,
    };
  }

  const added: AtomicRequirement[] = [];

  // The JD called these must-haves, so they must be scored as must-haves: backfill any not
  // present at "must" tier — even one the extractor only kept as "preferred" gets promoted (the
  // higher weight wins in compileRequirements' dedup, so this can only raise the credit earned,
  // never double-count it).
  for (const sig of ctx.requiredSkills) {
    const key = canonical(sig.label);
    if (key.length === 0 || mustKeys.has(key)) continue;
    added.push(toAtomic(sig, "must"));
    mustKeys.add(key);
    anyKeys.add(key);
  }

  // Preferred checklist items just need to be scored at all — if the atomic list already has the
  // same skill, at either tier, it's covered; only a genuinely missing one needs backfilling.
  for (const sig of ctx.preferredSkills) {
    const key = canonical(sig.label);
    if (key.length === 0 || anyKeys.has(key)) continue;
    added.push(toAtomic(sig, "preferred"));
    anyKeys.add(key);
  }

  if (added.length > 0) {
    ctx.requirements = [...requirements, ...added];
    ctx.warnings = [
      ...ctx.warnings,
      `Backfilled ${added.length} ${added.length === 1 ? "requirement" : "requirements"} the extractor omitted from the scored list (checklist coverage guard).`,
    ];
  }
}

// ─── Derive the checklist FROM the atomic list ────────────────────────────────
// requiredSkills/preferredSkills are what render as chips in the JD tab. Instead of trusting the
// AI's own separately-written versions of them (which can disagree with the atomic list — see the
// guard above), we rebuild them here as a plain filter/map over the atomic list itself. That makes
// the chips provably the SAME data the scorer reads, not a second opinion that can drift from it.
// Called only when the atomic list is non-empty (see the call site in extractJobContextWithAi).
export function deriveSignalListsFromRequirements(
  requirements: AtomicRequirement[]
): { requiredSkills: JobSignal[]; preferredSkills: JobSignal[] } {
  function toSignal(r: AtomicRequirement): JobSignal {
    return {
      label: r.label,
      category: r.category,
      importance: r.importance,
      evidence: r.evidenceQuote,
      ...(r.isEligibility !== undefined && { isEligibility: r.isEligibility }),
    };
  }
  return {
    requiredSkills: requirements.filter((r) => r.tier === "must").map(toSignal),
    preferredSkills: requirements.filter((r) => r.tier === "preferred").map(toSignal),
  };
}

export async function extractJobContextWithAi(params: {
  company: string;
  role: string;
  sourceText: string;
}): Promise<JobContext> {
  const { company, role, sourceText } = params;

  const systemPrompt = [
    "You are a meticulous job-description analysis engine for an internship résumé builder.",
    "Your output feeds an automated résumé↔JD scorer, so completeness and precision beat brevity.",
    "Ground every field in the provided job text — extract ONLY what it states or clearly implies; never invent requirements.",
    "Be EXHAUSTIVE about requirements: a dropped must-have silently inflates the candidate's score, so when a stated requirement is in doubt, include it.",
    "Separate required (must-have) skills from preferred (nice-to-have) skills.",
    "Every signal must include short evidence quoted or paraphrased from the job text.",
    "If something is genuinely unclear, leave it empty and add a note to warnings[] rather than guessing.",
    "Reason carefully through the numbered steps before answering, then respond with a SINGLE JSON object only — no prose, no markdown, no code fences.",
  ].join(" ");

  const userPrompt = `Job title: ${role}
Company: ${company}

Job description:
"""
${sourceText}
"""

Work through these steps IN ORDER before writing any JSON (reason privately, then output only the final JSON):

STEP 1 — Read the ENTIRE description first. Locate the MINIMUM / REQUIRED / "what you'll need" / "basic qualifications" section specifically: every language, skill, qualification, and core competency stated there is a MUST-HAVE.
STEP 2 — Extract requirements as ATOMIC items: exactly ONE per distinct skill, tool, qualification, or competency. Split every compound into separate items — "data structures, algorithms, and object-oriented programming" is THREE requirements; "React and TypeScript" is two.
   EXCEPTION — SPECIALIZATION phrases are ONE requirement, never split: "AREA, particularly/especially/such as/e.g./including INSTANCE(s)" names ONE area with an emphasised example, not two independent asks. Emit a SINGLE item whose label keeps the example — "operating systems, particularly Linux" → ONE requirement "Operating systems (particularly Linux)"; "messaging systems such as Kafka or RabbitMQ" → ONE requirement "Messaging systems (e.g. Kafka, RabbitMQ)". Splitting these double-charges the candidate for one line. (Contrast with STEP 3: a bare choice BETWEEN specific items — "React or Angular or Vue" — is alternatives, because no umbrella AREA is being asked for.)
STEP 3 — Collapse INTERCHANGEABLE alternatives into a shared group. When the JD offers a choice ("React or Angular or Vue", "AWS or GCP or Azure"), emit one item per option and give them the SAME "alternativeGroup" slug (e.g. "frontend-framework", "cloud-provider"); the scorer counts the group satisfied if the candidate has ANY one. Standalone requirements leave "alternativeGroup" unset.
STEP 4 — Handle DEGREES as alternatives, never as separate must-haves (a candidate holds only ONE degree):
   • Degree FIELDS ("Computer Science, Computer Engineering, Software Engineering, Information Systems, or a related field") → one item per field with the SAME "alternativeGroup":"degree-field" and set "fieldOfStudy". If it says "or related/equivalent field", ALSO add one item labelled "Degree in a related field" in that group.
   • Degree LEVELS ("Bachelor's or Master's", "Bachelor's or equivalent") → one item per level with the SAME "alternativeGroup":"degree-level".
STEP 5 — Tag ELIGIBILITY rules. For EVERY requirement ask: is this a hard yes/no condition the candidate SELF-CONFIRMS rather than a skill/qualification a résumé can DEMONSTRATE? Work authorization / visa / sponsorship, citizenship or residency ("Singapore Citizens or PRs only"), security clearance, GPA/CAP cutoffs, enrollment status ("currently enrolled", "penultimate year"), graduation window, availability or time commitment ("full-time internship commitment", "at least 3 working days a week", "able to commit to the 6-month period", start date), and location/on-site/relocation rules are ALL eligibility → set "isEligibility": true (still assign tier/importance/category as normal). A skill, tool, competency, degree, or field of study is NEVER eligibility — a degree requirement ("Bachelor's in CS or related") must have "isEligibility" unset even though enrollment RULES are eligibility. Judge by MEANING, not wording: any phrasing of "how much time can you give / are you allowed to work here / do you meet this cutoff" is eligibility.
STEP 6 — Classify tier/importance/category for every requirement, then derive roleSummary, roleCategory, seniority, the skill/keyword signal lists, and analyticsClassification from the WHOLE posting.

RULES:
- COMPLETENESS (most important): never drop a skill listed under a MINIMUM/REQUIRED section — each MUST appear as a tier:"must" requirement, split into its own atomic item. A missing must-have corrupts the score and bypasses the knockout gate.
- "tier": "must" for required/minimum qualifications, "preferred" for nice-to-haves.
- "evidenceQuote": a VERBATIM phrase copied character-for-character from the job description (used to detect hallucinations — do NOT paraphrase or edit it).
- INCLUDE soft skills as requirements with category "soft_skill" (they are scored at low weight, never dropped).
- Do NOT emit a requirement for pure experience-DURATION phrases ("3+ years of experience") — these are not skills.
- Skip a generic responsibility ONLY when an emitted skill requirement already covers it.
- "confidence" (0–1) reflects how clearly the JD states the requirement.
- OMIT any optional field you cannot fill ("fieldOfStudy", "alternativeGroup", "isEligibility") — never output null or an empty placeholder for them.
- Mirror "isEligibility" onto the matching entries in "requiredSkills"/"preferredSkills" too.

CATEGORIZE each requirement by asking these in order and STOPPING at the first that matches (this same rubric applies to the "category" field on every signal list too):
1. A formal credential — a degree, field of study, certification, license, or minimum education level? → "qualification"
2. A named, concrete hard skill — a language, framework, library, tool, platform, or core CS competency (Python, React, PostgreSQL, Docker, AWS, Git, data structures, algorithms, OOP, REST APIs, machine learning)? → "technical"  (a NAMED tool ALWAYS wins, even when it belongs to a broader area)
3. A broad knowledge / problem AREA with no single tool named (distributed systems, computer networking, cybersecurity, financial modelling, embedded systems, NLP, data engineering)? → "domain"
4. A behavioural / interpersonal trait (communication, teamwork, leadership, problem-solving, attention to detail, adaptability, time management)? → "soft_skill"
5. A duty the ROLE performs rather than a skill the candidate must already hold ("collaborate with cross-functional teams", "participate in code reviews", "maintain documentation", "present findings to stakeholders")? → "responsibility"
6. None of the above → "other"
TIE-BREAKER when torn: a concrete NAMED tool → "technical"; a broad area with NO tool named → "domain"; a trait about HOW someone works → "soft_skill"; an activity the role does → "responsibility".

SET "importance":
- "high": stated in the MINIMUM/REQUIRED/basic-qualifications section, OR emphasised ("strong", "extensive", "expert", "must have", "deep"), OR clearly core to the day-to-day role.
- "medium": a required item mentioned once without emphasis, or a nice-to-have that is emphasised.
- "low": explicitly optional — "bonus", "a plus", "nice to have", "familiarity with", "exposure to".

CONSISTENCY between the two views: every atomic "requirements" item with tier:"must" must also appear in "requiredSkills", and each tier:"preferred" item in "preferredSkills". The atomic list and the signal lists must agree — never list a must-have in one but not the other.

WORKED EXAMPLE — the JD line "Bachelor's in Computer Science, Software Engineering, or related field; proficiency in Python or Java; experience with data structures and algorithms; knowledge of operating systems, particularly Linux" produces these requirements:
   • "Degree in Computer Science" — must, qualification, alternativeGroup:"degree-field", fieldOfStudy:"Computer Science"
   • "Degree in Software Engineering" — must, qualification, alternativeGroup:"degree-field", fieldOfStudy:"Software Engineering"
   • "Degree in a related field" — must, qualification, alternativeGroup:"degree-field"
   • "Python" — must, technical, alternativeGroup:"primary-language"
   • "Java" — must, technical, alternativeGroup:"primary-language"
   • "Data structures" — must, technical   • "Algorithms" — must, technical
   • "Operating systems (particularly Linux)" — must, technical — ONE item (specialization, not a split; NOT a separate "Linux" requirement)

For "analyticsClassification":
- "roleCategory": a human-friendly role family for dashboard grouping, such as "Software Engineering", "Investment / Finance", "Client Advisory", "Consulting", "Data / Analytics", "Product", "Marketing", "Operations", "Design / UX", "Research", "Risk / Compliance", or "Other".
- "industry": the employer or job industry, such as "Banking & Finance", "Technology", "Consulting", "Healthcare", "Retail", "Government", "Education", "Media", "Real Estate", "Energy", or "Other".
- Weigh the company, role title, responsibilities, required skills, and business context TOGETHER; do not latch onto a single keyword when the text points elsewhere.

SELF-CHECK before you output (reason through this, then emit ONLY the JSON):
1. Did EVERY skill/qualification in the MINIMUM/REQUIRED section become a tier:"must" atomic requirement? If any is missing, add it now.
2. Is every compound requirement split into atomic items, every "X or Y or Z" set sharing ONE alternativeGroup — and every SPECIALIZATION ("particularly/such as/e.g./including") kept as ONE item, not split into area + instance?
3. Is every "evidenceQuote" a verbatim substring of the job description above? Fix any that is not.
4. Are all optional fields you couldn't fill OMITTED (not null, not "")?
5. Did you assign each "category" by the CATEGORIZE decision order (named tool → technical, broad area → domain, trait → soft_skill, role duty → responsibility) and each "importance" by its rubric — and does every tier:"must" requirement also appear in "requiredSkills"?
6. Did every self-confirm rule (work auth, citizenship/residency, GPA/CAP cutoff, enrollment, availability/commitment/start date, location) get "isEligibility": true — and did NO skill, tool, degree, or field of study get it?

Return JSON with exactly these keys:
{
  "requirements": [
    {
      "label": string,
      "tier": "must"|"preferred",
      "importance": "high"|"medium"|"low",
      "category": "technical"|"domain"|"soft_skill"|"responsibility"|"qualification"|"other",
      "evidenceQuote": string,
      "fieldOfStudy": string|undefined,
      "alternativeGroup": string|undefined,
      "isEligibility": true|undefined,
      "confidence": number
    }
  ],
  "roleSummary": string,
  "roleCategory": "frontend"|"backend"|"fullstack"|"data"|"ai_ml"|"product"|"operations"|"other"|"unknown",
  "seniority": "internship"|"graduate"|"junior"|"unknown",
  "requiredSkills": [{ "label": string, "category": "technical"|"domain"|"soft_skill"|"responsibility"|"qualification"|"other", "importance": "high"|"medium"|"low", "evidence": string, "isEligibility": true|undefined }],
  "preferredSkills": [ /* same shape as requiredSkills */ ],
  "technicalKeywords": [ /* same shape */ ],
  "analyticsClassification": {
    "roleCategory": string,
    "industry": string,
    "confidence": number,
    "reason": string
  },
  "confidence": number,
  "warnings": string[]
}
Both "confidence" values are numbers from 0 to 1.`;

  const callParseModel = (model: string) =>
    withAiRetry(async () => {
      const response = await generateContentGoverned({
        model,
        contents: userPrompt,
        config: {
          systemInstruction: systemPrompt,
          temperature: 0,
          responseMimeType: "application/json",
          // Requests-per-day is the binding free-tier limit, not tokens — so we CAN spend reasoning
          // generously in this ONE call. Higher levels let the model split compounds, group alternatives,
          // and self-check before emitting, catching dropped-must-have failures that corrupt scores; the
          // coverage guard (backfillMissingMustHaves) is the safety net when a lower level drops a whole
          // category. Depth is env-tunable (GEMINI_PARSE_THINKING_LEVEL) since it's the main latency lever.
          thinkingConfig: { thinkingLevel: thinkingLevel(env.GEMINI_PARSE_THINKING_LEVEL) },
        },
      });

      const content = response.text;
      if (!content) throw new Error("Empty AI response");
      return parseAiJson(content);
    });

  // Model fallback: JD parsing rides one dedicated model, and a Google-side outage of just that
  // model (observed live: 3.5-flash 503ing for minutes while flash-lite answered in <1s) would
  // otherwise take the whole "Analyse job description" feature down. When the primary model still
  // fails AFTER withAiRetry's backoff ladder, try the same request once on the general model before
  // surfacing an error. Quota errors are NOT falled back the same way — a per-minute wait or a
  // per-day exhaustion of the parse bucket is an honest state the user should see, not mask.
  let parsed: unknown;
  try {
    parsed = await callParseModel(env.GEMINI_PARSE_MODEL);
  } catch (err) {
    // Only a quota hit is terminal here (an honest state the user should see, not mask by burning a
    // second model's quota); a transient overload/timeout/upstream error still earns the fallback model.
    const isQuota =
      err instanceof AiServiceError && (err.code === "ai_daily_quota" || err.code === "ai_minute_quota");
    if (isQuota || env.GEMINI_PARSE_MODEL === env.GEMINI_MODEL) throw err;
    console.error(
      `[jobContextAi] parse model ${env.GEMINI_PARSE_MODEL} failed after retries (${(err as Error).message}); falling back to ${env.GEMINI_MODEL}`
    );
    parsed = await callParseModel(env.GEMINI_MODEL);
  }

  // Throws AiFormatError (not a raw ZodError) on shape mismatch → central handler maps to 502
  // "the AI returned an unexpected format", not a 400 that blames the client's request.
  const context = parseAiResponse(jobContextSchema, parsed, "job description");
  // Patch any requirement the checklist had that the atomic extractor dropped (see the guard above).
  backfillMissingMustHaves(context, sourceText);
  // The atomic list is now complete — rebuild the chip lists FROM it so what the user sees can never
  // again disagree with what gets scored. Skipped when the atomic list is empty: there's nothing to
  // derive from, so the AI's own requiredSkills/preferredSkills stand, keeping compileRequirements'
  // signal-list fallback scoring path (matchService.ts) working exactly as it does today.
  if (context.requirements && context.requirements.length > 0) {
    const { requiredSkills, preferredSkills } = deriveSignalListsFromRequirements(context.requirements);
    context.requiredSkills = requiredSkills;
    context.preferredSkills = preferredSkills;
  }
  return context;
}
