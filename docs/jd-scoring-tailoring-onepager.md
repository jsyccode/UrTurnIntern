# My Part, in One Page — JD Parsing · Scoring · AI Tailoring

*The quick-skim version. Full detail is in
[jd-scoring-tailoring-architecture.md](InternshipTracker/docs/jd-scoring-tailoring-architecture.md).*

---

## What I built

Three AI features that help a candidate tune their résumé for a specific internship — all on
**Gemini's free tier**, all on the backend (the browser never calls the AI directly):

```
  Job posting ──▶ 1. JD PARSING ──▶ 2. SCORING ──▶ 3. AI TAILORING ──▶ re-score ↺
                  (structure it)   (grade 0–100)   (improve it, honestly)
```

1. **JD Parsing** — reads a pasted job description and turns it into a clean, split-up list of
   requirements (must-have vs nice-to-have, with evidence quotes).
2. **Scoring** — an AI "judge" grades the résumé against each requirement as **met / partial /
   missing**, and deterministic code turns that into a 0–100 fit score with a full breakdown.
3. **AI Tailoring** — a chat assistant that rewrites weak bullets to *genuinely* raise the score,
   and refuses to invent experience — it asks the user instead.

## How the pieces connect

- Parsing's output (**requirements**) is what Scoring grades against.
- Scoring's output (**weak spots**) is what Tailoring tries to fix.
- After a tailoring edit, the résumé is **re-scored** — closing the loop.
- All three share one **AI gateway** that serializes calls, spaces them out, and tracks the daily
  budget so we survive the free tier.

## The headline engineering ideas

| Principle | What it means |
|---|---|
| **One AI call per action** | The free tier limits *requests per day*, so scoring and tailoring each spend exactly one call — with heavy reasoning packed inside it. |
| **Deterministic except one judgment** | The AI only decides met/partial/missing. All weighting, grouping, and scoring maths is plain, testable code. |
| **The AI is judged, not trusted** | Hallucination guards + evidence grounding override the model when it invents evidence or credits a skill to a degree line. |
| **The user has the final say** | Their "I have this / not mine" decisions override the AI, and their explicit claims are treated as truth by the tailor. |
| **Stable scores** | Re-scoring an unchanged résumé returns the *identical* number, because verdicts are cached by content — not by freezing anything. |

## By the numbers

- **~2,860 lines** of backend TypeScript across **17 core files**.
- **5 database tables** (job requirements, résumés, verdict cache, user decisions, daily usage).
- **3 Gemini model buckets** tuned for cost vs. latency vs. quality.
- **1 shared AI gateway** every call routes through.

---

*Want the deep version — every file, the data-flow diagrams, and the dependency map? See
[jd-scoring-tailoring-architecture.md](InternshipTracker/docs/jd-scoring-tailoring-architecture.md).*
