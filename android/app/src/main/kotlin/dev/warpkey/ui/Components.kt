package dev.warpkey.ui

import androidx.annotation.DrawableRes
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CornerRounding
import androidx.compose.foundation.shape.MorphPolygonShape
import androidx.compose.foundation.shape.PolygonShape
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ButtonGroupDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.IconButtonDefaults
import androidx.compose.material3.ListItemColors
import androidx.compose.material3.ListItemDefaults
import androidx.compose.material3.ListItemShapes
import androidx.compose.material3.LoadingIndicator
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.MaterialShapes
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SegmentedListItem
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.ToggleButton
import androidx.compose.material3.toShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import dev.warpkey.R
import dev.warpkey.ui.theme.avatarLetter

@Suppress("ModifierParameter") // same order as Icon's own parameters
@Composable
fun Glyph(@DrawableRes icon: Int, contentDescription: String? = null, modifier: Modifier = Modifier, tint: Color = LocalContentColor.current) =
  Icon(painterResource(icon), contentDescription, modifier, tint)

@Composable
fun IconAction(@DrawableRes icon: Int, label: String, enabled: Boolean = true, onClick: () -> Unit) =
  IconButton(onClick = onClick, enabled = enabled, shapes = IconButtonDefaults.shapes()) { Glyph(icon, label) }

@Composable
fun BackButton(onBack: () -> Unit) = IconAction(R.drawable.ic_arrow_back, "Back", onClick = onBack)

/** An icon on a tinted expressive shape, for leading slots and empty states. */
@Composable
fun IconBadge(
  @DrawableRes icon: Int,
  container: Color = MaterialTheme.colorScheme.secondaryContainer,
  content: Color = MaterialTheme.colorScheme.onSecondaryContainer,
  size: Dp = 40.dp,
  shape: Shape = MaterialShapes.Cookie4Sided.toShape(),
) {
  Box(Modifier.size(size).background(container, shape), contentAlignment = Alignment.Center) {
    Glyph(icon, tint = content, modifier = Modifier.size(size * 0.5f))
  }
}

private val AVATAR_SHAPES =
  listOf(
    MaterialShapes.Cookie4Sided, MaterialShapes.Cookie6Sided, MaterialShapes.Cookie7Sided, MaterialShapes.Cookie9Sided,
    MaterialShapes.Cookie12Sided, MaterialShapes.Clover4Leaf, MaterialShapes.Clover8Leaf, MaterialShapes.Sunny,
    MaterialShapes.VerySunny, MaterialShapes.Flower, MaterialShapes.SoftBurst, MaterialShapes.Pentagon,
  )

// Blue, cyan, teal, green, lime, amber, orange, red, pink, purple (as in the Alternate app).
private val AVATAR_HUES =
  listOf(0xFF0090FF, 0xFF00A2C7, 0xFF12A594, 0xFF30A46C, 0xFFBDEE63, 0xFFFFC53D, 0xFFF76B15, 0xFFE5484D, 0xFFD6409F, 0xFF8E4EC6)
    .map { Color(it) }

/**
 * An initial on its own expressive shape and colour, both stable for a given [seed]: a light pastel
 * with a soft diagonal gradient and glow, and a heavy, wide, fully rounded letter.
 */
@Composable
fun ShapeAvatar(label: String, seed: String, modifier: Modifier = Modifier, size: Dp = 40.dp) {
  val hash = seed.hashCode()
  val shape = AVATAR_SHAPES[hash.mod(AVATAR_SHAPES.size)].toShape()
  // Nudged toward the theme's primary, so wallpaper colours and avatars sit together.
  val hue = lerp(AVATAR_HUES[(hash / AVATAR_SHAPES.size).mod(AVATAR_HUES.size)], MaterialTheme.colorScheme.primary, 0.15f)
  val container = lerp(hue, Color.White, 0.55f)
  val letter = lerp(hue, Color.Black, 0.72f)
  Box(
    modifier.size(size).clip(shape).drawWithCache {
      val side = this.size.minDimension
      val gradient = Brush.linearGradient(listOf(lerp(container, Color.White, 0.22f), lerp(container, letter, 0.16f)), Offset.Zero, Offset(side, side))
      val glow = Brush.radialGradient(listOf(Color.White.copy(alpha = 0.28f), Color.Transparent), Offset(side * 0.3f, side * 0.25f), side * 0.75f)
      onDrawBehind {
        drawRect(gradient)
        drawRect(glow)
      }
    },
    contentAlignment = Alignment.Center,
  ) {
    Text(
      label.trim().take(1).uppercase().ifEmpty { "#" },
      color = letter,
      // The wide face fills more width than height.
      style = remember(size) { avatarLetter(size.value * 0.44f) },
      modifier = Modifier.clearAndSetSemantics {},
    )
  }
}

