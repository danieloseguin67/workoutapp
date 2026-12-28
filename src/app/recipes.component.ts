import { Component, EventEmitter, Input, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Lang } from './i18n';
import { MEALS, RECIPE_GOALS, Meal, Recipe, RecipeGoal, isRecipeList } from './recipes';
import { RECIPE_TEXT, RecipeTextKey } from './recipes-i18n';

@Component({
  selector: 'app-recipes', standalone: true, imports: [FormsModule],
  templateUrl: './recipes.component.html', styleUrl: './recipes.component.css'
})
export class RecipesComponent {
  @Input({ required: true }) recipes: Recipe[] = [];
  @Input() lang: Lang = 'fr';
  @Input() autoSave = true;
  @Output() recipesChange = new EventEmitter<Recipe[]>();
  @Output() editingChange = new EventEmitter<boolean>();
  readonly meals = MEALS;
  readonly goals = RECIPE_GOALS;
  mealFilter: Meal | '' = '';
  goalFilter: RecipeGoal | '' = '';
  search = '';
  draft: Recipe | null = null;
  ingredientsText = '';
  stepsText = '';
  editingExisting = false;
  error = '';
  status = '';
  importBusy = false;

  t(key: RecipeTextKey): string { return RECIPE_TEXT[this.lang][key]; }
  private normalize(text: string): string { return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); }
  get filteredRecipes(): Recipe[] {
    const query = this.normalize(this.search.trim());
    return this.recipes.filter(recipe => (!this.mealFilter || recipe.meal === this.mealFilter) &&
      (!this.goalFilter || recipe.goals.includes(this.goalFilter)) &&
      (!query || this.normalize([recipe.name, recipe.description, ...recipe.ingredients].join(' ')).includes(query)));
  }

  openEditor(recipe?: Recipe): void {
    if (this.draft && !window.confirm(this.t('discard'))) return;
    this.draft = recipe ? structuredClone(recipe) : {
      id: crypto.randomUUID(), name: '', meal: this.mealFilter || 'breakfast', description: '',
      minutes: 15, servings: 1, goals: [], ingredients: [], steps: [], notes: ''
    };
    this.editingExisting = !!recipe;
    this.ingredientsText = this.draft.ingredients.join('\n');
    this.stepsText = this.draft.steps.join('\n');
    this.error = ''; this.status = '';
    this.editingChange.emit(true);
    // The form is rendered by Angular before its heading receives focus.
    window.setTimeout(() => document.getElementById('recipe-editor-title')?.focus());
  }
  cancelEditor(): void {
    this.draft = null; this.error = ''; this.editingChange.emit(false);
  }
  toggleGoal(goal: RecipeGoal, checked: boolean): void {
    if (!this.draft) return;
    this.draft.goals = checked ? [...new Set([...this.draft.goals, goal])] : this.draft.goals.filter(item => item !== goal);
  }
  saveRecipe(): void {
    if (!this.draft) return;
    const lines = (text: string) => text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    const recipe: Recipe = { ...this.draft, name: this.draft.name.trim(), description: this.draft.description.trim(),
      notes: this.draft.notes.trim(), ingredients: lines(this.ingredientsText), steps: lines(this.stepsText) };
    if (!isRecipeList([recipe])) { this.error = this.t('invalid'); return; }
    this.recipesChange.emit(this.editingExisting ? this.recipes.map(item => item.id === recipe.id ? recipe : item) : [...this.recipes, recipe]);
    this.mealFilter = recipe.meal; this.goalFilter = ''; this.search = '';
    this.cancelEditor(); this.status = this.t('saved');
  }
  deleteRecipe(recipe: Recipe): void {
    if (!window.confirm(this.t('confirmDelete'))) return;
    this.recipesChange.emit(this.recipes.filter(item => item.id !== recipe.id));
    this.status = this.t('deleted');
  }
  exportRecipes(): void {
    const url = URL.createObjectURL(new Blob([JSON.stringify(this.recipes, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a'); link.href = url; link.download = 'mouvement-recipes.json'; link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    this.status = this.t('exportDone');
  }
  async importRecipes(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0]; if (!file) return;
    this.error = ''; this.status = '';
    if (this.draft) { this.error = this.t('editing'); input.value = ''; return; }
    this.importBusy = true;
    try {
      const parsed: unknown = JSON.parse((await file.text()).replace(/^\uFEFF/, ''));
      // A full application backup can also supply its recipes section.
      const recipes = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as { recipes?: unknown }).recipes : parsed;
      if (!isRecipeList(recipes)) throw new Error('invalid');
      if (!window.confirm(this.t('confirmImport'))) return;
      this.recipesChange.emit(structuredClone(recipes));
      this.mealFilter = ''; this.goalFilter = ''; this.search = ''; this.status = this.t('imported');
    } catch { this.error = this.t('badImport'); }
    finally { input.value = ''; this.importBusy = false; }
  }
}
