package com.biohazard786.warpkey.ui.vault

import androidx.annotation.DrawableRes
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.input.clearText
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.material3.ExpandedFullScreenContainedSearchBar
import androidx.compose.material3.ListItemShapes
import androidx.compose.material3.LoadingIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SearchBarDefaults
import androidx.compose.material3.SearchBarState
import androidx.compose.material3.FabPosition
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.FloatingActionButtonDefaults
import androidx.compose.material3.MediumFloatingActionButton
import androidx.compose.material3.SearchBarValue
import androidx.compose.material3.Text
import androidx.compose.material3.rememberSearchBarState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.biohazard786.warpkey.R
import com.biohazard786.warpkey.data.CredentialType
import com.biohazard786.warpkey.data.Loader
import com.biohazard786.warpkey.data.Project
import com.biohazard786.warpkey.data.ProjectDetail
import com.biohazard786.warpkey.data.SearchIndex
import com.biohazard786.warpkey.data.atLeast
import com.biohazard786.warpkey.data.byClient
import com.biohazard786.warpkey.data.credentialType
import com.biohazard786.warpkey.data.find
import com.biohazard786.warpkey.ui.EmptyState
import com.biohazard786.warpkey.ui.ErrorText
import com.biohazard786.warpkey.ui.Glyph
import com.biohazard786.warpkey.ui.IconAction
import com.biohazard786.warpkey.ui.IconBadge
import com.biohazard786.warpkey.ui.ListRow
import com.biohazard786.warpkey.ui.Page
import com.biohazard786.warpkey.ui.ShapeAvatar
import com.biohazard786.warpkey.ui.ThinProgress
import com.biohazard786.warpkey.ui.group
import kotlinx.coroutines.launch

@DrawableRes
fun CredentialType.icon(): Int =
  when (this) {
    CredentialType.Login -> R.drawable.ic_password
    CredentialType.ApiKey -> R.drawable.ic_api
    CredentialType.Database -> R.drawable.ic_database
    CredentialType.Server -> R.drawable.ic_dns
    CredentialType.Ssh -> R.drawable.ic_terminal
    CredentialType.Rdp -> R.drawable.ic_desktop_windows
    CredentialType.Ftp -> R.drawable.ic_upload_file
    CredentialType.Vpn -> R.drawable.ic_vpn_key
    CredentialType.Wifi -> R.drawable.ic_wifi
    CredentialType.Env -> R.drawable.ic_data_object
    CredentialType.Note -> R.drawable.ic_sticky_note_2
    CredentialType.Other -> R.drawable.ic_key
  }

@Composable
fun LockAction(onLock: () -> Unit) = IconAction(R.drawable.ic_lock, "Lock now", onClick = onLock)

@Composable
fun ProjectsScreen(
  loader: Loader<List<Project>>,
  search: Loader<SearchIndex>,
  host: String,
  /** Null when the app lock is off. */
  onLock: (() -> Unit)?,
  onOpen: (Project) -> Unit,
  onOpenCredential: (id: String, title: String) -> Unit,
) {
  val state = rememberSearchBarState()
  val scope = rememberCoroutineScope()
  Page(
    "Vault",
    loader,
    subtitle = host,
    actions = { onLock?.let { LockAction(it) } },
    floatingPosition = FabPosition.End,
    floating = {
      MediumFloatingActionButton(onClick = { scope.launch { state.animateToExpanded() } }) {
        Glyph(R.drawable.ic_search, "Search the vault", Modifier.size(FloatingActionButtonDefaults.MediumIconSize))
      }
    },
  ) { projects ->
    if (projects.isEmpty()) {
      item(key = "empty") { EmptyState(R.drawable.ic_folder, "No projects yet", "Projects shared with you show up here.") }
    }
    val groups = projects.byClient()
    for ((client, members) in groups) {
      // A single unnamed group needs no client name.
      val title = if (client == null && groups.size == 1) "Projects" else client ?: "No client"
      group(title, members, key = { it.id }) { project, shapes ->
        ListRow(
          shapes,
          project.name,
          project.description?.takeIf { it.isNotBlank() },
          onClick = { onOpen(project) },
          leading = { ShapeAvatar(project.name, project.id) },
          trailing = { Glyph(R.drawable.ic_chevron_right) },
        )
      }
    }
  }
  VaultSearch(state, search, onOpenCredential)
}

/** Full-screen search over everything this account can see, opened from the search button. */
@Composable
private fun VaultSearch(state: SearchBarState, loader: Loader<SearchIndex>, onOpen: (id: String, title: String) -> Unit) {
  val query = rememberTextFieldState()
  val scope = rememberCoroutineScope()
  val keyboard = LocalSoftwareKeyboardController.current
  // Fetched again on opening search, as it may have changed since the vault loaded it.
  LaunchedEffect(state.targetValue) { if (state.targetValue == SearchBarValue.Expanded) loader.refresh() }

  ExpandedFullScreenContainedSearchBar(
    state = state,
    inputField = {
      SearchBarDefaults.InputField(
        textFieldState = query,
        searchBarState = state,
        onSearch = { keyboard?.hide() },
        placeholder = { Text("Search the vault", Modifier.clearAndSetSemantics {}) },
        leadingIcon = { IconAction(R.drawable.ic_arrow_back, "Close search") { scope.launch { state.animateToCollapsed() } } },
        trailingIcon =
          if (query.text.isNotEmpty()) {
            { IconAction(R.drawable.ic_close, "Clear") { query.clearText() } }
          } else {
            null
          },
      )
    },
  ) {
    SearchResults(loader, query.text.toString(), onOpen)
  }
}

