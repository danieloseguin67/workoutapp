import { Component, EventEmitter, Input, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Lang } from './i18n';
import { MEALS, RECIPE_GOALS, Meal, Recipe, RecipeGoal, isRecipeList } from './recipes';
import { RECIPE_TEXT, RecipeTextKey } from './recipes-i18n';
import { RecipeAiError, RecipeAiRequest, RECIPE_TIME_LEVELS, RecipeTimeLevel, buildRecipeAiPrompt, parseRecipeAiResponse } from './recipe-ai';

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
  readonly timeLevels = RECIPE_TIME_LEVELS;
  aiTime: RecipeTimeLevel = 'quick';
  aiPreferences = '';
  aiPrompt = '';
  aiResponse = '';
  aiError = '';
  aiStatus = '';
  aiCopied = false;
  private aiPreparedRequest: RecipeAiRequest | null = null;
  private aiPreparedSignature = '';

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
    this.resetAi();
    this.aiTime = this.draft.minutes <= 20 ? 'quick' : this.draft.minutes <= 40 ? 'medium' : 'longer';
    this.editingChange.emit(true);
    // The form is rendered by Angular before its heading receives focus.
    window.setTimeout(() => document.getElementById('recipe-editor-title')?.focus());
  }
  cancelEditor(): void {
    this.draft = null; this.error = ''; this.resetAi(); this.editingChange.emit(false);
  }
  private resetAi(): void {
    this.aiPreferences = ''; this.aiPrompt = ''; this.aiResponse = ''; this.aiError = ''; this.aiStatus = '';
    this.aiCopied = false; this.aiPreparedRequest = null; this.aiPreparedSignature = '';
  }
  private get aiRequest(): RecipeAiRequest | null {
    if (!this.draft) return null;
    return { meal: this.draft.meal, goals: [...this.draft.goals], servings: this.draft.servings, time: this.aiTime, preferences: this.aiPreferences.trim() };
  }
  private get aiSignature(): string { return JSON.stringify({ lang: this.lang, request: this.aiRequest }); }
  get aiPromptCurrent(): boolean { return !!this.aiPrompt && this.aiPreparedSignature === this.aiSignature; }
  buildAiPrompt(): void {
    const request = this.aiRequest;
    this.aiError = ''; this.aiStatus = ''; this.aiCopied = false;
    if (!request || !MEALS.includes(request.meal) || !RECIPE_TIME_LEVELS.includes(request.time) ||
        !Number.isInteger(request.servings) || request.servings < 1 || request.servings > 100) {
      this.aiError = this.t('aiRequestInvalid'); return;
    }
    this.aiPrompt = buildRecipeAiPrompt(this.lang, request);
    this.aiPreparedRequest = request; this.aiPreparedSignature = this.aiSignature;
    this.aiResponse = '';
  }
  async copyAiPrompt(): Promise<void> {
    this.aiError = ''; this.aiStatus = ''; this.aiCopied = false;
    if (!this.aiPromptCurrent) { this.aiError = this.t('aiStale'); return; }
    const prompt = this.aiPrompt;
    try {
      await navigator.clipboard.writeText(prompt);
      if (this.aiPromptCurrent && this.aiPrompt === prompt) { this.aiCopied = true; this.aiStatus = this.t('aiCopied'); }
    } catch { this.aiError = this.t('aiClipboard'); }
  }
  applyAiResponse(): void {
    this.aiError = ''; this.aiStatus = '';
    if (!this.draft || !this.aiPreparedRequest || !this.aiPromptCurrent) { this.aiError = this.t('aiStale'); return; }
    try {
      const recipe = parseRecipeAiResponse(this.aiResponse, this.aiPreparedRequest, this.draft.id);
      this.draft = recipe;
      this.ingredientsText = recipe.ingredients.join('\n'); this.stepsText = recipe.steps.join('\n');
      this.error = ''; this.aiStatus = this.t('aiReview');
      window.setTimeout(() => document.getElementById('recipe-content-title')?.focus());
    } catch (error) {
      const reason = error instanceof RecipeAiError ? error.reason : 'invalid';
      const keys = { empty: 'aiEmpty', invalid: 'aiInvalid', mismatch: 'aiMismatch', time: 'aiTimeMismatch' } as const;
      this.aiError = this.t(keys[reason]);
    }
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
  recipeShareLink(recipe: Recipe, channel: 'email' | 'whatsapp'): string {
    const text = [
      recipe.name,
      recipe.description,
      `${this.t(recipe.meal)} · ${recipe.minutes} ${this.t('minuteUnit')} · ${recipe.servings} ${this.t('portion')}`,
      recipe.goals.length ? `${this.t('goal')}: ${recipe.goals.map(goal => this.t(goal)).join(', ')}` : '',
      `${this.t('ingredients')}\n${recipe.ingredients.map(ingredient => `- ${ingredient}`).join('\n')}`,
      `${this.t('steps')}\n${recipe.steps.map((step, index) => `${index + 1}. ${step}`).join('\n')}`,
      recipe.notes ? `${this.t('notes')}\n${recipe.notes}` : ''
    ].filter(Boolean).join('\n\n');
    if (channel === 'whatsapp') return `https://wa.me/?text=${encodeURIComponent(text)}`;
    const subject = `${this.t('shareSubject')}: ${recipe.name.replace(/[\r\n]+/g, ' ')}`;
    const body = text.replace(/\r\n|\r|\n/g, '\r\n');
    return `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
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