/** Group label above a block of rows, as in Google's own settings screens. */
@Composable
fun SectionHeader(title: String) =
  Text(
    title,
    Modifier.padding(start = 16.dp, top = 24.dp, bottom = 8.dp),
    style = MaterialTheme.typography.titleSmallEmphasized,
    color = MaterialTheme.colorScheme.primary,
  )

/** M3 draws segmented rows on surface for a tinted page; these pages are surface, so the rows take the tint. */
@Composable
fun rowColors() = ListItemDefaults.segmentedColors(containerColor = MaterialTheme.colorScheme.surfaceContainer)

@Composable
fun errorRowColors() =
  ListItemDefaults.segmentedColors(
    containerColor = MaterialTheme.colorScheme.errorContainer,
    contentColor = MaterialTheme.colorScheme.onErrorContainer,
    leadingContentColor = MaterialTheme.colorScheme.onErrorContainer,
    trailingContentColor = MaterialTheme.colorScheme.onErrorContainer,
    supportingContentColor = MaterialTheme.colorScheme.onErrorContainer,
  )

/** One row of a segmented group; [shapes] come from its place in the group. Not clickable without [onClick]. */
@Composable
fun ListRow(
  shapes: ListItemShapes,
  title: String,
  supporting: String? = null,
  overline: String? = null,
  onClick: (() -> Unit)? = null,
  leading: (@Composable () -> Unit)? = null,
  trailing: (@Composable () -> Unit)? = null,
  monospace: Boolean = false,
  colors: ListItemColors = rowColors(),
  titleStyle: TextStyle? = null,
) {
  val headline = @Composable { Text(title, style = titleStyle ?: LocalTextStyle.current, fontFamily = FontFamily.Monospace.takeIf { monospace }) }
  val support = supporting?.let { @Composable { Text(it) } }
  val over = overline?.let { @Composable { Text(it) } }
  if (onClick != null) {
    SegmentedListItem(
      onClick = onClick,
      shapes = shapes,
      colors = colors,
      leadingContent = leading,
      trailingContent = trailing,
      overlineContent = over,
      supportingContent = support,
      content = headline,
    )
  } else {
    SegmentedListItem(
      shapes = shapes,
      colors = colors,
      leadingContent = leading,
      trailingContent = trailing,
      overlineContent = over,
      supportingContent = support,
      content = headline,
    )
  }
}

/** Rows that aren't in a lazy list, 2dp apart, the first and last with the large outer corners. */
@Composable
fun RowGroup(content: @Composable ColumnScope.() -> Unit) =
  Column(verticalArrangement = Arrangement.spacedBy(ListItemDefaults.SegmentedGap), content = content)

/** Display-only switch (the row handles the click) with a check or cross on the thumb. */
@Composable
fun IconSwitch(checked: Boolean) =
  Switch(
    checked,
    null,
    thumbContent = { Glyph(if (checked) R.drawable.ic_check else R.drawable.ic_close, modifier = Modifier.size(SwitchDefaults.IconSize)) },
  )

/** A big shape over a centred title and line: empty lists and status screens. */
@Composable
fun EmptyState(@DrawableRes icon: Int, title: String, text: String, modifier: Modifier = Modifier) =
  Column(modifier.fillMaxWidth().padding(vertical = 48.dp), horizontalAlignment = Alignment.CenterHorizontally) {
    IconBadge(
      icon,
      MaterialTheme.colorScheme.primaryContainer,
      MaterialTheme.colorScheme.onPrimaryContainer,
      112.dp,
      MaterialShapes.Cookie9Sided.toShape(),
    )
    Text(title, style = MaterialTheme.typography.headlineSmallEmphasized, textAlign = TextAlign.Center, modifier = Modifier.padding(top = 24.dp))
    Text(
      text,
      style = MaterialTheme.typography.bodyMedium,
      color = MaterialTheme.colorScheme.onSurfaceVariant,
      textAlign = TextAlign.Center,
      modifier = Modifier.padding(horizontal = 24.dp, vertical = 8.dp),
    )
  }

