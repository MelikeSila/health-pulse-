import type { ComparisonOperator, Condition, DailySummary, MetricKey } from '../domain/types.js';
import { ValidationError } from '../domain/errors.js';

export function compare(actual: number, operator: ComparisonOperator, expected: number): boolean {
  switch (operator) {
    case 'gt':
      return actual > expected;
    case 'gte':
      return actual >= expected;
    case 'lt':
      return actual < expected;
    case 'lte':
      return actual <= expected;
    case 'eq':
      return actual === expected;
  }
}

export function evaluateCondition(condition: Condition, summary: DailySummary | null): boolean {
  switch (condition.type) {
    case 'and':
      return condition.conditions.every((c) => evaluateCondition(c, summary));
    case 'or':
      return condition.conditions.some((c) => evaluateCondition(c, summary));
    case 'not':
      return !evaluateCondition(condition.condition, summary);
    case 'metric': {
      const metric = summary?.metrics[condition.metric];
      if (!metric) return false;
      return compare(metric.value, condition.operator, condition.value);
    }
    case 'goal_percentage': {
      const metric = summary?.metrics[condition.metric];
      const goal = summary?.metrics[condition.goalMetric];
      if (!metric || !goal || goal.value <= 0) return false;
      const percent = (metric.value / goal.value) * 100;
      return compare(percent, condition.operator, condition.percent);
    }
  }
}

const VALID_OPERATORS: readonly ComparisonOperator[] = ['gt', 'gte', 'lt', 'lte', 'eq'];

export function validateCondition(condition: unknown): asserts condition is Condition {
  if (!condition || typeof condition !== 'object') {
    throw new ValidationError('Condition must be an object');
  }
  const c = condition as Record<string, unknown>;
  switch (c.type) {
    case 'and':
    case 'or':
      if (!Array.isArray(c.conditions) || c.conditions.length === 0) {
        throw new ValidationError(`'${c.type}' requires a non-empty conditions array`);
      }
      c.conditions.forEach(validateCondition);
      return;
    case 'not':
      validateCondition(c.condition);
      return;
    case 'metric':
      requireMetric(c.metric);
      requireOperator(c.operator);
      requireNumber(c.value, 'value');
      return;
    case 'goal_percentage':
      requireMetric(c.metric);
      requireMetric(c.goalMetric);
      requireOperator(c.operator);
      requireNumber(c.percent, 'percent');
      return;
    default:
      throw new ValidationError(`Unknown condition type: ${String(c.type)}`);
  }
}

function requireMetric(value: unknown): asserts value is MetricKey {
  if (typeof value !== 'string' || value.length === 0) {
    throw new ValidationError('Condition metric must be a non-empty string');
  }
}

function requireOperator(value: unknown): asserts value is ComparisonOperator {
  if (typeof value !== 'string' || !VALID_OPERATORS.includes(value as ComparisonOperator)) {
    throw new ValidationError(`Operator must be one of: ${VALID_OPERATORS.join(', ')}`);
  }
}

function requireNumber(value: unknown, field: string): asserts value is number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new ValidationError(`Condition '${field}' must be a finite number`);
  }
}
