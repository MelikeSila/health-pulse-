import { api } from './api';
import type { DailySummary, MetricCatalog, ProviderSetup } from './types';

const root = document.querySelector<HTMLDivElement>('#app');
let feedback: { text: string; kind: 'success' | 'error' } | null = null;

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => {
    const map: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
    return map[ch] ?? ch;
  });
}

function setupCard(setup: ProviderSetup): string {
  if (setup.mode !== 'api_key') {
    return `<section class="card"><h2>Integrations</h2><p class="muted">No API key required (${escapeHtml(setup.mode)} mode).</p></section>`;
  }
  const steps = setup.steps.map((s, i) => `<li>${i + 1}. ${escapeHtml(s)}</li>`).join('');
  const link = setup.keyPageUrl
    ? `<a class="link" href="${escapeHtml(setup.keyPageUrl)}" target="_blank" rel="noopener noreferrer">Open Garmin Personal API Key page</a>`
    : '';
  const note = setup.note ? `<p class="muted">${escapeHtml(setup.note)}</p>` : '';
  const badge = setup.connected
    ? '<span class="badge ok">Connected</span>'
    : '<span class="badge">Not connected</span>';
  const disconnect = setup.connected
    ? '<button type="button" id="disconnect-garmin" class="danger">Disconnect Garmin</button>'
    : '';
  return `
    <section class="card" id="setup-card">
      <div class="card-head"><h2>${escapeHtml(setup.displayName)}</h2>${badge}</div>
      <h3>How to get your Garmin Personal API key</h3>
      <ol class="steps">${steps}</ol>
      ${link}
      ${note}
      <form id="garmin-connect-form" class="connect-form">
        <label for="garmin-key">Personal API key (GCDC_...)</label>
        <div class="row">
          <input id="garmin-key" type="password" autocomplete="off" spellcheck="false" placeholder="GCDC_..." required />
          <button type="submit" id="connect-garmin">Connect Garmin</button>
          ${disconnect}
        </div>
      </form>
      <div id="feedback" class="${feedback ? `feedback ${feedback.kind}` : 'feedback'}">${feedback ? escapeHtml(feedback.text) : ''}</div>
    </section>
  `;
}

function formatValue(value: number, unit: string): string {
  if (unit === 'min' && value >= 60) {
    const hours = Math.floor(value / 60);
    const minutes = Math.round(value % 60);
    return `${hours}h ${minutes}m`;
  }
  const rounded = Math.round(value * 10) / 10;
  const text = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
  return unit === 'steps' ? text : `${text} ${unit}`;
}

function dashboard(catalog: MetricCatalog, summary: DailySummary): string {
  const bars = catalog.goalPairs
    .map((pair) => {
      const actual = summary.metrics[pair.metric];
      const goal = summary.metrics[pair.goal];
      if (!actual || !goal || goal.value <= 0) return '';
      const percent = Math.min(100, Math.round((actual.value / goal.value) * 100));
      return `
        <div class="progress">
          <div class="progress-head"><span>${escapeHtml(pair.label)}</span><span>${percent}%</span></div>
          <div class="progress-track"><div class="progress-fill" style="width:${percent}%"></div></div>
          <div class="progress-foot">${formatValue(actual.value, actual.unit)} / ${formatValue(goal.value, goal.unit)}</div>
        </div>
      `;
    })
    .filter(Boolean)
    .join('');

  const groups: Array<{ id: 'activity' | 'nutrition' | 'body'; title: string }> = [
    { id: 'activity', title: 'Activity' },
    { id: 'nutrition', title: 'Nutrition' },
    { id: 'body', title: 'Body' },
  ];
  const groupCards = groups
    .map((group) => {
      const tiles = catalog.metrics
        .filter((m) => m.group === group.id && summary.metrics[m.key])
        .map((m) => {
          const value = summary.metrics[m.key]!;
          return `
            <div class="tile">
              <div class="tile-label">${escapeHtml(m.label)}</div>
              <div class="tile-value">${formatValue(value.value, value.unit)}</div>
              <div class="tile-source">${escapeHtml(value.provider)}</div>
            </div>
          `;
        })
        .join('');
      return tiles ? `<section class="card"><h2>${group.title}</h2><div class="grid">${tiles}</div></section>` : '';
    })
    .filter(Boolean)
    .join('');

  return `
    <section class="card">
      <h2>Today's progress</h2>
      ${bars || '<p class="muted">No goal data yet — connect an app to see progress.</p>'}
    </section>
    ${groupCards || '<section class="card"><p class="muted">No metrics yet. Connect Garmin in Settings above to see your data.</p></section>'}
  `;
}

function bindSetupEvents(): void {
  const form = document.querySelector<HTMLFormElement>('#garmin-connect-form');
  form?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const input = document.querySelector<HTMLInputElement>('#garmin-key');
    const apiKey = input?.value.trim() ?? '';
    if (!apiKey) return;
    const button = document.querySelector<HTMLButtonElement>('#connect-garmin');
    if (button) {
      button.disabled = true;
      button.textContent = 'Connecting...';
    }
    try {
      await api.connectGarmin(apiKey);
      feedback = { text: 'Garmin Connect is connected.', kind: 'success' };
      await render();
    } catch (error) {
      feedback = { text: error instanceof Error ? error.message : String(error), kind: 'error' };
      await render();
    }
  });

  document.querySelector<HTMLButtonElement>('#disconnect-garmin')?.addEventListener('click', async () => {
    try {
      await api.disconnect('garmin');
      feedback = { text: 'Garmin disconnected.', kind: 'success' };
    } catch (error) {
      feedback = { text: error instanceof Error ? error.message : String(error), kind: 'error' };
    }
    await render();
  });
}

async function render(): Promise<void> {
  if (!root) return;
  try {
    const [summary, rules, notifications, setup, catalog] = await Promise.all([
      api.summary(),
      api.rules(),
      api.notifications(),
      api.setup('garmin'),
      api.metrics(),
    ]);
    const ruleItems = rules
      .map((r) => `<li>${escapeHtml(r.name)} — ${r.enabled ? 'enabled' : 'paused'} (${escapeHtml(r.title)})</li>`)
      .join('');
    const notificationItems = notifications
      .slice(0, 20)
      .map((n) => `<li><strong>${escapeHtml(n.title)}</strong>: ${escapeHtml(n.body)} <em>(${escapeHtml(n.status)})</em></li>`)
      .join('');

    root.innerHTML = `
      <main class="layout">
        <header class="card-head">
          <div><h1>Health Pulse</h1><p class="muted">${escapeHtml(summary.date)} · ${escapeHtml(summary.timezone)}</p></div>
          <button type="button" id="refresh">Refresh</button>
        </header>
        ${setupCard(setup)}
        ${dashboard(catalog, summary)}
        <section class="card"><h2>Rules</h2><ul>${ruleItems || '<li class="muted">No rules yet</li>'}</ul></section>
        <section class="card"><h2>Notifications</h2><ul>${notificationItems || '<li class="muted">No notifications yet</li>'}</ul></section>
      </main>
    `;
    bindSetupEvents();
    document.querySelector<HTMLButtonElement>('#refresh')?.addEventListener('click', () => {
      feedback = null;
      void render();
    });
  } catch (error) {
    root.textContent = `Unable to reach the backend: ${error instanceof Error ? error.message : String(error)}`;
  }
}

void render();
