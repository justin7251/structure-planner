// Native Chrome DevTools workflow checks; uses an isolated temporary browser profile.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';

const base = process.env.PLANNER_BASE_URL || 'http://localhost:3000';
const binary = process.env.CHROME_PATH || ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync);
if (!binary) throw new Error('Set CHROME_PATH to a Chrome or Edge executable.');
const profile = await mkdtemp(path.join(tmpdir(), 'planner-browser-'));
const browser = spawn(binary, ['--headless', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { windowsHide: true, stdio: 'ignore' });
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let socket;
try {
  let port;
  for (let i = 0; i < 100; i++) {
    try { port = Number((await readFile(path.join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); break; } catch { await delay(100); }
  }
  assert.ok(port, 'Headless browser starts');
  const page = await (await fetch(`http://127.0.0.1:${port}/json/new?${base}`, { method: 'PUT' })).json();
  socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  const pending = new Map(); let id = 0;
  const errors = [];
  socket.addEventListener('message', (event) => {
    const data = JSON.parse(event.data);
    if (data.id) { const waiter = pending.get(data.id); pending.delete(data.id); if (data.error) waiter?.reject(new Error(data.error.message)); else waiter?.resolve(data.result); }
    if (data.method === 'Runtime.exceptionThrown') errors.push(data.params.exceptionDetails.text);
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => { const current = ++id; pending.set(current, { resolve, reject }); socket.send(JSON.stringify({ id: current, method, params })); });
  const evaluate = async (expression) => {
    const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
    return result.result.value;
  };
  const waitFor = async (expression) => { for (let i = 0; i < 200; i++) { if (await evaluate(expression)) return; await delay(150); } throw new Error(`Timed out: ${expression}`); };
  const click = async (selector) => { await waitFor(`!!document.querySelector(${JSON.stringify(selector)})`); await evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`); await delay(250); };
  const textClick = async (text) => { const lookup = `Array.from((document.querySelector('[role="dialog"][data-state="open"]')||document).querySelectorAll('button')).find(b=>b.textContent.trim().toLowerCase()===${JSON.stringify(text.toLowerCase())})`; await waitFor(`!!(${lookup})`); await evaluate(`(${lookup}).click()`); await delay(250); };
  const fill = async (selector, value) => { await evaluate(`(()=>{const el=document.querySelector(${JSON.stringify(selector)});if(!el)throw new Error('Missing field');const proto=el.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(el,${JSON.stringify(value)});el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));})()`); await delay(100); };
  const persisted = () => evaluate(`JSON.parse(localStorage.getItem('structure-planner-v1')).state`);
  await send('Runtime.enable'); await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await send('Page.navigate', { url: base });
  await waitFor(`location.origin===${JSON.stringify(new URL(base).origin)} && document.readyState==='complete'`);
  await evaluate(`localStorage.setItem('structure-planner-v1',JSON.stringify({version:10,state:{hasEnteredApp:true,seededAt:new Date().toISOString(),activeTab:'week',tasks:{},logs:{},notes:{}}}))`);
  await send('Page.reload');
  await waitFor(`!!document.querySelector('[data-testid="week-planner"]') && document.body.innerText.includes('Your tasks')`);
  assert.equal(await evaluate(`document.querySelectorAll('[aria-label="Primary"] button').length`), 3);
  assert.equal(await evaluate(`document.querySelector('h1').textContent`), 'Today');
  assert.equal(await evaluate(`!!document.querySelector('[data-testid="tab-inbox"]')`), false);
  assert.equal(await evaluate(`!!document.querySelector('[data-testid="finished-tasks"]')`), false, 'An empty finished section does not take up task space');
  assert.ok(await evaluate(`!document.body.innerText.includes('MIT') && !document.body.innerText.includes('LIT') && !document.body.innerText.includes('Inbox')`));
  assert.equal(await evaluate(`!!document.querySelector('[data-testid="weekly-timeline"]')`), false, 'Timeline opens only when requested');
  assert.ok(await evaluate(`!!document.querySelector('[data-testid="weekly-view-timeline"]')`), 'Timeline has its own top-level view');
  assert.equal(await evaluate(`!!document.querySelector('#day-availability')`), false, 'Weekly has no daily time-budget panel');
  assert.equal(Object.keys((await persisted()).tasks).length, 0);
  console.log('PASS three simple destinations, Today landing and hidden extra planning');
  await mkdir('.planner-check', { recursive: true });
  const emptyScreenshot = await send('Page.captureScreenshot', { format: 'png' });
  await writeFile('.planner-check/today-empty.png', Buffer.from(emptyScreenshot.data, 'base64'));

  await click('[data-testid="fab-add-task"]');
  const overlay = await evaluate(`(()=>{const r=document.querySelector('[data-testid="task-form-sheet"]').getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height};})()`);
  assert.ok(overlay.x >= 15 && overlay.y > 0 && overlay.w <= 448 && overlay.h < 844);
  await fill('#task-title', 'Quick workflow check');
  assert.equal(await evaluate(`document.querySelector('[aria-label="When to do it"] button[aria-pressed="true"]').textContent`), 'Today');
  assert.ok(await evaluate(`document.querySelector('#block-minutes').getBoundingClientRect().top > document.querySelector('#task-scheduled').getBoundingClientRect().bottom`), 'Duration is visible below the start-time switch');
  await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 844, deviceScaleFactor: 1, mobile: true });
  assert.ok(await evaluate(`(() => {
    const input = document.querySelector('#block-minutes');
    const group = input.closest('[aria-label="Duration controls"]');
    const row = group.parentElement.getBoundingClientRect();
    const controls = [...group.querySelectorAll('input, summary')].map(el => el.getBoundingClientRect());
    const center = (rect) => rect.top + rect.height / 2;
    return controls.length === 2 && controls.every(rect => center(rect) === center(controls[0]) && rect.right <= row.right);
  })()`), 'The duration field and preset menu fit on one row at 320px');
  assert.ok(await evaluate(`(() => {
    const input = document.querySelector('#block-minutes');
    return getComputedStyle(input).textAlign === 'right' &&
      getComputedStyle(input.nextElementSibling).paddingLeft === '4px';
  })()`), 'The duration number sits next to its unit');
  await click('summary[aria-label="Duration presets"]');
  await textClick('1 hour');
  assert.equal(await evaluate(`document.querySelector('summary[aria-label="Duration presets"]').parentElement.open`), false);
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await textClick('Add task');
  await waitFor(`document.body.textContent.includes('Quick workflow check')`);
  assert.equal(Object.values((await persisted()).tasks)[0].planningMode, 'quick');
  assert.equal(Object.values((await persisted()).tasks)[0].expectedDurationMinutes, 60);
  assert.equal(Object.values((await persisted()).tasks)[0].scheduledDateKey, new Date().toLocaleDateString('en-CA'));
  assert.equal(Object.values((await persisted()).tasks)[0].inboxed, false);
  console.log('PASS Add puts a title-only task straight onto Today');
  const readyScreenshot = await send('Page.captureScreenshot', { format: 'png' });
  await writeFile('.planner-check/today-ready.png', Buffer.from(readyScreenshot.data, 'base64'));

  await click('[data-testid="tab-week"]');
  await click('[data-testid="fab-add-task"]');
  await textClick('Today');
  assert.ok(await evaluate(`!!document.querySelector('#task-title + [data-testid="importance-toggle"]')`), 'Quick Add shows the importance star next to the task name');
  await click('[data-testid="task-scheduled-switch"]');
  await fill('[data-testid="task-time-input"]', '14:15');
  await evaluate(`void (window.taskFormLayout = {
    title: document.querySelector('#task-title'),
    time: document.querySelector('[data-testid="task-time-input"]'),
    top: document.querySelector('[data-testid="task-form-sheet"]').getBoundingClientRect().top
  })`);
  const taskFormLayoutIsStable = `window.taskFormLayout.title === document.querySelector('#task-title')
    && window.taskFormLayout.time === document.querySelector('[data-testid="task-time-input"]')
    && window.taskFormLayout.top === document.querySelector('[data-testid="task-form-sheet"]').getBoundingClientRect().top`;
  await click('[data-testid="task-more-options"] > summary');
  assert.ok(await evaluate(taskFormLayoutIsStable), 'More options preserves the widget position and existing inputs');
  assert.equal(await evaluate(`!!document.querySelector('#task-outcome')`), false, 'More options does not open the steps editor');
  assert.ok(await evaluate(`['day-chips', 'repeat-chips', 'task-detail-input'].every(id => document.querySelector('[data-testid="' + id + '"]').getClientRects().length)`), 'More options reveals day, repeat and details');
  assert.equal(await evaluate(`document.querySelector('[data-testid="task-form-sheet"]').innerText.includes('Any day')`), false);
  await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 844, deviceScaleFactor: 1, mobile: true });
  await click('[data-testid="day-chip-pick"]');
  assert.ok(await evaluate(`(() => {
    const group = document.querySelector('[data-testid="day-chips"]');
    const button = group.querySelector('button').getBoundingClientRect();
    const field = group.querySelector('input[type="date"]').getBoundingClientRect();
    return field.top === button.top && field.left >= button.right && field.right <= group.getBoundingClientRect().right;
  })()`), 'The date input opens alongside Pick a date at 320px');
  await textClick('Today');
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await click('[data-testid="task-more-options"] > summary');
  await click('[data-testid="form-header"] button[aria-label="Change color"]');
  assert.ok(await evaluate(`!!document.querySelector('[data-testid="color-picker"] button')`), 'Color choices open from the header with More options closed');
  await click('[data-testid="color-panel-done"]');
  await click('[data-testid="form-header"] button[aria-label="Change icon"]');
  assert.ok(await evaluate(`!!document.querySelector('[data-testid="icon-picker"] button')`), 'Icon choices open from the header');
  await click('[data-testid="icon-panel-done"]');
  await textClick('Make smaller steps');
  assert.ok(await evaluate(taskFormLayoutIsStable), 'Make smaller steps preserves the widget position and existing inputs');
  assert.equal(await evaluate(`document.querySelector('[data-testid="task-time-input"]').value`), '14:15', 'The start time survives opening the planning form');
  await click('[data-testid="task-scheduled-switch"]');
  const aiHelp = `Array.from(document.querySelector('[aria-label="Task planning"]').querySelectorAll('button')).find(button => button.textContent.trim() === 'Ask AI for help')`;
  assert.equal(await evaluate(`(${aiHelp})?.disabled`), true, 'AI help is visible and its hint explains that a task title is needed');
  assert.ok(await evaluate(`document.querySelector('#task-ai-help-hint').textContent.includes('Enter a task name')`));
  await fill('[data-testid="task-title-input"]', 'Thoughtful workflow check');
  assert.equal(await evaluate(`(${aiHelp})?.disabled`), false, 'Entering a title enables AI help');
  assert.equal(await evaluate(`document.querySelector('[data-testid="task-more-options"]').open`), false);
  await fill('#task-outcome', 'A verified result');
  await click('[data-testid="task-planning-toggle"]');
  assert.equal(await evaluate(`document.querySelector('[data-testid="task-planning-toggle"]').getAttribute('aria-expanded')`), 'false');
  assert.equal(await evaluate(`!!document.querySelector('#task-outcome')`), false);
  await click('[data-testid="task-planning-toggle"]');
  assert.equal(await evaluate(`document.querySelector('#task-outcome').value`), 'A verified result');
  const important = `document.querySelector('[data-testid="importance-toggle"]').getAttribute('aria-pressed')`;
  assert.equal(await evaluate(important), 'false');
  await click('[data-testid="importance-toggle"]');
  assert.equal(await evaluate(important), 'true');
  await click('[data-testid="importance-toggle"]');
  assert.equal(await evaluate(important), 'false');
  await click('[data-testid="importance-toggle"]');
  await textClick('Add step');
  await fill('input[aria-label="Step 1"]', 'Inspect inputs');
  await fill('input[aria-label="Step 1 minutes"]', '10');
  await textClick('Add step');
  await fill('input[aria-label="Step 2"]', 'Verify result');
  await fill('input[aria-label="Step 2 minutes"]', '20');
  await click('[data-testid="task-submit"]');
  await waitFor(`!document.querySelector('[data-testid="task-form-sheet"]')`);
  const task = Object.values((await persisted()).tasks).find((t) => t.title === 'Thoughtful workflow check');
  assert.equal(task.outcome, 'A verified result'); assert.equal(task.priority, 'mit'); assert.equal(task.steps.length, 2);
  assert.equal(await evaluate(`document.body.innerText.includes('How much time do you have')`), false);
  console.log('PASS task goal, optional importance and steps without daily budget arithmetic');

  await click('button[aria-label="Start Thoughtful workflow check"]');
  await waitFor(`!!document.querySelector('[data-testid="active-timer-card"]')`);
  await click('[data-testid="active-timer-card"] input[type="checkbox"]');
  await click('[data-testid="pause-timer"]');
  await send('Page.reload');
  await waitFor(`!!document.querySelector('[data-testid="resume-timer"]')`);
  assert.equal((await persisted()).tasks[task.id].steps[0].done, true);
  await click('[data-testid="resume-timer"]');
  await click('[data-testid="active-timer-card"] input[type="checkbox"]');
  console.log('PASS step progress and paused timer survive refresh');

  await mkdir('.planner-check', { recursive: true });
  for (const width of [320, 1440]) {
    await send('Emulation.setDeviceMetricsOverride', { width, height: 844, deviceScaleFactor: 1, mobile: width < 768 });
    await delay(200);
    const layout = await evaluate(`(()=>{const timer=document.querySelector('[data-testid="active-timer-card"]').getBoundingClientRect();const actions=document.querySelector('[data-testid="fab-container"]').getBoundingClientRect();const nav=document.querySelector('[data-testid="bottom-nav"]').getBoundingClientRect();return {timerWidth:timer.width,actionsBottom:actions.bottom,timerTop:timer.top,timerBottom:timer.bottom,navTop:nav.top};})()`);
    assert.ok(layout.timerWidth <= 448 && layout.actionsBottom <= layout.timerTop + 1 && layout.timerBottom <= layout.navTop + 1, 'Timer, actions and navigation do not overlap');
    const screenshot = await send('Page.captureScreenshot', { format: 'png' });
    await writeFile(`.planner-check/active-${width}.png`, Buffer.from(screenshot.data, 'base64'));
  }
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });

  await click('[data-testid="stop-timer"]');
  await waitFor(`!!document.querySelector('#actual-result')`);
  await fill('#actual-result', 'Result verified');
  await textClick('Done');
  await waitFor(`!document.querySelector('[data-testid="active-timer-card"]')`);
  await click('[data-testid="tab-history"]');
  await waitFor(`document.body.textContent.includes('Result verified')`);
  const finished = Object.values((await persisted()).logs).find((l) => l.taskId === task.id && l.status === 'completed');
  assert.equal(finished.actualOutcome, 'Result verified'); assert.equal(finished.expectedOutcome, 'A verified result');
  const completionNotes = Object.values((await persisted()).notes).filter((note) => note.taskId === task.id && note.text === 'Result verified');
  assert.equal(completionNotes.length, 1, 'The completion note is saved as a linked task note');
  assert.equal(completionNotes[0].taskDateKey, finished.dateKey);
  console.log('PASS completion review and achievement history');

  await click('[data-testid="tab-week"]');
  await click('[data-testid="fab-add-task"]');
  await fill('#task-title', 'Partial workflow check');
  await textClick('Today');
  await textClick('Make smaller steps');
  await fill('#task-outcome', 'A finished revision');
  await textClick('Add step');
  await fill('input[aria-label="Step 1"]', 'Review revision');
  await click('[data-testid="task-submit"]');
  await waitFor(`!document.querySelector('[data-testid="task-form-sheet"]')`);
  const partialTask = Object.values((await persisted()).tasks).find((t) => t.title === 'Partial workflow check');
  await click('button[aria-label="Start Partial workflow check"]');
  await click('[data-testid="stop-timer"]');
  await waitFor(`!!document.querySelector('#actual-result')`);
  await evaluate(`document.querySelectorAll('input[name="result-status"]')[1].click()`);
  await fill('#actual-result', 'Revision started');
  await textClick('Save for next time');
  const partialLog = Object.values((await persisted()).logs).find((l) => l.taskId === partialTask.id);
  assert.equal(partialLog.status, 'abandoned'); assert.equal(partialLog.outcomeStatus, 'partial'); assert.equal(partialLog.actualOutcome, 'Revision started');
  assert.equal(Object.values((await persisted()).notes).filter((note) => note.taskId === partialTask.id && note.text === 'Revision started').length, 1);
  await click(`[data-testid="plan-task-${partialTask.id}"]`);
  await waitFor(`!!document.querySelector('[data-testid="task-actions-sheet"]')`);
  assert.ok(await evaluate(`document.querySelector('[data-testid="task-actions-sheet"]').getBoundingClientRect().height<window.innerHeight`));
  await click('[data-testid="actions-close"]');
  await click('button[aria-label="Done Partial workflow check"]');
  await textClick('Done');
  assert.ok(Object.values((await persisted()).logs).some((l) => l.taskId === partialTask.id && l.status === 'completed' && l.actualDurationSeconds == null));
  const quickTask = Object.values((await persisted()).tasks).find((t) => t.title === 'Quick workflow check');
  await click('button[aria-label="Start Quick workflow check"]');
  await waitFor(`!!document.querySelector('[data-testid="active-timer-card"]')`);
  await click('[data-testid="stop-timer"]');
  assert.ok(Object.values((await persisted()).logs).some((l) => l.taskId === quickTask.id && l.status === 'completed'));
  assert.equal(await evaluate(`!!document.querySelector('#actual-result')`), false);
  assert.ok(await evaluate(`document.querySelector('[data-testid="completion-note"]').textContent.includes('Quick workflow check')`), 'Completion offers an inline note for the finished task');
  assert.equal(await evaluate(`!!document.querySelector('[data-testid="note-taker-sheet"]')`), false);
  await fill('[data-testid="completion-note-text"]', 'Quick completion note');
  await click('[data-testid="completion-note-save"]');
  assert.equal(await evaluate(`!!document.querySelector('[data-testid="completion-note"]')`), false);
  const quickNote = Object.values((await persisted()).notes).find((note) => note.text === 'Quick completion note');
  assert.equal(quickNote.taskId, quickTask.id);
  console.log('PASS quick Add → Start → Done with an optional linked note');

  await click('[data-testid="fab-add-task"]');
  await fill('#task-title', 'Later workflow check');
  await textClick('For later');
  await textClick('Add task');
  const laterTask = Object.values((await persisted()).tasks).find((t) => t.title === 'Later workflow check');
  assert.equal(laterTask.inboxed, true);
  assert.equal(laterTask.scheduledDateKey, null);
  await click('[data-testid="for-later"] > summary');
  await click(`[data-testid="later-add-${laterTask.id}"]`);
  await click('button[aria-label="Done Later workflow check"]');
  assert.ok(Object.values((await persisted()).logs).some((l) => l.taskId === laterTask.id && l.status === 'completed' && l.actualDurationSeconds == null));
  assert.equal(await evaluate(`!!document.querySelector('#actual-result')`), false);
  console.log('PASS For later stays inside Weekly and can be finished without a timer');
  assert.equal(await evaluate(`document.body.textContent.includes('more minutes than you have')`), false, 'Finished work does not trigger replanning advice');
  await textClick('Choose a day');
  await textClick('Tomorrow');
  await click('[data-testid="weekly-view-timeline"]');
  await waitFor(`!!document.querySelector('[data-testid="weekly-timeline"]')`);
  assert.equal(await evaluate(`document.querySelectorAll('[data-testid="timeline"] button[aria-label^="Add task at"]').length`), 20);
  assert.equal(await evaluate(`!!document.querySelector('button[aria-label="Add task at 00:00"]')`), false);
  assert.ok(await evaluate(`!!document.querySelector('button[aria-label="Add task at 04:00"]')`));
  await click('button[aria-label="Add task at 09:00"]');
  await fill('[data-testid="task-title-input"]', 'Dated timeline check');
  await click('[data-testid="task-submit"]');
  await waitFor(`!document.querySelector('[data-testid="task-form-sheet"]')`);
  const datedTask = Object.values((await persisted()).tasks).find((t) => t.title === 'Dated timeline check');
  const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 1);
  assert.equal(datedTask.scheduledDateKey, tomorrow.toLocaleDateString('en-CA'));
  assert.equal(datedTask.scheduledStart, '09:00');
  assert.equal(await evaluate(`document.querySelector('h1').textContent`), 'Tomorrow');
  await click('[data-testid="weekly-view-tasks"]');
  await textClick('Today');
  console.log('PASS dated timeline capture preserves the selected day and start time');
  await textClick('See calendar');
  await waitFor(`!!document.querySelector('[data-testid="overview-view"]')`);
  await textClick('Today');
  await waitFor(`!!document.querySelector('[data-testid="week-planner"]')`);
  assert.equal(await evaluate(`document.querySelector('h1').textContent`), 'Today');
  const legacyState = await persisted();
  legacyState.activeTab = 'inbox';
  legacyState.profile.settings.dailyAvailability = { [new Date().toLocaleDateString('en-CA')]: 45 };
  await evaluate(`localStorage.setItem('structure-planner-v1',JSON.stringify({version:10,state:${JSON.stringify(legacyState)}}))`);
  await send('Page.reload');
  await waitFor(`!!document.querySelector('[data-testid="week-planner"]')`);
  assert.equal(await evaluate(`document.querySelector('h1').textContent`), 'Today');
  assert.equal(Object.keys((await persisted()).tasks).length, Object.keys(legacyState.tasks).length);
  assert.equal((await persisted()).profile.settings.dailyAvailability[new Date().toLocaleDateString('en-CA')], 45, 'Existing saved preferences stay intact');
  assert.equal(await evaluate(`!!document.querySelector('#day-availability')`), false, 'Saved time budgets do not restore the removed panel');
  console.log('PASS Today return and legacy Inbox navigation preserve saved work');

  // Check a busy day, with real completed records and an active challenge.
  const busyState = await persisted();
  for (let i = 0; i < 7; i++) {
    const id = `layout-check-${i}`;
    busyState.tasks[id] = { ...quickTask, id, title: `Layout check task ${i + 1}`, scheduledDateKey: new Date().toLocaleDateString('en-CA'), inboxed: false, priority: null, outcome: null, steps: [], createdAt: new Date(Date.now() + i).toISOString() };
  }
  await evaluate(`localStorage.setItem('structure-planner-v1',JSON.stringify({version:10,state:${JSON.stringify(busyState)}}))`);
  await send('Page.reload');
  await waitFor(`!!document.querySelector('[data-testid="week-planner"]')`);
  await click('[data-testid="weekly-view-challenges"]');
  await waitFor(`!!document.querySelector('[data-testid="challenge-goal"]')`);
  assert.equal(await evaluate(`!!document.querySelector('[aria-label="What to do"]')`), false, 'Challenge controls have their own focused view');
  await fill('[data-testid="challenge-goal"]', 'Challenge layout verification');
  await fill('[data-testid="challenge-thing-0"]', 'First daily check');
  await fill('[data-testid="challenge-thing-1"]', 'Second daily check');
  await fill('[data-testid="challenge-thing-2"]', 'Third daily check');
  await click('[data-testid="challenge-start"]');
  await click('[data-testid="weekly-view-tasks"]');
  await waitFor(`!!document.querySelector('[data-testid="challenge-summary"]')`);
  const busyLayout = await evaluate(`(()=>{const remaining=document.querySelector('[data-testid="remaining-tasks"]');const finished=document.querySelector('[data-testid="finished-tasks"]');const tasks=document.querySelector('[aria-label="What to do"]');const switcher=document.querySelector('[aria-label="Weekly view"]');return {rows:remaining.children.length,rowHeights:Array.from(remaining.children).map(row=>row.getBoundingClientRect().height),finishedOpen:finished.open,tasksBottom:tasks.getBoundingClientRect().bottom,finishedTop:finished.getBoundingClientRect().top,switcherBottom:switcher.getBoundingClientRect().bottom,tasksTop:tasks.getBoundingClientRect().top};})()`);
  assert.equal(busyLayout.rows, 9, 'Ten pending tasks use one focus card and nine compact rows');
  assert.ok(busyLayout.rowHeights.every((height) => height <= 90), 'Remaining tasks stay compact');
  assert.equal(busyLayout.finishedOpen, false, 'Finished work starts collapsed');
  assert.ok(busyLayout.tasksBottom <= busyLayout.finishedTop && busyLayout.switcherBottom <= busyLayout.tasksTop, 'Pending work precedes finished work; Challenges is accessible near the top');
  console.log('PASS ten-task day, compact pending list, top challenge access and collapsed finished work');

  // Mixed-date fixtures deliberately share task IDs across notes and sessions.
  // This catches history leaks hidden by a fresh, today-only demo dataset.
  const scoped = await persisted();
  scoped.tasks = {}; scoped.logs = {}; scoped.notes = {}; scoped.challenges = {}; scoped.habits = {}; scoped.activeTimer = null; scoped.activeTab = 'week';
  const keyOf = (value) => value.toLocaleDateString('en-CA');
  const currentDate = new Date();
  const today = keyOf(currentDate);
  const previousDate = new Date(currentDate); previousDate.setDate(previousDate.getDate() - 1);
  const yesterday = keyOf(previousDate);
  const nextDate = new Date(currentDate); nextDate.setDate(nextDate.getDate() + 1);
  const future = keyOf(nextDate);
  const monday = new Date(currentDate); monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  const oldDate = new Date(monday); oldDate.setDate(oldDate.getDate() - 60);
  const old = keyOf(oldDate);
  const makeTask = (id, day, title, patch = {}) => ({ ...quickTask, id, title, scheduledDateKey: day, scheduledStart: '09:00', inboxed: false, archived: false, steps: [], priority: null, outcome: null, actualOutcome: null, outcomeStatus: null, createdAt: new Date(`${day || today}T08:00:00`).toISOString(), ...patch });
  const makeLog = (id, taskId, day, status = 'completed', seconds = 60) => ({ ...finished, id, taskId, taskTitle: scoped.tasks[taskId].title, dateKey: day, startedAt: new Date(`${day}T10:00:00`).toISOString(), completedAt: new Date(`${day}T10:01:00`).toISOString(), status, actualDurationSeconds: seconds, expectedOutcome: null, actualOutcome: null, outcomeStatus: null, segments: [] });
  for (const entry of [makeTask('current', today, 'Current task'), makeTask('yesterday', yesterday, 'Yesterday task'), makeTask('future', future, 'Future task'), makeTask('old', old, 'Old history task'), makeTask('ancient-pending', old, 'Old unfinished task'), makeTask('early', today, 'Early task', { scheduledStart: '03:00' }), makeTask('legacy-old', null, 'Old undated task', { createdAt: oldDate.toISOString() }), makeTask('legacy-new', null, 'Current undated task'), makeTask('idea', null, 'Unscheduled idea', { inboxed: true }), makeTask('archived', today, 'Archived task', { archived: true })]) scoped.tasks[entry.id] = entry;
  const elapsedDays = (currentDate.getDay() + 6) % 7;
  for (let i = 0; i < 17; i++) {
    const doneDate = new Date(monday); doneDate.setDate(doneDate.getDate() + (i === 0 ? elapsedDays : i % (elapsedDays + 1)));
    const day = keyOf(doneDate); const id = `completed-${i}`;
    scoped.tasks[id] = makeTask(id, i === 0 ? old : day, `Finished work ${i + 1}`);
    scoped.logs[id] = makeLog(id, id, day);
  }
  scoped.logs.old = makeLog('old', 'old', old);
  scoped.logs.deleted = { ...scoped.logs['completed-0'], id: 'deleted', taskId: 'deleted', taskTitle: 'Deleted achievement' };
  scoped.logs.current = makeLog('current', 'current', today, 'abandoned', 120);
  scoped.logs['old-current'] = makeLog('old-current', 'current', old, 'abandoned', 59940);
  for (const [id, day, text] of [['current', today, 'Current day note'], ['previous', yesterday, 'Previous day note'], ['old', old, 'Old history note']]) scoped.notes[id] = { id, text, taskId: 'current', taskTitle: 'Current task', dateKey: day, taskDateKey: day, createdAt: new Date(`${day}T12:00:00`).toISOString() };
  await evaluate(`localStorage.setItem('structure-planner-v1',JSON.stringify({version:10,state:${JSON.stringify(scoped)}}))`);
  await send('Page.reload');
  await waitFor(`!!document.querySelector('[data-testid="week-planner"]')`);
  const taskText = await evaluate(`document.querySelector('[aria-label="What to do"]').innerText`);
  assert.ok(taskText.includes('Current task') && taskText.includes('Early task') && taskText.includes('Current undated task'));
  assert.ok(!taskText.includes('Old history task') && !taskText.includes('Yesterday task') && !taskText.includes('Future task') && !taskText.includes('Old undated task') && !taskText.includes('Unscheduled idea'));
  assert.equal(await evaluate(`document.body.innerText.includes('Old unfinished task')`), false, 'Weekly does not show an all-history backlog');

  await click('[data-testid="fab-add-note"]');
  await click('[data-testid="note-link-switch"]');
  const todayOptions = await evaluate(`Array.from(document.querySelectorAll('[data-testid^="note-task-option-"]')).map(el=>el.dataset.testid)`);
  assert.ok(todayOptions.includes('note-task-option-current') && todayOptions.includes('note-task-option-completed-0'), 'Today includes planned work and work actually completed today');
  for (const id of ['old', 'yesterday', 'future', 'legacy-old', 'idea', 'archived']) assert.ok(!todayOptions.includes(`note-task-option-${id}`), `Today note picker excludes ${id}`);
  await click('[data-testid="note-date-prev"]');
  assert.ok(await evaluate(`!!document.querySelector('[data-testid="note-task-option-yesterday"]')`));
  assert.equal(await evaluate(`!!document.querySelector('[data-testid="note-task-option-current"]')`), false);
  await click('[data-testid="note-task-option-yesterday"]');
  await click('[data-testid="note-day-prev"]');
  await fill('[data-testid="note-text-input"]', 'Backfilled scope note');
  await click('[data-testid="note-save"]');
  const backfilled = Object.values((await persisted()).notes).find((note) => note.text === 'Backfilled scope note');
  assert.equal(backfilled.dateKey, yesterday); assert.equal(backfilled.taskDateKey, yesterday); assert.equal(backfilled.taskId, 'yesterday');
  console.log('PASS note picker follows its day and backfilled notes keep the correct dates');

  await click('[data-testid="plan-task-current"]');
  await click('[data-testid="actions-more-toggle"]');
  const detailText = await evaluate(`document.querySelector('[data-testid="task-actions-sheet"]').innerText`);
  assert.ok(detailText.includes('Current day note') && detailText.toLowerCase().includes('sessions this week'), `Expected current-day notes and weekly sessions: ${detailText}`);
  assert.ok(!detailText.includes('Old history note') && !detailText.includes('Previous day note') && !detailText.includes('16h 39m'));
  await click('[data-testid="actions-manual"]');
  assert.equal(await evaluate(`document.querySelector('#manual-date').value`), today);
  await click('[data-testid="manual-task-select"]');
  const manualOptions = await evaluate(`Array.from(document.querySelectorAll('[role="option"]')).map(el=>el.textContent)`);
  assert.ok(manualOptions.some((text) => text.includes('Current task')));
  assert.ok(!manualOptions.some((text) => /Old history task|Yesterday task|Future task|Old undated task/.test(text)));
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape' });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape' });
  await fill('#manual-date', yesterday);
  assert.equal(await evaluate(`document.querySelector('[data-testid="manual-submit"]').disabled`), true, 'Changing day clears the old task selection');
  await click('[data-testid="manual-task-select"]');
  assert.ok(await evaluate(`Array.from(document.querySelectorAll('[role="option"]')).some(el=>el.textContent.includes('Yesterday task'))`));
  assert.equal(await evaluate(`Array.from(document.querySelectorAll('[role="option"]')).some(el=>el.textContent.includes('Current task'))`), false);
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape' });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape' });
  const emptyDay = new Date(oldDate); emptyDay.setDate(emptyDay.getDate() + 1);
  await fill('#manual-date', keyOf(emptyDay));
  assert.equal(await evaluate(`document.querySelector('[data-testid="manual-task-select"]').disabled`), true);
  assert.equal(await evaluate(`document.querySelector('[data-testid="manual-submit"]').disabled`), true);
  assert.ok(await evaluate(`document.querySelector('[data-testid="manual-time-sheet"]').innerText.includes('No tasks for this day')`));
  await textClick('Cancel');
  console.log('PASS task-detail notes/sessions and manual time use their displayed date scope');

  await click('[data-testid="weekly-view-timeline"]');
  await waitFor(`!!document.querySelector('[data-testid="timeline-task-current"]')`);
  assert.equal(await evaluate(`!!document.querySelector('[data-testid="timeline-task-early"]')`), false);
  assert.equal(await evaluate(`!!document.querySelector('[data-testid="timeline-task-legacy-old"]')`), false);
  assert.equal(await evaluate(`!!document.querySelector('[data-testid="timeline-task-future"]')`), false);
  assert.equal(await evaluate(`document.querySelector('[data-testid="timeline"]').dataset.startHour`), '4');
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1100, deviceScaleFactor: 1, mobile: false });
  await delay(250);
  await evaluate(`window.scrollTo(0,0);document.querySelector('[data-testid="weekly-timeline"] > div').scrollTop=0`);
  const dragPosition = await evaluate(`(()=>{const task=document.querySelector('[data-testid="timeline-task-current"]').getBoundingClientRect();const grid=document.querySelector('[data-testid="timeline"]').getBoundingClientRect();return {x:task.left+60,start:task.top+4,end:grid.top+5};})()`);
  const dragTarget = await evaluate(`document.elementFromPoint(${dragPosition.x},${dragPosition.start})?.closest('[data-testid]')?.dataset.testid`);
  assert.equal(dragTarget, 'timeline-task-current', `Drag target is reachable: ${JSON.stringify(dragPosition)}`);
  await evaluate(`(()=>{window.__plannerPointerEvents=[];const el=document.querySelector('[data-testid="timeline-task-current"]');const capture=el.setPointerCapture.bind(el);el.setPointerCapture=id=>{try{capture(id);window.__plannerPointerEvents.push({capture:id,held:el.hasPointerCapture(id)});}catch(error){window.__plannerPointerEvents.push({captureError:error.message});throw error;}};for(const type of ['pointerdown','pointermove','pointerup','pointercancel','gotpointercapture','lostpointercapture'])el.addEventListener(type,e=>window.__plannerPointerEvents.push({type:e.type,y:e.clientY,button:e.button,pointer:e.pointerType,id:e.pointerId}));})()`);
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: dragPosition.x, y: dragPosition.start });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: dragPosition.x, y: dragPosition.start, button: 'left', buttons: 1, clickCount: 1 });
  await delay(100);
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: dragPosition.x, y: dragPosition.start - 10, button: 'left', buttons: 1 });
  await delay(100);
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: dragPosition.x, y: dragPosition.end, button: 'left', buttons: 1 });
  await delay(150);
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: dragPosition.x, y: dragPosition.end, button: 'left', buttons: 0, clickCount: 1 });
  await delay(400);
  const movedStart = (await persisted()).tasks.current.scheduledStart;
  assert.equal(movedStart, '04:00', JSON.stringify({ dragPosition, events: await evaluate(`window.__plannerPointerEvents`), dragging: await evaluate(`document.querySelector('[data-testid="timeline-task-current"]')?.outerHTML.slice(0,1200)`), errors }));
  assert.equal((await persisted()).tasks.current.scheduledDateKey, today);
  await textClick('Choose a day');
  await textClick('Tomorrow');
  await waitFor(`!!document.querySelector('[data-testid="timeline-task-future"]')`);
  assert.equal(await evaluate(`!!document.querySelector('[data-testid="timeline-task-current"]')`), false);
  await textClick('Today');
  await click('[data-testid="weekly-view-tasks"]');
  console.log('PASS Timeline tab starts at 04:00 and follows the selected day');

  await click('[data-testid="tab-history"]');
  await waitFor(`document.querySelector('[data-testid="achievement-total"]')?.textContent==='17'`);
  assert.equal(await evaluate(`document.querySelectorAll('[data-testid="history-log-row"]').length`), 3, 'A seventeen-task week shows only three achievements at first');
  assert.equal(await evaluate(`document.body.innerText.includes('Old history task')`), false);
  await click('[data-testid="achievements-see-all"]');
  assert.equal(await evaluate(`document.querySelectorAll('[data-testid="history-log-row"]').length`), 17);
  await textClick('Show fewer');
  await click(`[data-testid="achievement-day-${today}"]`);
  assert.ok(await evaluate(`document.querySelector('[aria-label="Achievements"]').innerText.includes('Today')`));
  await textClick('Whole week');
  await click('[data-testid="achievement-date-options"] > summary');
  await click('[data-testid="achievements-scope-all"]');
  assert.equal(await evaluate(`document.querySelector('[data-testid="achievement-total"]').textContent`), '18');
  await click('[data-testid="achievements-see-all"]');
  assert.ok(await evaluate(`document.querySelector('[aria-label="Achievements"]').innerText.includes('Old history task')`));
  assert.equal(await evaluate(`document.querySelector('[aria-label="Achievements"]').innerText.includes('Deleted achievement')`), false);
  assert.ok((await persisted()).logs.deleted, 'The deleted task keeps its recorded time');
  await click('[data-testid="achievements-scope-week"]');
  assert.equal(await evaluate(`document.querySelector('[data-testid="achievement-total"]').textContent`), '17');
  const achievementScreenshot = await send('Page.captureScreenshot', { format: 'png' });
  await writeFile('.planner-check/achievements-week.png', Buffer.from(achievementScreenshot.data, 'base64'));
  await fill('input[aria-label="Review date"]', old);
  assert.equal(await evaluate(`document.querySelector('[data-testid="achievement-total"]').textContent`), '1');
  assert.ok(await evaluate(`document.querySelector('[aria-label="Achievements"]').innerText.includes('Old history task')`));
  console.log('PASS compact seventeen-task achievements, per-day drill-down and explicit full-history access');

  // Use a browser Notification stub to verify preferences without an OS prompt.
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `
    window.__notifications=[];
    window.Notification=class {
      static permission='granted';
      static requestPermission(){return Promise.resolve('granted')}
      constructor(title,options){window.__notifications.push({title,body:options.body})}
      close(){}
    };
  ` });
  await send('Page.reload');
  await waitFor(`!!document.querySelector('[data-testid="tab-settings"]')`);
  await click('[data-testid="tab-settings"]');
  assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('[aria-label="Daily goal options"] button'), button => button.textContent.trim())`), ['30m', '1h', '1h 30m', '2h', 'Off']);
  assert.equal(await evaluate(`document.querySelector('[data-testid="daily-goal-card"]').querySelectorAll('input').length`), 0);
  await click('[data-testid="daily-goal-preset-90"]');
  assert.equal((await persisted()).profile.settings.dailyGoalMinutes, 90);
  await click('[data-testid="daily-goal-off"]');
  assert.equal((await persisted()).profile.settings.dailyGoalMinutes, null);
  await click('[data-testid="notifications-switch"]');
  for (const kind of ['soon', 'start', 'finish', 'checkin', 'overtime']) {
    assert.equal(await evaluate(`document.querySelector('[data-testid="notification-${kind}-switch"]').getAttribute('aria-checked')`), 'true');
    await click(`[data-testid="notification-${kind}-switch"]`);
    assert.equal((await persisted()).profile.settings.notificationPreferences[kind], false);
  }
  await send('Page.reload');
  await waitFor(`!!document.querySelector('[data-testid="notification-finish-switch"]')`);
  for (const kind of ['soon', 'start', 'finish', 'checkin', 'overtime']) {
    assert.equal(await evaluate(`document.querySelector('[data-testid="notification-${kind}-switch"]').getAttribute('aria-checked')`), 'false');
  }
  assert.deepEqual(await evaluate(`window.__notifications`), [], 'Disabled reminder groups stay silent after refresh');
  await click('[data-testid="notification-finish-switch"]');
  assert.equal((await persisted()).profile.settings.notificationPreferences.finish, true);
  assert.equal((await persisted()).profile.settings.notificationPreferences.start, false);
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `
    const RealDate=Date;
    const fixed=new RealDate();fixed.setHours(14,0,0,0);
    window.Date=class extends RealDate {
      constructor(...args){super(...(args.length?args:[fixed.getTime()]))}
      static now(){return fixed.getTime()}
    };
    window.advancePlannerClock = (milliseconds) => fixed.setTime(fixed.getTime() + milliseconds);
  ` });
  await evaluate(`(()=>{
    const saved=JSON.parse(localStorage.getItem('structure-planner-v1'));
    const day=new Date().toLocaleDateString('en-CA');
    saved.state.tasks={reminder:{id:'reminder',title:'Reminder delivery check',scheduledDateKey:day,scheduledStart:'10:00',expectedDurationMinutes:30,createdAt:new Date().toISOString(),archived:false,inboxed:false,color:'blue',icon:'check',category:null}};
    saved.state.logs={};saved.state.activeTimer=null;
    localStorage.setItem('structure-planner-v1',JSON.stringify(saved));
    localStorage.removeItem('structure-planner-task-reminders-v2');
  })()`);
  await send('Page.reload');
  await waitFor(`window.__notifications?.some(n=>n.title==='Did you finish Reminder delivery check?')`);
  assert.equal(await evaluate(`window.__notifications.length`), 1);
  await send('Page.reload');
  await waitFor(`!!document.querySelector('[data-testid="notification-finish-switch"]')`);
  assert.deepEqual(await evaluate(`window.__notifications`), [], 'Delivered completion follow-ups do not repeat after refresh');
  console.log('PASS completion notification delivery and refresh deduplication');
  await click('[data-testid="notifications-switch"]');
  assert.equal((await persisted()).profile.settings.notificationsEnabled, false);
  assert.equal((await persisted()).profile.settings.notificationPreferences.finish, true, 'Master switch preserves individual choices');
  await evaluate(`Notification.permission = 'denied'`);
  await click('[data-testid="tab-week"]');
  await click('[data-testid="tab-settings"]');
  const notificationHint = `document.querySelector('[data-testid="notifications-blocker-hint"]')?.textContent`;
  assert.match(await evaluate(notificationHint), /browser’s permissions for this site/);
  await evaluate(`(() => {
    window.originalMatchMedia = window.matchMedia;
    window.matchMedia = (query) => window.originalMatchMedia(query === '(display-mode: standalone)' ? 'all' : query);
  })()`);
  await click('[data-testid="tab-week"]');
  await click('[data-testid="tab-settings"]');
  assert.match(await evaluate(notificationHint), /allow notifications for this app in your device settings/);
  await evaluate(`(() => {
    Notification.permission = 'granted';
    window.matchMedia = window.originalMatchMedia;
    delete window.originalMatchMedia;
  })()`);
  await click('[data-testid="tab-week"]');
  await click('[data-testid="tab-settings"]');
  for (const width of [320, 1440]) {
    await send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: width < 768 });
    await delay(300);
    assert.ok(await evaluate(`document.documentElement.scrollWidth<=window.innerWidth`), `Notification settings fit ${width}px: ${JSON.stringify(await evaluate(`Array.from(document.querySelectorAll('main *')).filter(e=>e.getBoundingClientRect().right>window.innerWidth+1).map(e=>({tag:e.tagName,text:e.textContent.slice(0,80),right:e.getBoundingClientRect().right})).slice(-10)`))}`);
  }
  console.log('PASS five independent notification switches, persistence, master switch and mobile/desktop settings');

  await click('[data-testid="notifications-switch"]');
  await click('[data-testid="notification-overtime-switch"]');
  await click('[data-testid="tab-week"]');
  await click('button[aria-label="Start Reminder delivery check"]');
  await waitFor(`!!document.querySelector('[data-testid="active-timer-card"]')`);
  await evaluate(`window.advancePlannerClock(29 * 60 * 1000 + 59 * 1000)`);
  await waitFor(`document.querySelector('[data-testid="timer-elapsed"]').textContent === '29:59'`);
  const timerCheckIns = `window.__notifications.filter(n => n.title === 'Are you still working?')`;
  assert.deepEqual(await evaluate(timerCheckIns), []);
  await click('[data-testid="pause-timer"]');
  await evaluate(`window.advancePlannerClock(5 * 60 * 1000)`);
  await click('[data-testid="resume-timer"]');
  assert.deepEqual(await evaluate(timerCheckIns), [], 'Time spent paused does not count toward the check-in');
  await evaluate(`window.advancePlannerClock(1000)`);
  await waitFor(`${timerCheckIns}.length === 1`);
  assert.match((await evaluate(timerCheckIns))[0].body, /Reminder delivery check/);
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.advancePlannerClock(35 * 60 * 1000);` });
  await send('Page.reload');
  await waitFor(`document.querySelector('[data-testid="timer-elapsed"]')?.textContent === '30:00'`);
  assert.deepEqual(await evaluate(timerCheckIns), [], 'Reload does not repeat the check-in');
  await click('[data-testid="stop-timer"]');
  await click('button[aria-label="Dismiss completion note"]');
  console.log('PASS 30-minute timer check-in excludes pauses and fires once per session');
  await click('[data-testid="weekly-view-timeline"]');
  assert.ok(await evaluate(`(() => {
    const scroller = document.querySelector('[data-testid="weekly-timeline"] > div');
    const view = scroller.getBoundingClientRect();
    const current = document.querySelector('[data-testid="now-line"]').getBoundingClientRect();
    return scroller.scrollTop > 0 && current.top >= view.top && current.top < view.bottom;
  })()`), 'Opening today’s timeline brings the current time into view');
  const workedSegments = await evaluate(`Array.from(document.querySelectorAll('[data-testid^="timeline-work-"]'), block => block.textContent)`);
  assert.ok(workedSegments.some((text) => text.includes('Reminder delivery check') && text.includes('14:00 · 29m tracked')));
  assert.ok(workedSegments.some((text) => text.includes('Reminder delivery check') && text.includes('14:34 · 1s tracked')));
  assert.equal(await evaluate(`!!document.querySelector('[data-testid="timeline-task-reminder"]')`), false);
  console.log('PASS timeline opens near now and shows completed work at its recorded times');

  await click('[data-testid="tab-settings"]');
  await waitFor(`!!document.querySelector('[data-testid="appearance-card"]')`);
  const primaryAccent = `getComputedStyle(document.documentElement).getPropertyValue('--primary').trim()`;
  await textClick('Blue');
  await waitFor(`document.documentElement.dataset.appAccent === 'blue'`);
  assert.equal(await evaluate(primaryAccent), '#1d4ed8');
  assert.equal(await evaluate(`getComputedStyle(document.querySelector('[data-testid="fab-add-task"]')).backgroundColor`), 'rgb(29, 78, 216)');
  await textClick('Dark');
  await waitFor(`document.documentElement.classList.contains('dark')`);
  assert.equal(await evaluate(primaryAccent), '#93c5fd');
  await send('Page.reload');
  await waitFor(`document.documentElement.dataset.appAccent === 'blue' && document.documentElement.classList.contains('dark')`);
  assert.equal(await evaluate(primaryAccent), '#93c5fd');
  await waitFor(`!!document.querySelector('[data-testid="appearance-card"]')`);
  assert.equal(await evaluate(`document.querySelector('[data-testid="appearance-card"] [data-app-accent="blue"]').getAttribute('aria-pressed')`), 'true');
  assert.equal(await evaluate(`getComputedStyle(document.querySelector('[data-testid="fab-add-task"]')).backgroundColor`), 'rgb(147, 197, 253)');
  await click('[data-testid="fab-add-task"]');
  await click('[data-testid="form-header"] button[aria-label="Change color"]');
  assert.equal(await evaluate(`document.querySelector('[data-testid="color-picker"] button[aria-label="Blue"]').getAttribute('aria-pressed')`), 'true');
  await click('[data-testid="form-close"]');
  await textClick('Light');
  await textClick('Coral');
  console.log('PASS accent color updates both themes and survives refresh');

  await delay(5000); // Let completion toasts clear before visual snapshots.
  for (const width of [320, 390, 768, 1440]) {
    await send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: width < 768 });
    await click('[data-testid="tab-week"]');
    await delay(300);
    assert.ok(await evaluate(`document.documentElement.scrollWidth<=window.innerWidth`), `No horizontal overflow at ${width}px`);
    const rightGap = await evaluate(`document.querySelector('[data-testid="bottom-nav"]').getBoundingClientRect().right-document.querySelector('[data-testid="fab-add-task"]').getBoundingClientRect().right`);
    assert.ok(rightGap >= 14 && rightGap <= 26, `Quick actions align to the right edge at ${width}px`);
    const screenshot = await send('Page.captureScreenshot', { format: 'png' });
    await writeFile(`.planner-check/weekly-${width}.png`, Buffer.from(screenshot.data, 'base64'));
  }
  assert.deepEqual(errors, []);
  console.log('PASS 320/390/768/1440px layouts and no runtime exceptions');
} finally {
  socket?.close();
  browser.kill();
}
