package dev.warpkey.ui.home

import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.material3.adaptive.navigationsuite.NavigationSuiteScaffold
import androidx.compose.runtime.Composable
import dev.warpkey.ui.editor.EditorViewModel
import dev.warpkey.ui.editor.EditorScreen
import dev.warpkey.data.credentialDetail
import androidx.compose.material3.adaptive.navigationsuite.NavigationSuiteType
import androidx.compose.material3.adaptive.navigationsuite.NavigationSuiteScaffoldDefaults
import androidx.compose.material3.adaptive.currentWindowAdaptiveInfoV2
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.remember
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.lifecycle.viewmodel.navigation3.rememberViewModelStoreNavEntryDecorator
import androidx.navigation3.runtime.entryProvider
import androidx.navigation3.runtime.rememberSaveableStateHolderNavEntryDecorator
import androidx.navigation3.ui.NavDisplay
import dev.warpkey.App
import dev.warpkey.data.Loader
import dev.warpkey.data.WarpkeyApi
import dev.warpkey.ui.settings.SettingsScreen
import dev.warpkey.ui.settings.account
import dev.warpkey.ui.vault.CredentialScreen
import dev.warpkey.ui.vault.CredentialViewModel
import dev.warpkey.ui.vault.ProjectScreen
import dev.warpkey.ui.vault.ProjectsScreen
import dev.warpkey.ui.vault.SearchScreen

private sealed interface Route {
  data object Vault : Route

  data object Search : Route

  data object Settings : Route

  data class Project(val id: String, val name: String) : Route

  data class Credential(val id: String, val title: String) : Route

  /** The form: a new credential when [credentialId] is null. */
  data class Editor(val projectId: String, val credentialId: String?) : Route
}

private enum class Tab(val route: Route, val label: String, val icon: ImageVector) {
  Vault(Route.Vault, "Vault", Icons.Filled.Home),
  Search(Route.Search, "Search", Icons.Filled.Search),
  Settings(Route.Settings, "Settings", Icons.Filled.Settings),
}

/** Held in a ViewModel, so unlocking returns you to where you were. */
class BackStack : ViewModel() {
  internal val entries = mutableStateListOf<Any>(Route.Vault)

  internal fun select(route: Any) {
    entries.removeAll { it != Route.Vault }
    if (route != Route.Vault) entries.add(route)
  }
}

@Composable
fun HomeScreen(app: App, api: WarpkeyApi) {
  val stack = viewModel { BackStack() }
  val entries = stack.entries
  val current = entries.lastOrNull { entry -> Tab.entries.any { it.route == entry } }
  val back: () -> Unit = { if (entries.size > 1) entries.removeAt(entries.lastIndex) }
  fun openCredential(id: String, title: String) {
    entries.add(Route.Credential(id, title))
  }

  val adaptive = NavigationSuiteScaffoldDefaults.calculateFromAdaptiveInfo(currentWindowAdaptiveInfoV2())

  NavigationSuiteScaffold(
    // No tabs over the form: switching tab would throw the draft away without asking.
    layoutType = if (entries.lastOrNull() is Route.Editor) NavigationSuiteType.None else adaptive,
    navigationSuiteItems = {
      for (tab in Tab.entries) {
        item(
          selected = current == tab.route,
          onClick = { stack.select(tab.route) },
          icon = { Icon(tab.icon, contentDescription = null) },
          label = { Text(tab.label) },
        )
      }
    }
  ) {
    NavDisplay(
      backStack = entries,
      onBack = back,
      // Each entry gets its own ViewModels, dropped when it's popped.
      entryDecorators = listOf(rememberSaveableStateHolderNavEntryDecorator(), rememberViewModelStoreNavEntryDecorator()),
      entryProvider =
        entryProvider {
          entry<Route.Vault> {
            ProjectsScreen(
              viewModel { Loader { api.projects() } },
              host = api.origin.substringAfter("://"),
              onLock = app.tokens::lock,
              onOpen = { entries.add(Route.Project(it.id, it.name)) },
            )
          }
          entry<Route.Search> {
            val cached = remember { app.searchCache.read() }
            SearchScreen(
              viewModel {
                Loader(cached) {
                  val token = app.tokens.token
                  api.searchIndex().also { index -> app.searchCache.write(index) { app.tokens.token == token } }
                }
              },
              ::openCredential,
            )
          }
          entry<Route.Settings> { SettingsScreen(app, api, viewModel { Loader { api.account() } }) }
          entry<Route.Project> { route ->
            ProjectScreen(
              viewModel { Loader { api.project(route.id) } },
              route.name,
              back,
              ::openCredential,
              onCreate = { entries.add(Route.Editor(route.id, null)) },
            )
          }
          entry<Route.Credential> { route ->
            CredentialScreen(
              viewModel(key = "meta") { Loader { api.credentialDetail(route.id) } },
              viewModel { CredentialViewModel(app, api, route.id) },
              route.title,
              back,
              onEdit = { entries.add(Route.Editor(it.projectId, it.id)) },
            )
          }
          entry<Route.Editor> { route ->
            EditorScreen(
              viewModel { EditorViewModel(app, api, route.projectId, route.credentialId) },
              // Only while the form is still on top: a late callback mustn't pop what's under it.
              onClose = { if (entries.lastOrNull() == route) back() },
            )
          }
        },
    )
  }
}
