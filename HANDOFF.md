# Somadhan-AI - HANDOFF

- **Brand / Developer:** TechSomadhan (Bangladesh)
- **Product / App Name:** Somadhan-AI
- **Android Package ID:** `com.techsomadhan.somadhanai` (confirmed by owner)
- **Distribution:** Public release for all users (`Q10 = public`)
- **Plan Reference:** docs/PLAN.txt (SMD-PLAN-001 v2.0)
- **Rules Reference:** docs/AGENT_MASTER_PROMPT.txt

## 1. Current Verified State
- **Last Completed Stage:** Stage 1 — Step 1A (verified in Termux: `npm run lint` & `npm test` passed, 12 tests)
- **Current Stage:** Stage 1 — Step 1B (Transport + Gemini & OpenAI-compatible adapters, ready for verification)
- **Done:**
  - Stage 0 foundation & CI
  - Stage 1A: `redact.js`, `keyHostPolicy.js`, `db.js` (`schemaVersion: 1`), `vault.js` (PBKDF2 310k + AES-GCM)
  - Stage 1B: `providerRegistry.js`, `errors.js`, `webTransport.js`, `gemini.js`, `openaiCompat.js`, `tests/stage1b-adapters.test.js`

## 2. File / Folder Map
- `src/core/identity.js` — Official app identity constants
- `src/core/redact.js` — S16 secret redaction & masking
- `src/core/keyHostPolicy.js` — S11 key-host binding & S17 import checks
- `src/core/providerRegistry.js` — Tier 1 free provider specs & Get-free-key links
- `src/core/errors.js` — Normalized provider error mapping + redaction
- `src/transport/webTransport.js` — T-web fetch transport, SSE stream parser, Vault S11 enforcement
- `src/adapters/gemini.js` — Gemini REST/SSE adapter (`x-goog-api-key`, `/models` sync, safety blocks)
- `src/adapters/openaiCompat.js` — Groq, OpenRouter (`openrouter/free`), Ollama, Custom adapter
- `src/storage/db.js` — IndexedDB store (`schemaVersion: 1`)
- `src/storage/vault.js` — PBKDF2 + AES-GCM encrypted key vault
- `tests/` — Vitest unit & security tests (Stage 0, Stage 1A, Stage 1B)

## 3. Active Decisions
- D-001 through D-020 active
- Confirmed Package ID: `com.techsomadhan.somadhanai`
- Public release confirmed: S28 optional App Lock & S30 Security hygiene required

## 4. Next Exact Task
- **Stage 1 — Step 1C:** Vendor/install pinned `dompurify` and `marked` (S20, zero runtime CDN), build shared single-config sanitizer (`src/core/sanitizer.js`, S18 blocking remote images + `javascript:`/`data:` + SVG scripts), Secret Guard (`src/core/secretGuard.js`, S15), throttled streaming renderer (26.6), mobile-first Chat + Settings UI with Bangla/English strings, and T-S15/T-S18 tests.
