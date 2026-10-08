import test from 'node:test';
import assert from 'node:assert/strict';
import { createdDay, inScope, logsInScope, notesInScope, tasksForDay, tasksForLater, weekScope } from '../src/lib/date-scope.ts';

const today = '2026-12-10';
const task = (id, day, patch = {}) => ({ id, title: id, scheduledDateKey: day, scheduledStart: null, archived: false, inboxed: false, createdAt: new Date(2026, 11, 10, 9).toISOString(), ...patch });
const record = (items) => Object.fromEntries(items.map((item) => [item.id, item]));

test('day pickers exclude older, future, unscheduled and archived tasks', () => {
  const tasks = record([task('today', today), task('old', '2026-11-01'), task('future', '2026-12-11'), task('later', null, { inboxed: true }), task('archived', today, { archived: true })]);
  assert.deepEqual(tasksForDay(tasks, {}, today).map((item) => item.id), ['today']);
  assert.deepEqual(tasksForDay(tasks, {}, '2026-11-01').map((item) => item.id), ['old']);
  assert.deepEqual(tasksForDay(tasks, {}, '2026-12-11').map((item) => item.id), ['future']);
});

test('a task worked on today is linkable today even if its planned date differs', () => {
  const tasks = record([task('worked', '2026-11-01'), task('old-only', '2026-11-01')]);
  const logs = record([{ id: 'current-log', taskId: 'worked', dateKey: today, status: 'completed' }, { id: 'old-log', taskId: 'old-only', dateKey: '2026-11-01', status: 'completed' }]);
  assert.deepEqual(tasksForDay(tasks, logs, today).map((item) => item.id), ['worked']);
});

test('legacy undated tasks belong to their capture day, not every new Today', () => {
  const oldDate = new Date(2026, 10, 1, 9).toISOString();
  const tasks = record([task('legacy-old', null, { createdAt: oldDate }), task('legacy-new', null), task('later', null, { inboxed: true })]);
  assert.deepEqual(tasksForDay(tasks, {}, today).map((item) => item.id), ['legacy-new']);
  assert.deepEqual(tasksForDay(tasks, {}, '2026-11-01').map((item) => item.id), ['legacy-old']);
  assert.deepEqual(new Set(tasksForLater(tasks, {}, today).map((item) => item.id)), new Set(['legacy-old', 'later']));
  const logs = record([{ id: 'done', taskId: 'legacy-old', dateKey: '2026-11-01', status: 'completed' }]);
  assert.deepEqual(tasksForLater(tasks, logs, today).map((item) => item.id), ['later']);
});

test('legacy undated work logged today does not duplicate into For later', () => {
  const tasks = record([task('legacy', null, { createdAt: new Date(2026, 10, 1).toISOString() })]);
  const logs = record([{ id: 'work', taskId: 'legacy', dateKey: today, status: 'abandoned' }]);
  assert.equal(tasksForDay(tasks, logs, today).length, 1);
  assert.equal(tasksForLater(tasks, logs, today).length, 0);
});

test('an imported undated task with old logs does not become new work because its creation date was restored today', () => {
  const tasks = record([task('imported', null)]);
  const logs = record([{ id: 'old', taskId: 'imported', dateKey: '2026-11-01', status: 'abandoned' }]);
  assert.equal(tasksForDay(tasks, logs, today).length, 0);
  assert.equal(tasksForLater(tasks, logs, today).length, 1);
  assert.equal(tasksForDay(tasks, logs, '2026-11-01').length, 1);
});

test('week scopes use Monday through Sunday, including year and daylight-saving boundaries', () => {
  assert.deepEqual(weekScope('2026-12-13'), { start: '2026-12-07', end: '2026-12-13' });
  assert.deepEqual(weekScope('2026-12-14'), { start: '2026-12-14', end: '2026-12-20' });
  assert.deepEqual(weekScope('2026-12-31'), { start: '2026-12-28', end: '2027-01-03' });
  assert.deepEqual(weekScope('2026-03-29'), { start: '2026-03-23', end: '2026-03-29' });
});

test('notes use their filed day and logs use their recorded day; linked task dates cannot broaden the scope', () => {
  const scope = weekScope(today);
  const notes = record([{ id: 'current', dateKey: today, taskDateKey: '2026-11-01', createdAt: '2026-12-10T12:00:00Z' }, { id: 'historic', dateKey: '2026-11-01', taskDateKey: today, createdAt: '2026-11-01T12:00:00Z' }]);
  const logs = record([{ id: 'current', dateKey: today }, { id: 'last-week', dateKey: '2026-12-06' }, { id: 'next-week', dateKey: '2026-12-14' }, { id: 'invalid', dateKey: '' }]);
  assert.deepEqual(notesInScope(notes, scope).map((item) => item.id), ['current']);
  assert.deepEqual(logsInScope(logs, scope).map((item) => item.id), ['current']);
  assert.equal(inScope('2026-12-07', scope), true);
  assert.equal(inScope('2026-12-13', scope), true);
});

test('timestamp bucketing follows the device local date rather than slicing UTC text', () => {
  assert.equal(createdDay(new Date(2026, 11, 10, 0, 15).toISOString()), today);
  assert.equal(createdDay('invalid'), null);
});
