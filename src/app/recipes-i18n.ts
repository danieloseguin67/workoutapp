import { Lang } from './i18n';

const en = {
  title: 'Recipes', eyebrow: 'EVERYDAY NOURISHMENT',
  intro: 'Breakfast, lunch, and dinner ideas for your health goals.',
  add: 'Add a recipe', edit: 'Edit recipe', remove: 'Delete', cancel: 'Cancel', save: 'Save recipe',
  import: 'Import JSON', export: 'Export JSON', all: 'All meals',
  breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner',
  weight: 'Weight management', cholesterol: 'LDL cholesterol', glucose: 'Blood sugar',
  anyGoal: 'All goals', goal: 'Recipe goals', meal: 'Meal', search: 'Search recipes or ingredients',
  name: 'Recipe name', description: 'Short description', minutes: 'Total time (minutes)',
  servings: 'Servings', ingredients: 'Ingredients', steps: 'Preparation', notes: 'Nutrition notes and allergens',
  lineHint: 'One ingredient or step per line. Include ingredient quantities for the whole recipe.',
  goalsHint: 'Optional labels for organizing recipes; they do not certify health effects.',
  empty: 'No recipes found', emptyHint: 'Try another filter or add your own recipe.',
  details: 'Ingredients and preparation', portion: 'servings', minuteUnit: 'min',
  stored: 'Recipes are saved in this browser. Export JSON to keep a file or move them to another device.',
  memory: 'Auto-save is off. Use Save now to keep changes in this browser, or export a JSON file.',
  guidanceTitle: 'A balanced approach',
  guidance: 'Choose fiber-rich whole grains, beans, vegetables, and lean proteins. Replace saturated fats with unsaturated fats, limit added sugar, and adapt portions to your energy needs. These patterns can support weight, LDL cholesterol, and blood-glucose management. No recipe guarantees weight loss, lower blood sugar, or higher HDL (good) cholesterol.',
  personal: 'If you manage diabetes or take glucose-lowering medicines, agree on carbohydrate portions with your care team. Recipe goal labels are organizational, not medical ratings.',
  source: 'American Heart Association: cooking to lower cholesterol',
  sourceGlucose: 'American Diabetes Association: the diabetes plate',
  invalid: 'Check the name, meal, time (1–1440), servings (1–100), ingredients, and preparation steps.',
  badImport: 'Invalid recipe JSON. Nothing was changed. Use an exported recipe list with unique IDs, meal, name, description, minutes, servings, goals, ingredients, steps, and notes.',
  imported: 'Recipes imported.', saved: 'Recipe saved.', deleted: 'Recipe deleted.',
  confirmImport: 'Replace all recipes with this JSON file? Workouts, profile, and history will be kept.',
  confirmDelete: 'Delete this recipe?', discard: 'Discard the unsaved recipe changes?',
  editing: 'Finish or cancel the recipe form before importing.', exportDone: 'Recipe JSON downloaded.'
};

const fr: Record<keyof typeof en, string> = {
  title: 'Recettes', eyebrow: 'BIEN MANGER AU QUOTIDIEN',
  intro: 'Des idées de déjeuner, dîner et souper pour vos objectifs de santé.',
  add: 'Ajouter une recette', edit: 'Modifier la recette', remove: 'Supprimer', cancel: 'Annuler', save: 'Enregistrer la recette',
  import: 'Importer JSON', export: 'Exporter JSON', all: 'Tous les repas',
  breakfast: 'Déjeuner', lunch: 'Dîner', dinner: 'Souper',
  weight: 'Gestion du poids', cholesterol: 'Cholestérol LDL', glucose: 'Glycémie',
  anyGoal: 'Tous les objectifs', goal: 'Objectifs de la recette', meal: 'Repas', search: 'Rechercher une recette ou un ingrédient',
  name: 'Nom de la recette', description: 'Courte description', minutes: 'Temps total (minutes)',
  servings: 'Portions', ingredients: 'Ingrédients', steps: 'Préparation', notes: 'Notes nutritionnelles et allergènes',
  lineHint: 'Un ingrédient ou une étape par ligne. Indiquer les quantités pour la recette entière.',
  goalsHint: 'Étiquettes facultatives pour classer les recettes; elles ne certifient aucun effet sur la santé.',
  empty: 'Aucune recette trouvée', emptyHint: 'Essayez un autre filtre ou ajoutez votre recette.',
  details: 'Ingrédients et préparation', portion: 'portions', minuteUnit: 'min',
  stored: 'Les recettes sont conservées dans ce navigateur. Exportez le JSON pour garder un fichier ou les transférer sur un autre appareil.',
  memory: 'La sauvegarde automatique est désactivée. Utilisez Enregistrer maintenant pour conserver les changements, ou exportez un fichier JSON.',
  guidanceTitle: 'Une approche équilibrée',
  guidance: 'Privilégiez les grains entiers riches en fibres, les légumineuses, les légumes et les protéines maigres. Remplacez les gras saturés par des gras insaturés, limitez les sucres ajoutés et adaptez les portions à vos besoins. Ces habitudes peuvent aider à gérer le poids, le LDL et la glycémie. Aucune recette ne garantit une perte de poids, une baisse de glycémie ou une hausse du HDL (bon cholestérol).',
  personal: 'En cas de diabète ou de prise de médicaments contre la glycémie, convenez des portions de glucides avec votre équipe soignante. Les objectifs servent au classement, pas à une évaluation médicale.',
  source: 'American Heart Association : cuisiner pour réduire le cholestérol',
  sourceGlucose: 'American Diabetes Association : l’assiette du diabète',
  invalid: 'Vérifiez le nom, le repas, le temps (1–1440), les portions (1–100), les ingrédients et les étapes.',
  badImport: 'JSON de recettes invalide. Rien n’a changé. Utilisez une liste exportée avec des identifiants uniques, meal, name, description, minutes, servings, goals, ingredients, steps et notes.',
  imported: 'Recettes importées.', saved: 'Recette enregistrée.', deleted: 'Recette supprimée.',
  confirmImport: 'Remplacer toutes les recettes par ce fichier JSON? Les séances, le profil et l’historique seront conservés.',
  confirmDelete: 'Supprimer cette recette?', discard: 'Abandonner les modifications non enregistrées de cette recette?',
  editing: 'Terminez ou annulez le formulaire avant d’importer.', exportDone: 'Fichier JSON des recettes téléchargé.'
};

export type RecipeTextKey = keyof typeof en;
export const RECIPE_TEXT: Record<Lang, Record<RecipeTextKey, string>> = { en, fr };
