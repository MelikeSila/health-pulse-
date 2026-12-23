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
