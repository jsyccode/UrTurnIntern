// ─── AI tailoring chat ───────────────────────────────────────────────────────
// A conversational, section-scoped tailoring assistant. It keeps a short back-and-forth so the
// user can iterate ("make it shorter", "lean into the Redis work"). It never invents experience on
// its OWN, but the candidate is the authority on their own history: facts the user explicitly
// confirms in the conversation are treated as ground truth alongside the résumé itself.

import { z } from "zod";
import { env } from "../../config/env.js";
import { withAiRetry } from "../ai/aiRetryService.js";
import { generateContentGoverned } from "../ai/aiGateway.js";
import { thinkingLevel } from "../ai/thinkingLevel.js";
import { parseAiJson, parseAiResponse } from "../ai/aiJsonService.js";
import type { ResumeJson } from "./resumeTypes.js";
import type { JobContext } from "../jobContexts/jobContextTypes.js";

const MAX_RESUME_CHARS = 5000;
const MAX_MESSAGES = 16; // cap conversation length sent to the model

export type ChatRole = "user" | "assistant";
export type ChatMessage = { role: ChatRole; content: string };
/**
 * A single ready-to-apply suggestion. When `replaces` is set, the suggestion is a
 * contextual REWRITE of that exact existing résumé line (the client swaps it in place
 * rather than appending a new bullet) — so the tailored phrasing reads naturally inside
 * the sentence instead of being tacked on. When `replaces` is absent it's a new line.
 */
export type TailorSuggestion = { text: string; replaces?: string };
export type TailorChatResult = { reply: string; suggestions: TailorSuggestion[] };

/**
 * A specific weak/missing JD requirement the user is trying to fix in this section, threaded
 * through from the score report so the assistant can target the EXACT bullet that scored low
 * and know what "scoring full" requires (demonstrate the skill, don't just name it).
 */
export type TailorTarget = {
  label: string; // the JD requirement, e.g. "Docker"
  evidence: string; // the exact current résumé line that scored partially ("" if missing)
  reason: string; // why it only partially matched / is missing
  state: "weak" | "missing";
};

const SECTION_LABELS: Record<string, string> = {
  summary: "Summary",
  education: "Education",
  personalProjects: "Personal Projects",
  professionalExperience: "Professional Experience",
  skillsInterests: "Skills & Interests",
};

// Strip to alphanumeric words so two evidence snippets that describe the SAME bullet cluster together
// despite punctuation/spacing/case drift — the same projection the score grounding uses (stripToWords
// in llmMatchService / the client highlighter). Matching parity is what lets us detect "same line".
function stripToWords(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, " ").replace(/\s+/g, " ").trim();
}

/**
 * A set of weak spots that all cite the SAME résumé line. The tailor should reason per-BULLET, not
 * per-skill: one rewrite of `evidence` addresses every requirement in `targets` it can truthfully
 * demonstrate (often a single named mechanism satisfies several via cross-credit). This is what stops
 * the model spilling a co-located requirement onto an unrelated, unflagged bullet.
 */
export type TargetGroup = { evidence: string; targets: TailorTarget[] };

// Cluster targets by their (normalised) evidence line. Weak spots with no evidence — `missing` reqs
// that aren't shown anywhere yet — have no line to group by and are returned separately, to be woven
// into the most relevant bullet or raised in the reply (never forced onto an unrelated bullet).
export function groupTargetsByEvidence(targets: TailorTarget[]): { grouped: TargetGroup[]; ungrounded: TailorTarget[] } {
  const grouped: TargetGroup[] = [];
  const ungrounded: TailorTarget[] = [];
  const byLine = new Map<string, TargetGroup>();
  for (const t of targets) {
    const evidence = t.evidence.trim();
    const key = stripToWords(evidence);
    if (!key) {
      ungrounded.push(t);
      continue;
    }
    const existing = byLine.get(key);
    if (existing) {
      existing.targets.push(t);
    } else {
      const group: TargetGroup = { evidence, targets: [t] };
      byLine.set(key, group);
      grouped.push(group);
    }
  }
  return { grouped, ungrounded };
}

/**
 * The score-report section of the prompt: the weak spots the user is fixing, GROUPED by the résumé
 * line each comes from, plus the credit rubric and the honesty rules. Enumerates every group and every
 * ungrounded weak spot so none is ever silently dropped — the model must lift, or ask about, each one.
 * Returns "" when there are no targets.
 */
