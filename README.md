# Warpkey

An open-source, self-hosted credential vault for small agencies. Group client logins, API keys, SSH keys and notes by project, share them with exactly the people who need them, and keep an audit trail of every reveal.

Built on TanStack Start, Better Auth, Drizzle and shadcn/ui, and runs entirely on Cloudflare (Workers + D1). **No email service required**: admins invite people with one-time links they paste into Slack or WhatsApp.

## Features

- **Projects**, listed by client, with **per-person access**: owner / admin / member workspace roles, plus viewer / editor / manager roles per project.
- **Share a single credential** with someone without giving them the whole project.
- **Time-bound access** for contractors: give project or credential access an end date and it stops by itself (checked on every request, cleaned up and audited hourly).
- **Secret requests**: send a client a one-time link and they fill in the login themselves. It lands encrypted in the project, so it never sits in a chat history.
- **One-time share links** for people outside the team (clients): encrypted in the browser, the key lives only in the link's `#fragment`, and the link expires after 5 minutes to 7 days or 1 to 10 views. Add a **PIN** sent separately (a leaked link alone decrypts nothing; 5 wrong tries delete it), or **hand over a whole project** to a client in one link, with a CSV download.
- **⌘K command palette** to jump to any project or credential you can access.
- **Workspace settings** (name, whether members may create projects) and light/dark/system theme.
- **Envelope encryption** (AES-256-GCM, per-credential data key, key-encryption key from a Worker secret). Secrets are never returned by list endpoints, only by an explicit, **audited** reveal.
- **SSH tooling**: generate an Ed25519 deploy key in the browser (OpenSSH format, public key kept alongside), and copy a ready `~/.ssh/config` block for every server in a project.
- Credential types: login, API key, database, server, SSH, environment, note. Attach small files (SSH keys, `.pem`, service-account JSON), up to 64KB each.
- Built-in **authenticator codes** (TOTP). The secret stays on the server; the browser only ever sees the current 6-digit code.
- **Version history** showing which fields changed, an audited view of any old version, and one-click restore. Password generator, clipboard auto-clear (30s).
- **Audit log** of reveals, downloads, edits, access changes and member actions.
- **Blast radius**: for any person, see every credential they revealed and whether it has changed since. Flag the exposed ones for rotation in one click, workspace-wide or per project.
- **Offboarding** revokes all access and flags every credential that person ever revealed for rotation. `rotate-by` dates flag credentials automatically (daily cron).
- Sign-up is **invite-only**. Invite token + password, optionally GitHub / Google. Admins can also issue password-reset links.
- **Passkeys** and **authenticator-app two-factor** (with backup codes). The owner can require everyone to set up one of the two before opening the vault. Only password sign-in asks for the code; GitHub and Google sign-ins don't. Passkeys are tied to the domain in `BETTER_AUTH_URL`.
- **CSV import** from Bitwarden, 1Password, browser exports or a plain spreadsheet.
- Strict nonce-based **Content-Security-Policy** plus `X-Frame-Options`, `Referrer-Policy` and `nosniff` on every response.

## Deploy to Cloudflare

