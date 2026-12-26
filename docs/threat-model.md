# Threat model

What ImmoLens protects, against whom, what is in place and what is left.
Review it when the app gains a feature that changes the picture: user
accounts, a database, uploads, third-party scripts, secrets, or paid hosting.

Last review: December 2026 (security phases 1 to 3 and container hardening, PRs #47, #50, #53, #65).

External check: Mozilla Observatory, 19 December 2026: **A+** (score 125),
12/12 tests passed
(<https://developer.mozilla.org/en-US/observatory/analyze?host=immolens.onrender.com>).

## 1. What the app is

A public website that gives a reference price for Berlin apartments.

```
Visitor's browser ──HTTPS──> Cloudflare ──> Render ──> one Docker container
                                                       server.py
                                                       ├── /       React frontend (static files)
                                                       └── /api    FastAPI: GET /v2/market,
                                                                   POST /v3/estimate
```

- No user accounts, no database, no file uploads, no cookies, no analytics.
- Public data only (Gutachterausschuss Berlin, AK OGA, Destatis), shipped
  inside the image. Restricted research data (RWI) never leaves the
  maintainers' computers (docs/data/local-privacy-gate.md).
- Every push to `main` is built and deployed automatically (render.yaml).

## 2. What we protect

| Asset | Why it matters |
|---|---|
| The live site's availability | A down site is the most likely real damage |
| The integrity of the numbers | Wrong prices under the project's name hurt its credibility |
| The code on `main` | It goes straight to production |
| GitHub and Render accounts | Whoever holds them controls code, deploys and settings |
| Restricted research data (RWI) | Contractual and legal duty to keep it private |
| Visitors' data | IP addresses and inputs; few, but personal data under the GDPR |

## 3. Who could attack, and how

| Attacker | Realistic goal |
|---|---|
| Automated scanners and bots | Known vulnerabilities, exposed docs, floods |
| A visitor with a script | Overload the API, bypass limits, break the app with odd inputs |
| Someone who steals a maintainer's password | Push code to `main`, change Render settings |
| A compromised dependency or GitHub Action | Run code in CI or in the container |

## 4. Threats and protections

Status: ✅ in place · ⚠️ partial · ❌ open

| # | Threat | Protection | Status |
|---|---|---|---|
| T1 | Known vulnerability in a dependency | Pinned versions, FastAPI/Starlette updated (7 CVEs fixed, [pip-audit](https://github.com/MrNague/ImmoLens/issues/54#issuecomment-7876283735)), `audit` job (pip-audit, npm audit) on every PR, Dependabot | ✅ |
| T2 | Script injection (XSS) or framing (clickjacking) | Strict CSP without inline scripts, `frame-ancestors 'none'`, `X-Frame-Options`, `nosniff`; React escapes output; no `innerHTML`/`eval` | ✅ |
| T3 | Invalid or hostile API input | Pydantic: unknown fields refused, bounds on every value, no NaN/infinity | ✅ |
| T4 | API flood (denial of service by one client) | 60 valuations / 120 requests per minute per visitor, HTTP 429 | ✅ |
| T5 | Bypassing the limit with forged IP headers | Visitor counted by `True-Client-IP` (Cloudflare), not `X-Forwarded-For`. Tested in production: forged `True-Client-IP` ignored, forged `X-Forwarded-For` without `True-Client-IP` ignored ([test 1](https://github.com/MrNague/ImmoLens/pull/48#issuecomment-7876110376), [test 2](https://github.com/MrNague/ImmoLens/pull/48#issuecomment-7876330014), [test 3 on immolens.naguepc.de](https://github.com/MrNague/ImmoLens/pull/48#issuecomment-7886070705)). The `X-Forwarded-For` fallback still exists in the code (local runs, tests): repeat these tests if the host or proxy changes | ✅ |
| T6 | Large distributed attack (many IPs) | Only Render's and Cloudflare's own protection; counters are per process and reset on deploy | ⚠️ accepted |
| T7 | Information leaks | API docs off in production, generic 503 message, no stack traces to visitors | ✅ |
| T8 | Secrets in the repository | None found: gitleaks 8.30.1 over the full history of all 29 branches, 2026-12-19: no leaks ([scan](https://github.com/MrNague/ImmoLens/issues/54#issuecomment-7876283735)); `.env` ignored; secret scanning + push protection (checklist) | ✅ / checklist |
| T9 | Unreviewed code reaching production | Review required on `main` (already active), CODEOWNERS; full ruleset in docs/security-checklist.md | ⚠️ checklist |
| T10 | Stolen maintainer account | 2FA on GitHub and Render (checklist) | ❌ until checklist done |
| T11 | Compromised GitHub Action or CI step | Actions pinned to commit SHAs, workflow token read-only, `persist-credentials: false` | ✅ |
| T12 | Vulnerable code patterns | CodeQL (security-extended) on every PR and weekly; 0 alerts at first run | ✅ |
| T13 | Container takeover after an app bug | Runs as non-root user `immolens`, and the app files belong to root: the process can read its code and data but not change them. The `image` job checks it on every PR (writing to `server.py` or the frontend, or creating a file in `/app`, is refused). PR #65 | ✅ |
| T14 | Vulnerable OS packages in the image | Trivy scans the production image (Debian of `python:3.12-slim` and the Python packages) on every PR and weekly, and fails on fixable HIGH or CRITICAL vulnerabilities; 0 at first run. The `node:25-alpine` build stage is not shipped in the image. Dependabot proposes new base images. PR #65 | ✅ |
| T15 | Malicious model file (pickle) | The deployed app cannot load model files: it reads CSV and JSON data only, and scikit-learn and joblib are not installed. `research/tree_model` still unpickles `model.joblib` on the developer's computer; the SHA-256 check there detects corruption, not tampering | ✅ |
| T16 | Restricted data leaking into Git or the image | `.gitignore` and `.dockerignore` block research and private data; history checked: no restricted files ever committed | ✅ |
| T17 | Visitors' personal data | No accounts, no cookies, no analytics, everything served from our own origin (CSP enforces it). Saved estimates stay in the visitor's browser (localStorage). IP addresses: rate-limit counters (memory, purged about 60 s after the last counted request) and host logs (Render, Cloudflare); our own access log is off | ⚠️ see R4 |

## 5. Recommended next steps

- **R3, model loading:** done for the website, which no longer loads model files.
  If a trained model is ever deployed again, ship it inside the image only,
  never download or accept it at runtime; consider `skops` instead of joblib,
  which does not run arbitrary code on load.
- **R4, legal pages:** the site is public and hosted for visitors in Germany.
  An *Impressum* (§ 5 DDG) and a privacy notice (Art. 13 GDPR) are probably
  required: hosts and Render/Cloudflare process IP addresses. To be decided by
  the owner, ideally with legal advice. The privacy notice should name
  Render and Cloudflare as processors and mention the rate limiter.
- **Checklist:** docs/security-checklist.md (2FA, `main` ruleset, secret
  scanning, Actions settings). Highest value of everything left.

## 6. Out of scope (for now)

Authentication and authorization (no accounts), SQL injection (no database),
upload handling (none), CSRF (no cookies or sessions). Revisit this file as
soon as any of these appears.
