const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { test, beforeEach } = require('node:test');
const ts = require('typescript');
require('@angular/compiler');
const { createEnvironmentInjector, runInInjectionContext, NgZone } = require('@angular/core');

// Exercise the production component with deterministic timers and browser storage.
const cache = new Map();
function loadTs(file) {
  if (cache.has(file)) return cache.get(file).exports;
  const module = { exports: {} }; cache.set(file, module);
  const output = ts.transpileModule(readFileSync(file, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, experimentalDecorators: true, esModuleInterop: true }
  }).outputText;
  const localRequire = name => name.startsWith('.')
    ? name.endsWith('.json') ? require(path.resolve(path.dirname(file), name)) : loadTs(path.resolve(path.dirname(file), `${name}.ts`))
    : require(name);
  new Function('require', 'module', 'exports', output)(localRequire, module, module.exports);
  return module.exports;
}
const { AppComponent } = loadTs(path.resolve(__dirname, '../src/app/app.component.ts'));
const storage = new Map();
const intervals = new Map();
const failedKeys = new Set();
const ACTIVE = 'mouvement.activeSession';
const LOGS = 'mouvement.logs';
let nextInterval;
beforeEach(() => {
  storage.clear(); intervals.clear(); failedKeys.clear(); nextInterval = 0;
  global.window = {
    confirm: () => true, setTimeout: () => 1, clearTimeout() {},
    setInterval: fn => { const id = ++nextInterval; intervals.set(id, fn); return id; },
    clearInterval: id => intervals.delete(id)
  };
  global.document = { documentElement: { lang: '' }, title: '' };
  global.fetch = async () => ({ ok: true, json: async () => [] });
  global.localStorage = {
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => { if (failedKeys.has(key)) throw new Error('Storage unavailable'); storage.set(key, value); },
    removeItem: key => { if (failedKeys.has(key)) throw new Error('Storage unavailable'); storage.delete(key); },
    key: i => [...storage.keys()][i], get length() { return storage.size; }
  };
});
function app(initialize = false) {
  const injector = createEnvironmentInjector([{ provide: NgZone, useValue: { run: fn => fn() } }]);
  const component = runInInjectionContext(injector, () => new AppComponent());
  if (initialize) component.ngOnInit();
  return component;
}
function workout() {
  return {
    id: 'gym', name: 'Gym cardio', subtitle: '', duration: 1, level: 'Débutant', color: 'blue',
    exercises: [
      { id: 'warmup', name: 'Warm up', phase: 'Échauffement', seconds: 2, tip: '' },
      { id: 'main', name: 'Bicycle', phase: 'Bloc principal', seconds: 3, rounds: 2, tip: '', distanceKm: 0.5 },
      { id: 'cooldown', name: 'Cool down', phase: 'Retour au calme', seconds: 2, tip: '' }
    ]
  };
}
function tick(count = 1) { for (let i = 0; i < count; i++) for (const fn of [...intervals.values()]) fn(); }
function saved(key) { return JSON.parse(storage.get(key)); }
function reload(component) { component.ngOnDestroy(); return app(true); }

test('each timed exercise and round waits indefinitely for explicit readiness', () => {
  const component = app(); component.startWorkout(workout()); component.toggleRun(); tick(2);
  assert.equal(component.exerciseIndex, 1); assert.equal(component.currentRound, 1);
  assert.equal(component.preparing, true); assert.equal(component.running, false);
  assert.equal(component.remaining, 3); assert.equal(intervals.size, 0);
  tick(100); assert.equal(component.remaining, 3); assert.equal(component.exerciseStartedAt, '');
  assert.equal(component.exerciseLogs.length, 1);
  component.toggleRun(); tick(3);
  assert.equal(component.exerciseIndex, 2); assert.equal(component.currentRound, 2);
  assert.equal(component.preparing, true); assert.equal(component.running, false);
  assert.equal(component.exerciseLogs[1].distanceKm, 0.5);
  assert.equal(component.activeExercise.distanceKm, undefined);
  component.toggleRun(); tick(3);
  assert.equal(component.currentRound, 0); assert.equal(component.preparing, true);
  component.toggleRun(); tick(2);
  assert.equal(component.activeWorkout, null); assert.equal(component.view, 'history');
  assert.equal(saved(LOGS).length, 1); assert.equal(saved(LOGS)[0].exercises.length, 4);
  assert.equal(storage.has(ACTIVE), false); assert.equal(intervals.size, 0);
});

