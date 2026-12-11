# Warpkey for Android

Native client for a self-hosted Warpkey server. Kotlin, Jetpack Compose, Material 3 Expressive, Android 11+.

## Build

Needs the Android SDK (set `sdk.dir` in `local.properties` or `ANDROID_HOME`). Gradle fetches JDK 17 itself.

```bash
./gradlew :app:testDebugUnitTest :app:lintDebug   # checks
./gradlew :app:installDebug                       # onto a connected phone or emulator
```

The app asks for your server's address on first launch. The phone must have a screen lock.

## Release builds

To sign them, add to `local.properties` (untracked, like the keystore itself):

```properties
storeFile=../keystore.jks   # relative to app/
storePassword=…
keyAlias=…
keyPassword=…
```

Then `./gradlew :app:installRelease`. Android won't install it over a debug build; uninstall that first.

The version comes from the repository's [`VERSION`](../VERSION) file (`versionCode` is derived: 1.2.3 → 10203). Tagged releases are built and signed by [the release workflow](../.github/workflows/release.yml), which reads the same four values from `WARPKEY_STOREFILE`, `WARPKEY_STOREPASSWORD`, `WARPKEY_KEYALIAS` and `WARPKEY_KEYPASSWORD`.

## Against a local server

Debug builds may use plain HTTP to this machine. Forward the port so the app's address matches the server's `BETTER_AUTH_URL`:

```bash
bun run dev                          # in the repo root
adb reverse tcp:3000 tcp:3000
```

Then enter `http://localhost:3000` in the app.

Windows are marked secure (no screenshots or screen recording). To take screenshots of a debug build:

```bash
./gradlew :app:installDebug -PallowScreenshots
```

## Signing in

- **Password**, with the authenticator or backup code step for two-factor accounts.
- **Approve from web** works with any server: the app shows a code, and a signed-in browser accepts it at `/device`. It's the way in for GitHub accounts.
- **Passkeys** need HTTPS, and `ANDROID_APP_CERT_SHA256` set on the server to the SHA-256 of the certificate that signed the APK.
- **Google** needs HTTPS, and an _Android_ OAuth client (package `com.biohazard786.warpkey`, the APK's SHA-1) in the same Google Cloud project as the server's `GOOGLE_CLIENT_ID`.

## Security notes

- The session token is encrypted with an Android Keystore key that works only straight after a biometric or screen-lock check.
- The app locks when the screen turns off and after 5 idle minutes.
- Nothing is backed up or transferred to another device.
- Revealed secrets are dropped when you leave the screen. A create or edit form is the exception: it stays in memory, behind the app lock, so you can fetch values from other apps.
- Share links are encrypted on the phone; `src/lib/share-vector.json` keeps that code in step with the web.
- Signing out from the lock screen forgets the token on the phone; the server session expires on its own (7 days) or can be revoked from the web.

Google Sans Flex is bundled under the SIL Open Font License (`app/src/main/assets/licenses/`).
