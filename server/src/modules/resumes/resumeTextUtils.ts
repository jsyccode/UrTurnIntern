// Small text-normalisation helpers shared by the résumé match/tailor services
// (llmMatchService, tailorChatService) so evidence snippets can be compared
// against résumé text despite punctuation/spacing/case drift.

// Strip to alphanumeric words so a snippet matches the résumé despite punctuation/spacing drift.
export function stripToWords(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, " ").replace(/\s+/g, " ").trim();
}
