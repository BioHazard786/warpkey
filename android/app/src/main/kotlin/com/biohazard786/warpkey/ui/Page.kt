package com.biohazard786.warpkey.ui

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.material3.FabPosition
import androidx.compose.material3.LargeFlexibleTopAppBar
import androidx.compose.material3.ListItemDefaults
import androidx.compose.material3.ListItemShapes
import androidx.compose.material3.LinearWavyProgressIndicator
import androidx.compose.material3.nonInteractiveScrollbar
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.material3.pulltorefresh.rememberPullToRefreshState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.biohazard786.warpkey.R
import com.biohazard786.warpkey.data.Loader

/**
 * The layout of every signed-in screen: a collapsing title over a list that pulls to refresh. It fetches each time it appears and handles loading and errors;
 * [content] only sees real data.
 */
@Composable
fun <T> Page(
  title: String,
  loader: Loader<T>,
  subtitle: String? = null,
  onBack: (() -> Unit)? = null,
  actions: @Composable () -> Unit = {},
  /** A floating button or toolbar; the list leaves room at its end only when there is one. */
  floating: (@Composable () -> Unit)? = null,
  floatingPosition: FabPosition = FabPosition.Center,
  /** Shown whatever the server says: what works offline. */
  footer: LazyListScope.() -> Unit = {},
  content: LazyListScope.(T) -> Unit,
) {
  val state by loader.state.collectAsStateWithLifecycle()
  val bar = TopAppBarDefaults.exitUntilCollapsedScrollBehavior()
  val refresh = rememberPullToRefreshState()
  LaunchedEffect(loader) { loader.refresh() }

  Scaffold(
    modifier = Modifier.nestedScroll(bar.nestedScrollConnection),
    topBar = {
      LargeFlexibleTopAppBar(
        title = { Text(title, maxLines = 2, overflow = TextOverflow.Ellipsis) },
        subtitle = subtitle?.let { { Text(it, maxLines = 1, overflow = TextOverflow.Ellipsis) } },
        navigationIcon = { if (onBack != null) BackButton(onBack) },
        actions = { actions() },
        scrollBehavior = bar,
      )
    },
    floatingActionButton = floating ?: {},
    floatingActionButtonPosition = floatingPosition,
  ) { padding ->
    val data = state.data
    val list = rememberLazyListState()
    // A new error goes in above whatever is on screen, so bring it into view.
    LaunchedEffect(state.error) { if (state.error != null) list.animateScrollToItem(0) }
    PullToRefreshBox(
      isRefreshing = state.loading,
      onRefresh = loader::refresh,
      state = refresh,
      modifier = Modifier.fillMaxSize().padding(padding),
      // One thin bar under the title: it fills while pulling, then waves while loading.
      indicator = {
        val bar = Modifier.align(Alignment.TopCenter).fillMaxWidth().padding(horizontal = 16.dp)
        if (state.loading) {
          ThinProgress(bar)
        } else if (refresh.distanceFraction > 0f) {
          ThinProgress(bar, progress = { refresh.distanceFraction.coerceAtMost(1f) })
        }
      },
    ) {
      LazyColumn(
        Modifier.fillMaxSize().then(list.scrollIndicatorState?.let { Modifier.nonInteractiveScrollbar(it, Orientation.Vertical) } ?: Modifier),
        state = list,
        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 8.dp, bottom = if (floating != null) 120.dp else 16.dp),
      ) {
        state.error?.let { message ->
          item(key = "error") {
            ListRow(
              ListItemDefaults.segmentedShapes(0, 1),
              message,
              leading = { Glyph(R.drawable.ic_error) },
              trailing = { TextButton(onClick = loader::refresh) { Text("Retry", color = MaterialTheme.colorScheme.onErrorContainer) } },
              colors = errorRowColors(),
            )
          }
        }
        if (data != null) content(data)
        footer()
      }
    }
  }
}

/** The thin wavy bar: indeterminate without [progress]. */
@Composable
fun ThinProgress(modifier: Modifier = Modifier, progress: (() -> Float)? = null) {
  val stroke = Stroke(width = with(LocalDensity.current) { 3.dp.toPx() }, cap = StrokeCap.Round)
  if (progress == null) {
    LinearWavyProgressIndicator(modifier, stroke = stroke, trackStroke = stroke)
  } else {
    LinearWavyProgressIndicator(progress, modifier, stroke = stroke, trackStroke = stroke)
  }
}

/** A titled block of segmented rows, each told its corner [ListItemShapes]. Nothing at all when [rows] is empty. */
fun <T> LazyListScope.group(
  title: String?,
  rows: List<T>,
  key: ((T) -> Any)? = null,
  row: @Composable (item: T, shapes: ListItemShapes) -> Unit,
) {
  if (rows.isEmpty()) return
  if (title != null) item(contentType = "header") { SectionHeader(title) }
  itemsIndexed(rows, key = key?.let { k -> { _, item -> k(item) } }, contentType = { _, _ -> "row" }) { index, item ->
    Box(Modifier.animateItem().padding(top = if (index > 0) ListItemDefaults.SegmentedGap else 0.dp)) {
      row(item, ListItemDefaults.segmentedShapes(index, rows.size))
    }
  }
}
