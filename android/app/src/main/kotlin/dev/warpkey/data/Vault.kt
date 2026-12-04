package dev.warpkey.data

/** Mirrors TYPE_META in the web app's credential-labels.ts. [primary] names the secret worth a one-tap copy. */
enum class CredentialType(val id: String, val label: String, val urlLabel: String, val primary: String?) {
  Login("login", "Login", "Login URL", "password"),
  ApiKey("api_key", "API key", "Service URL", "API key"),
  Database("database", "Database", "Host / connection string", "password"),
  Server("server", "Server", "Host", "password"),
  Ssh("ssh", "SSH key", "Host", "private key"),
  Rdp("rdp", "Remote desktop (RDP)", "Host (e.g. host:3389)", "password"),
  Ftp("ftp", "FTP / SFTP", "Host", "password"),
  Vpn("vpn", "VPN", "Server", "password"),
  Wifi("wifi", "Wi-Fi", "URL", "password"),
  Env("env", "Environment", "URL", "variables"),
  Note("note", "Secure note", "URL", null),
  /** A type added to the server after this build. */
  Other("", "Credential", "URL", null),
}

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
