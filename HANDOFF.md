# Somadhan-AI - HANDOFF

- **Brand / Developer:** TechSomadhan (Bangladesh)
- **Product / App Name:** Somadhan-AI
- **Android Package ID:** `com.techsomadhan.somadhanai` (confirmed by owner)
- **Distribution:** Public release for all users (`Q10 = public`)
- **Plan Reference:** docs/PLAN.txt (SMD-PLAN-001 v2.0)
- **Rules Reference:** docs/AGENT_MASTER_PROMPT.txt

## 1. Current Verified State
- **Last Completed Stage:** Stage 1 — Step 1B (verified in Termux: `npm run lint` & `npm test` passed, 17 tests)
- **Current Stage:** Stage 1 — Step 1C (Sanitizer, Secret Guard, Bangla/English Chat + Settings UI, Vite bundle + CSP `_headers`)
- **Done:**
  - Stage 0, Stage 1A (Vault + IndexedDB), Stage 1B (Transport + Gemini/Groq/OpenRouter/Ollama adapters)
  - Stage 1C: `public/_headers` (S19 CSP), `src/core/secretGuard.js` (S15), `src/core/sanitizer.js` (S18), `src/core/i18n.js` (Bangla/English), `src/ui/streamThrottle.js` (26.6), `src/styles/app.css`, `index.html`, `src/main.js`, `tests/stage1c-sanitizer-guard.test.js`

## 2. Active Decisions
- D-001 through D-020 active; P-006 stage order followed (Stage 1 MVP -> Stage 2 Research -> Stage 3 Audit -> Stage 1.5b Smart Router -> Stage 5 Packaging -> Stage 6 Hardening)

## 3. Next Exact Task
- **Live MVP Verification (Stage 1 Done-Criteria) OR Stage 2 (Research Mode):**
  - Test the built app in phone browser (`npm run dev -- --host` or `npm run build`) with real free keys, then begin **Stage 2: Research Mode** (Tavily + Exa search adapters, optional Cloudflare Worker `/v1/fetch` with SSRF hardening, 7-step deterministic pipeline + citation validator + Bangla-safe print-to-PDF export).
