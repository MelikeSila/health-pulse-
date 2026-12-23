# Integrations

## Garmin Connect — Official Personal API (implemented)

Health Pulse now includes `GarminPersonalApiProvider` (`services/backend/src/providers/garmin-personal.ts`), which uses Garmin's official **Personal API** for a user's own data. It is free, requires no partner application, and is intended for personal non-commercial use (see Garmin's Supplemental Terms for Personal API Access).

### How a user connects (in-app UI)

Both the **iOS Settings** tab and the **desktop app** render a *How to get your Garmin Personal API key* card sourced from `GET /api/v1/providers/garmin/setup`, with a link to Garmin's key page, a password field, a **Connect Garmin** button, connection status, and a **Disconnect** button (`DELETE /api/v1/accounts/garmin`). The key is never echoed back or stored in the apps; only the backend stores it encrypted.

Manual steps (mirrored in the UI):

1. Log in to [Garmin Connect Web](https://connect.garmin.com/app/settings/personalApiToken).
2. **Create Key**, accept the terms, choose an expiry (30 / 90 / 180 days or 1 year), and copy the key — it is shown only once. Treat it like a password.
3. Give the key to Health Pulse in either of two ways:
   - **UI/API:** `POST /api/v1/accounts/garmin/connect` with `{ "apiKey": "GCDC_..." }` (the key is never echoed back and is encrypted at rest).
   - **Local env:** set `GARMIN_PERSONAL_API_KEY=...` in `.env`; the backend connects automatically on startup if no Garmin account exists yet.
4. The backend exchanges the key for a 24h JWT (`POST https://personal.connectapi.garmin.com/personalapitoken-service/personal-api/personal-api-key/token`, header `Authorization: ApiKey <key>`, `Accept: */*`; response is a **bare JWT**, not JSON), stores both encrypted, and re-exchanges before expiry (no refresh tokens exist).

### What is synced (daily, on each scheduler tick)

| Endpoint | Mapped metrics |
| --- | --- |
| `/usersummary-service/usersummary/daily` | `calories_burned`, `active_calories_goal`, `calories_in`, `calories_goal`, `steps`, `steps_goal`, `active_minutes` |
| `/sleep-service/sleep/dailySleep` | `sleep_minutes` |
| `/wellness-service/wellness/dailyHeartRate` | `resting_hr` |
| `/usersummary-service/stats/hydration/daily/{from}/{to}` | `water_ml` |
| `/nutrition-service/food/logs/{date}` | `calories_in`, `calories_goal`, `protein_grams`, `carbs_grams`, `fat_grams` (if populated) |

All calls use `Authorization: Bearer <jwt>` and `Accept: */*` on `https://personal.connectapi.garmin.com`, with `429` rate limits handled by skipping optional endpoints. If Yazio syncs nutrition into Garmin Connect, the nutrition endpoints may also supply calorie/macro data.

### Provider modes

| `PROVIDER_MODE` | Garmin | Yazio |
| --- | --- | --- |
| `auto` (default) | Official Personal API (connect with key) | Stub sample data |
| `stub` | Stub sample data | Stub sample data |
| `real` | Business OAuth2 (Starter/Enterprise credentials) | OAuth adapter when configured |

## Garmin Connect — Business APIs (Starter / Enterprise)

For an app serving multiple users, Garmin requires the [Connect Developer Program](https://developer.garmin.com/gc-developer-program/overview/):

- **Starter:** free, push-only delivery, up to ~1,000 connected users, no historical data, business approval required.
- **Enterprise:** $1,000 entry fee plus per-active-user pricing, push or ping/pull, historical data, support.

Both use OAuth 2.0 PKCE with backend-only code exchange (OAuth 1.0 retired 2026-12-31). Set `PROVIDER_MODE=real` and fill `GARMIN_CLIENT_ID`, `GARMIN_CLIENT_SECRET`, `GARMIN_AUTH_URL`, `GARMIN_TOKEN_URL`, `GARMIN_API_BASE_URL`, `GARMIN_SUMMARY_URL_TEMPLATE`, `GARMIN_SCOPES`.

## Yazio — no official public API (stub for now)

Yazio publishes no developer API, no in-app export, and no public OAuth client registration. Its apps call an undocumented private backend (`yzapi.yazio.com`) that third-party tools reverse-engineer; using it is unofficial, fragile, and subject to Yazio's terms of service.

Current options (not yet implemented):
- **GDPR Art. 20 data copy** via Yazio Support → add a manual JSON/CSV import endpoint in Health Pulse (fully official).
- **Unofficial community adapter** (opt-in, credentials encrypted locally, at your own risk).
- **Garmin bridge:** if you enable Yazio's Garmin sync, nutrition data may be retrievable through Garmin's official `/nutrition-service/food/logs/{date}` endpoint above.
