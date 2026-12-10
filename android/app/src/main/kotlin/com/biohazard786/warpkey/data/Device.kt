package com.biohazard786.warpkey.data

// Mirrors describeDevice in the web app's user-agent.ts. Order matters in both tables.
private val APPS =
  listOf(
    "^Warpkey/" to "Warpkey app",
    "Brave$" to "Brave",
    "Edg(?:e|A|iOS)?/" to "Edge",
    "OPR/|Opera" to "Opera",
    "Firefox/|FxiOS/" to "Firefox",
    "Chrome/|CriOS/" to "Chrome",
    "Safari/" to "Safari",
  )

private val SYSTEMS =
  listOf(
    "iPhone" to "iOS",
    "iPad" to "iPadOS",
    "Android" to "Android",
    "Windows" to "Windows",
    "Mac OS X|Macintosh" to "macOS",
    "CrOS" to "ChromeOS",
    "Linux|X11" to "Linux",
  )

private fun List<Pair<String, String>>.match(userAgent: String) = firstOrNull { Regex(it.first).containsMatchIn(userAgent) }?.second

/** A short human label for a session, like "Chrome on Windows". */
fun describeDevice(userAgent: String?): String {
  val app = APPS.match(userAgent.orEmpty())
  val system = SYSTEMS.match(userAgent.orEmpty())
  return if (app == null || system == null) "Unknown device" else "$app on $system"
}
