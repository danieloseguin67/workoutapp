import { Lang } from './i18n';
import { Recipe, Meal, RecipeGoal, isRecipeList } from './recipes';

export const RECIPE_TIME_LEVELS = ['quick', 'medium', 'longer'] as const;
export type RecipeTimeLevel = typeof RECIPE_TIME_LEVELS[number];
export const RECIPE_TIME_RANGES: Record<RecipeTimeLevel, { min: number; max: number }> = {
  quick: { min: 1, max: 20 }, medium: { min: 21, max: 40 }, longer: { min: 41, max: 60 }
};
export interface RecipeAiRequest {
  meal: Meal;
  goals: RecipeGoal[];
  servings: number;
  time: RecipeTimeLevel;
  preferences: string;
}

export function buildRecipeAiPrompt(lang: Lang, request: RecipeAiRequest): string {
  const range = RECIPE_TIME_RANGES[request.time];
  const french = lang === 'fr';
  const meals: Record<Meal, string> = french
    ? { breakfast: 'déjeuner (repas du matin)', lunch: 'dîner (repas du midi)', dinner: 'souper (repas du soir)' }
    : { breakfast: 'breakfast', lunch: 'lunch', dinner: 'dinner' };
  const guidance: Record<RecipeGoal, string> = french ? {
    weight: '- Gestion du poids : prévoir des portions raisonnables, des fibres et des protéines rassasiantes, sans promettre une perte de poids.',
    cholesterol: '- Santé du cholestérol LDL : privilégier les fibres (avoine, orge ou légumineuses selon le repas), les protéines maigres et les gras insaturés à la place des gras saturés.',
    glucose: '- Gestion de la glycémie : prévoir des portions mesurées de glucides riches en fibres, des protéines et des légumes non féculents lorsque cela convient au repas; limiter les sucres ajoutés.'
  } : {
    weight: '- Weight management: use reasonable portions, fiber, and filling protein without promising weight loss.',
    cholesterol: '- LDL cholesterol health: favor fiber (oats, barley, or legumes as appropriate), lean proteins, and unsaturated fats in place of saturated fats.',
    glucose: '- Blood sugar management: include measured portions of fiber-rich carbohydrates, protein, and non-starchy vegetables where appropriate for the meal; limit added sugar.'
  };
  const example = {
    name: french ? 'Nom de la recette' : 'Recipe name', meal: request.meal,
    description: french ? 'Une courte description.' : 'A short description.',
    minutes: range.max, servings: request.servings, goals: request.goals,
    ingredients: [french ? 'Quantité et ingrédient pour toute la recette' : 'Quantity and ingredient for the whole recipe'],
    steps: [french ? 'Une étape simple et précise.' : 'One clear, easy step.'],
    notes: french ? 'Expliquer les choix nutritionnels, les portions et les allergènes.' : 'Explain ingredient choices, portions, and allergens.'
  };
  return [
    french ? 'Crée UNE recette originale en français pour un cuisinier débutant, selon ces préférences.' : 'Create ONE original recipe in English for a beginner cook, using these preferences.',
    `${french ? 'Repas' : 'Meal'}: ${meals[request.meal]} (meal = "${request.meal}").`,
    `${french ? 'Portions exactes' : 'Exact servings'}: ${request.servings}.`,
    french ? `Difficulté : facile. Temps total : ${range.min}–${range.max} minutes, préparation, cuisson et attente comprises.` : `Difficulty: easy. Total time: ${range.min}–${range.max} minutes, including preparation, cooking, and waiting.`,
    french ? 'Utiliser des ingrédients courants, du matériel de base et des étapes simples. Ne pas allonger artificiellement la recette pour atteindre le temps demandé.' : 'Use common ingredients, basic equipment, and simple steps. Do not add artificial delays to meet the requested time.',
    ...(request.goals.length ? request.goals.map(goal => guidance[goal]) : [french ? '- Préparer un repas équilibré.' : '- Prepare a balanced meal.']),
    ...(request.preferences.trim() ? [`${french ? 'Préférences, ingrédients et allergies à respecter' : 'Preferences, ingredients, and allergies to respect'}: ${request.preferences.trim()}`] : []),
    french ? 'Indiquer les quantités pour la recette entière, puis comment répartir les portions. Mentionner les allergènes et toute substitution à vérifier. Donner les températures et critères de cuisson sécuritaire si nécessaire.' : 'Give quantities for the entire recipe and explain how to divide servings. Identify allergens and substitutions that need checking. Include safe cooking temperatures and doneness guidance where needed.',
    french ? 'Ne garantir ni perte de poids, ni baisse du LDL ou de la glycémie, ni hausse du HDL. Ne pas donner de conseils sur les médicaments. Pour le diabète, rappeler brièvement que les portions de glucides sont individuelles.' : 'Do not guarantee weight loss, reduced LDL or blood glucose, or increased HDL. Do not give medication advice. For diabetes, briefly note that carbohydrate portions are individual.',
    french ? 'Répondre UNIQUEMENT avec un objet JSON dans un bloc ```json, sans commentaire. Garder exactement meal, servings et goals ci-dessous. minutes doit être un entier dans la plage demandée. ingredients et steps sont des listes de chaînes non vides. Ne pas inclure d’identifiant.' : 'Reply ONLY with one JSON object in a ```json code block, without commentary. Keep exactly the meal, servings, and goals below. minutes must be a whole number in the requested range. ingredients and steps are lists of nonempty strings. Do not include an ID.',
    '```json', JSON.stringify(example, null, 2), '```'
  ].join('\n');
}

export type RecipeAiErrorReason = 'empty' | 'invalid' | 'mismatch' | 'time';
export class RecipeAiError extends Error {
  constructor(readonly reason: RecipeAiErrorReason) { super(reason); }
}

/** Treat model output as untrusted data. Only a validated recipe can reach the editor. */
export function parseRecipeAiResponse(text: string, request: RecipeAiRequest, id: string): Recipe {
  const clean = text.replace(/^\uFEFF/, '').trim();
  if (!clean) throw new RecipeAiError('empty');
  let parsed: unknown;
  try {
    const blocks = [...clean.matchAll(/```(?:json)?\s*\n([\s\S]*?)```/gi)];
    if (blocks.length > 1) throw new Error('multiple recipes');
    parsed = JSON.parse(blocks.length ? blocks[0][1] : clean);
  } catch { throw new RecipeAiError('invalid'); }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new RecipeAiError('invalid');
  const recipe = { ...parsed, id };
  if (!isRecipeList([recipe])) throw new RecipeAiError('invalid');
  // isRecipeList validates the unknown object before any field is read.
  const valid = recipe as Recipe;
  if (valid.meal !== request.meal || valid.servings !== request.servings ||
      valid.goals.length !== request.goals.length || !request.goals.every(goal => valid.goals.includes(goal))) throw new RecipeAiError('mismatch');
  const range = RECIPE_TIME_RANGES[request.time];
  if (valid.minutes < range.min || valid.minutes > range.max) throw new RecipeAiError('time');
  return {
    id, name: valid.name.trim(), meal: valid.meal, description: valid.description.trim(), minutes: valid.minutes,
    servings: valid.servings, goals: [...request.goals], ingredients: valid.ingredients.map(line => line.trim()),
    steps: valid.steps.map(line => line.trim()), notes: valid.notes.trim()
  };
}
