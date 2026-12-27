export interface MetricValue {
  key: string;
  value: number;
  unit: string;
  provider: string;
  updatedAt: string;
}

export interface DailySummary {
  date: string;
  timezone: string;
  metrics: Record<string, MetricValue>;
  sources: string[];
}

export interface Rule {
  id: string;
  name: string;
  enabled: boolean;
  title: string;
  message: string;
  channels: string[];
  cooldownMinutes: number;
}

export interface NotificationRecord {
  id: string;
  title: string;
  body: string;
  status: string;
  createdAt: string;
}

export interface ProviderInfo {
  id: string;
  displayName: string;
  mode: string;
}

export interface UserProfile {
  name: string | null;
  email: string | null;
  avatarUrl: string | null;
  provider: string | null;
  providerSubject: string | null;
  updatedAt: string;
}

export interface MeResponse {
  signedIn: boolean;
  profile: UserProfile | null;
  sessionValid: boolean;
  googleConfigured: boolean;
}

export interface ProviderSetup {
  providerId: string;
  displayName: string;
  mode: 'stub' | 'real' | 'api_key';
  keyPageUrl: string | null;
  steps: string[];
  note: string | null;
  connected: boolean;
  accountStatus: string | null;
}

export interface MetricMeta {
  key: string;
  label: string;
  group: 'activity' | 'nutrition' | 'body';
  unit: string;
}

export interface GoalPair {
  metric: string;
  goal: string;
  label: string;
}

export interface MetricCatalog {
  metrics: MetricMeta[];
  goalPairs: GoalPair[];
}

export interface ConnectedAccount {
  id: string;
  provider: string;
  displayName: string | null;
  status: string;
  connectedAt: string;
}

export interface GoalOption {
  id: string;
  label: string;
  description: string;
}

export interface AIProviderStatus {
  provider: 'gemini' | 'openai';
  label: string;
  configured: boolean;
  model: string;
  defaultModel: string;
  baseUrl: string;
  keyPageUrl: string;
  keyHint: string | null;
  updatedAt: string | null;
}

export interface AIProvidersResponse {
  providers: AIProviderStatus[];
  security: string;
}

export interface CoachGoalsResponse {
  goals: GoalOption[];
  selected: string[];
  providers: AIProviderStatus[];
}

export interface GarminActivity {
  id: string;
  name: string;
  type: string;
  startTime?: string;
  durationSeconds?: number;
  distanceMeters?: number;
  calories?: number;
  avgHeartRate?: number;
}

export interface GarminWorkout {
  id: string;
  name: string;
  type?: string;
  description?: string;
}

export interface CoachContext {
  garminConnected: boolean;
  activities: GarminActivity[];
  workouts: GarminWorkout[];
  summary: DailySummary | null;
  goals: string[];
  providers: AIProviderStatus[];
  goalOptions: GoalOption[];
}

export interface CoachAdviceRecord {
  id: string;
  goals: string[];
  mode: 'ai' | 'local';
  advice: string;
  createdAt: string;
}

export interface CoachAdviceResponse {
  mode: 'ai' | 'local';
  advice: string;
  record: CoachAdviceRecord;
  activityCount: number;
  workoutCount: number;
  garminConnected: boolean;
}

export interface CoachMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  mode: 'ai' | 'local' | null;
  provider: 'gemini' | 'openai' | null;
  createdAt: string;
}

export interface CoachChatResponse {
  userMessage: CoachMessage;
  assistantMessage: CoachMessage;
  mode: 'ai' | 'local';
  provider: 'gemini' | 'openai';
  model: string;
  activityCount: number;
  workoutCount: number;
  garminConnected: boolean;
}
