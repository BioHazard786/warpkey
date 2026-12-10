package com.biohazard786.warpkey.data

import android.content.Context
import com.biohazard786.warpkey.BuildConfig
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import okhttp3.HttpUrl

enum class ThemeMode(val label: String) {
  System("Follow system"),
  Light("Light"),
  Dark("Dark"),
  Black("Black (AMOLED)"),
}

/** Non-secret preferences. */
class AppSettings(context: Context) {
  private val prefs = context.getSharedPreferences("settings", Context.MODE_PRIVATE)

  private val _server = MutableStateFlow(prefs.getString(SERVER, null)?.let { parseServerAddress(it, BuildConfig.DEBUG) })
  val server: StateFlow<HttpUrl?> = _server.asStateFlow()

  private val _theme = MutableStateFlow(ThemeMode.entries.find { it.name == prefs.getString(THEME, null) } ?: ThemeMode.System)
  val theme: StateFlow<ThemeMode> = _theme.asStateFlow()

  private val _dynamicColor = MutableStateFlow(prefs.getBoolean(DYNAMIC_COLOR, true))
  /** Wallpaper colors on Android 12+; off means the brand blue. */
  val dynamicColor: StateFlow<Boolean> = _dynamicColor.asStateFlow()

  fun setServer(url: HttpUrl?) {
    prefs.edit().putString(SERVER, url?.origin).apply()
    _server.value = url
  }

  fun setTheme(mode: ThemeMode) {
    prefs.edit().putString(THEME, mode.name).apply()
    _theme.value = mode
  }

  fun setDynamicColor(on: Boolean) {
    prefs.edit().putBoolean(DYNAMIC_COLOR, on).apply()
    _dynamicColor.value = on
  }

  private companion object {
    const val SERVER = "server"
    const val THEME = "theme"
    const val DYNAMIC_COLOR = "dynamic_color"
  }
}
