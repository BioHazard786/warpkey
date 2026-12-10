package com.biohazard786.warpkey.ui.admin

import android.util.Patterns
import android.widget.Toast
import androidx.annotation.DrawableRes
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.FabPosition
import androidx.compose.material3.FloatingActionButtonDefaults
import androidx.compose.material3.LoadingIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.MediumFloatingActionButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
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
import com.biohazard786.warpkey.App
import com.biohazard786.warpkey.R
import com.biohazard786.warpkey.data.ApiException
import com.biohazard786.warpkey.data.AuditEntry
import com.biohazard786.warpkey.data.InviteLink
import com.biohazard786.warpkey.data.Loader
import com.biohazard786.warpkey.data.Member
import com.biohazard786.warpkey.data.Team
import com.biohazard786.warpkey.data.WarpkeyApi
import com.biohazard786.warpkey.ui.ConnectedChoice
import com.biohazard786.warpkey.ui.EmptyState
import com.biohazard786.warpkey.ui.ErrorText
import com.biohazard786.warpkey.ui.Glyph
import com.biohazard786.warpkey.ui.IconAction
import com.biohazard786.warpkey.ui.ListRow
import com.biohazard786.warpkey.ui.Page
import com.biohazard786.warpkey.ui.ShapeAvatar
import com.biohazard786.warpkey.ui.group
import com.biohazard786.warpkey.ui.vault.ConfirmDialog
import com.biohazard786.warpkey.ui.vault.formatDateTime
import com.biohazard786.warpkey.ui.vault.offer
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
    "access.expired" to "time-bound access ended",
    "access.project.remove" to "removed a project member",
    "access.project.set" to "changed project access",
    "auth.device_sign_in" to "signed in on a device",
    "credential.create" to "created a credential",
    "credential.delete" to "deleted a credential",
    "credential.download" to "downloaded a file",
    "credential.import" to "imported credentials",
    "credential.restore" to "restored a version",
    "credential.reveal" to "revealed a credential",
    "credential.totp" to "viewed a one-time code",
    "credential.update" to "updated a credential",
    "member.exposure_flag" to "flagged a member's exposed credentials",
    "member.invite" to "invited a member",
    "member.link_revoke" to "revoked a link",
    "member.offboard" to "offboarded a member",
    "member.reset_link" to "created a reset link",
    "member.role_change" to "changed a role",
    "request.create" to "asked a client for a secret",
    "request.fulfilled" to "a client sent a secret",
    "request.revoke" to "cancelled a secret request",
    "share.create" to "created a share link",
    "share.pin_failed" to "entered a wrong share PIN",
    "share.view" to "opened a share link",
    "project.archive" to "archived a project",
    "project.create" to "created a project",
    "project.unarchive" to "restored a project",
    "project.update" to "edited a project",
    "settings.update" to "changed workspace settings",
  )

private val ROLE_ORDER = listOf("owner", "admin", "member")
private val TIME = DateTimeFormatter.ofLocalizedTime(FormatStyle.SHORT).withZone(ZoneId.systemDefault())
private val DAY = DateTimeFormatter.ofLocalizedDate(FormatStyle.FULL).withZone(ZoneId.systemDefault())

internal fun String.titleCase() = replaceFirstChar(Char::uppercase)

private val RANK = mapOf("member" to 0, "admin" to 1, "owner" to 2)

/** Whether [actor] may manage [target]: only someone strictly above them. Mirrors outranks() in roles.ts. */
fun outranks(actor: String?, target: String?): Boolean = (RANK[actor] ?: 0) > (RANK[target] ?: 0)

/** A link that works once: shown until dismissed, as it can't be fetched again. */
private class ShownLink(val title: String, val url: String, val note: String)

