package dev.warpkey.ui

import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.LoadingIndicator
import androidx.compose.material3.MaterialShapes
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.toShape
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.material3.ButtonGroupDefaults
import androidx.compose.material3.ToggleButton
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.unit.dp
import dev.warpkey.R

/** The app mark on a slowly turning cookie shape. */
@Composable
fun HeroBadge(modifier: Modifier = Modifier) {
  val rotation by
    rememberInfiniteTransition(label = "badge")
      .animateFloat(0f, 360f, infiniteRepeatable(tween(24_000, easing = LinearEasing)), label = "rotation")
  val shape = MaterialShapes.Cookie12Sided.toShape()
  val color = MaterialTheme.colorScheme.primaryContainer
  Box(modifier.size(112.dp), contentAlignment = Alignment.Center) {
    // Only the shape spins (in the draw phase, so nothing recomposes); the mark stays upright.
    Box(Modifier.matchParentSize().graphicsLayer { rotationZ = rotation }.background(color, shape))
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

@Composable
fun ErrorText(message: String?) {
  if (message != null) {
    Text(message, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodyMedium)
  }
}

/** A row of joined toggles where exactly one is picked. */
@Composable
fun <T> ConnectedChoice(options: List<T>, selected: T, label: (T) -> String, onSelect: (T) -> Unit, modifier: Modifier = Modifier) {
  Row(modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(ButtonGroupDefaults.ConnectedSpaceBetween)) {
    options.forEachIndexed { index, option ->
      ToggleButton(
        checked = option == selected,
        onCheckedChange = { onSelect(option) },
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
