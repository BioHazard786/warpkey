package com.biohazard786.warpkey.ui.vault

import android.os.SystemClock
import android.view.HapticFeedbackConstants
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.annotation.DrawableRes
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Button
import androidx.compose.material3.CircularWavyProgressIndicator
import androidx.compose.material3.FloatingToolbarDefaults
import androidx.compose.material3.HorizontalFloatingToolbar
import androidx.compose.material3.ListItemDefaults
import androidx.compose.material3.ListItemShapes
import androidx.compose.material3.LoadingIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SplitButtonDefaults
import androidx.compose.material3.SplitButtonLayout
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.biohazard786.warpkey.R
import com.biohazard786.warpkey.data.Credential
import com.biohazard786.warpkey.data.CredentialDetail
import com.biohazard786.warpkey.data.CredentialType
import com.biohazard786.warpkey.data.Loader
import com.biohazard786.warpkey.data.SecretSession
import com.biohazard786.warpkey.data.Version
import com.biohazard786.warpkey.data.atLeast
import com.biohazard786.warpkey.data.credentialType
import com.biohazard786.warpkey.ui.ErrorText
import com.biohazard786.warpkey.ui.errorRowColors
import com.biohazard786.warpkey.ui.Glyph
import com.biohazard786.warpkey.ui.IconAction
import com.biohazard786.warpkey.ui.IconBadge
import com.biohazard786.warpkey.ui.ListRow
import com.biohazard786.warpkey.ui.Page
import com.biohazard786.warpkey.ui.group
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import kotlinx.coroutines.delay

private const val TOTP_PERIOD_MILLIS = 30_000f
private const val MASK = "••••••••••"

private val DATE = DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM).withZone(ZoneId.systemDefault())
private val DATE_TIME = DateTimeFormatter.ofLocalizedDateTime(FormatStyle.MEDIUM, FormatStyle.SHORT).withZone(ZoneId.systemDefault())

fun formatDate(iso: String): String = DATE.format(Instant.parse(iso))

fun formatDateTime(iso: String): String = DATE_TIME.format(Instant.parse(iso))