/** Everyone on this server and the invites still waiting. Admins only: the server refuses anyone else. */
@Composable
fun MembersScreen(app: App, api: WarpkeyApi, loader: Loader<Team>, role: String?) {
  val owner = role == "owner"
  var inviting by remember { mutableStateOf(false) }
  var acting by remember { mutableStateOf<Member?>(null) }
  var offboarding by remember { mutableStateOf<Member?>(null) }
  var shown by remember { mutableStateOf<ShownLink?>(null) }
  val scope = rememberCoroutineScope()
  val context = LocalContext.current

  if (inviting) {
    InviteDialog(api, owner, onDismiss = { inviting = false }) { email, link ->
      inviting = false
      loader.refresh()
      shown = ShownLink("Invite link", link.url, "Send it to $email. It works once, for that address, until ${formatDateTime(link.expiresAt)}.")
    }
  }
  acting?.let { member ->
    MemberDialog(
      member,
      owner,
      onDismiss = { acting = null },
      onRole = { loader.change { api.changeRole(member.id, it) } },
      onReset = {
        scope.launch {
          try {
            val link = api.resetLink(member.id)
            loader.refresh()
            shown =
              ShownLink(
                "Password reset link",
                link.url,
                "Send it to ${member.name}. It works until ${formatDateTime(link.expiresAt)} and signs out their other sessions when used.",
              )
          } catch (e: ApiException) {
            Toast.makeText(context, e.message, Toast.LENGTH_LONG).show()
          }
        }
      },
      onOffboard = { offboarding = member },
    )
  }
  offboarding?.let { member ->
    ConfirmDialog(
      "Offboard ${member.name}?",
      "They'll be signed out everywhere and can't sign in again. Remember to rotate any credentials they had access to.",
      "Offboard",
      onConfirm = { loader.change { api.offboard(member.id) } },
      onDismiss = { offboarding = null },
      icon = R.drawable.ic_logout,
    )
  }
  shown?.let { link -> LinkDialog(app, link) { shown = null } }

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
        onClick = { acting = member }.takeIf { !member.banned && outranks(role, member.role) },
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
        "$kind · expires ${formatDateTime(link.expiresAt)}",
        leading = { Glyph(R.drawable.ic_schedule) },
        // Only the owner may take back an admin invite, as only the owner may make one.
        trailing =
          if (link.role == "admin" && !owner) {
            null
          } else {
            { IconAction(R.drawable.ic_delete, "Revoke link to ${link.email}") { loader.change { api.revokeLink(link.id) } } }
          },
      )
    }
  }
}

private class MemberAction(@DrawableRes val icon: Int, val label: String, val danger: Boolean = false, val run: () -> Unit)

/** What can be done to one member; offered only to someone who outranks them. */
@Composable
private fun MemberDialog(
  member: Member,
  owner: Boolean,
  onDismiss: () -> Unit,
  onRole: (String) -> Unit,
  onReset: () -> Unit,
  onOffboard: () -> Unit,
) {
  // Members who only sign in with Google or GitHub have no password to reset.
  val hasPassword = member.methods.isEmpty() || "password" in member.methods
  val next = if (member.role == "admin") "member" else "admin"
  val actions =
    listOfNotNull(
      MemberAction(R.drawable.ic_person, "Make $next") { onRole(next) }.takeIf { owner },
      MemberAction(R.drawable.ic_password, "Create password reset link", run = onReset).takeIf { hasPassword },
      MemberAction(R.drawable.ic_logout, "Offboard", danger = true, run = onOffboard),
    )
  AlertDialog(
    onDismissRequest = onDismiss,
    title = { Text(member.name) },
    text = {
      Column {
        Text(member.email, color = MaterialTheme.colorScheme.onSurfaceVariant)
        for (action in actions) {
          TextButton(
            onClick = {
              onDismiss()
              action.run()
            },
            modifier = Modifier.fillMaxWidth().padding(top = 8.dp),
          ) {
            val tint = if (action.danger) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.primary
            Glyph(action.icon, tint = tint)
            Text(action.label, color = tint, modifier = Modifier.weight(1f).padding(start = 12.dp))
          }
        }
      }
    },
    confirmButton = { TextButton(onClick = onDismiss) { Text("Close") } },
  )
}

