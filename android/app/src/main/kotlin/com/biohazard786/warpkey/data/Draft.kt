package com.biohazard786.warpkey.data

import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.add
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonArray

const val MAX_ATTACHMENTS = 5
const val MAX_ATTACHMENT_BYTES = 64 * 1024

/** The type-specific fields of the form. [sealed] ones are encrypted by the server; the rest are searchable. */
enum class Input(
  val key: String,
  val label: String,
  val sealed: Boolean = true,
  val masked: Boolean = false,
  val lines: Int = 1,
) {
  Url("url", "URL", sealed = false),
  Username("username", "Username", sealed = false),
  Password("password", "Password", masked = true),
  Totp("totpSecret", "Authenticator secret (TOTP)", masked = true),
  ApiKey("apiKey", "API key", masked = true),
  PrivateKey("privateKey", "Private key", lines = 5),
  Env("env", "Environment variables", lines = 6),
}

/** What the create and edit form holds. */
data class Draft(
  val type: CredentialType = CredentialType.Login,
  val title: String = "",
  val values: Map<Input, String> = emptyMap(),
  val notes: String = "",
  val tags: String = "",
  val rotateBy: LocalDate? = null,
  /** Not editable here, but carried along so saving never loses them. */
  val fields: List<CustomField> = emptyList(),
  val attachments: List<AttachmentFile> = emptyList(),
) {
  // Holds secrets: keep them out of logs and crash reports.
  override fun toString() = "Draft"

  fun value(input: Input): String = values[input].orEmpty()

  fun with(input: Input, value: String) = copy(values = values + (input to value))

  private fun sealsDiffer(other: Draft) =
    notes != other.notes ||
      fields != other.fields ||
      attachments != other.attachments ||
      Input.entries.any { it.sealed && value(it) != other.value(it) }

  /**
   * The request body: everything for a new credential, or a patch against [original]. An unchanged
   * secret is left out, so a rename never sends secrets over the wire.
   */
  fun body(original: Draft? = null): JsonObject = buildJsonObject {
    put("title", title.trim())
    put("type", type.id)
    put(Input.Url.key, value(Input.Url).trim())
    put(Input.Username.key, value(Input.Username).trim())
    putJsonArray("tags") { tags.split(',').map(String::trim).filter(String::isNotEmpty).forEach { add(it) } }
    if (original == null || rotateBy != original.rotateBy) {
      val date = rotateBy
      if (date == null) put("rotateBy", JsonNull) else put("rotateBy", "${date}T00:00:00.000Z")
    }
    if (original == null || sealsDiffer(original)) put("secret", secret())
  }

  private fun secret() = buildJsonObject {
    for (input in Input.entries) if (input.sealed && value(input).isNotEmpty()) put(input.key, value(input))
    if (notes.isNotEmpty()) put("notes", notes)
    if (fields.isNotEmpty()) put("fields", Json.encodeToJsonElement(ListSerializer(CustomField.serializer()), fields))
    if (attachments.isNotEmpty()) {
      put("attachments", Json.encodeToJsonElement(ListSerializer(AttachmentFile.serializer()), attachments))
    }
  }

  companion object {
    /** The form for an existing credential. */
    fun of(credential: Credential, secret: Secret) =
      Draft(
        type = credentialType(credential.type),
        title = credential.title,
        values =
          mapOf(
              Input.Url to credential.url,
              Input.Username to credential.username,
              Input.Password to secret.password,
              Input.Totp to secret.totpSecret,
              Input.ApiKey to secret.apiKey,
              Input.PrivateKey to secret.privateKey,
              Input.Env to secret.env,
            )
            .mapValues { it.value.orEmpty() },
        notes = secret.notes.orEmpty(),
        tags = credential.tags.joinToString(", "),
        rotateBy = credential.rotateBy?.let { Instant.parse(it).atZone(ZoneOffset.UTC).toLocalDate() },
        fields = secret.fields,
        attachments = secret.attachments,
      )
  }
}
