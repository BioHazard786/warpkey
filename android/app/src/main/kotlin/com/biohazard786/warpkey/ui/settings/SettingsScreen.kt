package com.biohazard786.warpkey.ui.settings

import android.content.Intent
import android.os.Build
import android.view.autofill.AutofillManager
import android.widget.Toast
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ListItemDefaults
import androidx.compose.material3.ListItemShapes
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import androidx.core.net.toUri
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.biohazard786.warpkey.App
import com.biohazard786.warpkey.BuildConfig
import com.biohazard786.warpkey.R
import com.biohazard786.warpkey.data.ApiException
import com.biohazard786.warpkey.data.DeviceSession
import com.biohazard786.warpkey.data.Loader
import com.biohazard786.warpkey.data.Me
import com.biohazard786.warpkey.data.Passkey
import com.biohazard786.warpkey.data.ThemeMode
import com.biohazard786.warpkey.data.WarpkeyApi
import com.biohazard786.warpkey.data.WorkspaceSettings
import com.biohazard786.warpkey.data.describeDevice
import com.biohazard786.warpkey.ui.AuthResult
import com.biohazard786.warpkey.ui.Glyph
import com.biohazard786.warpkey.ui.authenticate
import com.biohazard786.warpkey.ui.IconAction
import com.biohazard786.warpkey.ui.IconBadge
import com.biohazard786.warpkey.ui.IconSwitch
import com.biohazard786.warpkey.ui.ListRow
import com.biohazard786.warpkey.ui.Page
import com.biohazard786.warpkey.ui.ShapeAvatar
import com.biohazard786.warpkey.ui.auth.CredentialFailure
import com.biohazard786.warpkey.ui.auth.createPasskey
import com.biohazard786.warpkey.ui.errorRowColors
import com.biohazard786.warpkey.ui.group
import com.biohazard786.warpkey.ui.vault.ConfirmDialog
import com.biohazard786.warpkey.ui.vault.LockAction
import com.biohazard786.warpkey.ui.vault.formatDate
import java.security.GeneralSecurityException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

private const val SOURCE = "https://github.com/BioHazard786/warpkey"

/** [passkeys] is null when this server can't offer them to the app; [workspace] is null unless you're the owner. */
data class Account(val me: Me, val sessions: List<DeviceSession>, val passkeys: List<Passkey>?, val workspace: WorkspaceSettings? = null)

suspend fun WarpkeyApi.account(): Account = coroutineScope {
  val me = async { me() }
  val sessions = async { sessions() }
  val passkeys = async { if (config().passkeys) passkeys() else null }
  // Held to the sign-in policy, so not asked for until it's met.
  val workspace = async { me.await().takeIf { it.role == "owner" && !it.strongAuthRequired }?.let { workspaceSettings() } }
  Account(me.await(), sessions.await(), passkeys.await(), workspace.await())
}

/** A row that knows only its place in the group, so unlike rows can share one. */
private typealias RowSlot = @Composable (ListItemShapes) -> Unit

private enum class Dialog {
  LockOff,
  Theme,
  Server,
  SignOut,
}

