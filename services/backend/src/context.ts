import type { AppConfig } from './config.js';
import type { TokenCipher } from './crypto.js';
import type {
  AccountRepository,
  DailySummaryRepository,
  NotificationRepository,
  RulesRepository,
} from './db/repositories.js';
import type { NotificationDispatcher } from './notifications/dispatcher.js';
import type { ProviderRegistry } from './providers/registry.js';
import type { SchedulerEngine } from './scheduler/engine.js';
import type { ProfileRepository } from './db/profile.js';
import type { CoachRepository } from './db/coach.js';
import type { AIKeyRepository } from './db/ai-keys.js';

export interface AppContext {
  config: AppConfig;
  cipher: TokenCipher;
  accounts: AccountRepository;
  summaries: DailySummaryRepository;
  rules: RulesRepository;
  notifications: NotificationRepository;
  profile: ProfileRepository;
  coach: CoachRepository;
  aiKeys: AIKeyRepository;
  providers: ProviderRegistry;
  dispatcher: NotificationDispatcher;
  scheduler: SchedulerEngine;
}