@Composable
private fun SearchResults(loader: Loader<SearchIndex>, query: String, onOpen: (id: String, title: String) -> Unit) {
  val state by loader.state.collectAsStateWithLifecycle()
  var type by rememberSaveable { mutableStateOf<String?>(null) }
  val index = state.data
  val types = remember(index) { index?.credentials?.map { it.type }?.distinct().orEmpty() }
  val results = remember(index, query, type) { index?.find(query, type).orEmpty() }

  LazyColumn(contentPadding = PaddingValues(16.dp)) {
    if (index == null) {
      item {
        ErrorText(state.error)
        if (state.loading) ThinProgress(Modifier.fillMaxWidth())
      }
      return@LazyColumn
    }
    typeFilter(types, type) { type = it }
    if (results.isEmpty()) {
      item { EmptyState(R.drawable.ic_search, "Nothing matches", "Try a title, username, URL, tag or client.") }
    }
    group(if (query.isBlank() && type == null) "Everything" else "${results.size} found", results, key = { it.id }) { item, shapes ->
      CredentialRow(
        shapes,
        item.title,
        item.type,
        listOfNotNull(item.projectName, item.username, "Archived".takeIf { item.archived }).joinToString(" · "),
        item.needsRotation,
        onClick = { onOpen(item.id, item.title) },
      )
    }
  }
}

@Composable
fun ProjectScreen(
  loader: Loader<ProjectDetail>,
  name: String,
  onBack: () -> Unit,
  onOpen: (id: String, title: String) -> Unit,
  onCreate: () -> Unit,
  onAccess: () -> Unit,
) {
  var type by rememberSaveable { mutableStateOf<String?>(null) }
  val state by loader.state.collectAsStateWithLifecycle()
  val project = state.data?.project
  Page(
    project?.name ?: name,
    loader,
    subtitle = project?.clientName,
    onBack = onBack,
    actions = { if (project?.permission == "manager") IconAction(R.drawable.ic_group, "Who has access", onClick = onAccess) },
    floatingPosition = FabPosition.End,
    floating = {
      if (atLeast(project?.permission, "editor")) {
        MediumFloatingActionButton(onClick = onCreate) {
          Glyph(R.drawable.ic_add, "New credential", Modifier.size(FloatingActionButtonDefaults.MediumIconSize))
        }
      }
    },
  ) { detail ->
    val present = detail.credentials.map { it.type }.distinct()
    val selected = type?.takeIf { it in present }
    typeFilter(present, selected) { type = it }
    if (detail.credentials.isEmpty()) {
      item(key = "empty") { EmptyState(R.drawable.ic_key, "Nothing here yet", "Credentials added to this project show up here.") }
    }
    val shown = detail.credentials.filter { selected == null || it.type == selected }
    group(if (shown.size == 1) "1 credential" else "${shown.size} credentials", shown, key = { it.id }) { credential, shapes ->
      CredentialRow(
        shapes,
        credential.title,
        credential.type,
        credential.username ?: credential.url,
        credential.needsRotation,
        onClick = { onOpen(credential.id, credential.title) },
      )
    }
  }
}

/** Filter chips for the types on show; pointless when there is only one. */
private fun LazyListScope.typeFilter(present: List<String>, selected: String?, onSelect: (String?) -> Unit) {
  if (present.size < 2) return
  item(key = "types") {
    Row(
      Modifier.horizontalScroll(rememberScrollState()).padding(vertical = 8.dp),
      horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
      for (type in present) {
        val kind = credentialType(type)
        val on = type == selected
        FilterChip(
          selected = on,
          onClick = { onSelect(type.takeIf { !on }) },
          label = { Text(kind.label) },
          leadingIcon = { Glyph(if (on) R.drawable.ic_check else kind.icon(), modifier = Modifier.size(FilterChipDefaults.IconSize)) },
        )
      }
    }
  }
}

@Composable
fun CredentialRow(
  shapes: ListItemShapes,
  title: String,
  type: String,
  detail: String?,
  needsRotation: Boolean,
  onClick: () -> Unit,
) {
  val kind = credentialType(type)
  ListRow(
    shapes,
    title,
    detail?.takeIf { it.isNotBlank() } ?: kind.label,
    onClick = onClick,
    leading = { IconBadge(kind.icon()) },
    trailing =
      if (needsRotation) {
        { Glyph(R.drawable.ic_warning, "Needs rotation", tint = MaterialTheme.colorScheme.error) }
      } else {
        null
      },
  )
}
