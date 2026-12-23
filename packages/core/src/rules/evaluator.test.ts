import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { evaluateCondition, evaluateRule, localClock, renderNotification } from '../index.js';
import type { DailySummary, Rule } from '../domain/types.js';

const summary: DailySummary = {
  date: '2026-12-22',
  timezone: 'UTC',
  sources: ['yazio', 'garmin'],
  metrics: {
    calories_in: { key: 'calories_in', value: 1000, unit: 'kcal', provider: 'yazio', updatedAt: '2026-12-22T12:00:00Z' },
    calories_goal: { key: 'calories_goal', value: 2000, unit: 'kcal', provider: 'yazio', updatedAt: '2026-12-22T08:00:00Z' },
    fat_burned_grams: { key: 'fat_burned_grams', value: 12, unit: 'g', provider: 'garmin', updatedAt: '2026-12-22T12:00:00Z' },
  },
};

function makeRule(overrides: Partial<Rule> = {}): Rule {
  return {
    id: 'r1',
    name: 'Test',
    enabled: true,
    trigger: { type: 'schedule', time: '14:00' },
    title: 'Halfway',
    message: 'You ate {{calories_in}} of {{calories_goal}} kcal',
    channels: ['in_app'],
    cooldownMinutes: 60,
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
    ...overrides,
  };
}

describe('localClock', () => {
  it('computes local hour and ISO weekday', () => {
    const clock = localClock(new Date('2026-12-22T14:05:00Z'), 'UTC');
    assert.equal(clock.hour, 14);
    assert.equal(clock.minute, 5);
    assert.equal(clock.isoWeekday, 2);
    assert.equal(clock.dateKey, '2026-12-22');
  });
});

describe('evaluateCondition', () => {
  it('evaluates goal percentage', () => {
    const cond = {
      type: 'goal_percentage' as const,
      metric: 'calories_in' as const,
      goalMetric: 'calories_goal' as const,
      operator: 'gte' as const,
      percent: 50,
    };
    assert.equal(evaluateCondition(cond, summary), true);
    assert.equal(evaluateCondition({ ...cond, percent: 60 }, summary), false);
  });

  it('composes and/or/not', () => {
    const cond = {
      type: 'and' as const,
      conditions: [
        { type: 'metric' as const, metric: 'fat_burned_grams' as const, operator: 'lt' as const, value: 20 },
        { type: 'not' as const, condition: { type: 'metric' as const, metric: 'steps' as const, operator: 'gte' as const, value: 1000 } },
      ],
    };
    assert.equal(evaluateCondition(cond, summary), true);
  });
});

describe('evaluateRule', () => {
  const ctx = { now: new Date('2026-12-22T14:05:00Z'), timezone: 'UTC', summary };

  it('fires inside schedule window', () => {
    assert.equal(evaluateRule(makeRule(), ctx).shouldFire, true);
    assert.equal(evaluateRule(makeRule(), { ...ctx, now: new Date('2026-12-22T14:40:00Z') }).shouldFire, false);
  });

  it('respects cooldown', () => {
    const rule = makeRule({ lastFiredAt: '2026-12-22T14:00:00Z', cooldownMinutes: 60 });
    assert.equal(evaluateRule(rule, ctx).shouldFire, false);
  });

  it('fires on condition trigger', () => {
    const rule = makeRule({
      trigger: {
        type: 'condition',
        condition: { type: 'goal_percentage', metric: 'calories_in', goalMetric: 'calories_goal', operator: 'gte', percent: 50 },
      },
    });
    assert.equal(evaluateRule(rule, ctx).shouldFire, true);
  });
});

describe('renderNotification', () => {
  it('interpolates metric values', () => {
    assert.equal(renderNotification(makeRule(), summary).body, 'You ate 1000 of 2000 kcal');
  });
});
