package dev.warpkey.ui.admin

import android.util.Patterns
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.LoadingIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.FabPosition
import androidx.compose.material3.FloatingActionButtonDefaults
import androidx.compose.material3.MediumFloatingActionButton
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
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import dev.warpkey.App
import dev.warpkey.R
import dev.warpkey.data.ApiException
import dev.warpkey.data.AuditEntry
import dev.warpkey.data.Loader
import dev.warpkey.data.Team
import dev.warpkey.data.WarpkeyApi
import dev.warpkey.ui.ConnectedChoice
import dev.warpkey.ui.EmptyState
import dev.warpkey.ui.ErrorText
import dev.warpkey.ui.Glyph
import dev.warpkey.ui.ListRow
import dev.warpkey.ui.Page
import dev.warpkey.ui.ShapeAvatar
import dev.warpkey.ui.group
import dev.warpkey.ui.vault.formatDate
import dev.warpkey.ui.vault.offer
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import kotlinx.coroutines.launch

// Mirrors ACTION_LABELS in the web app's activity-feed.tsx.
private val ACTIONS =
  mapOf(
    "access.credential.grant" to "shared a credential",
    "access.credential.revoke" to "revoked credential access",
    "access.project.remove" to "removed a project member",
    "access.project.set" to "changed project access",
    "credential.create" to "created a credential",
    "credential.delete" to "deleted a credential",
    "credential.download" to "downloaded a file",
    "credential.import" to "imported credentials",
    "credential.restore" to "restored a version",
    "credential.reveal" to "revealed a credential",
    "credential.totp" to "viewed a one-time code",
    "credential.update" to "updated a credential",
    "member.invite" to "invited a member",
    "member.link_revoke" to "revoked a link",
    "member.offboard" to "offboarded a member",
    "member.reset_link" to "created a reset link",
    "member.role_change" to "changed a role",
    "share.create" to "created a share link",
    "share.view" to "opened a share link",
    "project.archive" to "archived a project",
    "project.create" to "created a project",
    "project.unarchive" to "restored a project",
    "project.update" to "edited a project",
  )

private val ROLE_ORDER = listOf("owner", "admin", "member")
private val TIME = DateTimeFormatter.ofLocalizedTime(FormatStyle.SHORT).withZone(ZoneId.systemDefault())
private val DAY = DateTimeFormatter.ofLocalizedDate(FormatStyle.FULL).withZone(ZoneId.systemDefault())

private fun String.titleCase() = replaceFirstChar(Char::uppercase)

/** Everyone on this server and the invites still waiting. Admins only: the server refuses anyone else. */
@Composable
fun MembersScreen(app: App, api: WarpkeyApi, loader: Loader<Team>) {
  var inviting by remember { mutableStateOf(false) }
  if (inviting) InviteDialog(app, api, onDone = { inviting = false }, onCreated = loader::refresh)
  Page(
    "Members",
    loader,
    floatingPosition = FabPosition.End,
    floating = {
      MediumFloatingActionButton(onClick = { inviting = true }) {
        Glyph(R.drawable.ic_add, "Invite someone", Modifier.size(FloatingActionButtonDefaults.MediumIconSize))
      }
    },
  ) { team ->
    val members = team.members.sortedWith(compareBy({ ROLE_ORDER.indexOf(it.role) }, { it.name.lowercase() }))
    group(if (members.size == 1) "1 member" else "${members.size} members", members, key = { it.id }) { member, shapes ->
      ListRow(
        shapes,
        member.name,
        member.email,
        leading = { ShapeAvatar(member.name, member.id) },
        trailing = {
          Text(
            if (member.banned) "Offboarded" else member.role.titleCase(),
            style = MaterialTheme.typography.labelLarge,
            color = if (member.role == "member") MaterialTheme.colorScheme.onSurfaceVariant else MaterialTheme.colorScheme.primary,
          )
        },
      )
    }
    group("Pending", team.links, key = { it.id }) { link, shapes ->
      val kind = if (link.type == "invite") "Invite as ${link.role.orEmpty().ifEmpty { "member" }}" else "Password reset"
      ListRow(
        shapes,
        link.email,
        "$kind · expires ${formatDate(link.expiresAt)}",
        leading = { Glyph(R.drawable.ic_schedule) },
      )
    }
  }
}

