import test from 'node:test';
import assert from 'node:assert/strict';
import { stepMinutes, leafSteps, toggleStep, normalizeSteps, normalizeAvailability } from '../src/lib/planning.ts';
import { closeSegments, pauseSegments, resumeSegments, segmentsSeconds } from '../src/lib/timer/engine.ts';

const steps = [
  { id: 'parent', title: 'Parent', minutes: 20, done: false },
  { id: 'a', parentId: 'parent', title: 'First', minutes: 5, done: false },
  { id: 'b', parentId: 'parent', title: 'Second', minutes: 10, done: false },
  { id: 'last', title: 'Last', minutes: 5, done: false },
];

test('nested estimates count each minute once and progress counts actionable leaves', () => {
  assert.equal(stepMinutes(steps), 20);
  assert.deepEqual(leafSteps(steps).map((s) => s.id), ['a', 'b', 'last']);
});

test('checking children completes their parent; reopening one preserves other progress', () => {
  const first = toggleStep(steps, 'a');
  assert.equal(first[0].done, false);
  const completed = toggleStep(first, 'b');
  assert.equal(completed[0].done, true);
  const reopened = toggleStep(completed, 'a');
  assert.equal(reopened[0].done, false);
  assert.equal(reopened[2].done, true);
  assert.equal(steps[1].done, false);
});

test('toggling a parent updates its children but leaves other tasks alone', () => {
  assert.deepEqual(toggleStep(steps, 'parent').map((s) => s.done), [true, true, true, false]);
});

test('remote steps reject duplicate IDs, invalid estimates and cyclic ancestry', () => {
  const normalized = normalizeSteps([
    { id: 'a', title: 'A', minutes: -4, parentId: 'b' },
    { id: 'b', title: 'B', minutes: 10, parentId: 'a' },
    { id: 'a', title: 'Duplicate' },
    { id: 'c', title: 'C', minutes: Infinity, parentId: 'c' },
  ]);
  assert.equal(normalized.length, 3);
  assert.equal(normalized[0].parentId, null);
  assert.equal(normalized[2].parentId, null);
  assert.equal(normalized[0].minutes, null);
  assert.equal(stepMinutes(normalized), 10);
  assert.deepEqual(normalizeSteps(undefined), []);
});

test('availability supports zero time and rejects invalid remote values', () => {
  assert.deepEqual(normalizeAvailability({ '2026-12-10': 0, '2026-12-11': 60, invalid: 90, '2026-12-12': -1, '2026-12-13': 2000 }), { '2026-12-10': 0, '2026-12-11': 60 });
});

test('pause and refresh preserve elapsed time without counting the paused gap', () => {
  const initial = [{ startedAt: '2026-12-10T10:00:00.000Z', endedAt: null }];
  const paused = pauseSegments(initial, '2026-12-10T10:05:00.000Z');
  const restored = JSON.parse(JSON.stringify(paused));
  const resumed = resumeSegments(restored, '2026-12-10T10:15:00.000Z');
  const finished = closeSegments(resumed, '2026-12-10T10:20:00.000Z');
  assert.equal(segmentsSeconds(finished), 600);
  assert.equal(initial[0].endedAt, null);
});
