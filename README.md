# Warpkey

A password manager for agencies, minus the per-seat invoice. Client logins, API keys, SSH keys and notes, grouped by project, shared with exactly the people who need them, and every reveal written down. Self-hosted on Cloudflare Workers and D1, which a small team fits inside the free tier of.

Part of the Warp family: [warplabs.info](https://warplabs.info).

## Get it

| Where | How |
| --- | --- |
| **Server** | Your own Cloudflare account, in about five minutes: [DEPLOY.md](DEPLOY.md). There is no public instance. It's your clients' passwords, not mine. |
| **Web** | Whatever domain you deployed to. Nothing to install. |
| **Extension** | Chrome, Edge, Brave, Arc and Firefox 128+, from the [latest release](https://github.com/BioHazard786/warpkey/releases/latest): the `.xpi` installs in Firefox with a click, the Chrome `.zip` goes in through "Load unpacked" until the store listings land. [Details](extension/README.md). |
| **Android** | Android 11+. `.apk` from the [latest release](https://github.com/BioHazard786/warpkey/releases/latest). Autofills logins in other apps and browsers too. |

## Use it

**Set up.** Open `/setup` on your deployment. The first account becomes the owner and the page locks itself behind you.

**Invite people.** No email service, on purpose. Members → Invite gives you a one-time link; paste it into Slack or WhatsApp like everything else at an agency.

**Make a project per client**, add credentials, and give each person a role on it: viewer, editor or manager. Someone needs one login and not the whole client? Share just that credential. A contractor for two weeks? Give the access an end date and it stops by itself.

**Need a login from the client?** Send a secret request. They fill in a one-time link, and it lands encrypted in the project instead of in your chat history forever.

**Sending one to someone outside the team?** A one-time share link, encrypted in the browser, key in the `#fragment`, gone after 5 minutes to 7 days or 1 to 10 views. Add a PIN sent separately and a leaked link decrypts nothing. Project wrapped up? Hand the whole thing over in one link, CSV included.

**Find anything** with ⌘K.

## Why trust it

- **Every reveal is audited.** Lists never carry secrets; only an explicit reveal does, and it hits the audit log _before_ the secret leaves the server. The web, the extension and the app all go through the same door.
- **Blast radius.** Pick a person and see every credential they've ever revealed, and whether it changed since. Flag the lot for rotation in one click.
- **Offboarding that means it.** Removing someone revokes everything and flags what they saw for rotation. `rotate-by` dates flag the rest on schedule.
- **Envelope encryption.** AES-256-GCM, a data key per credential, wrapped by a key that lives in a Worker secret, not the database.
- **Invite-only.** Sign-up needs a valid invite for that exact email, GitHub and Google included. Knowing someone's address gets you nothing.
- **Passkeys and two-factor**, which the owner can make mandatory.
- **2FA codes built in.** The TOTP secret stays on the server; browsers only see the current 6 digits.
- **Fill only where it belongs.** The extension fills a login on its own host or subdomains, so a look-alike domain never gets a password.
- **Strict nonce-based CSP** and the usual headers on every response.

The fine print: encryption is server-side. A leaked database or backup is ciphertext. Someone who owns your Cloudflare account _and_ `ENCRYPTION_KEYS` can read everything, and so can a compromised Worker. If you need zero-knowledge, this isn't that tool, and it won't pretend to be.

## Also in the box

SSH deploy keys generated in the browser (Ed25519, OpenSSH format) and a ready `~/.ssh/config` block for every server in a project. Credential types for logins, API keys, databases, servers, SSH, environments and notes, with small attachments up to 64 KB. Version history that shows what changed, with restore. A password generator, clipboard auto-clear after 30 seconds, CSV import from Bitwarden, 1Password or a spreadsheet, and dark mode, obviously.

## Things it won't do

- Zero-knowledge. See the fine print.
- Email. Invites and password resets are links you hand over yourself.
- Rotate the encryption key from a button. Multiple key versions decrypt fine and the re-wrap is implemented and tested, but there's no admin action to run it over every row yet.
- Recover a lost authenticator. A reset link changes the password; two-factor and passkeys stay.
- Files bigger than 64 KB. It's a vault, not a Dropbox.

## Hack on it

```bash
bun install
cp .dev.vars.example .dev.vars   # fill in the three required values
bun run db:migrate:local
bun run dev                      # http://localhost:3000
```

Start over with `rm -rf .wrangler/state`, migrate again and revisit `/setup`. `.dev.vars` survives.

`src/server/domain/` holds every business rule as plain functions taking `db`, tested against a real local D1 · `src/server/functions/` thin server functions: auth, zod, a domain call · `src/server/crypto.ts` WebCrypto only · `src/routes/` file-based routes, data from loaders · `extension/` · `android/`.

Tests first, then `bun run test && bun run check && bun run typecheck`. After editing `src/db/schema.ts` run `bun run db:generate`; after changing Better Auth plugins, `bun run auth:generate`; after editing `wrangler.jsonc`, `bun run cf-typegen`.

Releasing: bump [`VERSION`](VERSION), push the `v<VERSION>` tag, go make tea. [The release workflow](.github/workflows/release.yml) builds the signed APK and the extension and attaches them to a GitHub release. One version for both; the server deploys on its own ([DEPLOY.md](DEPLOY.md)).

**Access model**, in one paragraph: owners and admins manage everything; everyone else gets exactly their project role. A grant on one credential shows that credential and nothing else. No access means the item doesn't exist: the API says "not found", not "forbidden".

## Credits

Built on TanStack Start, Better Auth, Drizzle and shadcn/ui, running on Cloudflare Workers and D1. Built because a shared spreadsheet is not a password manager, no matter how many tabs it has.

## Family

[Warpvault](https://github.com/BioHazard786/warpvault) sends one secret that burns after reading. Warpkey keeps the ones you need every day. [WarpDrop](https://github.com/BioHazard786/warpdrop) moves files, [Warpstash](https://github.com/BioHazard786/warpstash) holds them, and [Warppulse](https://github.com/BioHazard786/warppulse) tells you when any of them fall over, and [Warpdock](https://github.com/BioHazard786/warpdock) is how you fix it.