export function buildWeakSpotBlock(targets: TailorTarget[], isEntrySection: boolean): string {
  if (targets.length === 0) return "";
  const { grouped, ungrounded } = groupTargetsByEvidence(targets);
  const fixMechanic = isEntrySection
    ? 'So to fix a weak spot, REWRITE the exact line it cites so the skill is demonstrated in context — woven naturally into the accomplishment, never just appended — using only facts already true in the résumé. Return it as { "text": "<rewritten line>", "replaces": "<the exact current line above>" } so it swaps in place. When several weak spots cite the SAME line, produce ONE rewrite of that line that lifts every one of them it can truthfully demonstrate. For a weak spot with no line yet, weave it into the single most relevant existing bullet — or ask the user — but NEVER touch a bullet that hosts none of the flagged weak spots.'
    : 'So when you address a weak spot, surface the relevant truthful evidence as concretely as possible, following the format rules for this section above.';
  const groundedBlock = grouped
    .map((g, i) => {
      const reqs = g.targets
        .map((t) => `"${t.label}" (why weak: ${t.reason || "needs stronger, in-context evidence"})`)
        .join("; ");
      const together =
        g.targets.length > 1
          ? ` These ${g.targets.length} requirements come from this ONE line. IF a concrete mechanism already true in the résumé can lift several of them at once (cross-credit), do it in a SINGLE rewrite of this bullet — do NOT spread them across other bullets. BUT "together" applies ONLY to rewriting: if you CANNOT truthfully lift them and must ask instead, each of these ${g.targets.length} requirements STILL needs its OWN separate, self-labelling question — cross-credit is only real once the user confirms the mechanism, so one question must NEVER stand in for the others, and you must never drop one just because it shares a line with another.`
          : "";
      return `BULLET ${i + 1}: "${g.evidence}"\n   scores PARTIAL on: ${reqs}.${together}`;
    })
    .join("\n");
  const ungroundedBlock =
    ungrounded.length === 0
      ? ""
      : `\n\nNOT YET SHOWN ANYWHERE in this section (no existing line to rewrite — weave into the most relevant bullet only if truthful, otherwise ask the user):\n${ungrounded
          .map((t) => `- "${t.label}" (why: ${t.reason || "no evidence yet"})`)
          .join("\n")}`;
  return `
WEAK SPOTS TO FIX (these requirements scored low — your job is to raise them), grouped by the résumé line each comes from:
${groundedBlock}${ungroundedBlock}

HOW A REQUIREMENT EARNS FULL CREDIT (so your rewrite actually lifts the score):
- A skill DEMONSTRATED inside an achievement bullet (what you did + how + impact) earns FULL credit.
- A skill merely NAMED in a skills list or summary earns only partial credit.
- For a SPECIFIC TECHNICAL AREA (distributed systems, databases, networking, cloud, etc.), full credit requires a CONCRETE MECHANISM to be NAMED, e.g. databases → a real engine (Postgres, MongoDB, Redis, SQL); distributed systems → a real mechanism (message queue, sharding, replication, consensus); networking → a real concept/tool (sockets, gRPC, WebSockets, load balancing); cloud → a named platform/service. Adjacent-but-unnamed work (an "N-tier backend", a generic "database", "network communication") only ever earns PARTIAL — no matter how you rephrase it.
- CROSS-CREDIT: one concrete mechanism can satisfy SEVERAL areas at once, so a single rewrite of ONE line can lift multiple co-located weak spots. E.g. naming "MongoDB with sharding" on one bullet demonstrates BOTH databases (a real engine) AND distributed systems (sharding is a distribution mechanism). Always prefer lifting co-located weak spots on their shared line over scattering skills across bullets.

DO NOT FAKE PROGRESS (this is critical):
- If a weak spot is a specific technical area and the résumé does NOT already name such a concrete mechanism verbatim, then NO truthful rewrite you can make will lift it past "partial". Rephrasing the same generic words does not help — and worse, sprinkling the skill across extra bullets manufactures NEW partial matches elsewhere. So DO NOT do it.
- Instead, address that weak spot in your "reply": tell the user plainly that you can't raise it without inventing a tool they didn't list, and ASK whether they actually used a specific one (name likely candidates, e.g. "Which database did you use — Postgres, MongoDB, Redis?"). Only if they confirm a real one in the conversation may you then weave that named mechanism in. Return NO suggestion for that weak spot until they do.
- DO THIS FOR EVERY WEAK SPOT YOU CANNOT TRUTHFULLY LIFT — skip none. When SEVERAL weak spots each need a mechanism you can't find in the résumé, ask about ALL of them in the SAME reply, but make each question SELF-LABELLING so the user can tell exactly which weak spot they are answering. Put each question on its OWN line and structure it in three beats: (1) OPEN with the requirement's exact name, (2) name the adjacent thing ALREADY in their résumé and why it only counts as partial, (3) ask the specific question that would establish it, naming that area's likely candidates. For example:
    • Microservices — your résumé says "Built an N-tier backend", which is adjacent but doesn't name a microservice architecture. Did you split it into independent services communicating over REST or gRPC, or was it one deployable app?
    • Distributed systems — "N-tier backend" is close but names no distribution mechanism. Did you coordinate work across nodes with a message queue, sharding, or replication?
    • Cloud-based services — "Nginx for load balancing" is adjacent but names no cloud provider. Which platform hosted it — AWS, GCP, or Azure?
  NEVER ask a bare, context-free question (e.g. a plain "Which database did you use?") that leaves the user guessing which partial match it belongs to. Never silently drop a weak spot you didn't lift — if you can neither rewrite it truthfully nor ask about it, say so explicitly.
- Never touch a bullet just to inject an adjacent keyword. Every rewrite you return must make that ONE bullet genuinely better on its own terms; if it wouldn't, leave the bullet alone.
${fixMechanic}
`;
}