test('manual next also pauses and never records an unstarted exercise', () => {
  const component = app(); component.startWorkout(workout()); component.skipExercise();
  assert.equal(component.exerciseLogs.length, 0); assert.equal(component.preparing, true);
  component.toggleRun(); component.skipExercise();
  assert.equal(component.exerciseLogs.length, 1); assert.equal(component.running, false);
  assert.equal(component.activeExercise.distanceKm, undefined);
});

test('leaving early includes the current interval and metrics, stops the clock, and saves once', () => {
  const component = app(); const plan = workout(); plan.cardioType = 'legs'; plan.exercises[0].weightKg = 12;
  component.startWorkout(plan); component.toggleRun(); component.cancelWorkout();
  assert.equal(component.view, 'history'); assert.equal(intervals.size, 0);
  assert.equal(saved(LOGS)[0].exercises[0].name, 'Warm up');
  assert.equal(saved(LOGS)[0].exercises[0].weightKg, 12);
  component.finishWorkout(); component.cancelWorkout(); tick(100);
  assert.equal(component.logs.length, 1); assert.equal(saved(LOGS).length, 1);
  const restored = app(true); assert.equal(restored.logs.length, 1); assert.equal(restored.activeWorkout, null);
});

test('leaving before starting does not create an empty session', () => {
  const component = app(); component.startWorkout(workout()); component.cancelWorkout();
  assert.equal(component.logs.length, 0); assert.equal(storage.has(LOGS), false);
  assert.equal(component.activeWorkout, null); assert.equal(storage.has(ACTIVE), false);
});

test('workout progress and completion persist with auto-save disabled without saving other edits', () => {
  const component = app(); component.settings.autoSave = false;
  component.updateRecipes([]); assert.equal(component.dirty, true);
  component.startWorkout(workout()); component.toggleRun(); tick(); component.toggleRun();
  assert.equal(saved(ACTIVE).remaining, 1); assert.ok(saved(ACTIVE).exerciseStartedAt);
  component.finishWorkout();
  assert.equal(saved(LOGS).length, 1); assert.equal(component.dirty, true);
  assert.equal(storage.has('mouvement.recipes'), false);
});

test('reload preserves the current exercise start and resumes paused at the saved time', () => {
  let component = app(); component.startWorkout(workout()); component.toggleRun(); tick();
  let prevented = false;
  component.onBeforeUnload({ preventDefault: () => prevented = true });
  const startedAt = component.exerciseStartedAt;
  component = reload(component);
  assert.equal(prevented, false); assert.equal(component.running, false); assert.equal(component.remaining, 1);
  assert.equal(component.exerciseStartedAt, startedAt);
  component.toggleRun(); tick();
  assert.equal(component.exerciseLogs[0].startedAt, startedAt);
  assert.equal(component.preparing, true);
  component = reload(component);
  assert.equal(component.exerciseIndex, 1); assert.equal(component.preparing, true);
  assert.equal(component.exerciseStartedAt, ''); assert.equal(component.exerciseLogs.length, 1);
  component.cancelWorkout(); assert.equal(saved(LOGS)[0].exercises.length, 1);
});

test('failed history writes keep a completion checkpoint and retries never duplicate or retime it', () => {
  const component = app(); component.startWorkout(workout()); component.toggleRun();
  failedKeys.add(LOGS); component.finishWorkout();
  assert.ok(component.activeWorkout); assert.equal(component.sessionSaveError, true);
  assert.equal(component.finishingWorkout, true); assert.equal(intervals.size, 0);
  const completion = saved(ACTIVE).completion;
  component.toggleRun(); component.skipExercise(); component.previousExercise();
  assert.equal(intervals.size, 0); assert.equal(component.exerciseIndex, 0);
  component.retrySessionSave(); assert.equal(component.logs.length, 1);
  assert.deepEqual(saved(ACTIVE).completion, completion);
  let prevented = false;
  component.onBeforeUnload({ preventDefault: () => prevented = true }); assert.equal(prevented, true);
  failedKeys.clear(); component.retrySessionSave();
  assert.deepEqual(saved(LOGS), [completion]); assert.equal(component.activeWorkout, null);
  assert.equal(component.sessionSaveError, false);
});

