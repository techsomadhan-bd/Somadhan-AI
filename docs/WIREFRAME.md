# Somadhan-AI — Mobile-First Wireframe & Navigation Model (Stage 0)

Target viewport: Narrow Android phone (360px x 800px) with safe-area support and virtual keyboard resize.

## Top Header (Fixed, 56px height)
- Left: App title (`Somadhan-AI`) + History drawer toggle (`44x44px`)
- Center/Right: Active mode badge + Language toggle (`বাংলা / EN`) + Vault Lock / Settings icon (`44x44px`)

## Primary Navigation (Bottom Bar on Mobile, 4 Tabs, >= 44px touch height)
1. **Chat** — Default AI conversation screen
2. **Research** — Live web search + cited report mode (Stage 2)
3. **Audit** — Website speed, SEO & security hygiene audit mode (Stage 3)
4. **Settings** — BYOK API key vault, provider test, model sync, backup/delete-all-data

## Screen Wireframes
1. **Chat Screen:**
   - Top status strip: Active provider/model pill + Privacy badge (`Normal` / `Private`)
   - Scrollable message list: User & AI bubbles (`line-height: 1.65` for Bangla conjuncts), horizontal scroll inside code blocks/tables
   - Bottom sticky composer: Auto-growing textarea + `Send` / `Stop` button (`44x44px`)
2. **Settings Screen:**
   - Vault passphrase unlock / lock / auto-lock controls
   - Provider cards (Gemini, Groq, OpenRouter, Ollama, Custom) with:
     - `Get free key` official link
     - Key input + `Test Key` button
     - `Sync Models` button
   - Data safety section: Encrypted Export, Import, Delete All Data
3. **Research Screen:**
   - Topic input + Search provider selector (Tavily / Exa) + Step budget indicator
   - Live step progress (`Plan -> Search -> Read -> Verify -> Synthesize`) + Source inspection drawer + Print-to-PDF / MD / TXT export
4. **Audit Screen:**
   - Target URL input + Mobile/Desktop PageSpeed + Passive header/robots/sitemap summary + Prioritized High/Med/Low fix cards
