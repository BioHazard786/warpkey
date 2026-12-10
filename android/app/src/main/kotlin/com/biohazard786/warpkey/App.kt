package com.biohazard786.warpkey

import android.app.Application
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.Build
import android.os.SystemClock
import com.biohazard786.warpkey.autofill.AutofillApps
import com.biohazard786.warpkey.data.AppSettings
import com.biohazard786.warpkey.data.SearchCache
import com.biohazard786.warpkey.data.Session
import com.biohazard786.warpkey.data.SessionLock
import com.biohazard786.warpkey.data.TokenStore
import com.biohazard786.warpkey.data.WarpkeyApi
import com.biohazard786.warpkey.ui.SecretClipboard
import com.biohazard786.warpkey.ui.auth.forgetCredentialState
import java.io.File
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.launch
import okhttp3.HttpUrl
import okhttp3.OkHttpClient

private const val LOCK_AFTER_MILLIS = 5 * 60_000L

/** Hand-wired dependencies, shared by every component of the app. */
class App : Application() {
  lateinit var settings: AppSettings
    private set

  lateinit var tokens: TokenStore
    private set

  lateinit var lock: SessionLock
    private set

  /** For work that must finish even if the screen that started it goes away. */
  val scope = MainScope()

  val searchCache by lazy { SearchCache(File(noBackupFilesDir, "search-index.json")) }

  val autofillApps by lazy { AutofillApps(this) }

  val clipboard by lazy { SecretClipboard(this, scope) }

  private val client by lazy { OkHttpClient() }

  // The web app's session list reads this. "Mobile" tells phones from tablets.
  private val userAgent by lazy {
    val form = if (resources.configuration.smallestScreenWidthDp < 600) " Mobile" else ""
    "Warpkey/${packageManager.getPackageInfo(packageName, 0).versionName} (Android ${Build.VERSION.RELEASE}; ${Build.MODEL})$form"
  }

  fun api(server: HttpUrl = checkNotNull(settings.server.value), token: () -> String? = { tokens.token }) =
    WarpkeyApi(server, token, tokens::invalidate, userAgent, client)

  /** A token belongs to the server that issued it, so switching always drops it. */
  fun changeServer(server: HttpUrl?) {
    tokens.clear()
    settings.setServer(server)
  }

  /** Ends the session on the server if it can be reached, and always forgets it here. */
  fun signOut() {
    val token = tokens.token ?: return
    val api = api()
    tokens.clear()
    scope.launch {
      forgetCredentialState(this@App)
      runCatching { api.signOut(token) }
    }
  }

  override fun onCreate() {
    super.onCreate()
    settings = AppSettings(this)
    tokens = TokenStore(this)
    lock = SessionLock(scope, SystemClock::elapsedRealtime, LOCK_AFTER_MILLIS, tokens::lock)
    // Immediate, so the idle clock restarts before anything else can check it.
    scope.launch(Dispatchers.Main.immediate) {
      tokens.session.collect {
        if (it is Session.Unlocked) lock.touch()
        // However the session ended, the cached metadata goes with it.
        if (it == Session.SignedOut) {
          searchCache.clear()
          autofillApps.clear()
        }
      }
    }
    registerReceiver(
      object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) = tokens.lock()
      },
      IntentFilter(Intent.ACTION_SCREEN_OFF),
    )
  }
}
