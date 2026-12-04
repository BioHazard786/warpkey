package dev.warpkey.data

import kotlinx.serialization.Serializable

@Serializable
data class ServerConfig(val app: String, val googleClientId: String? = null, val needsSetup: Boolean)

@Serializable
data class Me(val email: String, val id: String, val image: String? = null, val name: String, val role: String)

@Serializable
data class Project(val id: String, val name: String, val clientName: String? = null, val description: String? = null)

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
)

@Serializable data class ProjectDetail(val project: Project, val credentials: List<Credential>)

// The classes holding secrets are not data classes, so a stray toString() can't leak them.
@Serializable class CustomField(val label: String, val value: String)

@Serializable
class Secret(
  val apiKey: String? = null,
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

@Serializable class AttachmentFile(val data: String, val name: String)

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