/** The app mark on a shape that breathes between a circle and a soft star. */
@Composable
fun HeroBadge(modifier: Modifier = Modifier) {
  val morph by
    rememberInfiniteTransition(label = "badge")
      .animateFloat(0f, 1f, infiniteRepeatable(tween(2_400, easing = FastOutSlowInEasing), RepeatMode.Reverse), label = "morph")
  // Progress is read at draw time, so the animation never recomposes.
  val shape = remember {
    MorphPolygonShape(
      PolygonShape.circle(),
      PolygonShape.star(numPoints = 12, innerRadiusRatio = 0.82f, outerRounding = CornerRounding.fraction(0.5f)),
    ) {
      morph
    }
  }
  Box(modifier.size(112.dp).clip(shape).background(MaterialTheme.colorScheme.primaryContainer), contentAlignment = Alignment.Center) {
    Icon(
      painterResource(R.drawable.ic_launcher_foreground),
      contentDescription = null,
      modifier = Modifier.matchParentSize(),
      tint = MaterialTheme.colorScheme.onPrimaryContainer,
    )
  }
}

/** The layout shared by the signed-out screens: scrolls when the keyboard takes the room. */
@Composable
fun AuthScaffold(title: String, subtitle: String, content: @Composable ColumnScope.() -> Unit) {
  Box(Modifier.fillMaxSize().safeDrawingPadding().imePadding(), contentAlignment = Alignment.TopCenter) {
    Column(
      Modifier.widthIn(max = 480.dp).fillMaxWidth().verticalScroll(rememberScrollState()).padding(28.dp),
      verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
      HeroBadge(Modifier.padding(top = 24.dp, bottom = 16.dp))
      Text(title, style = MaterialTheme.typography.displaySmallEmphasized)
      Text(subtitle, style = MaterialTheme.typography.bodyLarge, color = MaterialTheme.colorScheme.onSurfaceVariant)
      content()
    }
  }
}

/** The main action of a screen; turns into the expressive loading shape while it works. */
@Composable
fun PrimaryButton(text: String, loading: Boolean, onClick: () -> Unit, enabled: Boolean = true) {
  val height = ButtonDefaults.MediumContainerHeight
  Button(
    onClick = onClick,
    enabled = enabled && !loading,
    shapes = ButtonDefaults.shapesFor(height),
    contentPadding = ButtonDefaults.contentPaddingFor(height),
    modifier = Modifier.fillMaxWidth().heightIn(min = height),
  ) {
    if (loading) LoadingIndicator(Modifier.size(32.dp)) else Text(text, style = ButtonDefaults.textStyleFor(height))
  }
}

/** A problem worth reading: an icon and the message on the error container. Nothing when null. */
@Composable
fun ErrorText(message: String?) {
  if (message.isNullOrEmpty()) return
  Row(
    Modifier.fillMaxWidth().background(MaterialTheme.colorScheme.errorContainer, MaterialTheme.shapes.large).padding(16.dp),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    Glyph(R.drawable.ic_error, tint = MaterialTheme.colorScheme.onErrorContainer)
    Spacer(Modifier.width(12.dp))
    Text(message, color = MaterialTheme.colorScheme.onErrorContainer, style = MaterialTheme.typography.bodyMedium)
  }
}

/** A row of joined toggles where exactly one is picked. */
@Composable
fun <T> ConnectedChoice(
  options: List<T>,
  selected: T,
  label: (T) -> String,
  onSelect: (T) -> Unit,
  modifier: Modifier = Modifier,
  enabled: Boolean = true,
) {
  Row(modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(ButtonGroupDefaults.ConnectedSpaceBetween)) {
    options.forEachIndexed { index, option ->
      ToggleButton(
        checked = option == selected,
        onCheckedChange = { onSelect(option) },
        enabled = enabled,
        shapes =
          when (index) {
            0 -> ButtonGroupDefaults.connectedLeadingButtonShapes()
            options.lastIndex -> ButtonGroupDefaults.connectedTrailingButtonShapes()
            else -> ButtonGroupDefaults.connectedMiddleButtonShapes()
          },
        contentPadding = PaddingValues(horizontal = 8.dp),
        modifier = Modifier.weight(1f).semantics { role = Role.RadioButton },
      ) {
        Text(label(option), maxLines = 1)
      }
    }
  }
}
