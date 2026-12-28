const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { test, beforeEach } = require('node:test');
const ts = require('typescript');
require('@angular/compiler');
const { createEnvironmentInjector, runInInjectionContext, NgZone } = require('@angular/core');

// Run the actual component methods with Angular's emitters and injection context.
// The production build checks template compilation; this suite does not render a DOM.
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
const { RecipesComponent } = loadTs(path.resolve(__dirname, '../src/app/recipes.component.ts'));
const { AppComponent } = loadTs(path.resolve(__dirname, '../src/app/app.component.ts'));
const en = require('../src/app/recipes.en.json');
const fr = require('../src/app/recipes.json');
const storage = new Map();
let confirmResult;
beforeEach(() => {
  storage.clear(); confirmResult = true;
  global.window = { confirm: () => confirmResult, setTimeout: () => 1, clearTimeout() {} };
  global.document = { documentElement: { lang: '' }, title: '', getElementById: () => null };
  global.localStorage = {
    getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value),
    removeItem: key => storage.delete(key), key: i => [...storage.keys()][i], get length() { return storage.size; }
  };
});
function library() {
  const component = new RecipesComponent(); component.lang = 'en'; component.recipes = structuredClone(en);
  component.recipesChange.subscribe(recipes => component.recipes = recipes);
  return component;
}
function app() {
  const injector = createEnvironmentInjector([{ provide: NgZone, useValue: { run: fn => fn() } }]);
  return runInInjectionContext(injector, () => new AppComponent());
}
function fileEvent(text) { return { target: { files: [{ text: async () => text }], value: 'recipes.json' } }; }

test('add, edit, cancel, and delete keep a valid recipe collection', () => {
  const component = library();
  component.mealFilter = 'dinner'; component.openEditor();
  assert.equal(component.draft.meal, 'dinner');
  Object.assign(component.draft, { name: '  Custom bowl  ', servings: 2 });
  component.ingredientsText = '  200 g lentils\r\n\n1 cucumber  ';
  component.stepsText = 'Mix together.\nServe in two bowls.';
  component.toggleGoal('weight', true); component.toggleGoal('weight', true);
  component.saveRecipe();
  assert.equal(component.recipes.length, 7);
  const recipe = component.recipes.at(-1);
  assert.equal(recipe.name, 'Custom bowl');
  assert.deepEqual(recipe.ingredients, ['200 g lentils', '1 cucumber']);
  assert.deepEqual(recipe.goals, ['weight']);
  assert.equal(component.draft, null);
  component.openEditor(recipe); component.draft.name = 'Discarded'; component.cancelEditor();
  assert.equal(component.recipes.at(-1).name, 'Custom bowl');
  component.openEditor(recipe); component.draft.name = 'Edited bowl'; component.saveRecipe();
  assert.equal(component.recipes.at(-1).id, recipe.id);
  assert.equal(component.recipes.length, 7);
  confirmResult = false; component.deleteRecipe(recipe); assert.equal(component.recipes.length, 7);
  confirmResult = true; component.deleteRecipe(recipe); assert.equal(component.recipes.length, 6);
});

test('filters combine meal, goal, and accent-insensitive ingredient search', () => {
  const component = library();
  component.mealFilter = 'breakfast'; assert.equal(component.filteredRecipes.length, 2);
  component.search = 'walnuts'; assert.equal(component.filteredRecipes[0].id, 'berry-oats');
  component.goalFilter = 'weight'; assert.equal(component.filteredRecipes.length, 1);
  component.recipes = structuredClone(fr); component.mealFilter = ''; component.search = 'epinards';
  assert.equal(component.filteredRecipes[0].id, 'lentil-salad');
});

test('blank ingredient lines cannot be saved', () => {
  const component = library(); component.openEditor(); component.draft.name = 'Invalid bowl';
  component.ingredientsText = '\n  \n'; component.stepsText = 'Mix.'; component.saveRecipe();
  assert.equal(component.recipes.length, 6); assert.ok(component.error); assert.ok(component.draft);
});

test('recipe imports reject invalid data atomically, honor cancellation, and accept backup sections', async () => {
  const component = library(); const original = structuredClone(component.recipes);
  for (const text of ['broken JSON', JSON.stringify([...en, en[0]]), JSON.stringify([{ ...en[0], minutes: -1 }])]) {
    await component.importRecipes(fileEvent(text)); assert.deepEqual(component.recipes, original); assert.ok(component.error);
  }
  confirmResult = false; await component.importRecipes(fileEvent('[]')); assert.deepEqual(component.recipes, original);
  confirmResult = true;
  const event = fileEvent('\uFEFF' + JSON.stringify({ recipes: [en[0]] }));
  await component.importRecipes(event);
  assert.equal(component.recipes.length, 1); assert.equal(event.target.value, ''); assert.equal(component.importBusy, false);
  await component.importRecipes(fileEvent('[]')); assert.deepEqual(component.recipes, []);
});

test('recipes respect auto-save and are present in full JSON backups and restore points', () => {
  const component = app(); component.settings.autoSave = false;
  component.updateRecipes(structuredClone(en)); assert.equal(component.dirty, true); assert.equal(storage.has('mouvement.recipes'), false);
  component.saveNow(); assert.deepEqual(JSON.parse(storage.get('mouvement.recipes')), en); assert.equal(component.dirty, false);
  assert.deepEqual(JSON.parse(component.backupPayload()).recipes, en);
  component.createBackup(); component.updateRecipes([]); component.restoreBackup(component.backups[0]);
  assert.deepEqual(component.recipes, en);
  component.settings.autoSave = true; component.updateRecipes([]);
  assert.equal(storage.get('mouvement.recipes'), '[]');
});

test('old backups preserve recipes; malformed recipe sections reject the entire backup', () => {
  const component = app(); component.recipes = structuredClone(en);
  const oldBackup = { app: 'mouvement', workouts: [], logs: [], profile: { name: 'Imported' } };
  assert.equal(component.importBackupText(JSON.stringify(oldBackup)), true); assert.deepEqual(component.recipes, en);
  const badBackup = { ...oldBackup, profile: { name: 'Should not import' }, recipes: [{ ...en[0], meal: 'snack' }] };
  assert.equal(component.importBackupText(JSON.stringify(badBackup)), false);
  assert.equal(component.profile.name, 'Imported'); assert.deepEqual(component.recipes, en);
});

test('language switching translates untouched starters while preserving custom recipes', () => {
  const component = app(); component.recipes = structuredClone(fr); component.setLang('en'); assert.deepEqual(component.recipes, en);
  component.recipes[0].name = 'My own recipe'; component.setLang('fr'); assert.equal(component.recipes[0].name, 'My own recipe');
});

test('navigation and reload guard an open recipe editor', () => {
  const component = app(); component.view = 'recipes'; component.recipeEditing = true;
  confirmResult = false; component.setView('home'); assert.equal(component.view, 'recipes');
  let prevented = false; component.onBeforeUnload({ preventDefault: () => prevented = true }); assert.equal(prevented, true);
  confirmResult = true; component.setView('home'); assert.equal(component.view, 'home'); assert.equal(component.recipeEditing, false);
});
