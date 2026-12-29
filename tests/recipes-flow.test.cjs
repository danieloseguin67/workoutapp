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
const { buildRecipeAiPrompt, parseRecipeAiResponse, RecipeAiError, RECIPE_TIME_RANGES } = loadTs(path.resolve(__dirname, '../src/app/recipe-ai.ts'));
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

test('email and WhatsApp links contain the complete recipe and safely encode custom text', () => {
  const component = library();
  const recipe = { ...component.recipes[0], name: 'Crème & oats? #1 + 🥣',
    description: '50% fruit & oats', ingredients: ['½ cup oats & milk', 'Berries + nuts'],
    steps: ['Mix.\nLet rest.', 'Serve & enjoy!'], notes: 'Allergens: nuts & milk.\nKeep chilled.' };
  const original = structuredClone(recipe);
  const email = new URL(component.recipeShareLink(recipe, 'email'));
  const whatsapp = new URL(component.recipeShareLink(recipe, 'whatsapp'));
  assert.equal(email.protocol, 'mailto:');
  assert.deepEqual([...email.searchParams.keys()], ['subject', 'body']);
  assert.equal(email.searchParams.get('subject'), `Recipe: ${recipe.name}`);
  assert.equal(whatsapp.origin, 'https://wa.me'); assert.equal(whatsapp.pathname, '/');
  assert.deepEqual([...whatsapp.searchParams.keys()], ['text']);
  const text = whatsapp.searchParams.get('text');
  assert.equal(email.searchParams.get('body').replace(/\r\n/g, '\n'), text);
  for (const content of [recipe.name, recipe.description, `${recipe.minutes} min`, `${recipe.servings} servings`,
    'Breakfast', 'Recipe goals:', '- ½ cup oats & milk', '- Berries + nuts',
    'Preparation\n1. Mix.\nLet rest.\n2. Serve & enjoy!', 'Nutrition notes and allergens\n' + recipe.notes]) {
    assert.ok(text.includes(content), content);
  }
  assert.deepEqual(recipe, original);
  assert.equal(component.status, ''); // Preparing a message does not claim it was sent.
});

