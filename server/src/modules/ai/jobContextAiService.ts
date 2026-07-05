import { env } from "../../config/env.js";
import type { AtomicRequirement, JobContext, JobSignal } from "../jobContexts/jobContextTypes.js";
import { jobContextSchema } from "../jobContexts/jobContextSchema.js";
import { parseAiJson } from "./aiJsonService.js";
import { withAiRetry } from "./aiRetryService.js";
import { generateContentGoverned } from "./aiGateway.js";
import { thinkingLevel } from "./thinkingLevel.js";

// ─── Must-have coverage guard ─────────────────────────────────────────────────
// The atomic-requirements extractor is occasionally unreliable: it can silently drop a whole
// category of MINIMUM / REQUIRED qualifications (e.g. omitting "data structures", "algorithms",
// and the core programming-language requirement) and leave the scored set with only nice-to-haves.
// That both inflates the score and bypasses the must-have knockout gate.
//
// We treat the (more stable) requiredSkills signal list as the must-have skeleton: for each scored
// category the JD marks as required, ensure ≥1 tier:"must" atomic requirement exists in that
// category. If an entire category's must-haves were dropped, backfill them from the required
// signals so they get scored. Acting only on whole-category gaps avoids double-counting items the
// extractor already split into alternatives (e.g. "Java or C++ or Python").
const COVERAGE_CATEGORIES: ReadonlyArray<JobSignal["category"]> = ["technical", "domain", "qualification"];

