import type { DailySummary, MetricKey } from '@health-pulse/core';
import type { StoredAIKey } from '../db/ai-keys.js';
import type { CoachMessage, FitnessGoal } from '../db/coach.js';
import { FITNESS_GOALS } from '../db/coach.js';
import type { GarminActivity, GarminWorkout } from '../providers/garmin-personal.js';
import type { GarminSnapshot } from './garmin-context.js';

export interface CoachContext {
  goals: FitnessGoal[];
  activities: GarminActivity[];
  workouts: GarminWorkout[];
  summary: DailySummary | null;
  garmin: GarminSnapshot;
  garminConnected: boolean;
  question: string;
  messages: CoachMessage[];
}

export interface CoachResult {
  mode: 'ai' | 'local';
  advice: string;
}

const SYSTEM_PROMPT = `Sen Health Pulse uygulamasında kullanıcının kişisel fitness koçusun ve kullanıcının Garmin Connect verilerine doğrudan erişimin var.
Sana verilen Garmin Connect anlık görüntüsü (account durumu, bağlantı/anahtar bilgisi, aktivite geçmişi, antrenman kütüphanesi, son 14 günün günlük metrikleri) gerçek Garmin Connect kayıtlarıdır. Kullanıcı Garmin Connect hakkında hesap, bağlantı, anahtar süresi, aktivite, antrenman, koşu/tempo/nabız, uyku, adım veya trend sorduğunda doğrudan bu veriden yanıt verirsin.

En önemli kurallar:
- GARMIN CONNECT SORULARINI DOĞRUDAN YANITLA: "Garmin hesabım bağlı mı?", "anahtarım ne zaman bitiyor?", "son aktivitem neydi?", "kaç koşu yaptım?", "antrenman kütüphanemde ne var?", "geçen hafta uykum nasıldı?" gibi sorularda JSON içindeki gerçek Garmin alanlarına bak; bağlantı kapalıysa garmin.keyPageUrl adresinden Personal API anahtarı alıp Ayarlar > Garmin Connect bölümünden bağlanmasını söyle.
- Anahtar süresi (keyExpiresAt) yakınsa veya durum 'expired' ise bunu açıkça belirt ve yenileme adımını söyle; token değerini asla yazma.
- KULLANICININ SORDUĞU SORUYA CEVAP VER. Sadece workout önerisi sunma; "uyku nasıl?", "son koşularım nasıl gidiyor?", "kalorim yeterli mi?", "geçen haftaya göre daha mı iyi?" gibi her tür soruyu veriyle yanıtla.
- HAZIR ŞABLON / TEKRARLANAN METİN KULLANMA. Her yanıtı o anki veriye ve soruya göre baştan kur; önceki yanıtlarla aynı cümleleri tekrarlama.
- SAYILARI UYDURMA. Aktivite sayısı, süre, mesafe, nabız, adım, uyku, kalori, protein gibi tüm değerleri yalnızca sana verilen JSON verisinden al; veri yoksa açıkça "bu veri henüz yok" de.
- Hedef seçilmemişse kullanıcıya hedefini nazikçe sor, ama yine de sorduğu soruyu mevcut veriyle yanıtlamayı ihmal etme.
- Karşılaştırma istenirse aktiviteleri tarihe göre grupla (son 7 gün / önceki 7 gün vb.) ve somut farkları söyle.
- Öneri istenirse kullanıcının kendi Garmin antrenman kütüphanesindeki ve geçmiş aktivite türlerindeki gerçek kayıtlara dayan; yoksa Garmin Connect şablonlarını somut olarak adlandır.
- Yanıtı TÜRKÇE, net, kısa ve maddeler halinde ver; tıbbi teşhis koyma, ağrı/sakatlık varsa uzmana danışmasını söyle.
- Garmin token'ı, API anahtarı veya şifre gibi gizli değerleri yanıtına asla yazma; yalnızca bağlantı durumu ve süre bilgisi ver.
`;

function compactContext(context: CoachContext): string {
  const goalLabels = context.goals
    .map((g) => FITNESS_GOALS.find((f) => f.id === g)?.label ?? g)
    .join(', ');
  const g = context.garmin;
  const activities = context.activities.slice(0, 100).map((a) => ({
    id: a.id,
    name: a.name,
    type: a.type,
    start: a.startTime,
    minutes: a.durationSeconds ? Math.round(a.durationSeconds / 60) : undefined,
    distanceKm: a.distanceMeters ? Math.round(a.distanceMeters / 100) / 10 : undefined,
    calories: a.calories,
    avgHr: a.avgHeartRate ? Math.round(a.avgHeartRate) : undefined,
  }));
  const workouts = context.workouts.slice(0, 60).map((w) => ({ name: w.name, type: w.type, description: w.description }));
  const metrics = context.summary
    ? Object.fromEntries(Object.entries(context.summary.metrics).map(([k, v]) => [k, v ? Math.round(v.value * 10) / 10 : null]))
    : {};
  return JSON.stringify({
    goals: goalLabels,
    garminConnect: {
      connected: g.connected,
      status: g.status,
      displayName: g.displayName,
      connectedAt: g.connectedAt,
      keyExpiresAt: g.keyExpiresAt,
      keyPageUrl: g.keyPageUrl,
      activityCount: activities.length,
      workoutCount: workouts.length,
      dailyHistoryCount: g.dailyHistory.length,
    },
    todayMetrics: metrics,
    dailyHistory: g.dailyHistory,
    activities,
    workoutLibrary: workouts,
    conversation: context.messages.slice(-10).map((m) => ({ role: m.role, content: m.content })),
    question: context.question,
  }, null, 2);
}

async function aiAdvice(key: StoredAIKey, context: CoachContext): Promise<string> {

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 45_000);
  try {
    const response = await fetch(`${key.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${key.apiKey}`,
      },
      body: JSON.stringify({
        model: key.model,
        temperature: 0.6,
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: compactContext(context) },
        ],
      }),
      signal: controller.signal,
    });
    if (!response.ok) {
      const detail = (await response.text()).slice(0, 300);
      throw new Error(`AI servisi hatası (${response.status}): ${detail}`);
    }
    const payload = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = payload.choices?.[0]?.message?.content?.trim();
    if (!content) throw new Error('AI servisi boş yanıt döndü.');
    return content;
  } finally {
    clearTimeout(timeout);
  }
}

export async function generateCoachAdvice(key: StoredAIKey, context: CoachContext): Promise<CoachResult> {
  const advice = await aiAdvice(key, context);
  return { mode: 'ai', advice };
}