function resumeToText(resume: ResumeJson): string {
  const lines: string[] = [];
  if (resume.summary.text.trim()) lines.push(`SUMMARY: ${resume.summary.text.trim()}`);
  for (const e of resume.education) {
    lines.push(`EDUCATION: ${[e.qualification, e.institution].filter(Boolean).join(", ")}`);
    for (const b of e.bullets) if (b.text.trim()) lines.push(`  • ${b.text.trim()}`);
  }
  for (const x of resume.professionalExperience.filter((x) => x.isIncluded)) {
    lines.push(`EXPERIENCE: ${[x.role, x.organisation].filter(Boolean).join(" at ")}`);
    for (const b of x.bullets) if (b.text.trim()) lines.push(`  • ${b.text.trim()}`);
  }
  for (const p of resume.personalProjects.filter((p) => p.isIncluded)) {
    lines.push(`PROJECT: ${p.name}${p.technologies.length ? ` (${p.technologies.join(", ")})` : ""}`);
    for (const b of p.bullets) if (b.text.trim()) lines.push(`  • ${b.text.trim()}`);
  }
  const s = resume.skillsInterests;
  if (s.technicalSkills.length || s.tools.length) {
    lines.push(`SKILLS: ${[...s.technicalSkills, ...s.tools].join(", ")}`);
  }
  const text = lines.join("\n");
  return text.length > MAX_RESUME_CHARS ? text.slice(0, MAX_RESUME_CHARS) : text;
}

function jobContextToText(job: JobContext | null): string {
  if (!job) return "(No job description provided — tailor for general clarity and impact.)";
  const lines: string[] = [];
  if (job.roleSummary) lines.push(`ROLE: ${job.roleSummary}`);
  const req = job.requiredSkills.map((s) => s.label).slice(0, 12);
  if (req.length) lines.push(`REQUIRED: ${req.join(", ")}`);
  const pref = job.preferredSkills.map((s) => s.label).slice(0, 12);
  if (pref.length) lines.push(`PREFERRED: ${pref.join(", ")}`);
  const tech = job.technicalKeywords.map((s) => s.label).slice(0, 16);
  if (tech.length) lines.push(`TECH KEYWORDS: ${tech.join(", ")}`);
  return lines.join("\n");
}

// The model may return suggestions either as plain strings (new lines) or as objects
// { text, replaces? } (contextual rewrites of an existing line). Accept both.
const suggestionSchema = z.union([
  z.string(),
  z.object({ text: z.string(), replaces: z.string().optional() }),
]);
const chatSchema = z.object({
  reply: z.string(),
  // The model sets this true whenever its reply asks the user to confirm/clarify something. We then
  // enforce (server-side, below) that a turn which asks a question carries NO suggestions — so the
  // assistant can't pre-answer its own question with an unconfirmed guess (e.g. inventing "PyTest"
  // while asking which test framework was used).
  awaitingAnswer: z.boolean().default(false),
  suggestions: z.array(suggestionSchema).default([]),
});

