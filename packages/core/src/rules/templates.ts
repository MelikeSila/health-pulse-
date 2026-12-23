import type { DailySummary, Rule } from '../domain/types.js';

export function renderNotification(rule: Rule, summary: DailySummary | null): { title: string; body: string } {
  const values: Record<string, string> = {};
  if (summary) {
    values['date'] = summary.date;
    for (const [key, metric] of Object.entries(summary.metrics)) {
      if (metric) values[key] = String(Math.round(metric.value * 10) / 10);
    }
  }
  return {
    title: interpolate(rule.title, values),
    body: interpolate(rule.message, values),
  };
}

function interpolate(template: string, values: Record<string, string>): string {
  return template.replace(/\{\{\s*([a-z0-9_.]+)\s*\}\}/gi, (match, token: string) => {
    return values[token] ?? match;
  });
}
