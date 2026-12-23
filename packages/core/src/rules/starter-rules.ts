import type { NotificationChannel, Trigger } from '../domain/types.js';

export interface RuleDraft {
  name: string;
  enabled: boolean;
  trigger: Trigger;
  title: string;
  message: string;
  channels: NotificationChannel[];
  cooldownMinutes: number;
}

export const STARTER_RULES: readonly RuleDraft[] = [
  {
    name: 'Move nudge',
    enabled: true,
    trigger: {
      type: 'condition',
      condition: { type: 'metric', metric: 'steps', operator: 'lt', value: 1500 },
    },
    title: 'Time to move',
    message: 'Only {{steps}} of {{steps_goal}} steps today — a short walk will get you going.',
    channels: ['in_app'],
    cooldownMinutes: 1440,
  },
  {
    name: 'Hydration & meals check',
    enabled: true,
    trigger: { type: 'schedule', time: '14:00' },
    title: 'Midday check-in',
    message: 'Check your water and meals logged today so nutrition stays on track.',
    channels: ['in_app'],
    cooldownMinutes: 1440,
  },
  {
    name: 'Sleep recovery',
    enabled: true,
    trigger: {
      type: 'condition',
      condition: { type: 'metric', metric: 'sleep_minutes', operator: 'lt', value: 420 },
    },
    title: 'Sleep debt',
    message: 'You slept {{sleep_minutes}} min — aim for at least 7 hours tonight.',
    channels: ['in_app'],
    cooldownMinutes: 1440,
  },
  {
    name: 'Evening recap',
    enabled: true,
    trigger: { type: 'schedule', time: '20:00' },
    title: 'Daily recap',
    message: 'Steps {{steps}}/{{steps_goal}}, burned {{calories_burned}} kcal, sleep {{sleep_minutes}} min.',
    channels: ['in_app'],
    cooldownMinutes: 1440,
  },
];
