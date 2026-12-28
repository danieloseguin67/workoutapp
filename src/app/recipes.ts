export const MEALS = ['breakfast', 'lunch', 'dinner'] as const;
export const RECIPE_GOALS = ['weight', 'cholesterol', 'glucose'] as const;
export type Meal = typeof MEALS[number];
export type RecipeGoal = typeof RECIPE_GOALS[number];

export interface Recipe {
  id: string;
  name: string;
  meal: Meal;
  description: string;
  minutes: number;
  servings: number;
  goals: RecipeGoal[];
  ingredients: string[];
  steps: string[];
  notes: string;
}

/** Shared by recipe imports, browser storage, and full backups. Reject the whole list on error. */
export function isRecipeList(value: unknown): value is Recipe[] {
  if (!Array.isArray(value)) return false;
  const ids = new Set<string>();
  const text = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;
  const lines = (v: unknown): v is string[] => Array.isArray(v) && v.length > 0 && v.every(text);
  return value.every((item: unknown) => {
    if (!item || typeof item !== 'object') return false;
    const r = item as Recipe;
    if (!text(r.id) || ids.has(r.id) || !text(r.name) || !MEALS.includes(r.meal) ||
        typeof r.description !== 'string' || typeof r.notes !== 'string' ||
        !Number.isInteger(r.minutes) || r.minutes < 1 || r.minutes > 1440 ||
        !Number.isInteger(r.servings) || r.servings < 1 || r.servings > 100 ||
        !Array.isArray(r.goals) || new Set(r.goals).size !== r.goals.length || !r.goals.every(goal => RECIPE_GOALS.includes(goal)) ||
        !lines(r.ingredients) || !lines(r.steps)) return false;
    ids.add(r.id);
    return true;
  });
}
