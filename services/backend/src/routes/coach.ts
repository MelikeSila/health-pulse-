import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { DailySummary } from '@health-pulse/core';
import type { AppContext } from '../context.js';
import { FITNESS_GOALS, type FitnessGoal } from '../db/coach.js';
import type { AIProvider, StoredAIKey } from '../db/ai-keys.js';
import { generateCoachAdvice, type CoachContext } from '../coach/agent.js';
import { buildGarminSnapshot, freshGarminTokens } from '../coach/garmin-context.js';
import { ownerOf } from './ai-keys.js';

const goalIdSchema = z.enum(FITNESS_GOALS.map((g) => g.id) as [FitnessGoal, ...FitnessGoal[]]);

async function buildCoachContext(ctx: AppContext, question = ''): Promise<CoachContext> {
  const goals = ctx.coach.getPreferences().goals;
  const garmin = await buildGarminSnapshot(ctx);
  return {
    goals,
    activities: garmin.activities,
    workouts: garmin.workouts,
    summary: garmin.today as DailySummary | null,
    garmin,
    garminConnected: garmin.connected,
    question: question.trim() || 'Hedefime ve Garmin aktivitelerime göre bana uygun workout önerileri sun.',
    messages: ctx.coach.listMessages(10),
  };
}

function resolveKey(ctx: AppContext, owner: string, requested?: AIProvider): StoredAIKey | null {
  if (requested) return ctx.aiKeys.get(owner, requested);
  return ctx.aiKeys.get(owner, 'gemini') ?? ctx.aiKeys.get(owner, 'openai');
}

const AI_KEY_REQUIRED_MESSAGE =
  'Sohbet için kendi AI anahtarını ekle: Ayarlar > AI Sağlayıcılar bölümünden Google Gemini (ücretsiz) veya OpenAI anahtarını gir. Anahtarın yalnızca bu cihazda şifreli saklanır ve doğrudan seçtiğin sağlayıcıya gönderilir.';

export async function registerCoachRoutes(app: FastifyInstance, ctx: AppContext): Promise<void> {
  app.get('/api/v1/coach/goals', async (request) => ({
    goals: FITNESS_GOALS,
    selected: ctx.coach.getPreferences().goals,
    providers: ctx.aiKeys.status(ownerOf(request, ctx)),
  }));

  app.put('/api/v1/coach/goals', async (request, reply) => {
    const parsed = z.object({ goals: z.array(goalIdSchema).max(5) }).safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: 'VALIDATION_ERROR', message: 'Geçersiz hedef seçimi.' });
    return ctx.coach.setPreferences([...new Set(parsed.data.goals)]);
  });

  app.get('/api/v1/coach/context', async (request) => {
    const context = await buildCoachContext(ctx);
    return {
      garminConnected: context.garminConnected,
      activities: context.activities,
      workouts: context.workouts,
      summary: context.summary,
      goals: context.goals,
      garmin: context.garmin,
      providers: ctx.aiKeys.status(ownerOf(request, ctx)),
      goalOptions: FITNESS_GOALS,
    };
  });

  app.get('/api/v1/coach/messages', async () => ({ messages: ctx.coach.listMessages(100) }));

  app.delete('/api/v1/coach/messages', async () => {
    ctx.coach.clearMessages();
    return { cleared: true };
  });

  app.delete('/api/v1/coach/messages/:id', async (request) => {
    const { id } = request.params as { id: string };
    ctx.coach.deleteMessage(id);
    return { deleted: true };
  });

  app.post('/api/v1/coach/chat', async (request, reply) => {
    const parsed = z.object({
      message: z.string().trim().min(1).max(1000),
      provider: z.enum(['gemini', 'openai']).optional(),
    }).safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'VALIDATION_ERROR', message: 'Bir mesaj yaz.' });
    }
    const owner = ownerOf(request, ctx);
    const key = resolveKey(ctx, owner, parsed.data.provider);
    if (!key) {
      return reply.code(503).send({ error: 'AI_KEY_REQUIRED', message: AI_KEY_REQUIRED_MESSAGE });
    }
    const context = await buildCoachContext(ctx, parsed.data.message);
    let advice: string;
    try {
      ({ advice } = await generateCoachAdvice(key, context));
    } catch (error) {
      return reply.code(502).send({
        error: 'AI_ERROR',
        message: `${key.provider === 'gemini' ? 'Gemini' : 'OpenAI'} yanıt veremedi: ${error instanceof Error ? error.message : String(error)}`,
      });
    }
    const userMessage = ctx.coach.addMessage('user', parsed.data.message);
    const assistantMessage = ctx.coach.addMessage('assistant', advice, 'ai', key.provider);
    ctx.coach.addAdvice(context.goals, 'ai', advice);
    return {
      userMessage,
      assistantMessage,
      mode: 'ai',
      provider: key.provider,
      model: key.model,
      activityCount: context.activities.length,
      workoutCount: context.workouts.length,
      garminConnected: context.garminConnected,
    };
  });

  app.post('/api/v1/coach/advice', async (request, reply) => {
    const parsed = z.object({
      question: z.string().max(800).optional(),
      provider: z.enum(['gemini', 'openai']).optional(),
    }).safeParse(request.body ?? {});
    if (!parsed.success) return reply.code(400).send({ error: 'VALIDATION_ERROR' });
    const owner = ownerOf(request, ctx);
    const key = resolveKey(ctx, owner, parsed.data.provider);
    if (!key) return reply.code(503).send({ error: 'AI_KEY_REQUIRED', message: AI_KEY_REQUIRED_MESSAGE });
    const context = await buildCoachContext(ctx, parsed.data.question?.trim() || undefined);
    let advice: string;
    try {
      ({ advice } = await generateCoachAdvice(key, context));
    } catch (error) {
      return reply.code(502).send({ error: 'AI_ERROR', message: error instanceof Error ? error.message : String(error) });
    }
    const record = ctx.coach.addAdvice(context.goals, 'ai', advice);
    if (parsed.data.question?.trim()) {
      ctx.coach.addMessage('user', parsed.data.question.trim());
      ctx.coach.addMessage('assistant', advice, 'ai', key.provider);
    }
    return {
      mode: 'ai',
      provider: key.provider,
      model: key.model,
      advice,
      record,
      activityCount: context.activities.length,
      workoutCount: context.workouts.length,
      garminConnected: context.garminConnected,
    };
  });

  app.get('/api/v1/coach/advice', async () => ({ history: ctx.coach.listAdvice(20) }));
}
