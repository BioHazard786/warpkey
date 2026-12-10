package com.biohazard786.warpkey.ui.admin

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ListItemShapes
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.biohazard786.warpkey.R
import com.biohazard786.warpkey.data.AccessDetail
import com.biohazard786.warpkey.data.Credential
import com.biohazard786.warpkey.data.Loader
import com.biohazard786.warpkey.data.Person
import com.biohazard786.warpkey.data.ProjectMember
import com.biohazard786.warpkey.data.WarpkeyApi
import com.biohazard786.warpkey.ui.ConnectedChoice
import com.biohazard786.warpkey.ui.Glyph
import com.biohazard786.warpkey.ui.IconAction
import com.biohazard786.warpkey.ui.IconBadge
import com.biohazard786.warpkey.ui.ListRow
import com.biohazard786.warpkey.ui.Page
import com.biohazard786.warpkey.ui.ShapeAvatar
import com.biohazard786.warpkey.ui.group
import com.biohazard786.warpkey.ui.vault.formatDate
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope

data class AccessData(val detail: AccessDetail, val credentials: List<Credential>)

/** Who has access, plus the project's credentials to offer for sharing. */
suspend fun WarpkeyApi.accessData(projectId: String): AccessData = coroutineScope {
  val access = async { projectAccess(projectId) }
  val project = async { project(projectId) }
  AccessData(access.await(), project.await().credentials)
}

private val PROJECT_ROLES = listOf("viewer", "editor", "manager")
private val GRANTS = listOf("viewer", "editor")

private fun grantLabel(permission: String) = if (permission == "editor") "Can edit" else "Can view"

private typealias RowSlot = @Composable (ListItemShapes) -> Unit

private sealed interface AccessDialog {
  class Edit(val member: ProjectMember) : AccessDialog

  data object Add : AccessDialog

  data object Share : AccessDialog
}

/** A project's members and the credentials shared out of it. Project managers and admins only. */
@Composable
fun AccessScreen(api: WarpkeyApi, projectId: String, name: String, loader: Loader<AccessData>, onBack: () -> Unit) {
  var dialog by remember { mutableStateOf<AccessDialog?>(null) }
  val data = loader.state.collectAsStateWithLifecycle().value.data
  val dismiss = { dialog = null }
  val memberIds = data?.detail?.access?.members.orEmpty().map { it.userId }.toSet()
  // Owners and admins see every project anyway, and members already see all of it, so neither is offered.
  val outsiders = data?.detail?.users.orEmpty().filter { (it.role ?: "member") == "member" && it.id !in memberIds }

  when (val shown = dialog) {
    is AccessDialog.Edit ->
      RoleDialog(
        shown.member,
        onDismiss = dismiss,
        onSave = { role -> loader.change { api.setProjectMember(projectId, shown.member.userId, role, shown.member.expiresAt) } },
        onRemove = { loader.change { api.removeProjectMember(projectId, shown.member.userId) } },
      )
    AccessDialog.Add ->
      AddMemberDialog(outsiders, dismiss) { userId, role -> loader.change { api.setProjectMember(projectId, userId, role) } }
    AccessDialog.Share ->
      ShareCredentialDialog(data?.credentials.orEmpty(), outsiders, dismiss) { credentialId, userId, permission ->
        loader.change { api.grant(credentialId, userId, permission) }
      }
    null -> {}
  }

  Page("Access", loader, subtitle = name, onBack = onBack) { (detail, credentials) ->
    val access = detail.access
    item(key = "intro") {
      Text(
        "Members see every credential in this project at their role. Owners and admins always have full access.",
        style = MaterialTheme.typography.bodyMedium,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
        modifier = Modifier.padding(vertical = 8.dp),
      )
    }

    val members =
      access.members.map<ProjectMember, RowSlot> { member ->
        { shapes ->
          // The creator always manages their project, so there is nothing to change.
          val creator = member.userId == access.createdBy
          ListRow(
            shapes,
            member.name,
            member.expiresAt?.let { "${member.email} · until ${formatDate(it)}" } ?: member.email,
            onClick = { dialog = AccessDialog.Edit(member) }.takeIf { !creator },
            leading = { ShapeAvatar(member.name, member.userId) },
            trailing = {
              Text(if (creator) "Creator" else member.role.titleCase(), style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.primary)
            },
          )
        }
      } +
        { shapes ->
          ListRow(
            shapes,
            "Add a person",
            onClick = { dialog = AccessDialog.Add },
            leading = { IconBadge(R.drawable.ic_add, MaterialTheme.colorScheme.primaryContainer, MaterialTheme.colorScheme.onPrimaryContainer) },
          )
        }
    group("Project members", members) { row, shapes -> row(shapes) }

    if (credentials.isNotEmpty()) {
      val grants =
        access.grants.map<_, RowSlot> { grant ->
          { shapes ->
            ListRow(
              shapes,
              grant.credentialTitle,
              "${grant.name} · ${grantLabel(grant.permission).lowercase()}" +
                grant.expiresAt?.let { " · until ${formatDate(it)}" }.orEmpty(),
              leading = { ShapeAvatar(grant.name, grant.userId) },
              trailing = {
                IconAction(R.drawable.ic_delete, "Stop sharing ${grant.credentialTitle} with ${grant.name}") {
                  loader.change { api.revokeGrant(grant.credentialId, grant.userId) }
                }
              },
            )
          }
        } +
          { shapes ->
            ListRow(
              shapes,
              "Share a credential",
              "With someone outside this project",
              onClick = { dialog = AccessDialog.Share },
              leading = { IconBadge(R.drawable.ic_share, MaterialTheme.colorScheme.primaryContainer, MaterialTheme.colorScheme.onPrimaryContainer) },
            )
          }
      group("Shared credentials", grants) { row, shapes -> row(shapes) }
    }
  }
}

