package com.biohazard786.warpkey.ui.home

import androidx.annotation.DrawableRes
import androidx.compose.material3.Text
import androidx.compose.material3.adaptive.currentWindowAdaptiveInfoV2
import androidx.compose.material3.adaptive.navigationsuite.NavigationSuiteScaffold
import androidx.compose.material3.adaptive.navigationsuite.NavigationSuiteScaffoldDefaults
import androidx.compose.material3.adaptive.navigationsuite.NavigationSuiteType
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.only
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.biohazard786.warpkey.ui.admin.AccessScreen
import com.biohazard786.warpkey.ui.admin.ActivityScreen
import com.biohazard786.warpkey.ui.admin.accessData
import com.biohazard786.warpkey.ui.admin.MembersScreen
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.remember
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.lifecycle.viewmodel.navigation3.rememberViewModelStoreNavEntryDecorator
import androidx.navigation3.runtime.entryProvider
import androidx.navigation3.runtime.rememberSaveableStateHolderNavEntryDecorator
import androidx.navigation3.ui.NavDisplay
import com.biohazard786.warpkey.App
import com.biohazard786.warpkey.R
import com.biohazard786.warpkey.data.Loader
import com.biohazard786.warpkey.data.WarpkeyApi
import com.biohazard786.warpkey.data.credentialDetail
import com.biohazard786.warpkey.ui.Glyph
import com.biohazard786.warpkey.ui.editor.EditorScreen
import com.biohazard786.warpkey.ui.editor.EditorViewModel
import com.biohazard786.warpkey.ui.settings.SettingsScreen
import com.biohazard786.warpkey.ui.settings.account
import com.biohazard786.warpkey.ui.vault.CredentialScreen
import com.biohazard786.warpkey.ui.vault.CredentialViewModel
import com.biohazard786.warpkey.ui.vault.ProjectScreen
import com.biohazard786.warpkey.ui.vault.ProjectsScreen

private sealed interface Route {
  data object Vault : Route

  data object Members : Route

  data object Activity : Route

  data object Settings : Route

  data class Project(val id: String, val name: String) : Route

  data class Access(val projectId: String, val name: String) : Route

  data class Credential(val id: String, val title: String) : Route

  /** The form: a new credential when [credentialId] is null. */
  data class Editor(val projectId: String, val credentialId: String?) : Route
}

private enum class Tab(
  val route: Route,
  val label: String,
  @DrawableRes val icon: Int,
  @DrawableRes val selectedIcon: Int,
  /** The server refuses these to anyone below admin, so they aren't offered. */
  val adminOnly: Boolean = false,
) {
  Vault(Route.Vault, "Vault", R.drawable.ic_shield_lock, R.drawable.ic_shield_lock_filled),
  Members(Route.Members, "Members", R.drawable.ic_group, R.drawable.ic_group_filled, adminOnly = true),
  Activity(Route.Activity, "Activity", R.drawable.ic_history, R.drawable.ic_history_filled, adminOnly = true),
  Settings(Route.Settings, "Settings", R.drawable.ic_settings, R.drawable.ic_settings_filled),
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
  val openCredential: (String, String) -> Unit = { id, title -> entries.add(Route.Credential(id, title)) }

  val lockEnabled by app.tokens.lockEnabled.collectAsStateWithLifecycle()
  val me = viewModel(key = "me") { Loader { api.me() } }
  LaunchedEffect(me) { me.refresh() }
  val account = me.state.collectAsStateWithLifecycle().value.data
  val role = account?.role
  val admin = role == "owner" || role == "admin"
  // The vault refuses everything until then, and Settings is where a passkey is added.
  val mustSetUp = account?.strongAuthRequired == true
  LaunchedEffect(mustSetUp) { if (mustSetUp) stack.select(Route.Settings) }

  val adaptive = NavigationSuiteScaffoldDefaults.navigationSuiteType(currentWindowAdaptiveInfoV2())
  // No tabs over the form: switching tab would throw the draft away without asking.
  val layout = if (entries.lastOrNull() is Route.Editor) NavigationSuiteType.None else adaptive
  val bottomBar =
    layout == NavigationSuiteType.ShortNavigationBarCompact ||
      layout == NavigationSuiteType.ShortNavigationBarMedium ||
      layout == NavigationSuiteType.NavigationBar

  NavigationSuiteScaffold(
    layoutType = layout,
    navigationSuiteItems = {
      for (tab in Tab.entries.filter { admin || !it.adminOnly }) {
        val selected = current == tab.route
        item(
          selected = selected,
          onClick = { stack.select(tab.route) },
          icon = { Glyph(if (selected) tab.selectedIcon else tab.icon) },
          label = { Text(tab.label) },
        )
      }
    },
  ) {
    NavDisplay(
      // The bar already sits above the gesture area; the screens mustn't make room for it again.
      modifier = if (bottomBar) Modifier.consumeWindowInsets(WindowInsets.navigationBars.only(WindowInsetsSides.Bottom)) else Modifier,
      backStack = entries,
      onBack = back,
      // Each entry gets its own ViewModels, dropped when it's popped.
      entryDecorators = listOf(rememberSaveableStateHolderNavEntryDecorator(), rememberViewModelStoreNavEntryDecorator()),
      entryProvider =
        entryProvider {
          entry<Route.Vault> {
            val cached = remember { app.searchCache.read() }
            ProjectsScreen(
              viewModel { Loader { api.projects() } },
              search =
                // Fetched once per unlock, not only on search: autofill matches against this cache.
                viewModel(key = "search") {
                  val loader =
                    Loader(cached) {
                      val token = app.tokens.token
                      api.searchIndex().also { index -> app.searchCache.write(index) { app.tokens.token == token } }
                    }
                  loader.also { it.refresh() }
                },
              host = api.origin.substringAfter("://"),
              onLock = app.tokens::lock.takeIf { lockEnabled },
              onOpen = { entries.add(Route.Project(it.id, it.name)) },
              onOpenCredential = openCredential,
            )
          }
          entry<Route.Members> { MembersScreen(app, api, viewModel { Loader { api.team() } }, role) }
          entry<Route.Activity> { ActivityScreen(api, viewModel { Loader { api.audit() } }) }
          entry<Route.Settings> { SettingsScreen(app, api, viewModel { Loader { api.account() } }) }
          entry<Route.Project> { route ->
            ProjectScreen(
              viewModel { Loader { api.project(route.id) } },
              route.name,
              back,
              openCredential,
              onCreate = { entries.add(Route.Editor(route.id, null)) },
              onAccess = { entries.add(Route.Access(route.id, route.name)) },
            )
          }
          entry<Route.Access> { route ->
            AccessScreen(api, route.projectId, route.name, viewModel { Loader { api.accessData(route.projectId) } }, back)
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