@Composable
fun SettingsScreen(app: App, api: WarpkeyApi, loader: Loader<Account>) {
  val theme by app.settings.theme.collectAsStateWithLifecycle()
  val dynamicColor by app.settings.dynamicColor.collectAsStateWithLifecycle()
  val lockEnabled by app.tokens.lockEnabled.collectAsStateWithLifecycle()
  val context = LocalContext.current
  val uri = LocalUriHandler.current
  val scope = rememberCoroutineScope()
  val host = api.origin.substringAfter("://")
  var dialog by remember { mutableStateOf<Dialog?>(null) }
  var removing by remember { mutableStateOf<Passkey?>(null) }
  val autofill = remember { context.getSystemService(AutofillManager::class.java) }
  var autofillOn by remember { mutableStateOf(autofill?.hasEnabledAutofillServices() == true) }
  val chooseAutofill =
    rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) {
      autofillOn = autofill?.hasEnabledAutofillServices() == true
    }

  fun addPasskey() {
    scope.launch {
      try {
        val ceremony = api.passkeyRegistration()
        val credential = createPasskey(context, ceremony.options) ?: return@launch
        loader.change { api.addPasskey(credential, ceremony.cookie, Build.MODEL) }
      } catch (e: ApiException) {
        val stale = e.code == "SESSION_NOT_FRESH"
        val message = if (stale) "Sign out and in again, then add the passkey within 5 minutes." else e.message
        Toast.makeText(context, message, Toast.LENGTH_LONG).show()
      } catch (e: CredentialFailure) {
        Toast.makeText(context, e.message, Toast.LENGTH_LONG).show()
      }
    }
  }

  removing?.let { passkey ->
    ConfirmDialog(
      "Remove ${passkey.name ?: "this passkey"}?",
      "It stops working for signing in to this account.",
      "Remove",
      onConfirm = { loader.change { api.deletePasskey(passkey.id) } },
      onDismiss = { removing = null },
      icon = R.drawable.ic_passkey,
    )
  }
  val dismiss = { dialog = null }
  val toast = { message: String -> Toast.makeText(context, message, Toast.LENGTH_LONG).show() }
  fun turnLockOn() {
    scope.launch {
      // Making the key pair takes a moment.
      try {
        withContext(Dispatchers.Default) { app.tokens.setLockEnabled(true) }
      } catch (_: GeneralSecurityException) {
        toast("Couldn't turn the lock on. Check that this phone has a screen lock.")
      }
    }
  }
  // Proving it's you first: someone holding the unlocked phone mustn't be able to switch it off.
  fun turnLockOff() {
    scope.launch {
      val cipher =
        try {
          app.tokens.decryptCipher()
        } catch (_: GeneralSecurityException) {
          return@launch toast("Couldn't reach the lock key. Sign out and in again.")
        }
      when (val result = authenticate(context, "Turn off app lock", cipher)) {
        is AuthResult.Success -> app.tokens.setLockEnabled(false)
        AuthResult.Cancelled -> {}
        is AuthResult.Failed -> toast(result.message)
      }
    }
  }
  when (dialog) {
    Dialog.LockOff ->
      ConfirmDialog(
        "Turn off app lock?",
        "Anyone who can open this phone can open your vault, without a fingerprint or screen lock.",
        "Turn off",
        onConfirm = ::turnLockOff,
        onDismiss = dismiss,
        icon = R.drawable.ic_lock,
      )
    Dialog.Theme -> ThemeDialog(theme, dismiss) { mode -> app.settings.setTheme(mode).also { dismiss() } }
    Dialog.Server ->
      ConfirmDialog(
        "Switch server?",
        "You'll be signed out of $host first.",
        "Switch",
        onConfirm = {
          app.signOut()
          app.changeServer(null)
        },
        onDismiss = dismiss,
        icon = R.drawable.ic_dns,
      )
    Dialog.SignOut ->
      ConfirmDialog(
        "Sign out?",
        "This phone forgets the session. You'll need your password, a passkey or Google to get back in.",
        "Sign out",
        onConfirm = app::signOut,
        onDismiss = dismiss,
        icon = R.drawable.ic_logout,
      )
    null -> {}
  }

  Page(
    "Settings",
    loader,
    actions = { if (lockEnabled) LockAction(app.tokens::lock) },
    footer = {
      group(
        "Appearance",
        listOfNotNull<RowSlot>(
          { shapes ->
            ListRow(
              shapes,
              "Theme",
              theme.label,
              onClick = { dialog = Dialog.Theme },
              leading = { IconBadge(R.drawable.ic_brightness_6) },
            )
          },
          if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            { shapes ->
              ListRow(
                shapes,
                "Dynamic color",
                "Use colors from your wallpaper",
                onClick = { app.settings.setDynamicColor(!dynamicColor) },
                leading = { IconBadge(R.drawable.ic_palette) },
                trailing = { IconSwitch(dynamicColor) },
              )
            }
          } else {
            null
          },
        ),
      ) { row, shapes ->
        row(shapes)
      }
      group(
        "Server",
        listOf<RowSlot>({ shapes ->
          ListRow(
            shapes,
            host,
            "Switch to a different server",
            onClick = { dialog = Dialog.Server },
            leading = { IconBadge(R.drawable.ic_dns) },
          )
        }),
      ) { row, shapes ->
        row(shapes)
      }
      group(
        "About",
        listOf<RowSlot>(
          { shapes -> ListRow(shapes, "Warpkey", "Version ${BuildConfig.VERSION_NAME}", leading = { IconBadge(R.drawable.ic_info) }) },
          { shapes ->
            ListRow(
              shapes,
              "Source code",
              "Warpkey on GitHub",
              onClick = { uri.openUri(SOURCE) },
              leading = { IconBadge(R.drawable.ic_code) },
              trailing = { Glyph(R.drawable.ic_open_in_new) },
            )
          },
          { shapes ->
            ListRow(shapes, "Google Sans Flex", "Used under the SIL Open Font License", leading = { IconBadge(R.drawable.ic_license) })
          },
        ),
      ) { row, shapes ->
        row(shapes)
      }
      item(key = "sign-out") {
        Spacer(Modifier.height(24.dp))
        ListRow(
          ListItemDefaults.segmentedShapes(0, 1),
          "Sign out",
          onClick = { dialog = Dialog.SignOut },
          leading = { Glyph(R.drawable.ic_logout) },
          colors = errorRowColors(),
        )
      }
    },
  ) { account ->
    item(key = "account") { AccountHeader(account.me) }
    if (account.me.strongAuthRequired) {
      group(
        null,
        listOf<RowSlot>({ shapes ->
          ListRow(
            shapes,
            "Set up a passkey or two-factor",
            if (account.passkeys != null) "This workspace requires one. Add a passkey below, or two-factor on the web"
            else "This workspace requires one. Set it up in Settings on the web",
            leading = { IconBadge(R.drawable.ic_shield_lock) },
            colors = errorRowColors(),
          )
        }),
      ) { row, shapes ->
        row(shapes)
      }
    }
    account.workspace?.let { workspace ->
      fun toggle(key: String, on: Boolean) = loader.change { api.updateWorkspaceSettings(buildJsonObject { put(key, on) }) }
      group(
        "Workspace",
        listOf<RowSlot>(
          { shapes ->
            ListRow(
              shapes,
              "Members can create projects",
              "When off, only owners and admins can. Creators always manage their own projects",
              onClick = { toggle("membersCanCreateProjects", !workspace.membersCanCreateProjects) },
              leading = { IconBadge(R.drawable.ic_folder) },
              trailing = { IconSwitch(workspace.membersCanCreateProjects) },
            )
          },
          { shapes ->
            ListRow(
              shapes,
              "Require a passkey or two-factor",
              "Everyone must set one up before opening the vault. GitHub and Google sign-ins aren't asked for a code",
              onClick = { toggle("requireStrongAuth", !workspace.requireStrongAuth) },
              leading = { IconBadge(R.drawable.ic_shield_lock) },
              trailing = { IconSwitch(workspace.requireStrongAuth) },
            )
          },
        ),
      ) { row, shapes ->
        row(shapes)
      }
    }
    group(
      "Security",
      listOfNotNull<RowSlot>(
        { shapes ->
          ListRow(
            shapes,
            "App lock",
            "Fingerprint, face or screen lock to open Warpkey",
            onClick = { if (lockEnabled) dialog = Dialog.LockOff else turnLockOn() },
            leading = { IconBadge(R.drawable.ic_fingerprint) },
            trailing = { IconSwitch(lockEnabled) },
          )
        },
        if (lockEnabled) {
          { shapes ->
            ListRow(
              shapes,
              "Lock now",
              "Also locks after 5 minutes idle, or when the screen turns off",
              onClick = app.tokens::lock,
              leading = { IconBadge(R.drawable.ic_lock) },
            )
          }
        } else {
          null
        },
        { shapes ->
          ListRow(
            shapes,
            "Autofill",
            if (autofillOn) "On. To turn it off, use your phone's autofill settings" else "Fill passwords in other apps and browsers",
            onClick =
              if (autofillOn) {
                null
              } else {
                {
                  chooseAutofill.launch(
                    Intent(android.provider.Settings.ACTION_REQUEST_SET_AUTOFILL_SERVICE, "package:${context.packageName}".toUri())
                  )
                }
              },
            leading = { IconBadge(R.drawable.ic_password) },
          )
        },
      ),
    ) { row, shapes ->
      row(shapes)
    }
    account.passkeys?.let { passkeys ->
      val rows =
        passkeys.map<Passkey, RowSlot> { passkey ->
          { shapes ->
            ListRow(
              shapes,
              passkey.name ?: "Passkey",
              passkey.createdAt?.let { "Added ${formatDate(it)}" },
              leading = { IconBadge(R.drawable.ic_passkey) },
              trailing = { IconAction(R.drawable.ic_delete, "Remove ${passkey.name ?: "passkey"}") { removing = passkey } },
            )
          }
        } +
          { shapes ->
            ListRow(
              shapes,
              "Add a passkey",
              "Sign in with this phone's screen lock",
              onClick = ::addPasskey,
              leading = {
                IconBadge(R.drawable.ic_add, MaterialTheme.colorScheme.primaryContainer, MaterialTheme.colorScheme.onPrimaryContainer)
              },
            )
          }
      group("Passkeys", rows) { row, shapes -> row(shapes) }
    }
    group("Signed-in devices", account.sessions.sortedByDescending { it.current }, key = { it.id }) { session, shapes ->
      val mobile = session.userAgent.orEmpty().let { "Android" in it || "iPhone" in it || "Mobile" in it }
      ListRow(
        shapes,
        describeDevice(session.userAgent),
        "Signed in ${formatDate(session.createdAt)}",
        leading = { IconBadge(if (mobile) R.drawable.ic_smartphone else R.drawable.ic_computer) },
        trailing = {
          if (session.current) {
            Text("This phone", style = MaterialTheme.typography.labelLargeEmphasized, color = MaterialTheme.colorScheme.primary)
          } else {
            IconAction(R.drawable.ic_logout, "Sign out ${describeDevice(session.userAgent)}") {
              loader.change { api.revokeSession(session.id) }
            }
          }
        },
      )
    }
  }
}

