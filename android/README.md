# Warpkey for Android

Native client for a self-hosted Warpkey server. Kotlin, Jetpack Compose, Material 3 Expressive, Android 11+.

## Build

Needs the Android SDK (set `sdk.dir` in `local.properties` or `ANDROID_HOME`). Gradle fetches JDK 17 itself.

```bash
./gradlew :app:testDebugUnitTest :app:lintDebug   # checks
./gradlew :app:installDebug                       # onto a connected phone or emulator
```

The app asks for your server's address on first launch. The phone must have a screen lock.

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

## Security notes

- The session token is encrypted with an Android Keystore key that works only straight after a biometric or screen-lock check.
- The app locks when the screen turns off and after 5 idle minutes.
- Nothing is backed up or transferred to another device.
- Revealed secrets are dropped when you leave the screen. A create or edit form is the exception: it stays in memory, behind the app lock, so you can fetch values from other apps.
- Share links are encrypted on the phone; `src/lib/share-vector.json` keeps that code in step with the web.
- Signing out from the lock screen forgets the token on the phone; the server session expires on its own (7 days) or can be revoked from the web.

Google Sans Flex is bundled under the SIL Open Font License (`app/src/main/assets/licenses/`).
