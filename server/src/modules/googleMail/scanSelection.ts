// Gmail search returns results newest-first. Given that list of candidate ids
// and the set already recorded as scanned, return the leading run of ids NOT
// yet scanned, stopping at the first one that is — everything behind it is
// older and was necessarily covered by an earlier scan. This is what lets a
// steady-state scan do ~1 API call instead of re-walking the whole window.
export function selectUnseenMessages(candidateIds: string[], seenIds: Set<string>): string[] {
  const result: string[] = [];
  for (const id of candidateIds) {
    if (seenIds.has(id)) break;
    result.push(id);
  }
  return result;
}
