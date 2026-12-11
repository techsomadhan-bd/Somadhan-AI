# Security Policy — Somadhan-AI (TechSomadhan)

## Reporting a Vulnerability
Please do **not** open a public GitHub issue for security vulnerabilities.
Report security issues privately via GitHub Security Advisories:
https://github.com/techsomadhan-bd/Somadhan-AI/security/advisories/new

## Security Architecture Summary
- **Zero-Server / BYOK:** Somadhan-AI does not ship or store any shared API keys. Users provide their own keys stored locally on-device.
- **At-Rest Vault:** Web keys are encrypted with WebCrypto AES-GCM using a key derived via PBKDF2-SHA256 (310,000+ iterations) and a random 128-bit salt.
- **Key-Host Binding:** Keys are only sent to their bound provider hosts in HTTP request headers (never in URL query strings).
- **XSS & CSP Hardening:** All rendered Markdown/HTML passes through one shared DOMPurify configuration with strict CSP (`_headers` on Cloudflare Pages).
- **SSRF & Prompt-Injection Defense:** Any URL fetch enforces strict host/IP/port validation and treats fetched content strictly as untrusted data.
- **No Telemetry:** Zero analytics or tracking by default.
