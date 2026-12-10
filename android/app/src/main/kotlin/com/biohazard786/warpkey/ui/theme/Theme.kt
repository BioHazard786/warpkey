package com.biohazard786.warpkey.ui.theme

import android.graphics.Color as AndroidColor
import android.os.Build
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.LocalActivity
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.ColorScheme
import androidx.compose.material3.MaterialExpressiveTheme
import androidx.compose.material3.MotionScheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.dynamicDarkColorScheme
import androidx.compose.material3.dynamicLightColorScheme
import androidx.compose.material3.expressiveLightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import com.biohazard786.warpkey.data.ThemeMode

// The web app's blue: for Android 11, which has no wallpaper colors, and when dynamic color is off.
private val BrandLight by lazy {
  expressiveLightColorScheme()
    .copy(
      primary = Color(0xFF0069A8),
      onPrimary = Color.White,
      primaryContainer = Color(0xFFCBE6FF),
      onPrimaryContainer = Color(0xFF052F4A),
    )
}

private val BrandDark by lazy {
  darkColorScheme()
    .copy(
      primary = Color(0xFF74D4FF),
      onPrimary = Color(0xFF052F4A),
      primaryContainer = Color(0xFF00598A),
      onPrimaryContainer = Color(0xFFF0F9FF),
    )
}

/** True black for OLED screens, keeping the containers distinguishable. */
private fun ColorScheme.black() =
  copy(
    background = Color.Black,
    surface = Color.Black,
    surfaceDim = Color.Black,
    surfaceContainerLowest = Color.Black,
    surfaceContainerLow = Color(0xFF0B0B0D),
    surfaceContainer = Color(0xFF111114),
    surfaceContainerHigh = Color(0xFF19191D),
    surfaceContainerHighest = Color(0xFF222227),
  )

@Composable
fun WarpkeyTheme(mode: ThemeMode = ThemeMode.System, dynamicColor: Boolean = true, content: @Composable () -> Unit) {
  val dark =
    when (mode) {
      ThemeMode.System -> isSystemInDarkTheme()
      ThemeMode.Light -> false
      ThemeMode.Dark,
      ThemeMode.Black -> true
    }
  val context = LocalContext.current
  val base =
    when {
      dynamicColor && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S ->
        if (dark) dynamicDarkColorScheme(context) else dynamicLightColorScheme(context)
      dark -> BrandDark
      else -> BrandLight
    }

  // System bar icons follow the app's theme, which can differ from the phone's.
  val activity = LocalActivity.current as? ComponentActivity
  LaunchedEffect(dark) {
    val style = SystemBarStyle.auto(AndroidColor.TRANSPARENT, AndroidColor.TRANSPARENT) { dark }
    activity?.enableEdgeToEdge(statusBarStyle = style, navigationBarStyle = style)
  }

  MaterialExpressiveTheme(
    colorScheme = if (mode == ThemeMode.Black) base.black() else base,
    motionScheme = MotionScheme.expressive(),
    typography = Typography,
    content = content,
  )
}
