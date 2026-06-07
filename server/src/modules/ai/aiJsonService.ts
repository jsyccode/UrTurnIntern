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
