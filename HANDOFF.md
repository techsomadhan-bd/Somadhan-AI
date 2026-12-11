# Somadhan-AI - HANDOFF

- **Brand / Developer:** TechSomadhan (Bangladesh)
- **Product / App Name:** Somadhan-AI
- **Android Package ID:** `com.techsomadhan.somadhanai` (confirmed by owner)
- **Distribution:** Public release for all users (`Q10 = public`)
- **Plan Reference:** docs/PLAN.txt (SMD-PLAN-001 v2.0)
- **Rules Reference:** docs/AGENT_MASTER_PROMPT.txt

## 1. Current Verified State
- **Last Completed Stage:** Stage 0 (verified in Termux: `npm run lint` & `npm test` passed)
- **Current Stage:** Stage 1 — Step 1A (WebCrypto Vault + IndexedDB Store, ready for verification)
- **Done:**
  - Stage 0 foundation (`HANDOFF.md`, `SECURITY.md`, `tokens.css`, `WIREFRAME.md`, CI workflow)
  - `src/core/redact.js` (S16 secret redaction & key masking)
  - `src/core/keyHostPolicy.js` (S11 key-host binding, localhost Ollama rule, S17 import check)
  - `src/storage/db.js` (IndexedDB `schemaVersion: 1`, Blob attachments, safe export/import, `deleteAllData`)
  - `src/storage/vault.js` (WebCrypto PBKDF2-SHA256 310,000+ iterations + AES-GCM, S33 multi-slot isolation)
  - `tests/stage1a-vault-security.test.js` & `tests/stage1a-db.test.js`

## 2. File / Folder Map
- `src/core/identity.js` — Official app identity constants
- `src/core/redact.js` — S16 secret redaction & masking
- `src/core/keyHostPolicy.js` — S11 key-host binding & S17 import checks
- `src/storage/db.js` — IndexedDB store (`schemaVersion: 1`)
- `src/storage/vault.js` — PBKDF2 + AES-GCM encrypted key vault
- `tests/stage0-smoke.test.js` — Stage 0 identity smoke test
- `tests/stage1a-vault-security.test.js` — Vault & S2/S11/S16/S31/S33 security tests
- `tests/stage1a-db.test.js` — IndexedDB schema, Blob & S17/S28 tests

## 3. Active Decisions
- D-001 through D-020 active
- Confirmed Package ID: `com.techsomadhan.somadhanai`
- Public release confirmed: S28 optional App Lock & S30 Security hygiene required

## 4. Next Exact Task
- **Stage 1 — Step 1B:** Implement T-web transport (`src/transport/webTransport.js`) + Gemini adapter (`src/adapters/gemini.js`, `x-goog-api-key` header, SSE streaming, `/v1beta/models` sync) + OpenAI-compatible adapter (`src/adapters/openaiCompat.js` for Groq, OpenRouter `openrouter/free`, Ollama) + normalized error/stream tests.