export function backfillMissingMustHaves(ctx: JobContext, sourceText: string): void {
  const requirements = ctx.requirements ?? [];
  // When the extractor produced NO atomic requirements, compileRequirements already falls back to
  // full signal-list scoring (required + technical + preferred). Backfilling here would create a
  // partial atomic list and suppress that fallback — so only act when atomic requirements exist.
  if (requirements.length === 0) return;

  const added: AtomicRequirement[] = [];
  for (const category of COVERAGE_CATEGORIES) {
    const requiredSignals = ctx.requiredSkills.filter((s) => s.category === category);
    if (requiredSignals.length === 0) continue; // JD has no required skill of this kind
    if (requirements.some((r) => r.tier === "must" && r.category === category)) continue; // already covered

    // A whole category of must-haves was dropped — rebuild it from the required signals.
    for (const sig of requiredSignals) {
      // Keep a verbatim quote when the signal's evidence is literally in the JD (so the downstream
      // hallucination guard passes); otherwise use "" (the guard treats an empty quote as a no-op).
      const verbatim = sig.evidence.trim().length > 0 && sourceText.toLowerCase().includes(sig.evidence.toLowerCase());
      added.push({
        label: sig.label,
        tier: "must",
        importance: sig.importance,
        category: sig.category,
        evidenceQuote: verbatim ? sig.evidence : "",
        confidence: 0.5,
      });
    }
  }

  if (added.length > 0) {
    ctx.requirements = [...requirements, ...added];
    ctx.warnings = [
      ...ctx.warnings,
      `Backfilled ${added.length} required ${added.length === 1 ? "skill" : "skills"} the requirement extractor omitted (must-have coverage guard).`,
    ];
  }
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
STEP 3 — Collapse INTERCHANGEABLE alternatives into a shared group. When the JD offers a choice ("React or Angular or Vue", "AWS or GCP or Azure"), emit one item per option and give them the SAME "alternativeGroup" slug (e.g. "frontend-framework", "cloud-provider"); the scorer counts the group satisfied if the candidate has ANY one. Standalone requirements leave "alternativeGroup" unset.
STEP 4 — Handle DEGREES as alternatives, never as separate must-haves (a candidate holds only ONE degree):
   • Degree FIELDS ("Computer Science, Computer Engineering, Software Engineering, Information Systems, or a related field") → one item per field with the SAME "alternativeGroup":"degree-field" and set "fieldOfStudy". If it says "or related/equivalent field", ALSO add one item labelled "Degree in a related field" in that group.
   • Degree LEVELS ("Bachelor's or Master's", "Bachelor's or equivalent") → one item per level with the SAME "alternativeGroup":"degree-level".
STEP 5 — Classify tier/importance/category for every requirement, then derive roleSummary, roleCategory, seniority, the skill/keyword signal lists, resumeSignalsWanted, tailoringStrategy, and analyticsClassification from the WHOLE posting.

RULES:
- COMPLETENESS (most important): never drop a skill listed under a MINIMUM/REQUIRED section — each MUST appear as a tier:"must" requirement, split into its own atomic item. A missing must-have corrupts the score and bypasses the knockout gate.
- "tier": "must" for required/minimum qualifications, "preferred" for nice-to-haves.
- "evidenceQuote": a VERBATIM phrase copied character-for-character from the job description (used to detect hallucinations — do NOT paraphrase or edit it).
- INCLUDE soft skills as requirements with category "soft_skill" (they are scored at low weight, never dropped).
- Do NOT emit a requirement for pure experience-DURATION phrases ("3+ years of experience") — these are not skills.
- Skip a generic responsibility ONLY when an emitted skill requirement already covers it.
- "confidence" (0–1) reflects how clearly the JD states the requirement.
- OMIT any optional field you cannot fill ("fieldOfStudy", "alternativeGroup") — never output null or an empty placeholder for them.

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

WORKED EXAMPLE — the JD line "Bachelor's in Computer Science, Software Engineering, or related field; proficiency in Python or Java; experience with data structures and algorithms" produces these requirements:
   • "Degree in Computer Science" — must, qualification, alternativeGroup:"degree-field", fieldOfStudy:"Computer Science"
   • "Degree in Software Engineering" — must, qualification, alternativeGroup:"degree-field", fieldOfStudy:"Software Engineering"
   • "Degree in a related field" — must, qualification, alternativeGroup:"degree-field"
   • "Python" — must, technical, alternativeGroup:"primary-language"
   • "Java" — must, technical, alternativeGroup:"primary-language"
   • "Data structures" — must, technical   • "Algorithms" — must, technical

For "analyticsClassification":
- "roleCategory": a human-friendly role family for dashboard grouping, such as "Software Engineering", "Investment / Finance", "Client Advisory", "Consulting", "Data / Analytics", "Product", "Marketing", "Operations", "Design / UX", "Research", "Risk / Compliance", or "Other".
- "industry": the employer or job industry, such as "Banking & Finance", "Technology", "Consulting", "Healthcare", "Retail", "Government", "Education", "Media", "Real Estate", "Energy", or "Other".
- Weigh the company, role title, responsibilities, required skills, and business context TOGETHER; do not latch onto a single keyword when the text points elsewhere.

For "resumeSignalsWanted" and "tailoringStrategy" (these tell the candidate how to tailor their résumé for THIS job):
- "resumeSignalsWanted": the concrete things a strong résumé for this role should DEMONSTRATE — one entry per signal, each with a short "reason" (why this job values it) and the JD "evidence" it derives from. Prioritise the must-have requirements; make each signal specific and actionable (e.g. "hands-on REST API project", not "coding").
- "tailoringStrategy": "summaryFocus" / "projectFocus" / "experienceFocus" are the themes to foreground in each résumé section for this role; "skillsToEmphasise" lists the specific must-have / high-value skills to surface; "skillsToAvoidOveremphasising" lists skills this JD does not value, so the candidate doesn't waste space on them.

SELF-CHECK before you output (reason through this, then emit ONLY the JSON):
1. Did EVERY skill/qualification in the MINIMUM/REQUIRED section become a tier:"must" atomic requirement? If any is missing, add it now.
2. Is every compound requirement split into atomic items, and every "X or Y or Z" set sharing ONE alternativeGroup?
3. Is every "evidenceQuote" a verbatim substring of the job description above? Fix any that is not.
4. Are all optional fields you couldn't fill OMITTED (not null, not "")?
5. Did you assign each "category" by the CATEGORIZE decision order (named tool → technical, broad area → domain, trait → soft_skill, role duty → responsibility) and each "importance" by its rubric — and does every tier:"must" requirement also appear in "requiredSkills"?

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
      "confidence": number
    }
  ],
  "roleSummary": string,
  "roleCategory": "frontend"|"backend"|"fullstack"|"data"|"ai_ml"|"product"|"operations"|"other"|"unknown",
  "seniority": "internship"|"graduate"|"junior"|"unknown",
  "responsibilities": [{ "label": string, "category": "technical"|"domain"|"soft_skill"|"responsibility"|"qualification"|"other", "importance": "high"|"medium"|"low", "evidence": string }],
  "requiredSkills": [ /* same shape as responsibilities */ ],
  "preferredSkills": [ /* same shape */ ],
  "technicalKeywords": [ /* same shape */ ],
  "softSkillKeywords": [ /* same shape */ ],
  "resumeSignalsWanted": [{ "signal": string, "reason": string, "priority": "high"|"medium"|"low", "evidence": string }],
  "tailoringStrategy": { "summaryFocus": string[], "projectFocus": string[], "experienceFocus": string[], "skillsToEmphasise": string[], "skillsToAvoidOveremphasising": string[] },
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

  const parsed = await withAiRetry(async () => {
    const response = await generateContentGoverned({
      model: env.GEMINI_PARSE_MODEL,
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

  // Throws ZodError on shape mismatch → central handler maps to 400.
  const context = jobContextSchema.parse(parsed);
  // Recover any whole category of must-haves the extractor silently dropped.
  backfillMissingMustHaves(context, sourceText);
  return context;
}
