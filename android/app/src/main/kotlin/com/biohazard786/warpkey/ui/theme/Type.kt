package com.biohazard786.warpkey.ui.theme

import androidx.compose.material3.Typography
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontVariation
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp
import com.biohazard786.warpkey.R

/**
 * Google Sans Flex (variable: wght 1–1000, wdth 25–151, ROND 0–100, opsz 1–144), used for all four
 * expressive voices:
 * - thin: the regular display styles, for big quiet text and numbers;
 * - tall: the regular headlines, condensed, so page titles stand up straight;
 * - thick and rounded: every Emphasized style, heavy, a little wide and fully rounded;
 * - plain: titles, body and labels stay square and readable.
 */
private fun flexFamily(weight: Int, size: Float, width: Float = 100f, round: Float = 0f): FontFamily {
  // Snap optical size to a few buckets so styles share Typeface instances instead of each loading one.
  val opsz =
    when {
      size <= 14f -> 12f
      size <= 22f -> 18f
      size <= 36f -> 32f
      else -> 64f
    }
  return FontFamily(
    Font(
      R.font.google_sans_flex,
      weight = FontWeight(weight),
      variationSettings =
        FontVariation.Settings(
          FontVariation.weight(weight),
          FontVariation.width(width),
          FontVariation.Setting("ROND", round),
          FontVariation.Setting("opsz", opsz),
        ),
    )
  )
}

private fun TextStyle.flex(weight: Int, width: Float = 100f, round: Float = 0f, tracking: Float? = null): TextStyle =
  copy(
    fontFamily = flexFamily(weight, fontSize.value, width, round),
    fontWeight = FontWeight(weight),
    letterSpacing = tracking?.sp ?: letterSpacing,
  )

/** Avatar initials, as in the Alternate app: the heaviest, widest, fully rounded cut. */
fun avatarLetter(size: Float): TextStyle =
  TextStyle(fontFamily = flexFamily(900, size, width = 150f, round = 100f), fontWeight = FontWeight(900), fontSize = size.sp, lineHeight = size.sp)

private val base = Typography()

val Typography =
  Typography(
    // Thin
    displayLarge = base.displayLarge.flex(250, round = 100f, tracking = -1.5f),
    displayMedium = base.displayMedium.flex(260, round = 100f, tracking = -1f),
    displaySmall = base.displaySmall.flex(300, round = 100f, tracking = -0.5f),
    // Tall
    headlineLarge = base.headlineLarge.flex(520, width = 80f, tracking = -0.25f),
    headlineMedium = base.headlineMedium.flex(520, width = 80f),
    headlineSmall = base.headlineSmall.flex(540, width = 84f),
    // Plain
    titleLarge = base.titleLarge.flex(560),
    titleMedium = base.titleMedium.flex(580),
    titleSmall = base.titleSmall.flex(600),
    bodyLarge = base.bodyLarge.flex(400),
    bodyMedium = base.bodyMedium.flex(400),
    bodySmall = base.bodySmall.flex(420),
    labelLarge = base.labelLarge.flex(600),
    labelMedium = base.labelMedium.flex(600),
    labelSmall = base.labelSmall.flex(640),
    // Thick and rounded
    displayLargeEmphasized = base.displayLarge.flex(900, width = 125f, round = 100f, tracking = -2f),
    displayMediumEmphasized = base.displayMedium.flex(900, width = 120f, round = 100f, tracking = -1.5f),
    displaySmallEmphasized = base.displaySmall.flex(880, width = 115f, round = 100f, tracking = -1f),
    headlineLargeEmphasized = base.headlineLarge.flex(820, width = 112f, round = 100f),
    headlineMediumEmphasized = base.headlineMedium.flex(820, width = 110f, round = 100f),
    headlineSmallEmphasized = base.headlineSmall.flex(800, width = 108f, round = 100f),
    titleLargeEmphasized = base.titleLarge.flex(780, width = 104f, round = 100f),
    titleMediumEmphasized = base.titleMedium.flex(780, width = 104f, round = 100f),
    titleSmallEmphasized = base.titleSmall.flex(780, round = 100f),
    bodyLargeEmphasized = base.bodyLarge.flex(620),
    bodyMediumEmphasized = base.bodyMedium.flex(620),
    bodySmallEmphasized = base.bodySmall.flex(620),
    labelLargeEmphasized = base.labelLarge.flex(800, round = 100f),
    labelMediumEmphasized = base.labelMedium.flex(800, round = 100f),
    labelSmallEmphasized = base.labelSmall.flex(800, round = 100f),
  )
