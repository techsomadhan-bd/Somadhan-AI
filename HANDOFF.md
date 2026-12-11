# Somadhan-AI - HANDOFF

- **Brand / Developer:** TechSomadhan (Bangladesh)
- **Product / App Name:** Somadhan-AI
- **Android Package ID:** `com.techsomadhan.somadhanai`
- **Distribution:** Public release for all users (`Q10 = public`)
- **Plan Reference:** docs/PLAN.txt (SMD-PLAN-001 v2.0)
- **Rules Reference:** docs/AGENT_MASTER_PROMPT.txt

## 1. Current Verified State
- **Completed Stages:**
  - Stage 0: Repo structure, SECURITY.md, tokens.css, WIREFRAME.md, CI workflow
  - Stage 1 (1A, 1B, 1C): PBKDF2-310k + AES-GCM Vault, IndexedDB (`schemaVersion: 1`), T-web transport, Gemini/Groq/OpenRouter/Ollama adapters, DOMPurify sanitizer (S18), Secret Guard (S15), Bangla/English UI, CSP `_headers` (S19)
  - Stage 2: Research Mode, SSRF policy (S22), BYO Cloudflare Worker `/v1/fetch`, Tavily/Exa adapters, 7-step pipeline, Citation Validator, Bangla print-to-PDF
  - Stage 3: Website Audit Mode, PageSpeed Insights v5 (Mobile+Desktop), passive Header/SEO/robots/sitemap checks, MDN Observatory fallback, F26 report
  - Stage 1.5b: Smart Router (24-prompt suite), Bangla token compaction (F33), Auto-Failover, Private mode isolation (T-S26)
  - Stage 5 & 6: PWA (`manifest.json`, `sw.js` S21), Capacitor config (`com.techsomadhan.somadhanai`, S29), `nativeTransport.js` (D-018), GitHub Actions APK workflow (`android-apk.yml`), `vitest.config.js` (Termux sequential run), `README.md`

## 2. Pending Physical Device / Live [VERIFY] Items before Public APK Launch
- Run `.github/workflows/android-apk.yml` and install generated APK on physical Android phone to verify:
  - CapacitorHttp native fetch & streaming behavior (`D-018` / `25.6`)
  - Android keyboard resize, back navigation, and print/PDF output (`Stage 5 UX gate`)
  - Live free API keys smoke test (Gemini, Groq, OpenRouter, Tavily/Exa)
- Optional before permanent release updates: add `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASS`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASS` to GitHub Encrypted Secrets (`S29`) and keep an offline backup of the keystore.
