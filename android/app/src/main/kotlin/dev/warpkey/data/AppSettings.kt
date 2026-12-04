package dev.warpkey.data

import android.content.Context
import dev.warpkey.BuildConfig
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import okhttp3.HttpUrl

enum class ThemeMode {
  System,
  Light,
  Dark,
  Black,
}

/** Non-secret preferences. */
class AppSettings(context: Context) {
  private val prefs = context.getSharedPreferences("settings", Context.MODE_PRIVATE)

  private val _server = MutableStateFlow(prefs.getString(SERVER, null)?.let { parseServerAddress(it, BuildConfig.DEBUG) })
  val server: StateFlow<HttpUrl?> = _server.asStateFlow()

  private val _theme = MutableStateFlow(ThemeMode.entries.find { it.name == prefs.getString(THEME, null) } ?: ThemeMode.System)
  val theme: StateFlow<ThemeMode> = _theme.asStateFlow()

  fun setServer(url: HttpUrl?) {
    prefs.edit().putString(SERVER, url?.origin).apply()
    _server.value = url
  }

  fun setTheme(mode: ThemeMode) {
    prefs.edit().putString(THEME, mode.name).apply()
    _theme.value = mode
  }

  private companion object {
    const val SERVER = "server"
    const val THEME = "theme"
  }
}
