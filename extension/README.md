# Warpkey browser extension

Fill and save logins from a Warpkey vault in Chromium browsers (Chrome, Edge, Brave, Arc) and Firefox 142+.

- **Sign in** with the same "Approve from web" flow as the Android app. The popup shows a code and opens your vault's approval page in a new tab. The extension never sees your password.
- **Search** every credential you can see. Logins for the open site are listed first.
- **Fill** a username and password into the page with one click. Fill is offered only when the page is on the credential's host or one of its subdomains, so a look-alike domain never gets a password. If the login has a 2FA secret, the current code is copied after filling.
- **Icon in login fields** (off by default): turn on "Show the Warpkey icon in login fields" in the popup. A small key appears inside login fields on sites you have logins for; click it, pick a login, and it fills. Only logins saved for that site are offered, and nothing is revealed until you click one.
- **Copy** a username or password. Copied passwords are wiped from the clipboard after 30 seconds.
- **Save login** reads the username and password typed on the current page and adds them to a project you can edit.

Every password the extension reveals goes through the API, so it shows up in the audit log and in blast-radius reports like any other reveal.

## Build

```sh
bun run build:extension
```

This writes `extension/dist/chrome` and `extension/dist/firefox`: the same code with a manifest for each.

## Try it locally

- **Chromium:** open `chrome://extensions`, turn on Developer mode, choose "Load unpacked" and pick `extension/dist/chrome`.
- **Firefox:** open `about:debugging#/runtime/this-firefox`, choose "Load Temporary Add-on" and pick `extension/dist/firefox/manifest.json`.

Open the popup (or press Alt+Shift+W), enter your vault's address, and approve the code in the tab that opens.

## Permissions, and why

| Permission | Why |
| --- | --- |
| `activeTab` | Fill or read a login on the page you're on, only after you click in the popup. |
| `scripting` | Runs the fill/read function in that page. |
| `storage` | Keeps your vault address and sign-in token on this device. |
| `alarms` | Clears a copied password 30 seconds later. |
| `clipboardWrite` | Writes and clears copied passwords. |
| `offscreen` (Chromium only) | Chromium's background worker has no clipboard, so clearing it borrows a hidden page. |
| Optional host access | Requested for your vault's address only, when you sign in. The extension can't reach it otherwise. |
| Optional access to all sites | Only for the login-field icon, asked for when you turn it on and given back when you turn it off. |

With the login-field icon off (the default) there's no content script on any page and no access to all sites: the extension only touches a page when you ask it to. With it on, a small script runs on every page. It does nothing until you focus a login field, then asks only for the titles and usernames of logins saved for that site. The page can't see or click the icon's menu.

## Privacy

The extension talks to one server: the vault address you type in. It must be `https://` (or `localhost`). No analytics, no third parties.

- Every request carries your sign-in token.
- "Save login" sends the username, the password and the site's address to your vault.
- Your vault address and sign-in token stay in the browser until you sign out; the address is kept to fill the form in next time.

Firefox shows this at install as "authentication information" and "browsing activity", because Mozilla counts anything that leaves the browser, even for your own server.

## Publishing

Every `v<VERSION>` tag attaches `warpkey-v<VERSION>-chrome.zip` and `-firefox.zip` to the GitHub release. The manifest version is the repository's [`VERSION`](../VERSION) file.

- **addons.mozilla.org:** with the `AMO_JWT_ISSUER` / `AMO_JWT_SECRET` secrets set, the same tag submits the Firefox build to the store, with the listing text from [`amo.json`](amo.json) and the source code, and attaches the signed `.xpi` once Mozilla approves it. `AMO_REVIEW_NOTES` tells the reviewers how to sign in to a test vault. The icon (`public/icons/icon-128.png`) and the screenshots in [`store/`](store) are uploaded by hand, once, in the Developer Hub.
- **Chrome Web Store:** zip the contents of `dist/chrome`. The same package works in Edge (Edge Add-ons) and Brave.
