package com.biohazard786.warpkey.data

private val HOST_LOGIN = listOf(Input.Url, Input.Username, Input.Password)

/** Mirrors TYPE_META in the web app's credential-labels.ts. [primary] names the secret worth a one-tap copy. */
enum class CredentialType(
  val id: String,
  val label: String,
  val urlLabel: String,
  val primary: String?,
  val inputs: List<Input>,
) {
  Login("login", "Login", "Login URL", "password", HOST_LOGIN + Input.Totp),
  ApiKey("api_key", "API key", "Service URL", "API key", listOf(Input.Url, Input.ApiKey)),
  Database("database", "Database", "Host / connection string", "password", HOST_LOGIN),
  Server("server", "Server", "Host", "password", HOST_LOGIN + Input.PrivateKey),
  Ssh("ssh", "SSH key", "Host", "private key", listOf(Input.Url, Input.Username, Input.PrivateKey)),
  Rdp("rdp", "Remote desktop (RDP)", "Host (e.g. host:3389)", "password", HOST_LOGIN),
  Ftp("ftp", "FTP / SFTP", "Host", "password", HOST_LOGIN + Input.PrivateKey),
  Vpn("vpn", "VPN", "Server", "password", HOST_LOGIN),
  Wifi("wifi", "Wi-Fi", "URL", "password", listOf(Input.Password)),
  Env("env", "Environment", "URL", "variables", listOf(Input.Env)),
  Note("note", "Secure note", "URL", null, emptyList()),
  /** A type added to the server after this build; it can be read but not edited. */
  Other("", "Credential", "URL", null, emptyList()),
}

private val LEVELS = listOf("viewer", "editor", "manager")

/** Whether the role [have] covers [need]. The server enforces this; here it only hides buttons. */
fun atLeast(have: String?, need: String): Boolean = LEVELS.indexOf(have) >= LEVELS.indexOf(need)

fun credentialType(id: String): CredentialType = CredentialType.entries.find { it.id == id } ?: CredentialType.Other

private val WHITESPACE = Regex("\\s+")

/** Every word of [query] must appear somewhere in the credential's plain fields. */
fun SearchIndex.find(query: String, type: String? = null): List<SearchCredential> {
  val words = query.lowercase().split(WHITESPACE).filter { it.isNotEmpty() }
  val clients = projects.associate { it.id to it.clientName }
  return credentials.filter { item ->
    if (type != null && item.type != type) return@filter false
    val text =
      (listOf(item.title, item.username, item.url, item.projectName, clients[item.projectId], credentialType(item.type).label) +
          item.tags)
        .filterNotNull()
        .joinToString(" ")
        .lowercase()
    words.all { it in text }
  }
}

/** Projects under their client's name, alphabetically; those without a client (null) come last. */
fun List<Project>.byClient(): List<Pair<String?, List<Project>>> =
  groupBy { it.clientName?.takeIf(String::isNotBlank) }
    .toList()
    .sortedWith(compareBy<Pair<String?, List<Project>>> { it.first == null }.thenBy { it.first.orEmpty().lowercase() })

data class CredentialDetail(val credential: Credential, val versions: List<Version>)

/** Only editors may list the history. */
suspend fun WarpkeyApi.credentialDetail(id: String): CredentialDetail {
  val credential = credential(id)
  return CredentialDetail(credential, if (atLeast(credential.permission, "editor")) versions(id) else emptyList())
}
