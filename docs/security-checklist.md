# Security checklist: repository and accounts

Settings that code cannot change. Only the repository owner can apply most of
them. All are free for a public repository. Check them again when someone
joins or leaves the project.

## 1. Accounts

- [ ] **Two-factor authentication (2FA)** on every GitHub account with write
      access: GitHub > Settings > Password and authentication. An app
      (authenticator) or a security key, not SMS.
- [ ] **2FA on Render** for everyone with access to the service: Account
      Settings > Security. Whoever controls Render controls the live site and
      its environment variables.
- [ ] Only people who still work on the project have access on GitHub
      (Settings > Collaborators) and on Render. Remove the others.

## 2. Protect `main`

Every push to `main` deploys to production (render.yaml: `autoDeploy`), so
nothing should reach it without review and green checks.

Settings > Rules > Rulesets > **New branch ruleset**:

- [ ] Name `main`, Enforcement status **Active**, target **Default branch**.
- [ ] **Restrict deletions** and **Block force pushes**.
- [ ] **Require a pull request before merging**, with 1 approval,
      **Require review from Code Owners** (CODEOWNERS: Pascal), and
      **Dismiss stale pull request approvals when new commits are pushed**.
- [ ] **Require status checks to pass**, with **Require branches to be up to
      date**. Add the checks (they appear once they have run on a PR):
      `test (ubuntu-latest, 3.12)`, `test (windows-latest, 3.12)`,
      `frontend`, `audit`, `analyze (python)`,
      `analyze (javascript-typescript)`, `image`.
- [ ] Bypass list: leave it empty, or only the owner for emergencies.

## 3. Code security

Settings > Code security (Advanced Security), turn on:

- [ ] **Private vulnerability reporting** (SECURITY.md points to it).
- [ ] **Dependency graph**, **Dependabot alerts**, **Dependabot security
      updates**. Version updates are configured in `.github/dependabot.yml`.
- [ ] **Secret scanning** and **Push protection**: GitHub refuses a push that
      contains a key or token, and reports secrets already in the history.
- [ ] **CodeQL**: the workflow `.github/workflows/codeql.yml` runs it. If
      GitHub offers the "Default setup", keep it off, or the two conflict.

## 4. GitHub Actions

Settings > Actions > General:

- [ ] **Workflow permissions: Read repository contents** (the workflows ask
      for more themselves where needed).
- [ ] **Fork pull request workflows from outside collaborators: Require
      approval for all external contributors**.

## 5. Render

- [ ] Environment variables only hold settings. If secrets are added one day
      (API keys, database passwords), they go there or in a Render secret
      file, never in the repository.
- [ ] After a test, remove temporary variables (for example a lowered
      `IMMOLENS_RATE_ESTIMATE`).

## When a Dependabot pull request arrives

1. Read what changed (the pull request links the release notes).
2. Let CI run. Green: merge. Red: the update breaks something, fix it or
   close the pull request with a comment.
3. A **security update** (marked as such) goes first.
