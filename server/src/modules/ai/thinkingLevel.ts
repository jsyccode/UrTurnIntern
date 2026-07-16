// ─── Shared reasoning-depth resolver ─────────────────────────────────────────
// Maps our lowercase env value (minimal|low|medium|high) to the SDK's ThinkingLevel enum. Reasoning
// depth is the dominant latency lever on the Gemini 3 thinking models: HIGH is the most thorough but
// can take tens of seconds per call; MEDIUM is the practical default; minimal/low are fastest with
// more risk of dropped detail. Every governed call resolves its level through here so the four
// GEMINI_*_THINKING_LEVEL env knobs stay consistent (see config/env.ts). Gemini 3 uses thinkingLevel,
// NOT the 2.5-era thinkingBudget — setting both errors.
import { ThinkingLevel } from "@google/genai";

const LEVELS = {
  minimal: ThinkingLevel.MINIMAL,
  low: ThinkingLevel.LOW,
  medium: ThinkingLevel.MEDIUM,
  high: ThinkingLevel.HIGH,
} as const;

export type ThinkingLevelName = keyof typeof LEVELS;

export function thinkingLevel(name: ThinkingLevelName): ThinkingLevel {
  return LEVELS[name];
}
