export type ProviderId = 'yazio' | 'garmin' | (string & {});

export type MetricKey =
  | 'calories_in'
  | 'calories_goal'
  | 'calories_burned'
  | 'fat_burned_grams'
  | 'active_calories_goal'
  | 'protein_grams'
  | 'carbs_grams'
  | 'fat_grams'
  | 'water_ml'
  | 'steps'
  | 'steps_goal'
  | 'active_minutes'
  | 'resting_hr'
  | 'sleep_minutes';

export type MetricUnit = 'kcal' | 'g' | 'ml' | 'steps' | 'min' | 'bpm';

export interface MetricValue {
  key: MetricKey;
  value: number;
  unit: MetricUnit;
  provider: ProviderId;
  updatedAt: string;
}

export interface DailySummary {
  date: string;
  timezone: string;
  metrics: Partial<Record<MetricKey, MetricValue>>;
  sources: ProviderId[];
}

export interface OAuthTokens {
  accessToken: string;
  refreshToken?: string;
  expiresAt?: string;
  scope?: string;
}

export interface ConnectedAccount {
  id: string;
  provider: ProviderId;
  displayName?: string;
  connectedAt: string;
  status: 'connected' | 'expired' | 'revoked';
}

export type ComparisonOperator = 'gt' | 'gte' | 'lt' | 'lte' | 'eq';

export type Condition =
  | {
      type: 'metric';
      metric: MetricKey;
      operator: ComparisonOperator;
      value: number;
    }
  | {
      type: 'goal_percentage';
      metric: MetricKey;
      goalMetric: MetricKey;
      operator: ComparisonOperator;
      percent: number;
    }
  | {
      type: 'and';
      conditions: Condition[];
    }
  | {
      type: 'or';
      conditions: Condition[];
    }
  | {
      type: 'not';
      condition: Condition;
    };

export type Trigger =
  | {
      type: 'schedule';
      time: string;
      daysOfWeek?: number[];
    }
  | {
      type: 'condition';
      condition: Condition;
    };

export type NotificationChannel = 'in_app' | 'push_ios' | 'push_desktop';

export interface Rule {
  id: string;
  name: string;
  enabled: boolean;
  trigger: Trigger;
  title: string;
  message: string;
  channels: NotificationChannel[];
  cooldownMinutes: number;
  lastFiredAt?: string;
  createdAt: string;
  updatedAt: string;
}

export type NotificationStatus = 'pending' | 'sent' | 'failed';

export interface NotificationRecord {
  id: string;
  ruleId: string;
  title: string;
  body: string;
  channels: NotificationChannel[];
  status: NotificationStatus;
  createdAt: string;
  sentAt?: string;
  error?: string;
}

export interface EvaluationContext {
  now: Date;
  timezone: string;
  summary: DailySummary | null;
  tickMinutes?: number;
}

export interface EvaluationResult {
  shouldFire: boolean;
  reason: string;
}
