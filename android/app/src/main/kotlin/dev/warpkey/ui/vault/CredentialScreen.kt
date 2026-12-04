package dev.warpkey.ui.vault

import android.os.SystemClock
import android.view.HapticFeedbackConstants
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.material3.Button
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearWavyProgressIndicator
import androidx.compose.material3.LoadingIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SplitButtonDefaults
import androidx.compose.material3.SplitButtonLayout
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import dev.warpkey.data.atLeast
import dev.warpkey.data.Version
import dev.warpkey.data.CredentialDetail
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.material3.HorizontalFloatingToolbar
import androidx.compose.material.icons.filled.Share
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.Icons
import androidx.compose.foundation.lazy.items
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import dev.warpkey.R
import dev.warpkey.data.Credential
import dev.warpkey.data.CredentialType
import dev.warpkey.data.Loader
import dev.warpkey.data.SecretSession
import dev.warpkey.data.credentialType
import dev.warpkey.ui.CardRow
import dev.warpkey.ui.ErrorText
import dev.warpkey.ui.Page
import dev.warpkey.ui.SectionTitle
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import kotlinx.coroutines.delay

private const val TOTP_PERIOD_MILLIS = 30_000f
private const val MASK = "••••••••••"

fun formatDate(iso: String): String =
  DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM).withZone(ZoneId.systemDefault()).format(Instant.parse(iso))

fun formatDateTime(iso: String): String =
  DateTimeFormatter.ofLocalizedDateTime(FormatStyle.MEDIUM, FormatStyle.SHORT)
    .withZone(ZoneId.systemDefault())
    .format(Instant.parse(iso))

@Composable
fun CredentialScreen(
  loader: Loader<CredentialDetail>,
  vm: CredentialViewModel,
  title: String,
  onBack: () -> Unit,
  onEdit: (Credential) -> Unit,
) {
  val secrets by vm.secrets.state.collectAsStateWithLifecycle()
  val share by vm.share.collectAsStateWithLifecycle()
  val deleted by vm.deleted.collectAsStateWithLifecycle()
  val meta by loader.state.collectAsStateWithLifecycle()
  val view = LocalView.current
  val current = meta.data?.credential
  val type = current?.let { credentialType(it.type) }
  var confirmDelete by remember { mutableStateOf(false) }
  var restoring by remember { mutableStateOf<Version?>(null) }

  LaunchedEffect(deleted) { if (deleted) onBack() }

  if (current != null) {
    if (confirmDelete) {
      ConfirmDialog(
        "Delete ${current.title}?",
        "This permanently removes the credential and its history. It can't be undone.",
        "Delete",
        onConfirm = vm::delete,
        onDismiss = { confirmDelete = false },
      )
    }
    share?.let {
      ShareDialog(
        current.title,
        it,
        onCreate = { views, ttl -> vm.createShare(current, views, ttl) },
        onOffered = vm::offered,
        onCopy = { link -> vm.copy("Share link", link) },
        onDismiss = vm::closeShare,
      )
    }
  }
  restoring?.let { version ->
    ConfirmDialog(
      "Restore this version?",
      "The secret replaced on ${formatDateTime(version.createdAt)} comes back. Today's is kept in the history.",
      "Restore",
      onConfirm = { loader.change { vm.restore(version.id) } },
      onDismiss = { restoring = null },
    )
  }

  // Revealed secrets don't wait around: not in the background, behind the lock screen, or off screen.
  LifecycleEventEffect(Lifecycle.Event.ON_STOP) { vm.secrets.hide() }
  DisposableEffect(vm) { onDispose { vm.secrets.hide() } }

  fun copy(label: String, value: String) {
    vm.copy(label, value)
    view.performHapticFeedback(HapticFeedbackConstants.CONFIRM)
  }

  var attachment by rememberSaveable { mutableIntStateOf(0) }
  val createDocument =
    rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("application/octet-stream")) { uri ->
      if (uri != null) vm.save(attachment, uri)
    }

  Page(
    current?.title ?: title,
    loader,
    subtitle = type?.label,
    onBack = onBack,
    floating = {
      if (current != null && type != null) {
        HorizontalFloatingToolbar(expanded = true) {
          SecretActions(
            type,
            secrets,
            onToggle = {
              view.performHapticFeedback(HapticFeedbackConstants.CONTEXT_CLICK)
              if (secrets.secret == null) vm.secrets.reveal() else vm.secrets.hide()
            },
            onCopy = {
              vm.secrets.borrow { secret ->
                val value = secret.primary
                if (value != null) copy(type.primary.orEmpty(), value) else vm.tell("No ${type.primary} is saved here.")
              }
            },
          )
          IconButton(onClick = vm::openShare) { Icon(Icons.Filled.Share, contentDescription = "Share link") }
          if (atLeast(current.permission, "editor") && type != CredentialType.Other) {
            IconButton(onClick = { onEdit(current) }) { Icon(Icons.Filled.Edit, contentDescription = "Edit") }
          }
          if (atLeast(current.permission, "manager")) {
            IconButton(onClick = { confirmDelete = true }) { Icon(Icons.Filled.Delete, contentDescription = "Delete") }
          }
        }
      }
    },
  ) { (credential, versions) ->
    val kind = credentialType(credential.type)
    if (credential.needsRotation) {
      item { Text("Needs rotation", color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.labelLarge) }
    }
    credential.rotateBy?.let { item { Text("Rotate by ${formatDate(it)}") } }
    credential.url?.let { item { ValueRow(kind.urlLabel, it, ::copy) } }
    credential.username?.let { item { ValueRow("Username", it, ::copy) } }
    if (credential.tags.isNotEmpty()) item { ValueRow("Tags", credential.tags.joinToString(", "), onCopy = null) }

    secrets.error?.let { item { ErrorText(it) } }
    secrets.secret?.let { secret ->
      item { SectionTitle("Secrets") }
      secret.password?.takeIf { it.isNotEmpty() }?.let { item { ValueRow("Password", it, ::copy, masked = true) } }
      secrets.code?.let { item { CodeRow(it, ::copy) } }
      secret.apiKey?.takeIf { it.isNotEmpty() }?.let { item { ValueRow("API key", it, ::copy, masked = true) } }
      secret.privateKey?.takeIf { it.isNotEmpty() }?.let { item { ValueRow("Private key", it, ::copy, code = true) } }
      secret.env?.takeIf { it.isNotEmpty() }?.let { item { ValueRow("Environment", it, ::copy, code = true) } }
      itemsIndexed(secret.fields) { _, field -> ValueRow(field.label, field.value, ::copy, masked = true) }
      secret.notes?.takeIf { it.isNotEmpty() }?.let { item { ValueRow("Notes", it, ::copy) } }
      item { Text("Hidden again in a minute. This view was logged.", style = MaterialTheme.typography.bodySmall) }
    }

    if (credential.attachments.isNotEmpty()) item { SectionTitle("Attachments") }
    itemsIndexed(credential.attachments) { index, file ->
      CardRow(
        file.name,
        "${(file.size + 1023) / 1024} KB",
        trailing = {
          IconButton(
            onClick = {
              attachment = index
              createDocument.launch(file.name)
            }
          ) {
            Icon(painterResource(R.drawable.ic_download), contentDescription = "Save ${file.name}")
          }
        },
      )
    }
    if (versions.isNotEmpty()) item { SectionTitle("Previous versions") }
    items(versions, key = { it.id }) { version ->
      CardRow(
        formatDateTime(version.createdAt),
        "Replaced",
        trailing = { TextButton(onClick = { restoring = version }) { Text("Restore") } },
      )
    }
    item {
      Text(
        "Updated ${formatDate(credential.updatedAt)}",
        style = MaterialTheme.typography.bodySmall,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
        modifier = Modifier.padding(4.dp),
      )
    }
  }
}

