package dev.warpkey.ui.vault

import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.ToggleButton
import androidx.compose.runtime.Composable
import dev.warpkey.data.atLeast
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.compose.material3.ExtendedFloatingActionButton
import androidx.compose.material.icons.filled.Add
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import dev.warpkey.data.Loader
import dev.warpkey.data.Project
import dev.warpkey.data.ProjectDetail
import dev.warpkey.data.SearchIndex
import dev.warpkey.data.byClient
import dev.warpkey.data.credentialType
import dev.warpkey.data.find
import dev.warpkey.ui.CardRow
import dev.warpkey.ui.EmptyText
import dev.warpkey.ui.Page
import dev.warpkey.ui.SectionTitle
import dev.warpkey.ui.ShapeAvatar

@Composable
fun LockAction(onLock: () -> Unit) {
  IconButton(onClick = onLock) { Icon(Icons.Filled.Lock, contentDescription = "Lock now") }
}

@Composable
fun ProjectsScreen(loader: Loader<List<Project>>, host: String, onLock: () -> Unit, onOpen: (Project) -> Unit) {
  Page("Vault", loader, subtitle = host, actions = { LockAction(onLock) }) { projects ->
    if (projects.isEmpty()) item { EmptyText("No projects are shared with you yet.") }
    val groups = projects.byClient()
    for ((client, members) in groups) {
      // A single unnamed group needs no heading.
      if (client != null || groups.size > 1) item { SectionTitle(client ?: "No client") }
      items(members, key = { it.id }) { project ->
        CardRow(
          project.name,
          project.description,
          onClick = { onOpen(project) },
          leading = { ShapeAvatar(project.name, project.id) },
        )
      }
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
) {
  var type by rememberSaveable { mutableStateOf<String?>(null) }
  val state by loader.state.collectAsStateWithLifecycle()
  Page(
    name,
    loader,
    onBack = onBack,
    floating = {
      if (atLeast(state.data?.project?.permission, "editor")) {
        ExtendedFloatingActionButton(
          onClick = onCreate,
          // The button hides its text from screen readers, so the icon has to name it.
          icon = { Icon(Icons.Filled.Add, contentDescription = "New credential") },
          text = { Text("New credential") },
        )
      }
    },
  ) { detail ->
    val present = detail.credentials.map { it.type }.distinct()
    val selected = type?.takeIf { it in present }
    typeFilter(present, selected) { type = it }
    if (detail.credentials.isEmpty()) item { EmptyText("No credentials in this project yet.") }
    items(detail.credentials.filter { selected == null || it.type == selected }, key = { it.id }) { credential ->
      CredentialRow(
        credential.id,
        credential.title,
        credential.type,
        credential.username ?: credential.url,
        credential.needsRotation,
        onClick = { onOpen(credential.id, credential.title) },
      )
    }
  }
}

@Composable
fun SearchScreen(loader: Loader<SearchIndex>, onOpen: (id: String, title: String) -> Unit) {
  var query by rememberSaveable { mutableStateOf("") }
  var type by rememberSaveable { mutableStateOf<String?>(null) }
  Page("Search", loader) { index ->
    item {
      OutlinedTextField(
        value = query,
        onValueChange = { query = it },
        label = { Text("Title, username, URL, tag or client") },
        leadingIcon = { Icon(Icons.Filled.Search, contentDescription = null) },
        singleLine = true,
        modifier = Modifier.fillMaxWidth(),
      )
    }
    typeFilter(index.credentials.map { it.type }.distinct(), type) { type = it }
    val results = index.find(query, type)
    if (results.isEmpty()) item { EmptyText("Nothing matches.") }
    items(results, key = { it.id }) { item ->
      CredentialRow(
        item.id,
        item.title,
        item.type,
        listOfNotNull(item.projectName, item.username, "Archived".takeIf { item.archived }).joinToString(" · "),
        item.needsRotation,
        onClick = { onOpen(item.id, item.title) },
      )
    }
  }
}

/** Connected toggles for the types on show; pointless when there is only one. */
private fun LazyListScope.typeFilter(present: List<String>, selected: String?, onSelect: (String?) -> Unit) {
  if (present.size < 2) return
  item {
    Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
      for (type in present) {
        ToggleButton(checked = type == selected, onCheckedChange = { onSelect(type.takeIf { it != selected }) }) {
          Text(credentialType(type).label)
        }
      }
    }
  }
}

@Composable
private fun CredentialRow(id: String, title: String, type: String, detail: String?, needsRotation: Boolean, onClick: () -> Unit) {
  val label = credentialType(type).label
  CardRow(
    title,
    listOfNotNull(detail?.takeIf { it.isNotBlank() } ?: label, "Needs rotation".takeIf { needsRotation }).joinToString(" · "),
    onClick = onClick,
    leading = { ShapeAvatar(label, type) },
  )
}
