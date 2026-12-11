# Somadhan-AI — Optional BYO Cloudflare Worker (`/v1/fetch`)

This Worker is **100% free** on Cloudflare Workers Free (100,000 req/day) and **optional**:
- In the Android APK (Stage 5), URL reading uses native HTTP without needing this proxy.
- On the Web/PWA, users can deploy their own stateless Worker so browser CORS does not block reading web pages or inspecting site headers.

## Deploy (Zero-Cost)
1. Install Wrangler or use Cloudflare Dashboard Worker editor to paste `worker/index.js`.
2. Optional security secrets:
   - `ALLOWED_ORIGIN`: your Cloudflare Pages URL
   - `WORKER_ACCESS_TOKEN`: optional shared token entered in App Settings
3. Copy your `https://somadhan-ai-worker.<your-subdomain>.workers.dev` URL into Somadhan-AI Settings.
