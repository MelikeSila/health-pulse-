# Security & sensitive data

This repository is intended to be uploaded to GitHub. Health metrics and OAuth tokens are sensitive personal data — follow these rules.

## What is already protected

- **`.gitignore`** excludes:
  - `.env`, `.env.*` (except `*.example`), `credentials.json`, `secrets.json`
  - `*.pem`, `*.p12`, `*.key`, `*.mobileprovision`, `*.keystore`, `*.jks`, `**/Secrets.swift`, `**/Secrets.plist`
  - `.data/` (SQLite DB and the local master key), `*.sqlite*`, `*.db`, `logs/`
  - build artifacts, Xcode user state (`xcuserdata/`), `node_modules/`, `target/`
- **Only `.env.example`** is committed, with empty placeholders.
- **OAuth tokens at rest:** `TokenCipher` uses AES-256-GCM with a key derived from `TOKEN_ENCRYPTION_KEY` (scrypt) or a locally generated `.data/.master.key` (mode `0600`, gitignored). Tokens are never returned in API responses or written to logs.
- **Bring-your-own AI keys:** Gemini/OpenAI keys are entered in the app (Settings → AI Providers), encrypted with the same `TokenCipher`, stored per owner in `user_ai_keys`, never returned in API responses (only a masked hint such as `AIza••••5678`), and sent only to fixed allowlisted provider endpoints (`generativelanguage.googleapis.com`, `api.openai.com`). There is no AI key in `.env` and no canned fallback answers; each key stays under the user's own control and can be removed at any time (`DELETE /api/v1/settings/ai-providers/:provider`). Garmin tokens/API keys are never included in AI prompts.
- **iOS client config:** backend URL and optional API token are stored in the iOS Keychain (`KeychainStore.swift`), never in `UserDefaults` or source code.

## Before pushing to GitHub

```bash
git status --short
git diff --cached --stat
```

Check that no `.env`, database file, key file, or real token appears. If a secret ever gets committed, rotate it immediately and rewrite history — removing it in a later commit is not enough.

## Recommended production setup

1. Set a strong `TOKEN_ENCRYPTION_KEY` in `.env` (e.g. `openssl rand -hex 32`). Do not rely on the auto-generated dev key.
2. Set `API_TOKEN` and keep the backend bound to `127.0.0.1` unless you add TLS + authentication for remote access.
3. Run over HTTPS/TLS when accessing the backend from the iPhone on a network; do not send health data over plain HTTP on untrusted Wi-Fi.
4. Restrict `CORS_ORIGINS` to your app origins only.
5. For push notifications (`push_ios`, `push_desktop`), store APNs/FCM private keys outside the repo (env var or OS keychain) and never commit service account JSON.
6. Consider adding data retention/deletion (e.g. deleting synced summaries) and explicit user consent per connected provider.
