import { STARTER_RULES } from '@health-pulse/core';
import type { AppContext } from './context.js';

export function installStarterRules(ctx: AppContext): number {
  const existing = new Set(ctx.rules.list().map((rule) => rule.name));
  let added = 0;
  for (const draft of STARTER_RULES) {
    if (existing.has(draft.name)) continue;
    ctx.rules.create(draft);
    added += 1;
  }
  return added;
}
