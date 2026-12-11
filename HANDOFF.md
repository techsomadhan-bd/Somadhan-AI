# Somadhan-AI - HANDOFF

- **Brand / Developer:** TechSomadhan (Bangladesh)
- **Product / App Name:** Somadhan-AI
- **Android Package ID:** `com.techsomadhan.somadhanai` (confirmed by owner)
- **Distribution:** Public release for all users (`Q10 = public`)
- **Plan Reference:** docs/PLAN.txt (SMD-PLAN-001 v2.0)
- **Rules Reference:** docs/AGENT_MASTER_PROMPT.txt

## 1. Current Verified State
- **Last Completed Stage:** Stage 2 (Research Mode — SSRF, BYO Worker, Tavily/Exa, 7-step pipeline, Citation Validator, 25 tests passed)
- **Current Stage:** Stage 3 (Website Audit Mode — PageSpeed Insights v5 Mobile+Desktop, Passive Security Headers/SEO/Robots/Sitemap, MDN Observatory, Coverage/Unavailable disclosure, Audit UI)

## 2. Next Exact Task
- **Stage 1.5b — Smart Router & Bangla Context Compaction (P-006 order):**
  - Pure `route()` function (`src/core/router.js`, 26.8) + rule-based task detector (`coding`, `research`, `long_document`, `quick_chat`, `vision`, `bangla`, `audit`, `private`)
  - Composer one-tap model override pill (`F31`)
  - Strict Private-mode isolation (`S26` & `T-S26`: zero cloud failover when Private)
  - Automatic 429/timeout pre-first-token failover (`F13`, `26.6`) + Token-aware Bangla context compaction (`F33`)
  - 24 synthetic prompt routing test suite (Section 9)
