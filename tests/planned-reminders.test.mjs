import test from 'node:test';
import assert from 'node:assert/strict';
import { plannedReminders, normalizeReminderPreferences } from '../src/lib/notifications/planned-reminders.ts';

const day = '2026-12-10';
const now = (h, m = 0) => new Date(2026, 11, 10, h, m);
const task = (patch = {}) => ({ id: 'a', title: 'Write report', scheduledDateKey: day, scheduledStart: '10:00', expectedDurationMinutes: 30, createdAt: now(8).toISOString(), ...patch });
const reminders = (h, m = 0, patch = {}, logs = {}, prefs = {}, active) => plannedReminders({ a: task(patch) }, logs, now(h, m), active, prefs);

test('scheduled work has a heads-up, start prompt, and completion follow-up', () => {
  assert.equal(reminders(9, 49).length, 0);
  assert.match(reminders(9, 50)[0].id, /:soon$/);
  assert.match(reminders(10)[0].id, /:start$/);
  assert.match(reminders(10, 44)[0].id, /:start$/);
  assert.match(reminders(10, 45)[0].id, /:finish$/);
});

test('catch-up returns only the latest task stage and check-in window', () => {
  assert.deepEqual(reminders(21).map((r) => r.id.split(':').at(-1)), ['20', 'finish']);
});

test('completed, archived, inbox and other-day tasks produce no prompts', () => {
  const logs = { l: { taskId: 'a', status: 'completed', dateKey: day } };
  assert.equal(reminders(21, 0, {}, logs).length, 0);
  for (const patch of [{ archived: true }, { inboxed: true }, { scheduledDateKey: '2026-12-11' }, { scheduledDateKey: '2026-12-09' }]) {
    assert.equal(reminders(21, 0, patch).length, 0);
  }
});

test('a running task gets no extra reminders and started work gets no start prompt', () => {
  assert.equal(reminders(21, 0, {}, {}, {}, 'a').length, 0);
  const logs = { l: { taskId: 'a', status: 'running', dateKey: day, startedAt: now(10).toISOString() } };
  assert.equal(reminders(10, 15, {}, logs).length, 0);
  assert.match(reminders(10, 45, {}, logs)[0].id, /:finish$/);
});

test('tasks without a time get midday, afternoon and evening check-ins', () => {
  const patch = { scheduledStart: null };
  assert.equal(reminders(11, 59, patch).length, 0);
  for (const hour of [12, 17, 20]) assert.match(reminders(hour, 0, patch)[0].id, new RegExp(`:review:${hour}$`));
  assert.equal(reminders(12, 0, { scheduledStart: '16:00' }).length, 0);
});

test('each notification group can be disabled independently', () => {
  assert.equal(reminders(9, 50, {}, {}, { soon: false }).length, 0);
  assert.equal(reminders(10, 0, {}, {}, { start: false }).length, 0);
  assert.equal(reminders(10, 45, {}, {}, { finish: false }).length, 0);
  assert.deepEqual(reminders(20, 0, {}, {}, { checkin: false }).map((r) => r.id.split(':').at(-1)), ['finish']);
  assert.deepEqual(reminders(20, 0, {}, {}, { finish: false }).map((r) => r.id.split(':').at(-1)), ['20']);
});

test('remote preferences accept booleans for known groups only', () => {
  assert.deepEqual(normalizeReminderPreferences({ finish: false, start: true, soon: 'false', surprise: false }), { start: true, finish: false });
  assert.deepEqual(normalizeReminderPreferences(null), {});
});
