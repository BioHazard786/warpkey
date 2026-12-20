# Deploying Warpkey

One Cloudflare Worker does everything: the web app, the API the extension and the Android app talk to, and an hourly cron that expires time-bound access and flags credentials due for rotation. Data lives in one D1 database. No servers, no containers, no reverse proxy.

## The stack

| Piece | What it is |
| --- | --- |
| Worker `warpkey` | The app: web UI, `/api/auth/*`, `/api/v1/*`, `/.well-known/assetlinks.json` when configured |
| D1 `warpkey` | Accounts, projects, credentials (encrypted), audit log |
| Cron `0 * * * *` | Hourly: removes expired access, flags credentials past their `rotate-by` date |

## Prerequisites

1. A Cloudflare account. The free plan is enough for a small team.
2. [Bun](https://bun.sh). `wrangler` comes with the dev dependencies.
3. A domain on Cloudflare, or the `*.workers.dev` address you get for free. Pick one and keep it: passkeys are tied to it.

## 1. Point it at your account

`wrangler.jsonc` ships with the `database_id` of the public instance's D1. Delete that line: Wrangler then creates a `warpkey` database in your account on the first deploy and finds it by name afterwards.

```bash
git clone https://github.com/BioHazard786/warpkey.git && cd warpkey
bun install
bunx wrangler login
```

## 2. Secrets

```bash
openssl rand -base64 32 | bunx wrangler secret put BETTER_AUTH_SECRET
echo "https://warpkey.your-domain.com" | bunx wrangler secret put BETTER_AUTH_URL
echo "1:$(openssl rand -base64 32)" | bunx wrangler secret put ENCRYPTION_KEYS
openssl rand -hex 16 | tee /dev/stderr | bunx wrangler secret put SETUP_TOKEN   # optional, see step 4
```

> **Back up `ENCRYPTION_KEYS` somewhere that isn't Warpkey.** Lose it and every stored secret is noise. There is no recovery, by design.

## 3. Deploy

```bash
bun run deploy   # build, wrangler deploy, apply migrations to the remote D1
```

Attach your domain under Workers & Pages → `warpkey` → Settings → Domains & Routes, matching `BETTER_AUTH_URL` exactly.

## 4. Claim it

Open `https://your-domain/setup` straight away. The first account becomes the owner and the page locks itself afterwards. Until then, anyone who finds the URL could beat you to it; with `SETUP_TOKEN` set, setup asks for it and they can't.

## Deploy from the dashboard instead (Workers Builds)

1. Workers & Pages → Create → Import a repository, and pick your fork. Keep the worker name `warpkey`, or change `name` in `wrangler.jsonc` to match.
2. Build command `bun run build`. Deploy command `bunx wrangler deploy && bunx wrangler d1 migrations apply DB --remote`.
3. Add the secrets from step 2 under Settings → Variables and Secrets.

Every push to your default branch then deploys and migrates.

## 5. Settings

All set with `bunx wrangler secret put <NAME>` (or the dashboard). Locally they go in `.dev.vars`.

| Variable | Required | What it does |
| --- | --- | --- |
| `BETTER_AUTH_SECRET` | yes | Signs sessions and protects two-factor secrets. `openssl rand -base64 32`. Set it once and leave it. |
| `BETTER_AUTH_URL` | yes | The public address, e.g. `https://warpkey.your-domain.com`. Passkeys, OAuth callbacks and links are built from it. |
| `ENCRYPTION_KEYS` | yes | Versioned key-encryption keys: `<version>:<base64 32 bytes>`, comma separated. The highest version encrypts; every listed version decrypts. |
| `SETUP_TOKEN` | no | Makes `/setup` ask for this before creating the owner. |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | no | GitHub sign-in. Callback: `https://<your-domain>/api/auth/callback/github`. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | no | Google sign-in. Callback: `https://<your-domain>/api/auth/callback/google`. |
| `ANDROID_APP_CERT_SHA256` | no | Only if you ship your own Android build: the SHA-256 fingerprint(s) of the certificate that signs the APK, as `keytool -list -v` prints them, comma separated. The server then serves `/.well-known/assetlinks.json`, which passkeys in the app need. |

OAuth does **not** open sign-up. A GitHub or Google account still needs a valid invite for that email.

**Google on Android** also needs an _Android_ OAuth client in the same Google Cloud project (package `com.biohazard786.warpkey`, the APK's SHA-1). No extra variable: the app uses `GOOGLE_CLIENT_ID`.

**Google's letter avatars** (optional): enable the [People API](https://console.cloud.google.com/apis/library/people.googleapis.com) in the same Google Cloud project and Warpkey swaps Google's default letter photo for its own generated avatar at the next web sign-in. Without it, sign-in works the same and the letter stays.

**The browser extension** needs nothing. It signs in with "Approve from web" against whatever address you type into it.

## 6. Updating

```bash
git pull && bun run deploy
```

Migrations run as part of `deploy`. With Workers Builds, pushing does the same.

## Troubleshooting

- **Passkeys fail with "origin mismatch" or similar**: `BETTER_AUTH_URL` doesn't match the address in the browser bar, scheme and all. Passkeys made under the old domain won't come with you to a new one.
- **OAuth redirects to an error**: the callback URL in GitHub or Google doesn't match `https://<BETTER_AUTH_URL>/api/auth/callback/<provider>`.
- **A GitHub or Google account can't sign up**: working as intended. Invite that email first.
- **`no such table` after updating**: the migrations didn't run. `bun run db:migrate:remote`.
- **Deploy can't find the D1 database**: you kept the `database_id` from step 1. Delete the line.
- **Time-bound access doesn't expire**: it does, on every request. The cron only tidies up rows and writes the audit entry. Check Workers & Pages → `warpkey` → Settings → Triggers if the audit entries never appear.
- **Reveals fail for older credentials**: a key version was dropped from `ENCRYPTION_KEYS`. Put the old version back in the list alongside the new one.
- **Logs**: Workers & Pages → `warpkey` → Observability, or `bunx wrangler tail`. Secrets are never logged.
