# Health Pulse

A personal health & performance assistant that unifies **Yazio** (nutrition) and **Garmin Connect** (sports/activity) data and sends **scheduled** or **condition-based** notifications — e.g. a daily insight at 14:00, a nudge when you hit 50% of your calorie goal, or a reminder to go for a walk when fat burn is too low.

More data sources can be added through the provider interface.

> **Status:** Garmin Connect **Personal API** is implemented (official key → JWT → daily metrics). Yazio has no official public API and currently runs in **stub mode**. Set `PROVIDER_MODE=stub` for the full sample-data demo. See [docs/integrations.md](docs/integrations.md).

## Repository layout

```
health-pulse/
├── packages/core/          # Shared TypeScript domain model, rule engine, provider port
├── services/backend/       # Fastify API, SQLite store, provider registry, scheduler, notification dispatcher
├── apps/ios/               # Native iOS app (SwiftUI), Keychain-backed config
├── apps/desktop/           # Cross-platform desktop app (Tauri v2 + Vite/TypeScript)
└── docs/                   # Architecture, security, integration guides
```

## Quick start

Requirements: **Node >= 22.5**, npm, and (for the desktop app) **Rust + Tauri prerequisites**. Swift 6 / Xcode for the iOS app.

```bash
npm install
cp .env.example .env
npm run build
npm test
npm run dev
```

The backend starts at `http://127.0.0.1:3000`. Default `PROVIDER_MODE=auto` uses the real **Garmin Personal API** (connect with your own key) and stub Yazio data; set `PROVIDER_MODE=stub` in `.env` for sample data on both.

To connect real Garmin data, open **Settings** in the iOS or desktop app: it walks you through creating a Personal API key at `https://connect.garmin.com/app/settings/personalApiToken`, pastes it into a secure field, shows connection status, and lets you disconnect. The key is sent only to your local backend (`POST /api/v1/accounts/garmin/connect`) and stored encrypted. For local/dev automation you can also set `GARMIN_PERSONAL_API_KEY` in `.env`.

### Try it end-to-end (with `PROVIDER_MODE=stub`)

```bash
curl -s http://127.0.0.1:3000/api/v1/providers
curl -s "http://127.0.0.1:3000/api/v1/oauth/yazio/callback?code=stub"
curl -s "http://127.0.0.1:3000/api/v1/oauth/garmin/callback?code=stub"

# Daily insight at 14:00 (ISO weekdays: 1=Mon .. 7=Sun)
curl -s -X POST http://127.0.0.1:3000/api/v1/rules \
  -H 'content-type: application/json' \
  -d '{
    "name": "Afternoon insight",
    "trigger": { "type": "schedule", "time": "14:00" },
    "title": "Daily check-in",
    "message": "You are at {{calories_in}} of {{calories_goal}} kcal and {{steps}} steps.",
    "channels": ["in_app"],
    "cooldownMinutes": 1440
  }'

# Nudge when half of the daily calorie goal is reached
curl -s -X POST http://127.0.0.1:3000/api/v1/rules \
  -H 'content-type: application/json' \
  -d '{
    "name": "Halfway calories",
    "trigger": {
      "type": "condition",
      "condition": {
        "type": "goal_percentage",
        "metric": "calories_in",
        "goalMetric": "calories_goal",
        "operator": "gte",
        "percent": 50
      }
    },
    "title": "Halfway there",
    "message": "You reached half of your calorie goal ({{calories_in}}/{{calories_goal}} kcal).",
    "channels": ["in_app"],
    "cooldownMinutes": 240
  }'

# Reminder to move when fat burn is below target
curl -s -X POST http://127.0.0.1:3000/api/v1/rules \
  -H 'content-type: application/json' \
  -d '{
    "name": "Move more",
    "trigger": {
      "type": "condition",
      "condition": { "type": "metric", "metric": "fat_burned_grams", "operator": "lt", "value": 20 }
    },
    "title": "Time for a walk",
    "message": "Only {{fat_burned_grams}} g of fat burned today — get up and walk!",
    "channels": ["in_app"],
    "cooldownMinutes": 180
  }'

# Run one evaluation cycle immediately
curl -s -X POST http://127.0.0.1:3000/api/v1/scheduler/tick
curl -s http://127.0.0.1:3000/api/v1/notifications
```

### Apps

- **iOS:** open `apps/ios` in Xcode (or `swift build` with an iOS SDK) and set the backend URL in Settings.
- **Desktop:** `npm run desktop:dev` starts the Vite UI; `npm run tauri dev -w @health-pulse/desktop` launches the Tauri window (requires Rust).

## AI Coach

The Coach reads your **live Garmin Connect data** directly (account status, API key expiry, up to 100 activities, workout library, and daily metrics) and answers questions from those records — no canned replies. Add your own **Google Gemini (free)** or **OpenAI** API key in **Settings → AI Providers**; keys are encrypted at rest, masked in responses, sent only to the chosen provider's official endpoint, and never stored in `.env`.

## Security & sensitive data

Health data and OAuth tokens are sensitive. See [docs/security.md](docs/security.md) before pushing to GitHub. Summary:

- `.env`, `*.key`, `*.pem`, local SQLite DBs, Keychain/secret files and `.data/` are **gitignored**.
- OAuth tokens and user-supplied AI keys are encrypted at rest (AES-256-GCM) before being written to SQLite; secrets are never logged or returned by API responses.
- The iOS app stores its backend URL/token in the iOS Keychain.
- Only `.env.example` with empty placeholders is committed.

## Documentation

- [Architecture](docs/architecture.md)
- [Security](docs/security.md)
- [Integrations](docs/integrations.md)