function normaliseSuggestion(s: z.infer<typeof suggestionSchema>): TailorSuggestion | null {
  const raw = typeof s === "string" ? { text: s } : s;
  const text = raw.text.trim();
  if (!text) return null;
  const replaces = raw.replaces?.trim();
  return replaces ? { text, replaces } : { text };
}

// A ready-to-paste résumé line must be COMPLETE. When the model can't lift a weak spot without a fact
// the résumé lacks (e.g. WHICH database was used), it is told to ASK and return no suggestion — but it
// sometimes disobeys and hands back a "template" rewrite with a fill-in-the-blank placeholder such as
// "[Database Name]". That line is never safe to paste and pre-empts the very question it just asked, so
// we drop it deterministically (the clarifying question in `reply` still stands). Matches square-bracket
// placeholders with letters inside ("[Tool]", "[insert metric]") and {{mustache}} templates — neither
// of which appears in a genuine résumé bullet; parentheses/angle-brackets are left alone (they occur in
// real lines like "(Python, React)" or "latency <50ms").
const PLACEHOLDER_RE = /\[[^\]]*[A-Za-z][^\]]*\]|\{\{.*?\}\}/;
export function hasPlaceholder(text: string): boolean {
  return PLACEHOLDER_RE.test(text);
}

/**
 * Deterministic backstop against a SILENTLY DROPPED weak spot. The prompt tells the model to lift, or
 * ask a self-labelling question about, EVERY target — but when several targets share one résumé line
 * it sometimes collapses them into a single question and drops the co-located sibling (the
 * "Microservices + Distributed systems both riding on one 'N-tier backend' bullet → only one gets
 * asked" bug). We don't trust the prompt alone: here we verify coverage and re-insert anything missing.
 *
 * A target counts as ADDRESSED when any of these hold:
 *   • its label is named in the reply (the model opens each question with the requirement's exact name),
 *   • its label is woven into a returned suggestion, or
 *   • its exact evidence line was rewritten by a suggestion (a cross-credit rewrite of the shared line
 *     legitimately covers every co-located target — so we don't nag after a real lift).
 * For any target that is NONE of these, we append a self-labelling clarifying question so it can never
 * vanish. Matching is word-wise on the same stripToWords projection the grouping uses; when uncertain we
 * err toward asking (a redundant question is safe, a dropped requirement is the bug we're killing).
 */
export function appendDroppedWeakSpotQuestions(
  reply: string,
  targets: TailorTarget[],
  suggestions: TailorSuggestion[]
): string {
  const named = targets.filter((t) => t.label.trim());
  if (named.length === 0) return reply;
  const replyWords = ` ${stripToWords(reply)} `;
  const suggestionWords = ` ${suggestions.map((s) => stripToWords(s.text)).join(" ")} `;
  const replacedLines = new Set(suggestions.map((s) => stripToWords(s.replaces ?? "")).filter(Boolean));
  const isAddressed = (t: TailorTarget): boolean => {
    const label = stripToWords(t.label);
    if (replyWords.includes(` ${label} `)) return true; // named in the reply
    if (suggestionWords.includes(` ${label} `)) return true; // woven into a suggestion
    const evidence = stripToWords(t.evidence);
    return evidence.length > 0 && replacedLines.has(evidence); // its exact line was rewritten
  };
  const dropped = named.filter((t) => !isAddressed(t));
  if (dropped.length === 0) return reply;
  const questions = dropped
    .map((t) => {
      const adjacent = t.evidence.trim()
        ? `your résumé's "${t.evidence.trim()}" is adjacent but doesn't establish it`
        : `nothing in your résumé establishes it yet`;
      return `• ${t.label} — ${adjacent}. Did you use a specific tool or mechanism for it? Tell me which and I'll weave it in truthfully.`;
    })
    .join("\n");
  const lead = reply.trim() ? `${reply.trim()}\n\n` : "";
  return `${lead}I also need to check these before I can lift them:\n${questions}`;
}