/** Asks for an email (and, for the owner, a role), then hands back the one-time link. */
@Composable
private fun InviteDialog(api: WarpkeyApi, owner: Boolean, onDismiss: () -> Unit, onCreated: (String, InviteLink) -> Unit) {
  val scope = rememberCoroutineScope()
  var email by remember { mutableStateOf("") }
  var role by remember { mutableStateOf("member") }
  var busy by remember { mutableStateOf(false) }
  var error by remember { mutableStateOf<String?>(null) }
  val create: () -> Unit = {
    val address = email.trim()
    if (!Patterns.EMAIL_ADDRESS.matcher(address).matches()) {
      error = "Enter an email address."
    } else {
      busy = true
      error = null
      scope.launch {
        try {
          onCreated(address, api.invite(address, role))
        } catch (e: ApiException) {
          error = e.message
        } finally {
          busy = false
        }
      }
    }
  }
  AlertDialog(
    onDismissRequest = { if (!busy) onDismiss() },
    icon = { Glyph(R.drawable.ic_group) },
    title = { Text("Invite someone") },
    text = {
      Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text("You'll get a one-time link to send them. No email is sent.")
        OutlinedTextField(
          email,
          { email = it },
          label = { Text("Email") },
          singleLine = true,
          enabled = !busy,
          keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email, autoCorrectEnabled = false),
          modifier = Modifier.fillMaxWidth(),
        )
        // Only the owner can make admins.
        if (owner) {
          Text("Role", style = MaterialTheme.typography.labelLarge)
          ConnectedChoice(listOf("member", "admin"), role, { it.titleCase() }, { role = it }, enabled = !busy)
        }
        ErrorText(error)
      }
    },
    confirmButton = {
      TextButton(onClick = create, enabled = !busy) { if (busy) LoadingIndicator(Modifier.size(24.dp)) else Text("Create link") }
    },
    dismissButton = { TextButton(onClick = onDismiss, enabled = !busy) { Text("Cancel") } },
  )
}

@Composable
private fun LinkDialog(app: App, link: ShownLink, onDone: () -> Unit) {
  val context = LocalContext.current
  AlertDialog(
    // It can't be shown again, so a stray tap outside mustn't throw it away.
    onDismissRequest = {},
    icon = { Glyph(R.drawable.ic_link) },
    title = { Text(link.title) },
    text = {
      Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        SelectionContainer {
          Text(
            link.url,
            fontFamily = FontFamily.Monospace,
            style = MaterialTheme.typography.bodySmall,
            modifier = Modifier.background(MaterialTheme.colorScheme.surfaceContainerHighest, MaterialTheme.shapes.medium).padding(12.dp),
          )
        }
        Text(link.note)
      }
    },
    confirmButton = {
      TextButton(onClick = { app.clipboard.copy(link.title, link.url) }) { Text("Copy") }
      TextButton(onClick = { context.offer(link.url, "Send ${link.title.lowercase()}") }) { Text("Send") }
    },
    dismissButton = { TextButton(onClick = onDone) { Text("Done") } },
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
        val who =
          entry.actorName
            ?: when (entry.action) {
              "access.expired" -> "Warpkey"
              "request.fulfilled" -> "Client"
              else -> "Someone"
            }
        // No IP: a full IPv6 address wraps over several lines and says little on a phone.
        ListRow(
          shapes,
          who,
          (ACTIONS[entry.action] ?: entry.action).titleCase(),
          // Seeded like the Members list, so a person looks the same in both.
          leading = { ShapeAvatar(who, entry.actorId ?: who) },
          trailing = {
            Text(TIME.format(Instant.parse(entry.createdAt)), style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
          },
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
