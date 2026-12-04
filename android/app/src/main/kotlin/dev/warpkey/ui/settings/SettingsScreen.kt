package dev.warpkey.ui.settings

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.ButtonGroupDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.ToggleButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import dev.warpkey.App
import dev.warpkey.data.DeviceSession
import dev.warpkey.data.Loader
import dev.warpkey.data.Me
import dev.warpkey.data.ThemeMode
import dev.warpkey.data.WarpkeyApi
import dev.warpkey.data.describeDevice
import dev.warpkey.ui.CardRow
import dev.warpkey.ui.Page
import dev.warpkey.ui.SectionTitle
import dev.warpkey.ui.ShapeAvatar
import dev.warpkey.ui.vault.LockAction
import dev.warpkey.ui.vault.formatDate
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope

data class Account(val me: Me, val sessions: List<DeviceSession>)

suspend fun WarpkeyApi.account(): Account = coroutineScope {
  val me = async { me() }
  val sessions = async { sessions() }
  Account(me.await(), sessions.await())
}

@Composable
fun SettingsScreen(app: App, api: WarpkeyApi, loader: Loader<Account>) {
  val theme by app.settings.theme.collectAsStateWithLifecycle()
  Page("Settings", loader, subtitle = api.origin.substringAfter("://"), actions = { LockAction(app.tokens::lock) }) { account ->
    item {
      CardRow(
        account.me.name,
        "${account.me.email} · ${account.me.role.replaceFirstChar(Char::uppercase)}",
        leading = { ShapeAvatar(account.me.name, account.me.id) },
      )
    }
    item { SectionTitle("Appearance") }
    item { ThemePicker(theme, app.settings::setTheme) }
    item { SectionTitle("Signed-in devices") }
    items(account.sessions, key = { it.id }) { session ->
      CardRow(
        describeDevice(session.userAgent),
        "Signed in ${formatDate(session.createdAt)}" + if (session.current) " · This phone" else "",
        trailing =
          if (session.current) null
          else {
            { TextButton(onClick = { loader.change { api.revokeSession(session.id) } }) { Text("Sign out") } }
          },
      )
    }
    item { OutlinedButton(onClick = app::signOut, modifier = Modifier.fillMaxWidth().padding(top = 16.dp)) { Text("Sign out") } }
    item {
      Text(
        "Google Sans Flex is used under the SIL Open Font License.",
        style = MaterialTheme.typography.bodySmall,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
        modifier = Modifier.padding(4.dp),
      )
    }
  }
}

@Composable
private fun ThemePicker(selected: ThemeMode, onSelect: (ThemeMode) -> Unit) {
  Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(ButtonGroupDefaults.ConnectedSpaceBetween)) {
    ThemeMode.entries.forEachIndexed { index, mode ->
      ToggleButton(
        checked = mode == selected,
        onCheckedChange = { onSelect(mode) },
        shapes =
          when (index) {
            0 -> ButtonGroupDefaults.connectedLeadingButtonShapes()
            ThemeMode.entries.lastIndex -> ButtonGroupDefaults.connectedTrailingButtonShapes()
            else -> ButtonGroupDefaults.connectedMiddleButtonShapes()
          },
        contentPadding = PaddingValues(horizontal = 8.dp),
        modifier = Modifier.weight(1f).semantics { role = Role.RadioButton },
      ) {
        Text(mode.name, maxLines = 1)
      }
    }
  }
}