/** One labelled value on the page. Not a data class: [value] may be a secret. */
private class Field(
  val label: String,
  val value: String,
  @DrawableRes val icon: Int,
  val masked: Boolean = false,
  val code: Boolean = false,
  val copyable: Boolean = true,
)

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
        icon = R.drawable.ic_delete,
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
      icon = R.drawable.ic_history,
    )
  }

  // Revealed secrets don't wait around: not in the background, behind the lock screen, or off screen.
  LifecycleEventEffect(Lifecycle.Event.ON_STOP) { vm.secrets.hide() }
  DisposableEffect(vm) { onDispose { vm.secrets.hide() } }

  val copy: (String, String) -> Unit = { label, value ->
    vm.copy(label, value)
    view.performHapticFeedback(HapticFeedbackConstants.CONFIRM)
  }
  val toggle = {
    view.performHapticFeedback(HapticFeedbackConstants.CONTEXT_CLICK)
    if (secrets.secret == null) vm.secrets.reveal() else vm.secrets.hide()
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
        HorizontalFloatingToolbar(expanded = true, colors = FloatingToolbarDefaults.vibrantFloatingToolbarColors()) {
          SecretActions(
            type,
            secrets,
            onToggle = toggle,
            onCopy = {
              vm.secrets.borrow { secret ->
                val value = secret.primary
                if (value != null) copy(type.primary.orEmpty(), value) else vm.tell("No ${type.primary} is saved here.")
              }
            },
          )
          IconAction(R.drawable.ic_share, "Share link", onClick = vm::openShare)
          if (atLeast(current.permission, "editor") && type != CredentialType.Other) {
            IconAction(R.drawable.ic_edit, "Edit") { onEdit(current) }
          }
          if (atLeast(current.permission, "manager")) {
            IconAction(R.drawable.ic_delete, "Delete") { confirmDelete = true }
          }
        }
      }
    },
  ) { (credential, versions) ->
    val kind = credentialType(credential.type)
    if (credential.needsRotation || credential.rotateBy != null) {
      // The server flags it daily; a date that has passed since is due already.
      val due = credential.needsRotation || credential.rotateBy?.let { Instant.parse(it).isBefore(Instant.now()) } == true
      item(key = "rotation") {
        ListRow(
          ListItemDefaults.segmentedShapes(0, 1),
          if (due) "Needs rotation" else "Rotation scheduled",
          credential.rotateBy?.let { "Rotate by ${formatDate(it)}" },
          leading = { Glyph(if (due) R.drawable.ic_warning else R.drawable.ic_schedule) },
          colors =
            if (due) {
              errorRowColors()
            } else {
              ListItemDefaults.segmentedColors(containerColor = MaterialTheme.colorScheme.tertiaryContainer)
            },
        )
      }
    }

    val details =
      listOfNotNull(
        credential.url?.let { Field(kind.urlLabel, it, R.drawable.ic_language) },
        credential.username?.let { Field("Username", it, R.drawable.ic_person) },
        credential.tags.takeIf { it.isNotEmpty() }?.let { Field("Tags", it.joinToString(", "), R.drawable.ic_sell, copyable = false) },
      )
    group("Details", details) { field, shapes -> FieldRow(shapes, field, copy) }

    secrets.error?.let { item(key = "secret-error") { ErrorText(it) } }
    val secret = secrets.secret
    if (secret == null) {
      group("Secrets", listOf(Unit)) { _, shapes ->
        ListRow(
          shapes,
          "Hidden",
          "Tap to reveal. Each view is logged.",
          onClick = { if (!secrets.busy) toggle() },
          leading = { IconBadge(R.drawable.ic_lock) },
          trailing = { if (secrets.busy) LoadingIndicator(Modifier.size(32.dp)) else Glyph(R.drawable.ic_visibility) },
        )
      }
    } else {
      val fields =
        listOfNotNull(
          secret.password?.takeIf { it.isNotEmpty() }?.let { Field("Password", it, R.drawable.ic_password, masked = true) },
          secret.apiKey?.takeIf { it.isNotEmpty() }?.let { Field("API key", it, R.drawable.ic_api, masked = true) },
          secret.privateKey?.takeIf { it.isNotEmpty() }?.let { Field("Private key", it, R.drawable.ic_key, code = true) },
          secret.env?.takeIf { it.isNotEmpty() }?.let { Field("Environment", it, R.drawable.ic_data_object, code = true) },
        ) +
          secret.fields.map { Field(it.label, it.value, R.drawable.ic_key, masked = true) } +
          listOfNotNull(secret.notes?.takeIf { it.isNotEmpty() }?.let { Field("Notes", it, R.drawable.ic_sticky_note_2) })
      // The code sits with the secrets, second when there's a password (as in the web app).
      val rows: List<Any> = secrets.code?.let { code -> fields.toMutableList<Any>().apply { add(minOf(1, size), code) } } ?: fields
      group("Secrets", rows) { row, shapes ->
        when (row) {
          is SecretSession.Code -> CodeRow(shapes, row, copy)
          is Field -> FieldRow(shapes, row, copy)
        }
      }
      item(key = "secret-note") {
        Text(
          "Hidden again in a minute. This view was logged.",
          style = MaterialTheme.typography.bodySmall,
          color = MaterialTheme.colorScheme.onSurfaceVariant,
          modifier = Modifier.padding(start = 16.dp, top = 8.dp),
        )
      }
    }

    group("Attachments", credential.attachments.withIndex().toList()) { (index, file), shapes ->
      ListRow(
        shapes,
        file.name,
        "${(file.size + 1023) / 1024} KB",
        leading = { Glyph(R.drawable.ic_attach_file) },
        trailing = {
          IconAction(R.drawable.ic_download, "Save ${file.name}") {
            attachment = index
            createDocument.launch(file.name)
          }
        },
      )
    }
    group("Previous versions", versions, key = { it.id }) { version, shapes ->
      ListRow(
        shapes,
        formatDateTime(version.createdAt),
        "Replaced",
        leading = { Glyph(R.drawable.ic_history) },
        trailing = { TextButton(onClick = { restoring = version }) { Text("Restore") } },
      )
    }
    item(key = "updated") {
      Text(
        "Updated ${formatDate(credential.updatedAt)}",
        style = MaterialTheme.typography.bodySmall,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
        modifier = Modifier.padding(start = 16.dp, top = 24.dp),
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
      if (state.busy) LoadingIndicator(Modifier.size(24.dp)) else Text(if (shown) "Hide" else "Reveal")
    }
    return
  }
  SplitButtonLayout(
    leadingButton = {
      SplitButtonDefaults.LeadingButton(onClick = onCopy, modifier = Modifier.semantics { contentDescription = "Copy $primary" }) {
        Glyph(R.drawable.ic_content_copy, modifier = Modifier.padding(end = 8.dp).size(SplitButtonDefaults.LeadingIconSize))
        Text("Copy")
      }
    },
    trailingButton = {
      SplitButtonDefaults.TrailingButton(checked = shown, onCheckedChange = { onToggle() }, enabled = !state.busy) {
        if (state.busy) {
          LoadingIndicator(Modifier.size(SplitButtonDefaults.TrailingIconSize))
        } else {
          Glyph(
            if (shown) R.drawable.ic_visibility_off else R.drawable.ic_visibility,
            if (shown) "Hide secrets" else "Reveal secrets",
            Modifier.size(SplitButtonDefaults.TrailingIconSize),
          )
        }
      }
    },
  )
}

@Composable
private fun FieldRow(shapes: ListItemShapes, field: Field, onCopy: (String, String) -> Unit) {
  var shown by remember(field.value) { mutableStateOf(!field.masked) }
  ListRow(
    shapes,
    if (shown) field.value else MASK,
    overline = field.label,
    leading = { Glyph(field.icon) },
    trailing = {
      Row {
        if (field.masked) {
          IconAction(
            if (shown) R.drawable.ic_visibility_off else R.drawable.ic_visibility,
            if (shown) "Hide ${field.label}" else "Show ${field.label}",
          ) {
            shown = !shown
          }
        }
        if (field.copyable) IconAction(R.drawable.ic_content_copy, "Copy ${field.label}") { onCopy(field.label, field.value) }
      }
    },
    monospace = field.code || field.masked,
  )
}

/** The current one-time code, with a wavy ring that runs down as it expires. */
@Composable
private fun CodeRow(shapes: ListItemShapes, code: SecretSession.Code, onCopy: (String, String) -> Unit) {
  val now by
    produceState(SystemClock.elapsedRealtime(), code) {
      while (true) {
        value = SystemClock.elapsedRealtime()
        delay(200)
      }
    }
  ListRow(
    shapes,
    code.value.chunked(3).joinToString(" "),
    overline = "One-time code",
    // Read in the lambda, so the ticking clock only redraws the ring.
    leading = { CircularWavyProgressIndicator(progress = { ((code.expiresAt - now) / TOTP_PERIOD_MILLIS).coerceIn(0f, 1f) }, Modifier.size(28.dp)) },
    trailing = { IconAction(R.drawable.ic_content_copy, "Copy one-time code") { onCopy("One-time code", code.value) } },
    // Big and thin: the digits are what people read here.
    titleStyle = MaterialTheme.typography.displaySmall,
  )
}
