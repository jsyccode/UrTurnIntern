import type { z } from "zod";

// Thrown when the AI's response parsed as valid JSON but doesn't match the shape we require. It is
// DELIBERATELY distinct from a request-body ZodError: the central error handler maps a ZodError to
// "Invalid request body" (a 400 blaming the client), which is wrong when it was the MODEL that
// fumbled the format. Surfacing this instead lets the handler report an honest "the AI returned an
// unexpected format — try again" (a 502) rather than pointing the finger at the user's request.
export class AiFormatError extends Error {
  readonly detail: string | undefined;
  constructor(label: string, detail?: string) {
    super(`The AI returned an unexpected ${label} response. Please try again.`);
    this.name = "AiFormatError";
    this.detail = detail;
  }
}

// Validate an AI response against `schema`, throwing an AiFormatError (never a raw ZodError) on a
// shape mismatch. Use this for every schema check on MODEL output so a bad AI response is classified
// as an AI failure, not a bad client request.
export function parseAiResponse<S extends z.ZodTypeAny>(
  schema: S,
  data: unknown,
  label: string
): z.infer<S> {
  const result = schema.safeParse(data);
  if (!result.success) {
    throw new AiFormatError(label, result.error.message.slice(0, 300));
  }
  return result.data;
}

export function parseAiJson(content: string): unknown {
  const trimmed = content.trim();

  try {
    return JSON.parse(trimmed);
  } catch {
    const extracted = extractJsonObject(trimmed);
    if (!extracted) throw new Error("AI did not return valid JSON");
    try {
      return JSON.parse(extracted);
    } catch {
      throw new Error("AI did not return valid JSON");
    }
  }
}

function extractJsonObject(content: string) {
  const unfenced = content
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  const start = unfenced.indexOf("{");
  const end = unfenced.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) return null;

  return unfenced.slice(start, end + 1);
}
