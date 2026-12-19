# Security policy

## Reporting a vulnerability

Please **do not open a public issue** for a security problem: everyone could
read it before it is fixed.

Report it privately instead: on GitHub, open the **Security** tab of this
repository and choose **Report a vulnerability**. Describe what you found,
how to reproduce it and what an attacker could do with it.

We reply within a week and tell you when it is fixed. Please give us time to
fix it before you talk about it publicly.

## Scope

- The deployed app (API under `/api`, frontend at `/`).
- This repository's code, dependencies and GitHub Actions workflows.

Out of scope: load tests or denial-of-service attempts against the hosted
app, and the hosting providers themselves (Render, Cloudflare, GitHub).

## How the app is protected

See [docs/deploy.md](docs/deploy.md#security) (security headers, request
limits) and [docs/security-checklist.md](docs/security-checklist.md)
(repository and account settings).
