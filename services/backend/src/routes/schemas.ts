import { z } from 'zod';
import type { Condition, MetricKey } from '@health-pulse/core';

const metricKey = z.custom<MetricKey>(
  (value) => typeof value === 'string' && value.length > 0,
  'Metric key must be a non-empty string',
);
const operator = z.enum(['gt', 'gte', 'lt', 'lte', 'eq']);

export const conditionSchema: z.ZodType<Condition> = z.lazy(() =>
  z.discriminatedUnion('type', [
    z.object({ type: z.literal('metric'), metric: metricKey, operator, value: z.number().finite() }),
    z.object({
      type: z.literal('goal_percentage'),
      metric: metricKey,
      goalMetric: metricKey,
      operator,
      percent: z.number().finite(),
    }),
    z.object({ type: z.literal('and'), conditions: z.array(conditionSchema).min(1) }),
    z.object({ type: z.literal('or'), conditions: z.array(conditionSchema).min(1) }),
    z.object({ type: z.literal('not'), condition: conditionSchema }),
  ]),
);

export const triggerSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('schedule'),
    time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
    daysOfWeek: z.array(z.number().int().min(1).max(7)).optional(),
  }),
  z.object({ type: z.literal('condition'), condition: conditionSchema }),
]);

export const channelSchema = z.enum(['in_app', 'push_ios', 'push_desktop']);

export const createRuleSchema = z.object({
  name: z.string().min(1).max(120),
  enabled: z.boolean().default(true),
  trigger: triggerSchema,
  title: z.string().min(1).max(160),
  message: z.string().min(1).max(1000),
  channels: z.array(channelSchema).min(1),
  cooldownMinutes: z.number().int().min(0).max(10080).default(60),
});

export const updateRuleSchema = createRuleSchema.partial();
