// Pure helpers for interview conflict detection. No DB or network access here,
// so the overlap logic can be unit-tested in isolation (see conflictUtils.test).

export type TimeInterval = { start: string; end: string };

// Default interview length when the user didn't enter an end time. The app is
// Singapore-only and these are interviews, so a 1-hour window is a sensible
// default for both the conflict check and the Google push.
export const DEFAULT_INTERVIEW_MS = 60 * 60 * 1000;

// The end instant for an event: its own end if set, else start + default length.
export function resolveEnd(startIso: string, endIso: string | null): string {
  if (endIso) return endIso;
  return new Date(new Date(startIso).getTime() + DEFAULT_INTERVIEW_MS).toISOString();
}

// Two half-open intervals [aStart,aEnd) and [bStart,bEnd) overlap iff each
// starts strictly before the other ends. Touching edges (a.end === b.start) do
// NOT count as a clash — back-to-back interviews are fine.
export function intervalsOverlap(
  aStart: string,
  aEnd: string,
  bStart: string,
  bEnd: string
): boolean {
  return new Date(aStart) < new Date(bEnd) && new Date(bStart) < new Date(aEnd);
}

// The subset of `intervals` that overlap the proposed [start, end) window.
export function findOverlaps<T extends TimeInterval>(
  proposedStart: string,
  proposedEnd: string,
  intervals: T[]
): T[] {
  return intervals.filter((i) =>
    intervalsOverlap(proposedStart, proposedEnd, i.start, i.end)
  );
}