/** The account at the top, centred like Android's own account screens. */
@Composable
private fun AccountHeader(me: Me) =
  Column(Modifier.fillMaxWidth().padding(top = 8.dp, bottom = 8.dp), horizontalAlignment = Alignment.CenterHorizontally) {
    ShapeAvatar(me.name, me.id, size = 96.dp)
    Text(me.name, style = MaterialTheme.typography.headlineSmallEmphasized, modifier = Modifier.padding(top = 16.dp))
    Text(me.email, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
    Text(
      me.role.replaceFirstChar(Char::uppercase),
      style = MaterialTheme.typography.labelLarge,
      color = MaterialTheme.colorScheme.onSecondaryContainer,
      modifier =
        Modifier.padding(top = 12.dp)
          .background(MaterialTheme.colorScheme.secondaryContainer, CircleShape)
          .padding(horizontal = 14.dp, vertical = 6.dp),
    )
  }

@Composable
private fun ThemeDialog(selected: ThemeMode, onDismiss: () -> Unit, onPick: (ThemeMode) -> Unit) =
  AlertDialog(
    onDismissRequest = onDismiss,
    icon = { Glyph(R.drawable.ic_brightness_6) },
    title = { Text("Theme") },
    text = {
      Column(Modifier.selectableGroup()) {
        for (mode in ThemeMode.entries) {
          Row(
            Modifier.fillMaxWidth().height(56.dp).selectable(mode == selected, onClick = { onPick(mode) }, role = Role.RadioButton),
            verticalAlignment = Alignment.CenterVertically,
          ) {
            RadioButton(mode == selected, null)
            Spacer(Modifier.width(16.dp))
            Text(mode.label, style = MaterialTheme.typography.bodyLarge)
          }
        }
      }
    },
    confirmButton = { TextButton(onClick = onDismiss) { Text("Cancel") } },
  )
