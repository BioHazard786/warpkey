package com.biohazard786.warpkey.data

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Serializable
data class ServerConfig(
  val app: String,
  val needsSetup: Boolean,
  val googleClientId: String? = null,
  // Absent on servers too old to offer them.
  val deviceAuth: Boolean = false,
  val passkeys: Boolean = false,
  val github: Boolean = false,
)

/** A pending "Approve from web" request. [deviceCode] is the secret half: it becomes the session. */
@Serializable
class DeviceCode(
  @SerialName("device_code") val deviceCode: String,
  @SerialName("user_code") val userCode: String,
  @SerialName("expires_in") val expiresIn: Int,
  val interval: Int,
)

@Serializable data class Passkey(val id: String, val name: String? = null, val createdAt: String? = null)

@Serializable
data class Me(
  val email: String,
  val id: String,
  val image: String? = null,
  val name: String,
  val role: String,
  /** The workspace wants a passkey or two-factor that this person hasn't set up; the vault stays shut until then. */
  val strongAuthRequired: Boolean = false,
)

@Serializable
data class Project(
  val id: String,
  val name: String,
  val clientName: String? = null,
  val description: String? = null,
  /** This user's role on it; null when only single credentials are shared. */
  val permission: String? = null,
)

@Serializable data class ProjectList(val projects: List<Project>)

@Serializable data class AttachmentMeta(val mime: String, val name: String, val size: Int)

/** What the server says about a credential without opening it. */
@Serializable
data class Credential(
  val id: String,
  val projectId: String,
  val title: String,
  val type: String,
  val updatedAt: String,
  val url: String? = null,
  val username: String? = null,
  val tags: List<String> = emptyList(),
  val needsRotation: Boolean = false,
  val rotateBy: String? = null,
  val attachments: List<AttachmentMeta> = emptyList(),
  val permission: String? = null,
)

@Serializable data class ProjectDetail(val project: Project, val credentials: List<Credential>)

// The classes holding secrets are not data classes, so a stray toString() can't leak them.
@Serializable class CustomField(val label: String, val value: String)

/** A file's bytes travel as base64 inside the sealed secret. */
@Serializable class AttachmentFile(val data: String, val name: String, val mime: String = "application/octet-stream")

/** A replaced secret: when it was replaced, never what it held. */
@Serializable data class Version(val id: Long, val createdAt: String)

@Serializable data class Created(val id: String)

@Serializable
class Secret(
  val apiKey: String? = null,
  val attachments: List<AttachmentFile> = emptyList(),
  val env: String? = null,
  val fields: List<CustomField> = emptyList(),
  val notes: String? = null,
  val password: String? = null,
  val privateKey: String? = null,
  val totpSecret: String? = null,
) {
  /** The one value people usually came for. */
  val primary: String?
    get() = listOf(password, apiKey, privateKey, env).firstOrNull { !it.isNullOrEmpty() }
}

@Serializable data class Totp(val code: String, val remaining: Int)

@Serializable
data class DeviceSession(val id: String, val createdAt: String, val current: Boolean, val userAgent: String? = null)

@Serializable data class SearchProject(val id: String, val name: String, val archived: Boolean, val clientName: String? = null)

@Serializable
data class SearchCredential(
  val id: String,
  val projectId: String,
  val projectName: String,
  val title: String,
  val type: String,
  val archived: Boolean,
  val url: String? = null,
  val username: String? = null,
  val tags: List<String> = emptyList(),
  val needsRotation: Boolean = false,
)

@Serializable data class SearchIndex(val credentials: List<SearchCredential>, val projects: List<SearchProject>)

@Serializable
data class Member(
  val id: String,
  val name: String,
  val email: String,
  val role: String,
  val createdAt: String,
  val banned: Boolean = false,
  /** How they sign in: "password", "passkey", "google", "github", "two-factor". */
  val methods: List<String> = emptyList(),
)

/** An invite or reset link that hasn't been used yet. */
@Serializable data class PendingLink(val id: String, val email: String, val type: String, val expiresAt: String, val role: String? = null)

@Serializable data class Team(val members: List<Member>, val links: List<PendingLink>)

@Serializable
data class AuditEntry(
  val id: Long,
  val action: String,
  val createdAt: String,
  val actorName: String? = null,
  val actorId: String? = null,
  val ip: String? = null,
)

/** [url] carries the invite's secret: show it once and let the admin send it. */
@Serializable class InviteLink(val url: String, val expiresAt: String)

/** Someone who has a role on a project. */
@Serializable
data class ProjectMember(val userId: String, val name: String, val email: String, val role: String, val expiresAt: String? = null)

/** One credential shared with someone outside its project. */
@Serializable
data class Grant(
  val credentialId: String,
  val credentialTitle: String,
  val userId: String,
  val name: String,
  val email: String,
  val permission: String,
  val expiresAt: String? = null,
)

@Serializable data class ProjectAccess(val members: List<ProjectMember>, val grants: List<Grant>, val createdBy: String? = null)

/** Anyone not offboarded, as offered when adding someone to a project. */
@Serializable data class Person(val id: String, val name: String, val email: String, val role: String? = null)

@Serializable data class AccessDetail(val access: ProjectAccess, val users: List<Person>)

@Serializable data class WorkspaceSettings(val membersCanCreateProjects: Boolean, val requireStrongAuth: Boolean = false)