You need a Cloudflare account, [Bun](https://bun.sh) and `wrangler` (installed as a dev dependency).

```bash
bun install
bunx wrangler login

# 1. Secrets (the first deploy creates the worker and D1 database automatically)
openssl rand -base64 32 | bunx wrangler secret put BETTER_AUTH_SECRET
echo "https://warpkey.your-domain.com" | bunx wrangler secret put BETTER_AUTH_URL
echo "1:$(openssl rand -base64 32)" | bunx wrangler secret put ENCRYPTION_KEYS

# 2. Build, deploy (provisions D1 on first run), apply the schema
bun run deploy
```

Then open your deployment and finish **/setup** straight away: the first account becomes the owner, and the page locks itself afterwards. To prevent anyone else from racing you, set `SETUP_TOKEN` as a secret first; setup will then ask for it.

### Deploy from the Cloudflare dashboard (Workers Builds)

`wrangler.jsonc` deliberately has no `database_id`: Wrangler creates the D1 database in your account on the first deploy and finds it by name afterwards.

1. Connect the repo (Workers & Pages → Create → Import a repository). Keep the worker name `warpkey`, or change `name` in `wrangler.jsonc` to match.
2. Build command `bun run build`, deploy command `bunx wrangler deploy && bunx wrangler d1 migrations apply DB --remote`.
3. Add `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` and `ENCRYPTION_KEYS` under Settings → Variables and Secrets.

> **Back up `ENCRYPTION_KEYS`.** If it is lost, every stored secret is unrecoverable.

### Optional: GitHub / Google sign-in

Set `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET` and/or `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` as secrets. The OAuth callback URL is `https://<your-domain>/api/auth/callback/github` (or `/google`). OAuth does **not** open sign-up: a person still needs a valid invite for that email.

### Optional: Android app

The app in [android/](android/README.md) needs no configuration for password sign-in or "Approve from web". For passkeys, set `ANDROID_APP_CERT_SHA256` to the SHA-256 fingerprint of the certificate that signs your APK (`keytool -list -v -keystore <file>`); the server then publishes `/.well-known/assetlinks.json`. For Google sign-in, also create an Android OAuth client (package `com.biohazard786.warpkey`, the certificate's SHA-1) in the same Google Cloud project.

### Optional: browser extension

The extension in [extension/](extension/README.md) works with any Warpkey server with no extra configuration. Build it with `bun run build:extension` and load it in Chrome, Edge, Brave or Firefox.

## Local development

```bash
cp .dev.vars.example .dev.vars   # fill in the three required values
bun run db:migrate:local
bun run dev                      # http://localhost:3000
```

To wipe all local data (accounts, projects, credentials), stop the dev server and run `rm -rf .wrangler/state`, then `bun run db:migrate:local` and visit `/setup` again. `.dev.vars` is untouched.

| Script | Purpose |
| --- | --- |
| `bun run test` | Vitest against a real local D1 (miniflare) |
| `bun run check` / `fix` | Ultracite (oxlint + oxfmt) |
| `bun run typecheck` | `tsc --noEmit` |
| `bun run db:generate` | New Drizzle migration after editing `src/db/schema.ts` |
| `bun run auth:generate` | Regenerate `src/db/auth-schema.ts` after changing Better Auth plugins |
| `bun run cf-typegen` | Regenerate Worker types after editing `wrangler.jsonc` |

## How it works

```
src/db/                 Drizzle schema (D1/SQLite) + Better Auth tables
src/server/domain/      All business rules: plain functions taking `db`, fully unit-tested
src/server/functions/   Thin TanStack server functions: auth, zod validation, then a domain call
src/server/crypto.ts    Envelope encryption (WebCrypto only)
src/routes/             File-based routes; data comes from route loaders (no client cache)
```

**Access model.** Effective permission on a project is: owners and admins manage everything; everyone else gets exactly their project role. A direct grant on one credential gives that person access to _only that credential_. With no access, an item does not appear at all (the API answers "not found", not "forbidden").

**Sign-up gate.** Better Auth's database hook rejects any new user that doesn't present a valid invite token (header or short-lived cookie for OAuth) for that exact email. Knowing an invited email address is not enough.

## Security model: please read

Encryption is **server-side**. Secrets are encrypted at rest in D1 and decrypted by the Worker on an authorised, audited reveal. This protects against database leaks, backups and read-only DB access. It does **not** protect against someone who controls your Cloudflare account _and_ the `ENCRYPTION_KEYS` secret, or against a compromised Worker. If you need zero-knowledge storage, this is not that tool.

Other things worth knowing: revealed secrets live only in component state for one minute and never enter the router cache; reveals, downloads and TOTP views are written to the audit log _before_ the secret is returned.

## Not built yet

- Key rotation tooling (re-wrapping stored data keys under a new `ENCRYPTION_KEYS` version). Decryption already supports multiple key versions and `rewrapDek` is implemented and tested, but there is no admin action to run it across all rows.
- Account recovery for a lost authenticator: a reset link changes the password but does not remove two-factor or passkeys.

## Contributing

Tests come first: write a failing test, make it pass, then run `bun run test && bun run check && bun run typecheck`. Keep business rules in `src/server/domain/` so they can be tested against a real D1 without a browser. Use the `@/` import alias only. UI is shadcn (Base UI) with minimal custom styling.
