package com.biohazard786.warpkey.data

import java.io.IOException
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonObject
import okhttp3.HttpUrl
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response

/** [status] is 0 when no response arrived. */
class ApiException(val status: Int, val code: String, message: String) : Exception(message)

private const val NOT_WARPKEY = "That server didn't answer like Warpkey. Check the address."
private const val CLIENT_ID = "warpkey-android"
private const val PEEK_BYTES = 64 * 1024L
private val JSON_TYPE = "application/json".toMediaType()
private val EMPTY = ByteArray(0).toRequestBody()

class WarpkeyApi(
  private val server: HttpUrl,
  private val token: () -> String?,
  private val onUnauthorized: (String) -> Unit,
  private val userAgent: String,
  client: OkHttpClient = OkHttpClient(),
) {
  @Serializable private data class Credentials(val email: String, val password: String)

  @Serializable private data class Challenge(val twoFactorRedirect: Boolean = false)

  // The device endpoints answer in OAuth's shape: `error` and `error_description`.
  @Serializable
  private data class ErrorBody(
    val code: String? = null,
    val message: String? = null,
    val error: String? = null,
    @SerialName("error_description") val description: String? = null,
  )

  @Serializable private class AccessToken(@SerialName("access_token") val accessToken: String)

  val origin = server.origin
  private val json = Json { ignoreUnknownKeys = true }
  private val client =
    client
      .newBuilder()
      // A redirect would resend the password or token somewhere the user didn't type.
      .followRedirects(false)
      .followSslRedirects(false)
      .callTimeout(20, TimeUnit.SECONDS)
      .build()

  suspend fun config(): ServerConfig = send(request("api/v1/config").build()) { json.decodeFromString(it.body.string()) }

  // The sign-in calls return the session token; the caller decides how to keep it.

  suspend fun signIn(email: String, password: String): PasswordSignIn {
    val body = json.encodeToString(Credentials.serializer(), Credentials(email, password))
    return send(post("api/auth/sign-in/email", body).build()) {
      // Checked before the header: a token handed out ahead of the second factor is already dead.
      val challenge = runCatching { json.decodeFromString(Challenge.serializer(), it.peekBody(PEEK_BYTES).string()) }.getOrNull()
      if (challenge?.twoFactorRedirect == true) PasswordSignIn.NeedsCode(it.cookies()) else PasswordSignIn.Done(it.token())
    }
  }

  /** The second step: [cookie] ties the code to the password that was just accepted. */
  suspend fun verifySecondFactor(cookie: String, code: String, backup: Boolean): String {
    val path = "api/auth/two-factor/verify-" + if (backup) "backup-code" else "totp"
    val body = buildJsonObject { put("code", code) }.toString()
    return send(post(path, body).header("Cookie", cookie).build()) { it.token() }
  }

  suspend fun passkeyChallenge(): Ceremony =
    send(request("api/auth/passkey/generate-authenticate-options").build()) { Ceremony(it.body.string(), it.cookies()) }

  /** [credential] is what the phone's authenticator answered the challenge with. */
  suspend fun signInWithPasskey(credential: String, cookie: String): String {
    val body = buildJsonObject { put("response", json.parseToJsonElement(credential)) }.toString()
    return send(post("api/auth/passkey/verify-authentication", body).header("Cookie", cookie).build()) { it.token() }
  }

  suspend fun signInWithGoogle(idToken: String, nonce: String): String {
    val body = buildJsonObject {
      put("provider", "google")
      putJsonObject("idToken") {
        put("token", idToken)
        put("nonce", nonce)
      }
    }
    return send(post("api/auth/sign-in/social", body.toString()).build()) { it.token() }
  }

  suspend fun deviceCode(): DeviceCode {
    val body = buildJsonObject { put("client_id", CLIENT_ID) }.toString()
    return send(post("api/auth/device/code", body).build()) { decode(it) }
  }

  /** Fails with `authorization_pending` until someone approves the code. */
  suspend fun deviceToken(deviceCode: String): String {
    val body = buildJsonObject {
      put("client_id", CLIENT_ID)
      put("device_code", deviceCode)
      put("grant_type", "urn:ietf:params:oauth:grant-type:device_code")
    }
    return send(post("api/auth/device/token", body.toString()).build()) { decode<AccessToken>(it).accessToken }
  }

  suspend fun passkeys(): List<Passkey> = get("api/auth/passkey/list-user-passkeys")

  /** The server only allows this within minutes of signing in. */
  suspend fun passkeyRegistration(): Ceremony =
    authed(request("api/auth/passkey/generate-register-options")) { Ceremony(it.body.string(), it.cookies()) }

  suspend fun addPasskey(credential: String, cookie: String, name: String) {
    val body = buildJsonObject {
      put("response", json.parseToJsonElement(credential))
      put("name", name)
    }
    authed(post("api/auth/passkey/verify-registration", body.toString()).header("Cookie", cookie)) {}
  }

  suspend fun deletePasskey(id: String) {
    authed(post("api/auth/passkey/delete-passkey", buildJsonObject { put("id", id) }.toString())) {}
  }

  suspend fun signOut(sessionToken: String) {
    send(post("api/auth/sign-out", "{}").header("Authorization", "Bearer $sessionToken").build()) {}
  }

  suspend fun me(): Me = get("api/v1/me")

  suspend fun projects(): List<Project> = get<ProjectList>("api/v1/projects").projects

  suspend fun project(id: String): ProjectDetail = get("api/v1/projects/$id")

  suspend fun credential(id: String): Credential = get("api/v1/credentials/$id")

  /** Audited by the server, like [totp] and [attachment]. */
  suspend fun reveal(credentialId: String): Secret = ask("api/v1/credentials/$credentialId/reveal")

  suspend fun totp(credentialId: String): Totp = ask("api/v1/credentials/$credentialId/totp")

  suspend fun attachment(credentialId: String, index: Int): AttachmentFile =
    ask("api/v1/credentials/$credentialId/attachments/$index")

  suspend fun createCredential(projectId: String, input: JsonObject): String =
    ask<Created>("api/v1/projects/$projectId/credentials", JsonObject(mapOf("input" to input))).id

  suspend fun updateCredential(id: String, patch: JsonObject) {
    authed(call("api/v1/credentials/$id", "PATCH", JsonObject(mapOf("patch" to patch)))) {}
  }

  suspend fun deleteCredential(id: String) = authed(call("api/v1/credentials/$id", "DELETE")) {}

  suspend fun versions(credentialId: String): List<Version> = get("api/v1/credentials/$credentialId/versions")

  suspend fun restoreVersion(versionId: Long) = authed(post("api/v1/versions/$versionId/restore", "{}")) {}

  /** Stores an already encrypted share and returns its id. The key is never part of this call. */
  suspend fun createShare(credentialId: String, sealed: SealedShare, maxViews: Int, ttlMillis: Long): String {
    val body = buildJsonObject {
      put("ciphertext", sealed.ciphertext)
      put("iv", sealed.iv)
      put("maxViews", maxViews)
      put("ttlMs", ttlMillis)
    }
    return ask<Created>("api/v1/credentials/$credentialId/shares", body).id
  }

  suspend fun searchIndex(): SearchIndex = get("api/v1/search-index")

  suspend fun sessions(): List<DeviceSession> = get("api/v1/sessions")

  suspend fun revokeSession(id: String) = authed(call("api/v1/sessions/$id", "DELETE")) {}

  /** Admins only, like [audit] and [invite]. */
  suspend fun team(): Team = get("api/v1/members")

  /** Newest first, a page at a time; [before] is the last id of the previous page. */
  suspend fun audit(before: Long? = null): List<AuditEntry> {
    val url = server.newBuilder().addPathSegments("api/v1/audit")
    if (before != null) url.addQueryParameter("before", before.toString())
    return authed(request("api/v1/audit").url(url.build())) { decode(it) }
  }

  /** Owners only. */
  suspend fun changeRole(userId: String, role: String) =
    authed(call("api/v1/members/$userId", "PATCH", buildJsonObject { put("role", role) })) {}

  suspend fun offboard(userId: String) = authed(post("api/v1/members/$userId/offboard", "{}")) {}

  suspend fun resetLink(userId: String): InviteLink = ask("api/v1/members/$userId/reset-link")

  suspend fun revokeLink(linkId: String) = authed(call("api/v1/links/$linkId", "DELETE")) {}

  /** Project managers and admins only, like the calls below that change it. */
  suspend fun projectAccess(projectId: String): AccessDetail = get("api/v1/projects/$projectId/access")

  /** [expiresAt] is sent back unchanged: leaving it out would make time-bound access permanent. */
  suspend fun setProjectMember(projectId: String, userId: String, role: String, expiresAt: String? = null) =
    authed(
      call(
        "api/v1/projects/$projectId/members/$userId",
        "PUT",
        buildJsonObject {
          put("role", role)
          put("expiresAt", expiresAt)
        },
      ),
    ) {}

  suspend fun removeProjectMember(projectId: String, userId: String) =
    authed(call("api/v1/projects/$projectId/members/$userId", "DELETE")) {}

  suspend fun grant(credentialId: String, userId: String, permission: String) =
    authed(call("api/v1/credentials/$credentialId/grants/$userId", "PUT", buildJsonObject { put("permission", permission) })) {}

  suspend fun revokeGrant(credentialId: String, userId: String) = authed(call("api/v1/credentials/$credentialId/grants/$userId", "DELETE")) {}

  suspend fun workspaceSettings(): WorkspaceSettings = get("api/v1/settings")

  /** The owner only. [patch] holds just the settings that change. */
  suspend fun updateWorkspaceSettings(patch: JsonObject) = authed(call("api/v1/settings", "PATCH", patch)) {}

  suspend fun invite(email: String, role: String): InviteLink =
    ask(
      "api/v1/invites",
      buildJsonObject {
        put("email", email)
        put("role", role)
      },
    )

  private fun Response.token() = header("set-auth-token") ?: throw ApiException(code, "BAD_RESPONSE", NOT_WARPKEY)

  /** The cookies a challenge set, to hand back with its answer. Cleared ones are dropped. */
  private fun Response.cookies() = headers("set-cookie").map { it.substringBefore(';') }.filterNot { it.endsWith("=") }.joinToString("; ")

  private fun request(path: String) =
    Request.Builder()
      .url(server.newBuilder().addPathSegments(path).build())
      .header("User-Agent", userAgent.filter { it in ' '..'~' })

  // Better Auth rejects some requests that carry no Origin; ours is the server itself.
  private fun post(path: String, body: String) =
    request(path).header("Origin", origin).post(body.toRequestBody(JSON_TYPE))

  private fun call(path: String, method: String, body: JsonObject? = null) =
    request(path).header("Origin", origin).method(method, body?.toString()?.toRequestBody(JSON_TYPE) ?: EMPTY)

  private suspend inline fun <reified T> get(path: String): T = authed(request(path)) { decode<T>(it) }

  private suspend inline fun <reified T> ask(path: String, body: JsonObject? = null): T =
    authed(post(path, body?.toString() ?: "{}")) { decode<T>(it) }

  private inline fun <reified T> decode(response: Response): T = json.decodeFromString<T>(response.body.string())

  private suspend fun <T> authed(builder: Request.Builder, read: (Response) -> T): T {
    val current = token() ?: throw ApiException(0, "LOCKED", "Unlock Warpkey to continue.")
    try {
      return send(builder.header("Authorization", "Bearer $current").build(), read)
    } catch (e: ApiException) {
      if (e.status == 401) onUnauthorized(current)
      throw e
    }
  }

  private suspend fun <T> send(request: Request, read: (Response) -> T): T =
    withContext(Dispatchers.IO) {
      try {
        client.newCall(request).execute().use { response ->
          if (!response.isSuccessful) throw failure(response)
          try {
            read(response)
          } catch (_: SerializationException) {
            throw ApiException(response.code, "BAD_RESPONSE", NOT_WARPKEY)
          }
        }
      } catch (_: IOException) {
        throw ApiException(0, "NETWORK", "Can't reach the server. Check the address and your connection.")
      }
    }

  private fun failure(response: Response): ApiException {
    val error = runCatching { json.decodeFromString(ErrorBody.serializer(), response.body.string()) }.getOrNull()
    return ApiException(
      response.code,
      error?.code ?: error?.error ?: "HTTP_${response.code}",
      error?.message ?: error?.description ?: "The server answered with an error (${response.code}).",
    )
  }
}