@Composable
private fun RoleDialog(member: ProjectMember, onDismiss: () -> Unit, onSave: (String) -> Unit, onRemove: () -> Unit) {
  var role by remember { mutableStateOf(member.role) }
  AlertDialog(
    onDismissRequest = onDismiss,
    title = { Text(member.name) },
    text = {
      Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text("Role on this project", style = MaterialTheme.typography.labelLarge)
        ConnectedChoice(PROJECT_ROLES, role, { it.titleCase() }, { role = it })
        TextButton(
          onClick = {
            onDismiss()
            onRemove()
          }
        ) {
          Text("Remove from project", color = MaterialTheme.colorScheme.error)
        }
      }
    },
    confirmButton = {
      TextButton(
        onClick = {
          onDismiss()
          if (role != member.role) onSave(role)
        }
      ) {
        Text("Save")
      }
    },
    dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } },
  )
}

@Composable
private fun AddMemberDialog(people: List<Person>, onDismiss: () -> Unit, onAdd: (userId: String, role: String) -> Unit) {
  var person by remember { mutableStateOf<Person?>(null) }
  var role by remember { mutableStateOf("viewer") }
  AlertDialog(
    onDismissRequest = onDismiss,
    icon = { Glyph(R.drawable.ic_group) },
    title = { Text("Add a person") },
    text = {
      Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        if (people.isEmpty()) {
          Text("Everyone who can be added already has access.")
        } else {
          Choices(people, person, { it.name }, { it.email }) { person = it }
          Text("Role", style = MaterialTheme.typography.labelLarge)
          ConnectedChoice(PROJECT_ROLES, role, { it.titleCase() }, { role = it })
        }
      }
    },
    confirmButton = {
      TextButton(
        onClick = {
          onDismiss()
          person?.let { onAdd(it.id, role) }
        },
        enabled = person != null,
      ) {
        Text("Add")
      }
    },
    dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } },
  )
}

@Composable
private fun ShareCredentialDialog(
  credentials: List<Credential>,
  people: List<Person>,
  onDismiss: () -> Unit,
  onShare: (credentialId: String, userId: String, permission: String) -> Unit,
) {
  var credential by remember { mutableStateOf<Credential?>(null) }
  var person by remember { mutableStateOf<Person?>(null) }
  var permission by remember { mutableStateOf("viewer") }
  AlertDialog(
    onDismissRequest = onDismiss,
    icon = { Glyph(R.drawable.ic_share) },
    title = { Text("Share a credential") },
    text = {
      Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        if (people.isEmpty()) return@Column Text("There's no one to share with: everyone else is already a project member, an admin or the owner.")
        Text("Credential", style = MaterialTheme.typography.labelLarge)
        Choices(credentials, credential, { it.title }, { it.username }) { credential = it }
        Text("Person", style = MaterialTheme.typography.labelLarge)
        Choices(people, person, { it.name }, { it.email }) { person = it }
        Text("Access", style = MaterialTheme.typography.labelLarge)
        ConnectedChoice(GRANTS, permission, ::grantLabel, { permission = it })
      }
    },
    confirmButton = {
      TextButton(
        onClick = {
          onDismiss()
          val c = credential
          val p = person
          if (c != null && p != null) onShare(c.id, p.id, permission)
        },
        enabled = credential != null && person != null,
      ) {
        Text("Share")
      }
    },
    dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } },
  )
}

/** A list where exactly one item is picked, each with an optional second line. */
@Composable
private fun <T> Choices(items: List<T>, selected: T?, title: (T) -> String, detail: (T) -> String?, onSelect: (T) -> Unit) =
  Column(Modifier.selectableGroup()) {
    for (item in items) {
      Row(
        Modifier.fillMaxWidth().heightIn(min = 56.dp).selectable(item == selected, onClick = { onSelect(item) }, role = Role.RadioButton),
        verticalAlignment = Alignment.CenterVertically,
      ) {
        RadioButton(item == selected, null)
        Spacer(Modifier.width(16.dp))
        Column {
          Text(title(item), style = MaterialTheme.typography.bodyLarge)
          detail(item)?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant) }
        }
      }
    }
  }
