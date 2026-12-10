package com.biohazard786.warpkey.data

import java.io.File
import kotlinx.serialization.json.Json

/** The search index, kept on the phone so search is instant. Metadata only: secrets are never stored. */
class SearchCache(private val file: File) {
  private val json = Json { ignoreUnknownKeys = true }

  @Synchronized
  fun read(): SearchIndex? =
    runCatching { json.decodeFromString(SearchIndex.serializer(), file.readText()) }.getOrNull()

  /** [stillCurrent] stops a slow reply from putting back what a sign-out just removed. */
  @Synchronized
  fun write(index: SearchIndex, stillCurrent: () -> Boolean) {
    if (stillCurrent()) runCatching { file.writeText(json.encodeToString(SearchIndex.serializer(), index)) }
  }

  @Synchronized
  fun clear() {
    file.delete()
  }
}