/** Copy the main secret without showing it, or reveal everything. */
@Composable
private fun SecretActions(type: CredentialType, state: SecretSession.State, onToggle: () -> Unit, onCopy: () -> Unit) {
  val shown = state.secret != null
  val primary = type.primary
  if (primary == null) {
    Button(onClick = onToggle, enabled = !state.busy) {
      if (state.busy) LoadingIndicator() else Text(if (shown) "Hide" else "Reveal")
    }
    return
  }
  SplitButtonLayout(
    leadingButton = {
      SplitButtonDefaults.LeadingButton(onClick = onCopy, modifier = Modifier.semantics { contentDescription = "Copy $primary" }) {
        Icon(painterResource(R.drawable.ic_copy), contentDescription = null, modifier = Modifier.padding(end = 8.dp))
        Text("Copy")
      }
    },
    trailingButton = {
      SplitButtonDefaults.TrailingButton(checked = shown, onCheckedChange = { onToggle() }, enabled = !state.busy) {
        if (state.busy) {
          LoadingIndicator(Modifier.size(SplitButtonDefaults.TrailingIconSize))
        } else {
          Icon(
            painterResource(if (shown) R.drawable.ic_visibility_off else R.drawable.ic_visibility),
            contentDescription = if (shown) "Hide secrets" else "Reveal secrets",
          )
        }
      }
    },
  )
}

@Composable
private fun ValueRow(
  label: String,
  value: String,
  onCopy: ((String, String) -> Unit)?,
  masked: Boolean = false,
  code: Boolean = false,
) {
  var shown by remember(value) { mutableStateOf(!masked) }
  CardRow(
    if (shown) value else MASK,
    label,
    trailing = {
      Row {
        if (masked) {
          IconButton(onClick = { shown = !shown }) {
            Icon(
              painterResource(if (shown) R.drawable.ic_visibility_off else R.drawable.ic_visibility),
              contentDescription = if (shown) "Hide $label" else "Show $label",
            )
          }
        }
        if (onCopy != null) {
          IconButton(onClick = { onCopy(label, value) }) {
            Icon(painterResource(R.drawable.ic_copy), contentDescription = "Copy $label")
          }
        }
      }
    },
    monospace = code,
  )
}

/** The current one-time code, with a wave that runs down as it expires. */
@Composable
private fun CodeRow(code: SecretSession.Code, onCopy: (String, String) -> Unit) {
  val now by
    produceState(SystemClock.elapsedRealtime(), code) {
      while (true) {
        value = SystemClock.elapsedRealtime()
        delay(200)
      }
    }
  Column {
    ValueRow("One-time code", code.value, onCopy)
    LinearWavyProgressIndicator(
      progress = { ((code.expiresAt - now) / TOTP_PERIOD_MILLIS).coerceIn(0f, 1f) },
      modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp),
    )
  }
}