/** Asks for an email and role, then shows the invite link once so it can be sent. */
@Composable
private fun InviteDialog(app: App, api: WarpkeyApi, onDone: () -> Unit, onCreated: () -> Unit) {
  val context = LocalContext.current
  val scope = rememberCoroutineScope()
  var email by remember { mutableStateOf("") }
  var role by remember { mutableStateOf("member") }
  var busy by remember { mutableStateOf(false) }
  var error by remember { mutableStateOf<String?>(null) }
  var link by remember { mutableStateOf<String?>(null) }
  val create: () -> Unit = {
    if (!Patterns.EMAIL_ADDRESS.matcher(email.trim()).matches()) {
      error = "Enter an email address."
    } else {
      busy = true
      error = null
      scope.launch {
        try {
          link = api.invite(email.trim(), role).url
          onCreated()
        } catch (e: ApiException) {
          error = e.message
        } finally {
          busy = false
        }
      }
    }
  }
  AlertDialog(
    // A finished link can't be shown again, so a stray tap outside mustn't throw it away.
    onDismissRequest = { if (link == null && !busy) onDone() },
    icon = { Glyph(R.drawable.ic_group) },
    title = { Text("Invite someone") },
    text = {
      Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        val shown = link
        if (shown == null) {
          OutlinedTextField(
            email,
            { email = it },
            label = { Text("Email") },
            singleLine = true,
            enabled = !busy,
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email, autoCorrectEnabled = false),
            modifier = Modifier.fillMaxWidth(),
          )
          Text("Role", style = MaterialTheme.typography.labelLarge)
          ConnectedChoice(listOf("member", "admin"), role, { it.titleCase() }, { role = it }, enabled = !busy)
          ErrorText(error)
        } else {
          SelectionContainer {
            Text(
              shown,
              fontFamily = FontFamily.Monospace,
              style = MaterialTheme.typography.bodySmall,
              modifier = Modifier.background(MaterialTheme.colorScheme.surfaceContainerHighest, MaterialTheme.shapes.medium).padding(12.dp),
            )
          }
          Text("Send it to $email. It works once, for that address, for 72 hours.")
        }
      }
    },
    confirmButton = {
      val shown = link
      if (shown == null) {
        TextButton(onClick = create, enabled = !busy) {
          if (busy) LoadingIndicator(Modifier.size(24.dp)) else Text("Create link")
        }
      } else {
        TextButton(onClick = { app.clipboard.copy("Invite link", shown) }) { Text("Copy") }
        TextButton(onClick = { context.offer(shown, "Send invite link") }) { Text("Send") }
      }
    },
    dismissButton = { TextButton(onClick = onDone, enabled = !busy) { Text(if (link == null) "Cancel" else "Done") } },
  )
}

/** The audit log, newest first, a day per group. Admins only. */
@Composable
fun ActivityScreen(api: WarpkeyApi, loader: Loader<List<AuditEntry>>) {
  val scope = rememberCoroutineScope()
  val latest by loader.state.collectAsStateWithLifecycle()
  // Pages past the first; a refresh starts over from the newest, so no gap opens between them.
  var older by remember(latest.data) { mutableStateOf(emptyList<AuditEntry>()) }
  var more by remember(latest.data) { mutableStateOf(true) }
  var busy by remember { mutableStateOf(false) }
  Page("Activity", loader) { first ->
    val entries = first + older
    if (entries.isEmpty()) item(key = "empty") { EmptyState(R.drawable.ic_history, "Nothing yet", "Sign-ins, reveals and changes show up here.") }
    for ((day, rows) in entries.groupBy { DAY.format(Instant.parse(it.createdAt)) }) {
      group(day, rows, key = { it.id }) { entry, shapes ->
        val who = entry.actorName ?: "Someone"
        ListRow(
          shapes,
          "$who ${ACTIONS[entry.action] ?: entry.action}",
          listOfNotNull(TIME.format(Instant.parse(entry.createdAt)), entry.ip).joinToString(" · "),
          // Seeded like the Members list, so a person looks the same in both.
          leading = { ShapeAvatar(who, entry.actorId ?: who) },
        )
      }
    }
    // The server sends 50 at a time; a short page was the last one.
    if (more && first.size >= PAGE) {
      item(key = "more") {
        OutlinedButton(
          onClick = {
            busy = true
            scope.launch {
              try {
                val next = api.audit(before = entries.last().id)
                older = older + next
                more = next.size >= PAGE
              } catch (_: ApiException) {
                // The button stays; another tap tries again.
              } finally {
                busy = false
              }
            }
          },
          enabled = !busy,
          modifier = Modifier.fillMaxWidth().padding(top = 16.dp),
        ) {
          if (busy) LoadingIndicator(Modifier.size(24.dp).align(Alignment.CenterVertically)) else Text("Load older")
        }
      }
    }
  }
}

private const val PAGE = 50