test('reload recovers a completion whose history write previously failed', () => {
  let component = app(); component.startWorkout(workout()); component.toggleRun();
  failedKeys.add(LOGS); component.finishWorkout(); const completion = saved(ACTIVE).completion;
  failedKeys.clear(); component = reload(component);
  assert.deepEqual(component.logs, [completion]); assert.deepEqual(saved(LOGS), [completion]);
  assert.equal(component.view, 'history'); assert.equal(component.activeWorkout, null);
});

test('reload while storage is still full retains a retryable completion', () => {
  let component = app(); component.startWorkout(workout()); component.toggleRun();
  failedKeys.add(LOGS); component.finishWorkout();
  component = reload(component);
  assert.equal(component.finishingWorkout, true); assert.equal(component.sessionSaveError, true);
  assert.equal(component.logs.length, 1);
  failedKeys.clear(); component.retrySessionSave(); assert.equal(saved(LOGS).length, 1);
});

test('successful history write followed by failed cleanup does not resurrect or duplicate the workout', () => {
  const component = app(); component.startWorkout(workout()); component.toggleRun();
  failedKeys.add(ACTIVE); component.finishWorkout();
  assert.equal(saved(LOGS).length, 1); assert.equal(storage.has(ACTIVE), true);
  failedKeys.clear(); const restored = reload(component);
  assert.equal(restored.activeWorkout, null); assert.equal(restored.logs.length, 1);
  assert.equal(storage.has(ACTIVE), false);
});

test('checkpoint failures are visible and retryable before starting the timer', () => {
  const component = app(); failedKeys.add(ACTIVE); component.startWorkout(workout());
  assert.equal(component.sessionSaveError, true);
  let prevented = false;
  component.onBeforeUnload({ preventDefault: () => prevented = true }); assert.equal(prevented, true);
  failedKeys.clear(); component.retrySessionSave();
  assert.equal(component.sessionSaveError, false); assert.equal(saved(ACTIVE).exerciseIndex, 0);
});

test('previous preserves a started interval and waits before restarting another exercise', () => {
  const component = app(); component.startWorkout(workout()); component.toggleRun(); tick(2);
  component.toggleRun(); tick(); component.previousExercise();
  assert.equal(component.exerciseLogs.length, 2); assert.equal(component.exerciseLogs[1].name, 'Bicycle');
  assert.equal(component.running, false); assert.equal(component.preparing, true);
  assert.equal(component.exerciseIndex, 0); assert.equal(intervals.size, 0);
});

test('legacy in-progress sessions remain resumable', () => {
  const component = app(); component.startWorkout(workout());
  const state = saved(ACTIVE);
  for (const key of ['sessionId', 'exerciseStartedAt', 'preparing', 'completion']) delete state[key];
  storage.set(ACTIVE, JSON.stringify(state));
  const restored = reload(component); assert.ok(restored.activeWorkout);
  restored.toggleRun(); restored.finishWorkout(); assert.equal(saved(LOGS).length, 1);
});

test('custom workouts with more rounds than the settings presets remain resumable', () => {
  const component = app(); const plan = workout(); plan.exercises[1].rounds = 4;
  component.startWorkout(plan);
  const restored = reload(component);
  assert.ok(restored.activeWorkout); assert.equal(restored.runExercises.length, 6);
});

test('malformed history entries and session checkpoints cannot crash startup', () => {
  const valid = { workoutName: 'Previous workout', startedAt: '2026-12-30T10:00:00Z', endedAt: '2026-12-30T10:30:00Z', exercises: [] };
  storage.set(LOGS, JSON.stringify([null, {}, valid]));
  for (const state of [null, {}, { workout: { name: 'Bad', exercises: [null] }, exerciseIndex: 0, remaining: 2, sessionStartedAt: valid.startedAt, exerciseLogs: [] },
    { workout: workout(), exerciseIndex: 'bad', remaining: 2 }, { workout: workout(), exerciseIndex: 0, remaining: 2, sessionStartedAt: 'bad', exerciseLogs: [] }]) {
    storage.set(ACTIVE, JSON.stringify(state));
    const component = app(true);
    assert.equal(component.activeWorkout, null); assert.deepEqual(component.logs, [valid]);
  }
});
