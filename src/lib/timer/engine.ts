/**
 * §4.1 — The timer engine is timestamp-based, never counter-based.
 *
 * Elapsed time is ALWAYS computed from absolute start/stop timestamps,
 * recalculated fresh whenever the UI needs it (render, visibility change,
 * foreground). This makes the timer immune to JS suspension: backgrounded
 * tabs, lock screens, and throttled intervals cannot lose time.
 *
 * Pause/resume is modelled as segments: pausing closes the open segment,
 * resuming opens a new one. The paused gap is excluded because it sits
 * between segments, not inside one.
 */
import type { Log, TimerSegment } from '@/types';

/** Elapsed milliseconds for a running timer (never negative). */
export function elapsedMs(startedAtEpochMs: number, now: number = Date.now()): number {
  return Math.max(0, now - startedAtEpochMs);
}

/** Elapsed seconds (floored) — the unit stored on logs. */
export function elapsedSeconds(startedAtEpochMs: number, now: number = Date.now()): number {
  return Math.floor(elapsedMs(startedAtEpochMs, now) / 1000);
}

/** Normalise any log (old or new) to its segment list. */
export function timerSegments(log: Pick<Log, 'startedAt' | 'completedAt' | 'segments'>): TimerSegment[] {
  if (log.segments?.length) return log.segments;
  if (!log.startedAt) return [];
  return [{ startedAt: log.startedAt, endedAt: log.completedAt }];
}

/** Sum segment durations; an open segment runs to `now`. */
export function segmentsSeconds(segments: TimerSegment[], now: number = Date.now()): number {
  let total = 0;
  for (const segment of segments) {
    const start = Date.parse(segment.startedAt);
    if (Number.isNaN(start)) continue;
    const end = segment.endedAt ? Date.parse(segment.endedAt) : now;
    if (Number.isNaN(end)) continue;
    total += Math.max(0, end - start);
  }
  return Math.floor(total / 1000);
}

/** Elapsed seconds for a log, from its segments or (for old logs) its span. */
export function logElapsedSeconds(
  log: Pick<Log, 'startedAt' | 'completedAt' | 'segments'>,
  now: number = Date.now(),
): number {
  if (log.segments?.length) return segmentsSeconds(log.segments, now);
  if (!log.startedAt) return 0;
  const start = Date.parse(log.startedAt);
  if (Number.isNaN(start)) return 0;
  const end = log.completedAt ? Date.parse(log.completedAt) : now;
  if (Number.isNaN(end)) return 0;
  return Math.max(0, Math.floor((end - start) / 1000));
}

/** True when the running log's last segment is closed — i.e. paused. */
export function isPausedLog(log: Pick<Log, 'status' | 'segments'>): boolean {
  if (log.status !== 'running' || !log.segments?.length) return false;
  return log.segments[log.segments.length - 1].endedAt != null;
}

/** Close the open segment at `atIso` (no-op when already paused). */
export function pauseSegments(segments: TimerSegment[], atIso: string): TimerSegment[] {
  if (!segments.length) return segments;
  const last = segments[segments.length - 1];
  if (last.endedAt) return segments;
  return [...segments.slice(0, -1), { ...last, endedAt: atIso }];
}

/** Append a fresh open segment at `atIso`. */
export function resumeSegments(segments: TimerSegment[], atIso: string): TimerSegment[] {
  return [...segments, { startedAt: atIso, endedAt: null }];
}

/** Close the open segment (if any) — used on completion/abandon. */
export function closeSegments(segments: TimerSegment[], atIso: string): TimerSegment[] {
  return pauseSegments(segments, atIso);
}
