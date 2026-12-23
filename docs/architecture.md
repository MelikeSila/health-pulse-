# Architecture

## Components

```
  apps/ios (SwiftUI)        apps/desktop (Tauri + Vite)
          │                           │
          └──────── HTTP /api/v1 ─────┘
                           │
                 services/backend (Fastify)
                 ├── routes        (validation, optional Bearer auth)
                 ├── scheduler     (sync summaries, evaluate rules)
                 ├── notifications (dispatcher -> channel sinks)
                 ├── providers     (registry: yazio, garmin, ...more)
                 ├── db            (SQLite repositories)
                 └── crypto        (AES-256-GCM token cipher)
                           │
                   packages/core (pure TypeScript)
                   ├── domain types
                   ├── rule engine (schedule + condition evaluation)
                   ├── template renderer
                   └── HealthDataProvider port
```

## Data flow

1. On each scheduler tick (`SCHEDULER_TICK_SECONDS`), connected provider accounts are synced for the current date in `APP_TIMEZONE`. Each provider returns a `DailySummary` with normalized `MetricValue` entries.
2. Summaries are stored per `(date, source)` and merged into one view for rule evaluation (newer sync wins per metric).
3. Every enabled `Rule` is evaluated by the pure `evaluateRule(rule, context)` function:
   - `schedule` triggers match a local `HH:mm` window plus optional ISO weekdays (`1=Mon..7=Sun`).
   - `condition` triggers evaluate a composable `Condition` tree (`metric`, `goal_percentage`, `and`, `or`, `not`) against the merged `DailySummary`.
   - `cooldownMinutes` and `lastFiredAt` prevent duplicate notifications.
4. Triggered rules render their title/message via `{{metric_key}}` placeholders, persist a `NotificationRecord`, and dispatch it to the configured channels (`in_app`, `push_ios`, `push_desktop`).

## Adding a new integration

1. Implement `HealthDataProvider` from `@health-pulse/core` (or configure `OAuthHealthProvider` with approved endpoints plus a summary mapper).
2. Register it in `ProviderRegistry` (`services/backend/src/providers/registry.ts`) with its supported `MetricKey`s.
3. Add new metric keys in `packages/core/src/domain/types.ts` and units in `services/backend/src/providers/summary-mapper.ts` if needed.
4. Update the iOS `MetricKey` enum to display the new metrics.

No changes are needed in the rule engine or scheduler.

## Adding a new notification channel

Implement `NotificationSink` (`services/backend/src/notifications/dispatcher.ts`) and register it in `buildContext` (`services/backend/src/app.ts`), then add the channel to `NotificationChannel` in core + iOS models.
