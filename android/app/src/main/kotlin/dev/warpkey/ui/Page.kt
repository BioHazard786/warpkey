package dev.warpkey.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.FabPosition
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LargeFlexibleTopAppBar
import androidx.compose.material3.ListItem
import androidx.compose.material3.ListItemDefaults
import androidx.compose.material3.LoadingIndicator
import androidx.compose.material3.MaterialShapes
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.material3.pulltorefresh.PullToRefreshDefaults
import androidx.compose.material3.pulltorefresh.rememberPullToRefreshState
import androidx.compose.material3.toShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import dev.warpkey.data.Loader

/**
 * The layout of every signed-in screen: a collapsing title over a list that pulls to refresh. It
 * fetches each time it appears and handles loading and errors; [content] only sees real data.
 */
@Composable
fun <T> Page(
  title: String,
  loader: Loader<T>,
  subtitle: String? = null,
  onBack: (() -> Unit)? = null,
  actions: @Composable () -> Unit = {},
  floating: @Composable () -> Unit = {},
  content: LazyListScope.(T) -> Unit,
) {
  val state by loader.state.collectAsStateWithLifecycle()
  val scroll = TopAppBarDefaults.exitUntilCollapsedScrollBehavior()
  val refresh = rememberPullToRefreshState()
  LaunchedEffect(loader) { loader.refresh() }

  Scaffold(
    modifier = Modifier.nestedScroll(scroll.nestedScrollConnection),
    topBar = {
      LargeFlexibleTopAppBar(
        title = { Text(title, maxLines = 2, overflow = TextOverflow.Ellipsis) },
        subtitle = subtitle?.let { { Text(it) } },
        navigationIcon = {
          if (onBack != null) IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Back") }
        },
        actions = { actions() },
        scrollBehavior = scroll,
      )
    },
    floatingActionButton = floating,
    floatingActionButtonPosition = FabPosition.Center,
  ) { padding ->
    val data = state.data
    val refreshing = state.loading && data != null
    PullToRefreshBox(
      isRefreshing = refreshing,
      onRefresh = loader::refresh,
      state = refresh,
      modifier = Modifier.fillMaxSize().padding(padding),
      indicator = { PullToRefreshDefaults.LoadingIndicator(refresh, refreshing, Modifier.align(Alignment.TopCenter)) },
    ) {
      LazyColumn(
        Modifier.fillMaxSize(),
        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 8.dp, bottom = 112.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
      ) {
        state.error?.let { message ->
          item {
            Column {
              Text(message, color = MaterialTheme.colorScheme.error)
              TextButton(onClick = loader::refresh) { Text("Try again") }
            }
          }
        }
        if (data != null) {
          content(data)
        } else if (state.loading) {
          item { Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) { LoadingIndicator(Modifier.size(64.dp)) } }
        }
      }
    }
  }
}

@Composable
fun SectionTitle(text: String) {
  Text(text, style = MaterialTheme.typography.titleMediumEmphasized, modifier = Modifier.padding(top = 12.dp, start = 4.dp))
}

@Composable
fun EmptyText(text: String) {
  Text(text, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(4.dp))
}

/** An initial on an expressive shape; the shape is stable for a given [seed]. */
@Composable
fun ShapeAvatar(label: String, seed: String, modifier: Modifier = Modifier) {
  val shapes = listOf(MaterialShapes.Cookie9Sided, MaterialShapes.Clover4Leaf, MaterialShapes.Sunny, MaterialShapes.Pentagon)
  val shape = shapes[seed.hashCode().mod(shapes.size)].toShape()
  Box(modifier.size(48.dp).background(MaterialTheme.colorScheme.tertiaryContainer, shape), contentAlignment = Alignment.Center) {
    Text(
      label.take(1).uppercase(),
      style = MaterialTheme.typography.titleLargeEmphasized,
      color = MaterialTheme.colorScheme.onTertiaryContainer,
    )
  }
}

/** One row of a list, as a rounded card. */
@Composable
fun CardRow(
  title: String,
  supporting: String?,
  modifier: Modifier = Modifier,
  onClick: (() -> Unit)? = null,
  leading: (@Composable () -> Unit)? = null,
  trailing: (@Composable () -> Unit)? = null,
  monospace: Boolean = false,
) {
  ListItem(
    supportingContent = supporting?.let { { Text(it) } },
    leadingContent = leading,
    trailingContent = trailing,
    colors = ListItemDefaults.colors(containerColor = MaterialTheme.colorScheme.surfaceContainer),
    modifier = modifier.clip(MaterialTheme.shapes.large).then(if (onClick != null) Modifier.clickable(onClick = onClick) else Modifier),
  ) {
    Text(title, fontFamily = FontFamily.Monospace.takeIf { monospace })
  }
}