export async function tailorChat(opts: {
  resume: ResumeJson;
  jobContext: JobContext | null;
  section: string; // resume section key
  messages: ChatMessage[];
  targetRequirements?: TailorTarget[]; // the weak/missing reqs the user is fixing in this section
}): Promise<TailorChatResult> {
  const sectionLabel = SECTION_LABELS[opts.section] ?? opts.section;

  // How an applied suggestion is written back into this section drives what shape it must take.
  // Summary is REPLACED wholesale (so a suggestion must be a finished paragraph, not a fragment
  // that gets concatenated into a run-on); Skills are MERGED; entry sections gain a new bullet.
  const formatNote =
    opts.section === "summary"
      ? 'For the Summary, return EXACTLY ONE complete replacement summary (2–4 sentences) — applying it REPLACES the entire existing summary, so a single finished, polished paragraph is what the user needs. Weave EVERY weak spot into that one paragraph so it reads naturally on its own; do NOT split it into multiple variants or alternatives, do NOT produce a fragment or add-on sentence, and do NOT repeat any phrase verbatim or pad with filler. Return a one-element array: [{ "text": "<the full summary>" }] (no "replaces"). Only offer a second version if the user explicitly asks for another.'
      : opts.section === "skillsInterests"
        ? 'For Skills, each suggestion is a short comma-separated list of skills to ADD. Include skills that are EITHER already evidenced elsewhere in the résumé OR that the user has explicitly told you they have/used in this conversation; never repeat a skill that is already listed. Use { "text": "Skill A, Skill B" } (no "replaces").'
        : 'For this section, STRONGLY PREFER improving an EXISTING bullet over adding a new one: pick the existing bullet that best relates to the requirement and REWRITE it so the relevant skill/keyword is woven naturally INTO the sentence (not tacked on at the end or duplicated), keeping every fact already there. Return that as { "text": "<the rewritten bullet>", "replaces": "<the exact, verbatim current bullet text you are rewriting>" }. The "replaces" value must match an existing bullet word-for-word so it can be swapped in place. Only when NO existing bullet is a sensible base should you add a brand-new bullet, returned as { "text": "<new bullet>" } with NO "replaces". Either way the line must be specific and never merely restate a bullet that already exists.\n' +
          'ONE REWRITE PER BULLET — NOT one per skill. Only ever rewrite a bullet that is cited as the evidence for a weak spot (or, for a requirement with NO evidence line, the single most relevant existing bullet). NEVER touch a bullet that hosts none of the flagged weak spots. When SEVERAL weak spots cite the SAME line, address them TOGETHER in ONE rewrite of that line — a single concrete mechanism often satisfies several at once (see cross-credit). Do NOT split co-located skills across different bullets, and do NOT invent a reason to edit a second, unrelated bullet just to place a skill. Only weak spots that cite DIFFERENT lines get separate suggestions. Never produce a run-on sentence that lists several unrelated capabilities: each rewritten bullet must stay a single, focused, readable accomplishment (what you did + how + impact) — not a comma-spliced keyword dump.';

  const history = opts.messages
    .slice(-MAX_MESSAGES)
    .map((m) => `${m.role === "user" ? "USER" : "ASSISTANT"}: ${m.content}`)
    .join("\n");

  // When the score report hands us the specific requirements that scored low in this section,
  // point the assistant straight at them: the exact line to fix, why it's weak, and the bar for
  // full credit. This is what lets a rewrite move a "partial" to a "demonstrated" match. The fix
  // MECHANIC defers to the section's format (entry sections rewrite a bullet in place via
  // `replaces`; Summary/Skills follow their own format above), so we don't contradict formatNote.
  const isEntrySection = !["summary", "skillsInterests"].includes(opts.section);
  const targets = (opts.targetRequirements ?? []).filter((t) => t.label.trim());
  const weakSpotBlock = buildWeakSpotBlock(targets, isEntrySection);

  const prompt = `You are an honest résumé-tailoring assistant helping a candidate improve ONE section of their résumé: "${sectionLabel}". You are having a short conversation with them.

CANDIDATE RÉSUMÉ (full, for context):
${resumeToText(opts.resume)}

TARGET JOB:
${jobContextToText(opts.jobContext)}
${weakSpotBlock}
CONVERSATION SO FAR:
${history}

HARD RULES (be truthful — but the CANDIDATE is the final authority on their OWN experience):
- TWO sources count as TRUE and usable: (a) anything already in the résumé above, and (b) anything the USER explicitly states in THIS conversation about their own experience — a skill they've used, a tool they know, a technology they've worked with. The user's explicit claims about themselves are ground truth: it is THEIR résumé and THEIR history, so when they say "I've used X" or "add X, I've done it before", believe them and incorporate X.
- Do NOT invent facts on your OWN initiative: never introduce a technology, tool, framework, platform, employer, or metric that is neither in the résumé NOR stated by the user. (You may not assume "they probably used AWS" — but if the user SAYS they used AWS, add it.)
- Never fabricate specific NUMBERS or metrics the user has not given (e.g. "reduced latency 40%", "led a team of 5"). If a stronger bullet would need a figure you don't have, ASK for it in "reply" rather than inventing one.
- Adjacent ≠ equivalent: don't stretch one skill into a different one on your OWN — but if the user confirms they used the specific one, use it.
- When you incorporate a user-confirmed skill, keep the wording modest and accurate to what they actually said: you may add it to Skills and/or weave it into the single most relevant existing bullet, but do NOT inflate a bare "I've used it" into an invented, metric-laden achievement.
- NEVER return a suggestion containing a fill-in-the-blank placeholder (e.g. "[Database Name]", "[tool]", "{{X}}"). A placeholder means you are still missing that fact — so ASK the user for it in "reply" and return NO suggestion for that item; never hand the user a template to complete themselves.
- Focus your help on the "${sectionLabel}" section, though you may reference the rest of the résumé for context.

RESPOND with a JSON object:
{
  "reply": "<a short, friendly conversational message answering the user — plain text, no markdown headers. When it asks clarifying questions, put each on its own line, led by the exact weak-spot name it targets (see the self-labelling format above)>",
  "awaitingAnswer": <true if your reply asks the user to confirm or clarify anything, false otherwise>,
  "suggestions": [{ "text": "<ready-to-paste line for the ${sectionLabel} section>", "replaces": "<exact existing bullet text this rewrites, or omit to add a new line>" }]
}
- ASK OR SUGGEST — NEVER BOTH IN THE SAME TURN. If your reply asks the user ANYTHING (a clarifying or confirming question), you MUST set "awaitingAnswer": true and return an EMPTY suggestions array ([]). Do not pre-answer your own question with a guess: never put a skill, tool, framework, or metric in a suggestion that the user has not already confirmed in this conversation or that is not already in the résumé. Wait for their answer, THEN suggest on the next turn.
- Otherwise set "awaitingAnswer": false. "suggestions" then holds 0–4 concrete, ready-to-use items for the "${sectionLabel}" section. ${formatNote} Use [] when there's nothing truthful to add.
- Keep "reply" concise, but include one question for EACH weak spot you can't truthfully lift — do not sacrifice a needed question to stay short. Make every such question SELF-LABELLING: put it on its own line and OPEN with the exact weak-spot name it targets, then name the adjacent evidence already in the résumé and why it falls short, then ask what specifically would establish it (naming likely candidates). The user must be able to tell at a glance which partial match each question is about — never ask a blunt, unlabelled question. When nothing needs clarifying, 1–4 sentences is plenty.

Return JSON only.`;

  return withAiRetry(async () => {
    const response = await generateContentGoverned({
      model: env.GEMINI_MODEL,
      contents: prompt,
      // Reasoning depth trades suggestion quality (picking the right bullet, grouping co-located weak
      // spots, applying cross-credit honestly) for reply latency — and this chat is interactive, so
      // latency is felt directly. Env-tunable via GEMINI_TAILOR_THINKING_LEVEL (default LOW); the
      // free-tier limit is requests/day, not tokens, so raising it costs time, not quota.
      config: {
        temperature: 0.3,
        responseMimeType: "application/json",
        thinkingConfig: { thinkingLevel: thinkingLevel(env.GEMINI_TAILOR_THINKING_LEVEL) },
      },
    });
    if (!response.text) throw new Error("Empty tailoring chat response");
    const parsed = parseAiResponse(chatSchema, parseAiJson(response.text), "tailoring chat");
    // ASK OR SUGGEST, never both: when the model is asking the user to confirm/clarify something it
    // must not also hand back a suggestion (which would pre-answer its own question with an
    // unconfirmed guess — the "PyTest / GitHub Actions before you replied" bug). Enforce it here
    // rather than trusting the prompt, so a stray suggestion is dropped no matter what the model does.
    const suggestions = parsed.awaitingAnswer
      ? []
      : parsed.suggestions
          .map(normaliseSuggestion)
          // Drop any "fill-in-the-blank" template rewrite (e.g. "[Database Name]"): it's not paste-ready
          // and it jumps the gun on the clarifying question the model asked in `reply`. See hasPlaceholder.
          .filter((s): s is TailorSuggestion => s !== null && !hasPlaceholder(s.text));
    return {
      // Re-insert a self-labelling question for any weak spot the model neither lifted nor asked about —
      // the co-located-sibling drop the grouping can otherwise cause. See appendDroppedWeakSpotQuestions.
      reply: appendDroppedWeakSpotQuestions(parsed.reply.trim(), targets, suggestions),
      suggestions,
    };
  });
}
