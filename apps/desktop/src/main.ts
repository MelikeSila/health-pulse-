import { api, clearSessionToken, setSessionToken } from './api';
import type { AIProviderStatus, CoachContext, CoachGoalsResponse, CoachMessage, DailySummary, MeResponse, MetricCatalog, ProviderSetup } from './types';

const root = document.querySelector<HTMLDivElement>('#app');
let feedback: { text: string; kind: 'success' | 'error' } | null = null;
let page: 'home' | 'settings' | 'coach' = 'home';
let coachMessages: CoachMessage[] = [];
let coachThinking = false;
let coachError: string | null = null;
let selectedAIProvider: 'gemini' | 'openai' | null = null;

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => {
    const map: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
    return map[ch] ?? ch;
  });
}

function consumeSessionFromHash(): void {
  const hash = new URLSearchParams(location.hash.replace(/^#/, ''));
  const session = hash.get('session');
  const authError = hash.get('auth_error');
  if (session) {
    setSessionToken(session);
    history.replaceState(null, '', location.pathname + location.search);
    feedback = { text: 'Signed in with Google.', kind: 'success' };
    page = 'settings';
  } else if (authError) {
    history.replaceState(null, '', location.pathname + location.search);
    feedback = { text: `Google sign-in failed: ${authError}`, kind: 'error' };
    page = 'settings';
  }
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

function hasData(summary: DailySummary): boolean {
  return Object.keys(summary.metrics).length > 0;
}

function nav(me: MeResponse): string {
  const name = me.profile?.name || me.profile?.email || 'Guest';
  const avatar = me.profile?.avatarUrl
    ? `<img class="avatar" src="${escapeHtml(me.profile.avatarUrl)}" alt="" />`
    : `<div class="avatar placeholder">${escapeHtml((name[0] || 'U').toUpperCase())}</div>`;
  return `
    <header class="topbar card">
      <div class="brand">
        <div>
          <h1>Health Pulse</h1>
          <p class="muted">Your personal health overview</p>
        </div>
      </div>
      <nav class="nav">
        <button type="button" class="nav-btn ${page === 'home' ? 'active' : ''}" data-page="home">Home</button>
        <button type="button" class="nav-btn ${page === 'coach' ? 'active' : ''}" data-page="coach">Coach</button>
        <button type="button" class="nav-btn ${page === 'settings' ? 'active' : ''}" data-page="settings">Settings</button>
      </nav>
      <div class="profile-chip" title="${escapeHtml(name)}">
        ${avatar}
        <span class="profile-name">${escapeHtml(name)}</span>
      </div>
    </header>
  `;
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
    ${groupCards}
  `;
}

function emptyHome(): string {
  return `
    <section class="card empty">
      <h2>No data to show yet</h2>
      <p class="muted">Connect your health apps to see your steps, calories, sleep, and nutrition here.</p>
      <p class="muted">Go to <strong>Settings</strong> and add Garmin Connect to get started.</p>
      <button type="button" id="go-settings" class="primary">Open Settings &amp; connect apps</button>
    </section>
  `;
}

function profileCard(me: MeResponse): string {
  const profile = me.profile;
  const googleHint = me.googleConfigured
    ? '<p class="muted">Sign in to keep your profile across devices.</p>'
    : '<p class="muted">Google sign-in is not configured on the backend (set <code>GOOGLE_CLIENT_ID</code>/<code>GOOGLE_CLIENT_SECRET</code>). You can save a local profile for now.</p>';

  const signedInBlock = profile
    ? `
      <div class="profile-row">
        ${profile.avatarUrl ? `<img class="avatar large" src="${escapeHtml(profile.avatarUrl)}" alt="" />` : `<div class="avatar large placeholder">${escapeHtml(((profile.name || profile.email || 'U')[0] || 'U').toUpperCase())}</div>`}
        <div>
          <div class="profile-title">${escapeHtml(profile.name || 'User')}</div>
          <div class="muted">${escapeHtml(profile.email || profile.provider || '')}</div>
        </div>
      </div>
      <button type="button" id="logout" class="danger">Sign out</button>
    `
    : `
      ${googleHint}
      <div class="row">
        ${me.googleConfigured ? '<button type="button" id="google-signin" class="primary">Sign in with Google</button>' : ''}
      </div>
      <form id="local-profile-form" class="connect-form">
        <label for="profile-name">Name</label>
        <div class="row">
          <input id="profile-name" type="text" placeholder="Your name" />
          <input id="profile-email" type="email" placeholder="Email (optional)" />
          <button type="submit">Save profile</button>
        </div>
      </form>
    `;

  return `
    <section class="card">
      <h2>Profile</h2>
      ${signedInBlock}
    </section>
  `;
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
      <p class="muted">Add your Garmin Connect account from here. Your key is stored encrypted and never shown again.</p>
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

function renderCoachAdvice(text: string): string {
  return escapeHtml(text)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .split('\n')
    .map((line) => (line.trim() ? `<p>${line}</p>` : ''))
    .join('');
}

function aiProvidersCard(providers: AIProviderStatus[], security: string): string {
  const rows = providers.map((p) => `
    <form class="ai-provider-row" data-ai-form="${p.provider}">
      <div class="card-head">
        <div><h3>${escapeHtml(p.label)}</h3>
          <p class="muted">${p.configured ? `Bağlı · ${escapeHtml(p.keyHint ?? '')} · model: ${escapeHtml(p.model)}` : `Henüz anahtar eklenmedi · varsayılan model: ${escapeHtml(p.defaultModel)}`}</p></div>
          <span class="badge ${p.configured ? 'ok' : ''}">${p.configured ? 'Aktif' : 'Kapalı'}</span>
        </div>
        <p class="muted"><a class="link" href="${escapeHtml(p.keyPageUrl)}" target="_blank" rel="noopener noreferrer">API anahtarını buradan al (${escapeHtml(p.keyPageUrl)})</a></p>
        <div class="row">
          <input type="password" name="apiKey" placeholder="Yeni API anahtarı (${p.provider === 'gemini' ? 'AIza...' : 'sk-...'})" autocomplete="off" />
          <input type="text" name="model" placeholder="Model (opsiyonel)" value="${escapeHtml(p.model)}" />
          <button type="submit">Kaydet</button>
          ${p.configured ? `<button type="button" class="danger" data-ai-remove="${p.provider}">Kaldır</button>` : ''}
        </div>
      </form>`).join('');
  return `
    <section class="card">
      <h2>AI Sağlayıcılar · Kendi anahtarın</h2>
      <p class="muted">${escapeHtml(security)}</p>
      ${rows}
    </section>`;
}

function coachPanel(goals: CoachGoalsResponse, context: CoachContext, messages: CoachMessage[]): string {
  const goalChecks = goals.goals.map((g) => {
    const checked = goals.selected.includes(g.id) ? 'checked' : '';
    return `<label class="goal-option"><input type="checkbox" name="goal" value="${escapeHtml(g.id)}" ${checked} />
      <span><strong>${escapeHtml(g.label)}</strong><br/><span class="muted">${escapeHtml(g.description)}</span></span></label>`;
  }).join('');

  const bubbles = messages.map((m) => `
    <div class="chat-msg ${m.role}">
      <div class="chat-bubble">${renderCoachAdvice(m.content)}</div>
      <div class="chat-meta">${m.role === 'assistant' ? `AI${m.provider ? ' · ' + escapeHtml(m.provider) : ''}` : 'Sen'} · ${escapeHtml(m.createdAt.slice(11, 16))}</div>
    </div>`).join('');

  const welcome = messages.length === 0
    ? `<div class="chat-msg assistant"><div class="chat-bubble">
        <p>Merhaba! Ben senin AI koçun. Garmin aktivitelerini, günlük sağlık verilerini ve hedeflerini inceleyerek sorduğun her soruya veriye dayalı, sana özgü yanıt veririm.</p>
        <p class="muted">Hızlı sorular:</p>
        <div class="quick-asks">
          <button type="button" class="quick-ask" data-ask="Garmin Connect hesabım bağlı mı, API anahtarım ne zaman bitiyor?">Garmin hesabım ve anahtarım</button>
          <button type="button" class="quick-ask" data-ask="Garmin Connect aktivite geçmişimi ve son antrenmanlarımı analiz et">Garmin aktivitelerimi analiz et</button>
          <button type="button" class="quick-ask" data-ask="Uykum ve toparlanmam nasıl?">Uykum ve toparlanmam nasıl?</button>
          <button type="button" class="quick-ask" data-ask="Kalori ve protein hedefim ne olmalı?">Kalori/protein hedefim?</button>
        </div>
      </div><div class="chat-meta">Koç</div></div>`
    : '';

  const thinking = coachThinking
    ? `<div class="chat-msg assistant"><div class="chat-bubble muted">Koç düşünüyor...</div></div>`
    : '';
  const recentActivities = context.activities.slice(0, 5).map((a) =>
    `<li>${escapeHtml(a.name)} <span class="muted">· ${escapeHtml(a.type)}${a.durationSeconds ? ' · ' + Math.round(a.durationSeconds / 60) + ' dk' : ''}</span></li>`).join('');

  return `
    <section class="card chat-card">
      <div class="card-head">
        <div><h2>AI Koç · Sohbet</h2><p class="muted">Garmin Connect hesabına, tüm aktivitelerine ve hedefine doğrudan bakarak yanıtlar.</p></div>
        <div class="chat-actions">
          <span class="badge ${context.garminConnected ? 'ok' : ''}">${context.garminConnected ? `Garmin · ${context.activities.length} aktivite` : 'Garmin bağlı değil'}</span>
          <button type="button" id="clear-chat" class="ghost">Sohbeti temizle</button>
        </div>
      </div>
      ${!goals.providers.some((p) => p.configured) ? `<div class="setup-notice"><strong>AI anahtarı gerekli</strong><p class="muted">Kendi Gemini (ücretsiz) veya OpenAI anahtarını <button type="button" class="link-btn" data-page="settings">Ayarlar → AI Sağlayıcılar</button> üzerinden ekle. Anahtarın yalnızca bu cihazda şifreli saklanır ve doğrudan seçtiğin sağlayıcıya gider.</p></div>` : `<div class="provider-select"><label for="ai-provider">Kullanılacak AI:</label><select id="ai-provider">${goals.providers.filter((p) => p.configured).map((p) => `<option value="${p.provider}" ${selectedAIProvider === p.provider || (!selectedAIProvider && p.provider === 'gemini') ? 'selected' : ''}>${escapeHtml(p.label)} · ${escapeHtml(p.model)}</option>`).join('')}</select></div>`}
      ${context.garminConnected ? '' : '<p class="muted">Tüm aktiviteler için <button type="button" class="link-btn" data-page="settings">Ayarlar → Garmin Connect</button> üzerinden bağlan.</p>'}
      <details class="goal-box" ${goals.selected.length === 0 ? 'open' : ''}>
        <summary>Hedeflerim (${goals.selected.length ? goals.selected.map((id) => escapeHtml(goals.goals.find((g) => g.id === id)?.label ?? id)).join(', ') : 'seçilmedi'})</summary>
        <form id="coach-goals-form" class="connect-form">
          <div class="goal-grid">${goalChecks}</div>
          <button type="submit" id="save-goals">Hedefleri kaydet</button>
        </form>
      </details>
      <div class="chat-thread" id="chat-thread">
        ${welcome}
        ${bubbles}
        ${thinking}
      </div>
      ${coachError ? `<p class="feedback error">${escapeHtml(coachError)}</p>` : ''}
      <form id="coach-chat-form" class="chat-composer">
        <textarea id="coach-input" rows="2" placeholder="Koça bir soru sor... (Enter: gönder, Shift+Enter: yeni satır)"></textarea>
        <button type="submit" id="send-coach" class="primary" ${coachThinking ? 'disabled' : ''}>Gönder</button>
      </form>
      ${goals.selected.length === 0 ? '<p class="muted">Hedefini belirtmek istersen yukarıdan seçebilirsin; seçmesen de sorularını yanıtlarım.</p>' : ''}
      ${recentActivities ? `<details class="garmin-context"><summary>Garmin son aktiviteleri (${context.activities.length})</summary><ul>${recentActivities}</ul></details>` : ''}
    </section>
  `;
}

function bindCommon(): void {
  document.querySelectorAll<HTMLButtonElement>('[data-page]').forEach((btn) => {
    btn.addEventListener('click', () => {
      page = (btn.dataset.page as 'home' | 'settings' | 'coach') || 'home';
      feedback = null;
      void render();
    });
  });
}

function bindHome(): void {
  document.querySelector<HTMLButtonElement>('#go-settings')?.addEventListener('click', () => {
    page = 'settings';
    void render();
  });
}

function bindSettings(me: MeResponse, aiInfo: { providers: AIProviderStatus[]; security: string }): void {
  document.querySelectorAll<HTMLFormElement>('[data-ai-form]').forEach((form) => {
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const provider = form.dataset.aiForm as 'gemini' | 'openai';
      const apiKey = form.querySelector<HTMLInputElement>('input[name="apiKey"]')?.value.trim() ?? '';
      const model = form.querySelector<HTMLInputElement>('input[name="model"]')?.value.trim() || undefined;
      if (!apiKey) return;
      try {
        await api.saveAIKey(provider, apiKey, model);
        feedback = { text: `${aiInfo.providers.find((p) => p.provider === provider)?.label ?? provider} anahtarı şifreli kaydedildi.`, kind: 'success' };
        await render();
      } catch (error) {
        feedback = { text: error instanceof Error ? error.message : String(error), kind: 'error' };
        await render();
      }
    });
  });

  document.querySelectorAll<HTMLButtonElement>('[data-ai-remove]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const provider = btn.dataset.aiRemove as 'gemini' | 'openai';
      try {
        await api.removeAIKey(provider);
        if (selectedAIProvider === provider) selectedAIProvider = null;
        feedback = { text: `${provider} anahtarı kaldırıldı.`, kind: 'success' };
      } catch (error) {
        feedback = { text: error instanceof Error ? error.message : String(error), kind: 'error' };
      }
      await render();
    });
  });

  const form = document.querySelector<HTMLFormElement>('#garmin-connect-form');
  form?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const input = document.querySelector<HTMLInputElement>('#garmin-key');
    const apiKey = input?.value.trim() ?? '';
    if (!apiKey) return;
    const button = document.querySelector<HTMLButtonElement>('#connect-garmin');
    if (button) { button.disabled = true; button.textContent = 'Connecting...'; }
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

  document.querySelector<HTMLButtonElement>('#google-signin')?.addEventListener('click', async () => {
    try {
      const { authorizationUrl } = await api.googleStart(window.location.origin + window.location.pathname);
      window.location.href = authorizationUrl;
    } catch (error) {
      feedback = { text: error instanceof Error ? error.message : String(error), kind: 'error' };
      await render();
    }
  });

  document.querySelector<HTMLFormElement>('#local-profile-form')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const name = document.querySelector<HTMLInputElement>('#profile-name')?.value.trim() ?? '';
    const email = document.querySelector<HTMLInputElement>('#profile-email')?.value.trim() ?? '';
    if (!name) return;
    try {
      const res = await api.saveProfile(name, email);
      setSessionToken(res.sessionToken);
      feedback = { text: 'Profile saved.', kind: 'success' };
      await render();
    } catch (error) {
      feedback = { text: error instanceof Error ? error.message : String(error), kind: 'error' };
      await render();
    }
  });

  document.querySelector<HTMLButtonElement>('#logout')?.addEventListener('click', async () => {
    try { await api.logout(); } catch { /* ignore */ }
    clearSessionToken();
    feedback = { text: 'Signed out.', kind: 'success' };
    await render();
  });

  // suppress unused warning in some builds
  void me;
}

function bindCoach(): void {
  document.querySelector<HTMLFormElement>('#coach-goals-form')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const checked = Array.from(document.querySelectorAll<HTMLInputElement>('input[name="goal"]:checked')).map((el) => el.value);
    try {
      await api.setCoachGoals(checked);
      coachError = null;
      await render();
    } catch (error) {
      coachError = error instanceof Error ? error.message : String(error);
      await render();
    }
  });

  const send = async (message: string): Promise<void> => {
    if (!message.trim() || coachThinking) return;
    coachThinking = true;
    coachError = null;
    const input = document.querySelector<HTMLTextAreaElement>('#coach-input');
    if (input) input.value = '';
    const thread = document.querySelector<HTMLElement>('#chat-thread');
    if (thread) thread.innerHTML += `<div class="chat-msg user"><div class="chat-bubble">${escapeHtml(message)}</div></div><div class="chat-msg assistant"><div class="chat-bubble muted">Koç düşünüyor...</div></div>`;
    if (thread) thread.scrollTop = thread.scrollHeight;
    try {
      const select = document.querySelector<HTMLSelectElement>('#ai-provider');
      const provider = (select?.value as 'gemini' | 'openai' | undefined) ?? selectedAIProvider ?? undefined;
      const res = await api.chat(message, provider);
      coachMessages = [...coachMessages, res.userMessage, res.assistantMessage];
    } catch (error) {
      coachError = error instanceof Error ? error.message : String(error);
    } finally {
      coachThinking = false;
    }
    await render();
  };

  document.querySelector<HTMLFormElement>('#coach-chat-form')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const input = document.querySelector<HTMLTextAreaElement>('#coach-input');
    await send(input?.value ?? '');
  });

  document.querySelector<HTMLTextAreaElement>('#coach-input')?.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      document.querySelector<HTMLFormElement>('#coach-chat-form')?.requestSubmit();
    }
  });

  document.querySelectorAll<HTMLButtonElement>('.quick-ask').forEach((btn) => {
    btn.addEventListener('click', () => { void send(btn.dataset.ask ?? ''); });
  });

  document.querySelector<HTMLButtonElement>('#clear-chat')?.addEventListener('click', async () => {
    try {
      await api.clearCoachChat();
      coachMessages = [];
      coachError = null;
      await render();
    } catch (error) {
      coachError = error instanceof Error ? error.message : String(error);
      await render();
    }
  });

  document.querySelector<HTMLSelectElement>('#ai-provider')?.addEventListener('change', (event) => {
    selectedAIProvider = (event.target as HTMLSelectElement).value as 'gemini' | 'openai';
  });

  const thread = document.querySelector<HTMLElement>('#chat-thread');
  if (thread) thread.scrollTop = thread.scrollHeight;
}

async function render(): Promise<void> {
  if (!root) return;
  try {
    const base = await Promise.all([
      api.summary(),
      api.rules(),
      api.notifications(),
      api.setup('garmin'),
      api.metrics(),
      api.me(),
      api.aiProviders(),
    ]);
    const [summary, rules, notifications, setup, catalog, me, aiInfo] = base;
    const coachData = page === 'coach'
      ? await Promise.all([api.coachGoals(), api.coachContext(), api.coachMessages()])
      : null;
    const ruleItems = rules
      .map((r) => `<li>${escapeHtml(r.name)} — ${r.enabled ? 'enabled' : 'paused'} (${escapeHtml(r.title)})</li>`)
      .join('');
    const notificationItems = notifications
      .slice(0, 20)
      .map((n) => `<li><strong>${escapeHtml(n.title)}</strong>: ${escapeHtml(n.body)} <em>(${escapeHtml(n.status)})</em></li>`)
      .join('');

    const homeBody = hasData(summary)
      ? `
        <section class="card">
          <div class="card-head">
            <div><h2>Today</h2><p class="muted">${escapeHtml(summary.date)} · ${escapeHtml(summary.timezone)}</p></div>
            <button type="button" id="refresh">Refresh</button>
          </div>
        </section>
        ${dashboard(catalog, summary)}
        <section class="card"><h2>Rules</h2><ul>${ruleItems || '<li class="muted">No rules yet</li>'}</ul></section>
        <section class="card"><h2>Recent notifications</h2><ul>${notificationItems || '<li class="muted">No notifications yet</li>'}</ul></section>
      `
      : emptyHome();

    const settingsBody = `
      ${profileCard(me)}
      ${setupCard(setup)}
      ${aiProvidersCard(aiInfo.providers, aiInfo.security)}
      <section class="card">
        <h2>About connections</h2>
        <p class="muted">Garmin Connect is configured in Settings so you control when your account is linked. Yazio can be connected when an official adapter is available.</p>
      </section>
    `;

    root.innerHTML = `
      <main class="layout">
        ${nav(me)}
        ${page === 'home' ? homeBody : page === 'settings' ? settingsBody : coachPanel(coachData![0], coachData![1], coachData![2].messages)}
      </main>
    `;
    bindCommon();
    if (page === 'home') bindHome();
    if (page === 'settings') bindSettings(me, aiInfo);
    if (page === 'coach') bindCoach();
    document.querySelector<HTMLButtonElement>('#refresh')?.addEventListener('click', () => { feedback = null; void render(); });
  } catch (error) {
    root.innerHTML = `
      <main class="layout">
        <section class="card">
          <h1>Health Pulse</h1>
          <p class="feedback error">Unable to reach the backend: ${escapeHtml(error instanceof Error ? error.message : String(error))}</p>
          <p class="muted">Make sure the backend is running on <code>http://127.0.0.1:3000</code>.</p>
          <button type="button" id="retry">Retry</button>
        </section>
      </main>`;
    document.querySelector<HTMLButtonElement>('#retry')?.addEventListener('click', () => void render());
  }
}

consumeSessionFromHash();
void render();
