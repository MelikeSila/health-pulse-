import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppContext } from '../context.js';

interface GoogleTokenResponse {
  access_token: string;
  id_token?: string;
  token_type?: string;
}

interface GoogleUserInfo {
  sub?: string;
  name?: string;
  email?: string;
  picture?: string;
}

const pendingStates = new Map<string, { redirect: string; createdAt: number }>();

function cleanPending(): void {
  const now = Date.now();
  for (const [key, value] of pendingStates) {
    if (now - value.createdAt > 10 * 60_000) pendingStates.delete(key);
  }
}

export async function registerAuthRoutes(app: FastifyInstance, ctx: AppContext): Promise<void> {
  app.get('/api/v1/auth/google/start', async (request, reply) => {
    const query = z.object({ redirect: z.string().optional() }).safeParse(request.query);
    const rawRedirect = query.success && query.data.redirect ? query.data.redirect : '/';
    let redirect = '/';
    try {
      const u = new URL(rawRedirect);
      if (['localhost', '127.0.0.1'].includes(u.hostname) || u.protocol === 'healthpulse:') redirect = u.toString();
    } catch {
      if (rawRedirect.startsWith('/')) redirect = rawRedirect;
    }
    if (!ctx.config.googleClientId || !ctx.config.googleClientSecret) {
      return reply.code(400).send({
        error: 'GOOGLE_NOT_CONFIGURED',
        message: 'Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env to enable Google sign-in.',
      });
    }
    cleanPending();
    const state = randomUUID();
    pendingStates.set(state, { redirect, createdAt: Date.now() });
    const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    url.searchParams.set('client_id', ctx.config.googleClientId);
    url.searchParams.set('redirect_uri', ctx.config.googleRedirectUri);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('scope', 'openid email profile');
    url.searchParams.set('state', state);
    url.searchParams.set('access_type', 'online');
    url.searchParams.set('prompt', 'select_account');
    return { authorizationUrl: url.toString(), state };
  });

  app.get('/api/v1/auth/google/complete', async (request, reply) => {
    const q = z.object({ session: z.string().optional(), error: z.string().optional() }).safeParse(request.query);
    const session = q.success ? q.data.session : undefined;
    const err = q.success ? q.data.error : undefined;
    const safeSession = (session ?? '').replace(/[^a-zA-Z0-9-]/g, '');
    const safeErr = (err ?? '').replace(/[<>&"]/g, '');
    const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Health Pulse Sign-in</title>
<style>body{font-family:-apple-system,BlinkMacSystemFont,sans-serif;padding:32px;max-width:560px;margin:0 auto;line-height:1.5}
.card{border:1px solid #dde4e9;border-radius:12px;padding:20px}code{word-break:break-all;background:#f5f7f9;padding:8px;display:block;border-radius:8px}
button{padding:10px 14px;border-radius:8px;border:1px solid #0f7b8a;background:#0f7b8a;color:#fff;font:inherit}</style></head>
<body><div class="card">
${safeErr ? `<h2>Sign-in failed</h2><p>${safeErr}</p>` : `<h2>Signed in to Health Pulse</h2>
<p>You can return to the app. If the app didn't sign in automatically, copy this session token and paste it in Settings.</p>
<code id="t">${safeSession}</code><p><button onclick="navigator.clipboard.writeText(document.getElementById('t').textContent||'')">Copy token</button></p>`}
</div>
<script>
  const t=${JSON.stringify(safeSession)};
  if(t){ try{ localStorage.setItem('health-pulse-session', t); }catch{} }
</script>
</body></html>`;
    return reply.type('text/html; charset=utf-8').send(html);
  });

  app.get('/api/v1/auth/google/callback', async (request, reply) => {
    const parsed = z.object({ code: z.string().optional(), state: z.string().optional(), error: z.string().optional() }).safeParse(request.query);
    if (!parsed.success) return reply.code(400).send({ error: 'INVALID_CALLBACK' });
    const { code, state, error } = parsed.data;
    const pending = state ? pendingStates.get(state) : undefined;
    if (state) pendingStates.delete(state);
    const redirectTarget = pending?.redirect ?? '/';
    if (error) return reply.redirect(`${redirectTarget}#auth_error=${encodeURIComponent(error)}`);
    if (!code || !state || !pending) return reply.code(400).send({ error: 'INVALID_STATE', message: 'Missing or expired sign-in state.' });
    if (!ctx.config.googleClientId || !ctx.config.googleClientSecret) {
      return reply.code(400).send({ error: 'GOOGLE_NOT_CONFIGURED' });
    }

    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: ctx.config.googleClientId,
        client_secret: ctx.config.googleClientSecret,
        redirect_uri: ctx.config.googleRedirectUri,
        grant_type: 'authorization_code',
      }),
    });
    if (!tokenRes.ok) {
      return reply.redirect(`${redirectTarget}#auth_error=${encodeURIComponent('token_exchange_failed')}`);
    }
    const tokenPayload = (await tokenRes.json()) as GoogleTokenResponse;
    const userRes = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: { authorization: `Bearer ${tokenPayload.access_token}` },
    });
    if (!userRes.ok) {
      return reply.redirect(`${redirectTarget}#auth_error=${encodeURIComponent('profile_fetch_failed')}`);
    }
    const user = (await userRes.json()) as GoogleUserInfo;
    ctx.profile.upsert({
      name: user.name ?? null,
      email: user.email ?? null,
      avatarUrl: user.picture ?? null,
      provider: 'google',
      providerSubject: user.sub ?? null,
    });
    const session = ctx.profile.createSession();
    const origin = `${request.protocol}://${request.headers.host ?? '127.0.0.1'}`;
    // For localhost web/desktop targets, redirect back with session in hash. For iOS custom schemes, show a completion page.
    try {
      const target = new URL(redirectTarget);
      if (['localhost', '127.0.0.1'].includes(target.hostname)) {
        const sep = redirectTarget.includes('#') ? '&' : '#';
        return reply.redirect(`${redirectTarget}${sep}session=${encodeURIComponent(session)}`);
      }
    } catch {}
    return reply.redirect(`${origin}/api/v1/auth/google/complete?session=${encodeURIComponent(session)}`);
  });

  app.get('/api/v1/me', async (request) => {
    const auth = request.headers.authorization;
    const token = auth?.startsWith('Bearer ') ? auth.slice('Bearer '.length) : '';
    const profile = ctx.profile.get();
    return {
      signedIn: Boolean(profile),
      profile,
      sessionValid: token ? ctx.profile.hasSession(token) : false,
      googleConfigured: Boolean(ctx.config.googleClientId && ctx.config.googleClientSecret),
    };
  });

  app.post('/api/v1/auth/logout', async (request) => {
    const auth = request.headers.authorization;
    const token = auth?.startsWith('Bearer ') ? auth.slice('Bearer '.length) : '';
    if (token) ctx.profile.deleteSession(token);
    ctx.profile.clear();
    return { signedOut: true };
  });

  // Local/dev profile upsert (used when Google is not configured)
  app.put('/api/v1/me', async (request, reply) => {
    const parsed = z.object({
      name: z.string().min(1).max(120),
      email: z.string().email().optional().or(z.literal('')),
    }).safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: 'VALIDATION_ERROR', message: 'name is required' });
    const profile = ctx.profile.upsert({
      name: parsed.data.name,
      email: parsed.data.email || null,
      avatarUrl: null,
      provider: 'local',
      providerSubject: null,
    });
    const session = ctx.profile.createSession();
    return { profile, sessionToken: session };
  });
}
