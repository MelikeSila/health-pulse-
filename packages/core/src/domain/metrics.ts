import type { MetricKey, MetricUnit } from './types.js';

export type MetricGroup = 'activity' | 'nutrition' | 'body';

export interface MetricMeta {
  key: MetricKey;
  label: string;
  group: MetricGroup;
  unit: MetricUnit;
}

export interface GoalPair {
  metric: MetricKey;
  goal: MetricKey;
  label: string;
}

export const METRIC_CATALOG: readonly MetricMeta[] = [
  { key: 'steps', label: 'Steps', group: 'activity', unit: 'steps' },
  { key: 'steps_goal', label: 'Steps goal', group: 'activity', unit: 'steps' },
  { key: 'active_minutes', label: 'Active minutes', group: 'activity', unit: 'min' },
  { key: 'calories_burned', label: 'Calories burned', group: 'activity', unit: 'kcal' },
  { key: 'active_calories_goal', label: 'Active calorie goal', group: 'activity', unit: 'kcal' },
  { key: 'fat_burned_grams', label: 'Fat burned', group: 'activity', unit: 'g' },
  { key: 'calories_in', label: 'Calories eaten', group: 'nutrition', unit: 'kcal' },
  { key: 'calories_goal', label: 'Calorie goal', group: 'nutrition', unit: 'kcal' },
  { key: 'protein_grams', label: 'Protein', group: 'nutrition', unit: 'g' },
  { key: 'carbs_grams', label: 'Carbs', group: 'nutrition', unit: 'g' },
  { key: 'fat_grams', label: 'Fat', group: 'nutrition', unit: 'g' },
  { key: 'water_ml', label: 'Water', group: 'nutrition', unit: 'ml' },
  { key: 'resting_hr', label: 'Resting heart rate', group: 'body', unit: 'bpm' },
  { key: 'sleep_minutes', label: 'Sleep', group: 'body', unit: 'min' },
];

export const GOAL_PAIRS: readonly GoalPair[] = [
  { metric: 'steps', goal: 'steps_goal', label: 'Steps' },
  { metric: 'calories_in', goal: 'calories_goal', label: 'Calories eaten' },
  { metric: 'calories_burned', goal: 'active_calories_goal', label: 'Active calories' },
];
