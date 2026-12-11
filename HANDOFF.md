# Somadhan-AI - HANDOFF

- **Brand / Developer:** TechSomadhan (Bangladesh)
- **Product / App Name:** Somadhan-AI
- **Android Package ID:** `com.techsomadhan.somadhanai` (confirmed by owner)
- **Distribution:** Public release for all users (`Q10 = public`)
- **Plan Reference:** docs/PLAN.txt (SMD-PLAN-001 v2.0)
- **Rules Reference:** docs/AGENT_MASTER_PROMPT.txt

## 1. Current Verified State
- **Last Completed Stage:** Stage 3 (Website Audit Mode — 28 tests passed)
- **Current Stage:** Stage 1.5b (Smart Router, Bangla Context Compaction, Auto-Failover & Private Mode Isolation)

## 2. Next Exact Task
- **Stage 5 & Stage 6 — PWA + Capacitor Android Packaging & Final Release Hardening:**
  - `public/manifest.json` + App-shell Service Worker (`public/sw.js`, S21: caches shell only, never API/chats/keys)
  - Capacitor Android config (`capacitor.config.json`, `com.techsomadhan.somadhanai`, S29 hardening)
  - GitHub Actions workflow `.github/workflows/android-apk.yml` (signed/debug APK build, zero secrets in repo)
  - Full Section 28 & Section 32 regression checklist + Bangla/English README user guide
