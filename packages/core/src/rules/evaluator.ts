import type { EvaluationContext, EvaluationResult, Rule, Trigger } from '../domain/types.js';
import { ValidationError } from '../domain/errors.js';
import { evaluateCondition, validateCondition } from './conditions.js';

const DEFAULT_TICK_MINUTES = 30;

export interface LocalClock {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  isoWeekday: number;
  dateKey: string;
}

export function localClock(now: Date, timezone: string): LocalClock {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    weekday: 'short',
  }).formatToParts(now);

  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  const hour = Number(map['hour']);
  const minute = Number(map['minute']);
  const weekdayMap: Record<string, number> = {
    Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7,
  };
  const isoWeekday = weekdayMap[map['weekday'] ?? 'Mon'] ?? 1;
  const dateKey = `${map['year']}-${map['month']}-${map['day']}`;

  return {
    year: Number(map['year']),
    month: Number(map['month']),
    day: Number(map['day']),
    hour,
    minute,
    isoWeekday,
    dateKey,
  };
}

function isSameLocalDay(a: Date, b: Date, timezone: string): boolean {
  return localClock(a, timezone).dateKey === localClock(b, timezone).dateKey;
}

function minutesSinceCooldown(lastFiredAt: string | undefined, now: Date): number {
  if (!lastFiredAt) return Infinity;
  const last = Date.parse(lastFiredAt);
  if (Number.isNaN(last)) return Infinity;
  return (now.getTime() - last) / 60_000;
}

export function evaluateRule(rule: Rule, context: EvaluationContext): EvaluationResult {
  if (!rule.enabled) {
    return { shouldFire: false, reason: 'disabled' };
  }

  const tickMinutes = context.tickMinutes ?? DEFAULT_TICK_MINUTES;
  const elapsed = minutesSinceCooldown(rule.lastFiredAt, context.now);
  if (elapsed < rule.cooldownMinutes) {
    return { shouldFire: false, reason: 'cooldown' };
  }

  const triggerResult = evaluateTrigger(rule.trigger, context, tickMinutes);
  if (!triggerResult.matched) {
    return { shouldFire: false, reason: triggerResult.reason };
  }

  if (
    rule.lastFiredAt &&
    isSameLocalDay(new Date(rule.lastFiredAt), context.now, context.timezone) &&
    rule.cooldownMinutes >= 1440
  ) {
    return { shouldFire: false, reason: 'already_fired_today' };
  }

  return { shouldFire: true, reason: triggerResult.reason };
}

function evaluateTrigger(
  trigger: Trigger,
  context: EvaluationContext,
  tickMinutes: number,
): { matched: boolean; reason: string } {
  if (trigger.type === 'schedule') {
    const clock = localClock(context.now, context.timezone);
    if (trigger.daysOfWeek && !trigger.daysOfWeek.includes(clock.isoWeekday)) {
      return { matched: false, reason: 'schedule_day_mismatch' };
    }
    const [hh, mm] = trigger.time.split(':').map(Number);
    const scheduledMinutes = (hh ?? 0) * 60 + (mm ?? 0);
    const nowMinutes = clock.hour * 60 + clock.minute;
    const delta = nowMinutes - scheduledMinutes;
    if (delta < 0 || delta >= tickMinutes) {
      return { matched: false, reason: 'schedule_time_window' };
    }
    return { matched: true, reason: `schedule:${trigger.time}` };
  }

  const matched = evaluateCondition(trigger.condition, context.summary);
  return { matched, reason: matched ? 'condition_met' : 'condition_not_met' };
}

export function validateTrigger(trigger: unknown): asserts trigger is Trigger {
  if (!trigger || typeof trigger !== 'object') {
    throw new ValidationError('Trigger must be an object');
  }
  const t = trigger as Record<string, unknown>;
  if (t.type === 'schedule') {
    if (typeof t.time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(t.time)) {
      throw new ValidationError('Schedule time must be in HH:mm (24h) format');
    }
    if (t.daysOfWeek !== undefined) {
      if (
        !Array.isArray(t.daysOfWeek) ||
        t.daysOfWeek.some((d) => !Number.isInteger(d) || d < 1 || d > 7)
      ) {
        throw new ValidationError('daysOfWeek must be an array of integers 1 (Mon) - 7 (Sun)');
      }
    }
    return;
  }
  if (t.type === 'condition') {
    validateCondition(t.condition);
    return;
  }
  throw new ValidationError('Trigger type must be "schedule" or "condition"');
}
