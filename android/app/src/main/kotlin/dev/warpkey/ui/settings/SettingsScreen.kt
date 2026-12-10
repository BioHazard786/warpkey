package dev.warpkey.ui.settings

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
import dev.warpkey.App
import dev.warpkey.BuildConfig
import dev.warpkey.R
import dev.warpkey.data.ApiException
import dev.warpkey.data.DeviceSession
import dev.warpkey.data.Loader
import dev.warpkey.data.Me
import dev.warpkey.data.Passkey
import dev.warpkey.data.ThemeMode
import dev.warpkey.data.WarpkeyApi
import dev.warpkey.data.describeDevice
import dev.warpkey.ui.AuthResult
import dev.warpkey.ui.Glyph
import dev.warpkey.ui.authenticate
import dev.warpkey.ui.IconAction
import dev.warpkey.ui.IconBadge
import dev.warpkey.ui.IconSwitch
import dev.warpkey.ui.ListRow
import dev.warpkey.ui.Page
import dev.warpkey.ui.ShapeAvatar
import dev.warpkey.ui.auth.CredentialFailure
import dev.warpkey.ui.auth.createPasskey
import dev.warpkey.ui.errorRowColors
import dev.warpkey.ui.group
import dev.warpkey.ui.vault.ConfirmDialog
import dev.warpkey.ui.vault.LockAction
import dev.warpkey.ui.vault.formatDate
import java.security.GeneralSecurityException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

private const val SOURCE = "https://github.com/BioHazard786/warpkey"

/** [passkeys] is null when this server can't offer them to the app. */
data class Account(val me: Me, val sessions: List<DeviceSession>, val passkeys: List<Passkey>?)

suspend fun WarpkeyApi.account(): Account = coroutineScope {
  val me = async { me() }
  val sessions = async { sessions() }
  val passkeys = async { if (config().passkeys) passkeys() else null }
  Account(me.await(), sessions.await(), passkeys.await())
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
