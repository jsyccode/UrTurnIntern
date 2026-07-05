import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
  PORT: z.coerce.number().default(8000),
  CORS_ORIGIN: z.string().url().default("http://localhost:3000"),
  SUPABASE_URL: z.string().url(),
  SUPABASE_PUBLISHABLE_KEY: z.string().min(1),
  SUPABASE_SECRET_KEY: z.string().min(1),
  // AI Resume Builder. Optional so non-AI development still boots; AI services
  // throw a clear error at call time if GEMINI_API_KEY is missing.
  GEMINI_API_KEY: z.preprocess((v) => (v === '' ? undefined : v), z.string().min(1).optional()),
  // Used for JD parsing and the résumé↔JD judge (the judge needs a thinking model). gemini-3.5-flash
  // is free-tier eligible and has its own quota bucket, separate from GEMINI_MODEL's. NOTE: Gemini 3
  // models take thinkingLevel (LOW/MEDIUM/HIGH), NOT the 2.5-era thinkingBudget — see llmMatchService.
  GEMINI_PARSE_MODEL: z.string().min(1).default("gemini-3.5-flash"),
  // ── Per-call reasoning depth (minimal|low|medium|high) ───────────────────────────────────────
  // Reasoning depth is the dominant latency lever on the Gemini 3 thinking models: HIGH is the most
  // thorough but can take tens of seconds PER CALL, and a single "analyse score" chains several
  // serialized calls (JD parse → résumé parse → judge). The quality-critical JD parse + judge default
  // MEDIUM; the cheaper structural/interactive calls (résumé parse + tailor chat) default LOW. The judge
  // runs on gemini-3.1-flash-lite (fast + high RPM); thinking is FREE on this tier (requests, not tokens,
  // are the limit) so its only cost is latency — but HIGH made the judge 504 (too slow), so MEDIUM is the ceiling.
  // Push ONE call up if its quality regresses, or down to minimal for max speed. No redeploy needed.
  // All four resolve through modules/ai/thinkingLevel.ts.
  GEMINI_PARSE_THINKING_LEVEL: z.enum(["minimal", "low", "medium", "high"]).default("medium"), // JD parse
  // Résumé↔JD scorer (llmMatchService) — this IS the live scoring system, so it's the highest-value
  // knob. Default MEDIUM: the judge runs on gemini-3.1-flash-lite (see GEMINI_JUDGE_MODEL), which
  // regressed at LOW, so MEDIUM claws quality back — free on this tier (only latency, not quota).
  // DO NOT default HIGH: it made the judge slow enough that Google's gateway returned 504 "Gateway
  // Timeout" (its response deadline is shorter than our 90s HTTP cap). If MEDIUM ever 504s too, drop to LOW.
  GEMINI_JUDGE_THINKING_LEVEL: z.enum(["minimal", "low", "medium", "high"]).default("medium"),
  GEMINI_RESUME_PARSE_THINKING_LEVEL: z.enum(["minimal", "low", "medium", "high"]).default("low"), // résumé parse
  GEMINI_TAILOR_THINKING_LEVEL: z.enum(["minimal", "low", "medium", "high"]).default("low"), // tailoring chat
  // Used for resume parsing, tailoring suggestions, and the tailoring chat. gemini-3.1-flash-lite (GA
  // 2026-05-07, free tier ~30 RPM / 1M TPM) is the cheapest live model and has its own bucket,
  // separate from GEMINI_PARSE_MODEL. Use the GA id, NOT gemini-3.1-flash-lite-preview (retires 2026-07-09).
  GEMINI_MODEL: z.string().min(1).default("gemini-3.1-flash-lite"),
  // Model for the résumé↔JD judge (llmMatchService), split OFF GEMINI_PARSE_MODEL so it can differ from
  // JD parse; the value is folded into the verdict cache hash, so any swap auto-invalidates old scores.
  // Defaults to gemini-3.1-flash-lite: gemini-3.5-flash kept hitting the free tier's per-MINUTE request
  // limit under auto-rescore bursts (its RPM is low, and it shares that bucket with JD parse), surfacing
  // as "Too Many Requests". flash-lite has ~3× the RPM and a 1000/day bucket, so it absorbs the burst;
  // it regressed at LOW thinking before, so it's paired with MEDIUM above (free quality — only latency).
  // Point back at gemini-3.5-flash (and drop thinking) only if flash-lite@MEDIUM verdicts prove worse.
  GEMINI_JUDGE_MODEL: z.string().min(1).default("gemini-3.1-flash-lite"),
  // ── Free-tier request governor (see modules/ai/aiGateway.ts) ─────────────────────────────────
  // Soft daily caps per model bucket — courtesy guards so the UI can show "N actions left" and we
  // fail fast instead of burning a doomed call. Real enforcement is still the API's 429; if the
  // true limit is lower, the first per-day 429 marks the bucket exhausted and corrects the count.
  // Numbers shift — verify at https://ai.google.dev/gemini-api/docs/rate-limits.
  GEMINI_DAILY_CAP: z.coerce.number().int().positive().default(1000), // GEMINI_MODEL (3.1-flash-lite)
  GEMINI_PARSE_DAILY_CAP: z.coerce.number().int().positive().default(200), // GEMINI_PARSE_MODEL (3.5-flash)
  // Minimum spacing between AI calls (serialized) to stay under the per-minute request limit.
  GEMINI_MIN_SPACING_MS: z.coerce.number().int().nonnegative().default(6000),
  // Explicit per-request HTTP timeout (ms) for every Gemini call. Without this the SDK falls back to
  // undici's silent 300s default, so a stalled call hangs a full 5 min before failing. 90s gives the
  // (now lighter) models ample headroom while capping a stall; withAiRetry retries a timeout once.
  GEMINI_REQUEST_TIMEOUT_MS: z.coerce.number().int().positive().default(90000),
  // Google Calendar (Phase 2). Optional so the app boots without Google
  // configured; the googleCalendar module returns a clear error if used unset.
  GOOGLE_CLIENT_ID: z.preprocess((v) => (v === '' ? undefined : v), z.string().min(1).optional()),
  GOOGLE_CLIENT_SECRET: z.preprocess((v) => (v === '' ? undefined : v), z.string().min(1).optional()),
  GOOGLE_REDIRECT_URI: z.preprocess((v) => (v === '' ? undefined : v), z.string().url().optional()),
  CLIENT_APP_URL: z.string().url().default("http://localhost:3000"),
  TOKEN_ENCRYPTION_KEY: z.preprocess((v) => (v === '' ? undefined : v), z.string().min(1).optional()),
});

export const env = envSchema.parse(process.env);
