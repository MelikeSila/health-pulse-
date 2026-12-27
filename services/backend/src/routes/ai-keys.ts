import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { AppContext } from '../context.js';
import { getProviderSpec } from '../db/ai-keys.js';

export function ownerOf(request: FastifyRequest, ctx: AppContext): string {
  const auth = request.headers.authorization;
  const token = auth?.startsWith('Bearer ') ? auth.slice('Bearer '.length) : '';
  if (token && ctx.profile.hasSession(token)) {
    const profile = ctx.profile.get();
    if (profile) {
      if (profile.email?.trim()) return `email:${profile.email.trim().toLowerCase()}`;
      if (profile.providerSubject) return `${profile.provider}:${profile.providerSubject}`;
    }
  }
  return 'local';
}

export async function registerAIKeyRoutes(app: FastifyInstance, ctx: AppContext): Promise<void> {
  app.get('/api/v1/settings/ai-providers', async (request) => ({
    providers: ctx.aiKeys.status(ownerOf(request, ctx)),
    security: 'Anahtarın AES-256-GCM ile şifrelenip yalnızca bu cihazda saklanır, asla API yanıtında dönmez ve yalnızca seçtiğin sağlayıcının resmi adresine gönderilir. İstediğin zaman kaldırabilirsin.',
  }));

  app.put<{ Params: { provider: string } }>('/api/v1/settings/ai-providers/:provider', async (request, reply) => {
    const spec = getProviderSpec(request.params.provider);
    if (!spec) return reply.code(400).send({ error: 'UNKNOWN_PROVIDER', message: 'Desteklenen sağlayıcılar: gemini, openai.' });
    const parsed = z.object({
      apiKey: z.string().trim().min(8).max(400),
      model: z.string().trim().max(80).optional(),
    }).safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'VALIDATION_ERROR', message: 'Geçerli bir API anahtarı gir.' });
    }
    const status = ctx.aiKeys.save(ownerOf(request, ctx), spec.id, parsed.data.apiKey, parsed.data.model);
    return { provider: status };
  });

  app.delete<{ Params: { provider: string } }>('/api/v1/settings/ai-providers/:provider', async (request, reply) => {
    const spec = getProviderSpec(request.params.provider);
    if (!spec) return reply.code(400).send({ error: 'UNKNOWN_PROVIDER' });
    ctx.aiKeys.delete(ownerOf(request, ctx), spec.id);
    return { removed: true, providers: ctx.aiKeys.status(ownerOf(request, ctx)) };
  });
}
