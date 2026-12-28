import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { isRecipeList, MEALS } from '../src/app/recipes.ts';

const readRecipes = name => JSON.parse(readFileSync(new URL(`../src/app/${name}`, import.meta.url), 'utf8'));
const en = readRecipes('recipes.en.json');
const fr = readRecipes('recipes.json');

test('both starter collections are valid, cover all meals, and have matching IDs', () => {
  for (const recipes of [en, fr]) {
    assert.equal(isRecipeList(recipes), true);
    for (const meal of MEALS) assert.equal(recipes.filter(recipe => recipe.meal === meal).length, 2);
  }
  assert.deepEqual(en.map(recipe => recipe.id), fr.map(recipe => recipe.id));
});

test('a JSON round trip preserves recipes, including accented text and multiline steps', () => {
  const restored = JSON.parse(JSON.stringify(fr));
  assert.equal(isRecipeList(restored), true);
  assert.deepEqual(restored, fr);
  assert.equal(isRecipeList([]), true); // An intentionally empty exported collection is valid.
});

test('imports reject duplicate IDs instead of silently overwriting recipes', () => {
  assert.equal(isRecipeList([en[0], structuredClone(en[0])]), false);
});

test('imports reject malformed fields anywhere in a collection', () => {
  const invalidFields = [
    { id: '' }, { name: ' ' }, { meal: 'snack' }, { description: null }, { notes: [] },
    { minutes: 0 }, { minutes: 1.5 }, { minutes: 1441 }, { minutes: '10' }, { minutes: Infinity },
    { servings: 0 }, { servings: 101 }, { servings: null },
    { goals: ['hdl-cure'] }, { goals: ['weight', 'weight'] }, { goals: null },
    { ingredients: [] }, { ingredients: [' '] }, { ingredients: [42] },
    { steps: [] }, { steps: [null] }
  ];
  for (const fields of invalidFields) {
    assert.equal(isRecipeList([en[1], { ...en[0], ...fields }]), false, JSON.stringify(fields));
  }
  for (const value of [null, {}, { recipes: en }, 'recipes', [null], [false]]) assert.equal(isRecipeList(value), false);
});

test('custom recipes can omit goal labels and use the documented numeric boundaries', () => {
  assert.equal(isRecipeList([{ ...en[0], minutes: 1, servings: 1, goals: [], description: '', notes: '' }]), true);
  assert.equal(isRecipeList([{ ...en[0], minutes: 1440, servings: 100 }]), true);
});