test('sharing uses the active language, omits empty sections, and keeps email subjects on one line', () => {
  const component = library(); component.lang = 'fr';
  const recipe = { ...fr[0], description: '', goals: [], notes: '' };
  const text = new URL(component.recipeShareLink(recipe, 'whatsapp')).searchParams.get('text');
  for (const content of ['Déjeuner', 'portions', 'Ingrédients\n', 'Préparation\n', ...recipe.ingredients, ...recipe.steps]) {
    assert.ok(text.includes(content), content);
  }
  assert.equal(text.includes('Objectifs de la recette'), false);
  assert.equal(text.includes('Notes nutritionnelles'), false);
  assert.equal(text.includes('\n\n\n'), false);
  recipe.name = 'Recette\r\nBcc: someone@example.com';
  const email = new URL(component.recipeShareLink(recipe, 'email'));
  assert.equal(email.searchParams.get('subject'), 'Recette: Recette Bcc: someone@example.com');
  assert.equal(email.searchParams.has('bcc'), false);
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

const aiRequest = { meal: 'lunch', goals: ['cholesterol', 'glucose'], servings: 2, time: 'quick', preferences: 'No peanuts; use lentils.' };
const aiReply = { ...en[2], id: 'untrusted-model-id', minutes: 15, goals: ['cholesterol', 'glucose'] };

test('prompts cover every meal and easy time level in both languages using the recipe JSON schema', () => {
  for (const lang of ['en', 'fr']) {
    for (const meal of ['breakfast', 'lunch', 'dinner']) {
      for (const [time, range] of Object.entries(RECIPE_TIME_RANGES)) {
        const request = { ...aiRequest, meal, time };
        const prompt = buildRecipeAiPrompt(lang, request);
        assert.ok(prompt.includes(`${range.min}–${range.max}`));
        assert.ok(prompt.includes(aiRequest.preferences));
        assert.ok(prompt.includes(lang === 'en' ? 'Difficulty: easy' : 'Difficulté : facile'));
        assert.ok(prompt.includes(lang === 'en' ? 'Do not guarantee' : 'Ne garantir'));
        const example = JSON.parse(prompt.match(/```json\n([\s\S]*?)\n```/)[1]);
        assert.equal(example.meal, meal); assert.equal(example.servings, 2); assert.deepEqual(example.goals, aiRequest.goals);
        assert.equal(parseRecipeAiResponse(JSON.stringify(example), request, 'app-owned-id').id, 'app-owned-id');
      }
    }
  }
  const noGoals = buildRecipeAiPrompt('en', { ...aiRequest, goals: [] });
  assert.ok(noGoals.includes('Prepare a balanced meal.'));
  assert.ok(buildRecipeAiPrompt('fr', { ...aiRequest, meal: 'breakfast' }).includes('repas du matin'));
});

test('AI reply parsing accepts raw and fenced JSON, ignores model IDs and unknown fields', () => {
  const text = JSON.stringify({ ...aiReply, extra: 'not part of the schema' });
  for (const reply of [text, '\uFEFF' + text, 'Here is your recipe:\n```json\n' + text + '\n```\nEnjoy!']) {
    const recipe = parseRecipeAiResponse(reply, aiRequest, 'local-id');
    assert.equal(recipe.id, 'local-id'); assert.equal(recipe.name, aiReply.name); assert.equal(recipe.extra, undefined);
  }
});

test('AI reply parsing rejects malformed JSON, mismatched preferences, and out-of-range time', () => {
  const check = (text, reason) => assert.throws(() => parseRecipeAiResponse(text, aiRequest, 'local-id'),
    error => error instanceof RecipeAiError && error.reason === reason);
  check('  ', 'empty');
  for (const value of ['broken', 'null', '[]', '{}', JSON.stringify({ ...aiReply, ingredients: [] }),
    '```json\n' + JSON.stringify(aiReply) + '\n```\n```json\n' + JSON.stringify(aiReply) + '\n```']) check(value, 'invalid');
  for (const fields of [{ meal: 'dinner' }, { servings: 1 }, { goals: ['weight'] }]) check(JSON.stringify({ ...aiReply, ...fields }), 'mismatch');
  for (const [time, range] of Object.entries(RECIPE_TIME_RANGES)) {
    for (const minutes of [range.min - 1, range.max + 1].filter(value => value > 0)) {
      assert.throws(() => parseRecipeAiResponse(JSON.stringify({ ...aiReply, minutes }), { ...aiRequest, time }, 'local-id'),
        error => error.reason === 'time');
    }
  }
});

test('ChatGPT reply fills the editor for review and preserves the application ID until saved', () => {
  const component = library(); component.openEditor();
  Object.assign(component.draft, { meal: 'lunch', goals: [...aiRequest.goals], servings: 2 });
  const id = component.draft.id;
  component.buildAiPrompt(); assert.equal(component.aiPromptCurrent, true);
  component.aiResponse = '```json\n' + JSON.stringify(aiReply) + '\n```'; component.applyAiResponse();
  assert.equal(component.draft.id, id); assert.equal(component.draft.name, aiReply.name);
  assert.equal(component.ingredientsText, aiReply.ingredients.join('\n'));
  assert.equal(component.recipes.length, 6); assert.ok(component.aiStatus);
  component.saveRecipe(); assert.equal(component.recipes.length, 7); assert.equal(component.recipes.at(-1).id, id);
  assert.equal(component.aiPrompt, ''); assert.equal(component.aiResponse, '');
});

test('failed or stale ChatGPT replies leave manually entered recipe content unchanged', () => {
  const changes = [
    c => c.draft.meal = 'dinner', c => c.draft.servings = 3, c => c.toggleGoal('weight', true),
    c => c.aiTime = 'longer', c => c.aiPreferences = 'No soy', c => c.lang = 'fr'
  ];
  for (const change of changes) {
    const component = library(); component.openEditor();
    component.draft.name = 'Manual recipe'; component.ingredientsText = 'Manual ingredients'; component.buildAiPrompt();
    change(component); assert.equal(component.aiPromptCurrent, false);
    component.aiResponse = JSON.stringify(aiReply); component.applyAiResponse();
    assert.equal(component.draft.name, 'Manual recipe'); assert.equal(component.ingredientsText, 'Manual ingredients'); assert.ok(component.aiError);
    component.buildAiPrompt(); assert.equal(component.aiResponse, ''); assert.equal(component.aiPromptCurrent, true);
    component.aiResponse = 'invalid'; component.applyAiResponse(); assert.equal(component.draft.name, 'Manual recipe');
  }
});

test('ChatGPT helper checks serving counts and reports clipboard failures without claiming success', async () => {
  const component = library(); component.openEditor(); component.draft.servings = null; component.buildAiPrompt();
  assert.equal(component.aiPrompt, ''); assert.ok(component.aiError);
  component.draft.servings = 1; component.buildAiPrompt();
  const descriptor = Object.getOwnPropertyDescriptor(global, 'navigator');
  let copied = '';
  try {
    Object.defineProperty(global, 'navigator', { configurable: true, value: { clipboard: { writeText: async text => copied = text } } });
    await component.copyAiPrompt(); assert.equal(copied, component.aiPrompt); assert.equal(component.aiCopied, true);
    global.navigator.clipboard.writeText = async () => { throw new Error('denied'); };
    await component.copyAiPrompt(); assert.equal(component.aiCopied, false); assert.ok(component.aiError.includes('manually'));
    component.aiTime = 'medium'; copied = ''; await component.copyAiPrompt(); assert.equal(copied, '');
  } finally {
    if (descriptor) Object.defineProperty(global, 'navigator', descriptor); else delete global.navigator;
  }
});
