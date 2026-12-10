package com.biohazard786.warpkey.data

import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

class VaultTest {
  @get:Rule val folder = TemporaryFolder()

  private fun item(id: String, title: String, type: String, project: String, tags: List<String> = emptyList()) =
    SearchCredential(id, project, "Project $project", title, type, archived = false, username = "admin@$id.dev", tags = tags)

  private val index =
    SearchIndex(
      credentials = listOf(item("1", "Production DB", "database", "a", listOf("postgres")), item("2", "Shop login", "login", "b")),
      projects = listOf(SearchProject("a", "Project a", false, "Acme"), SearchProject("b", "Project b", false)),
    )

  private fun ids(query: String, type: String? = null) = index.find(query, type).map { it.id }

  @Test fun everyWordMustMatchSomewhere() {
    assertEquals(listOf("1", "2"), ids("  "))
    assertEquals(listOf("1"), ids("PROD postgres"))
    assertEquals(listOf("1"), ids("acme"))
    assertEquals(listOf("2"), ids("admin@2 login"))
    assertEquals(emptyList<String>(), ids("production shop"))
  }

  @Test fun typeNarrowsTheResults() {
    assertEquals(listOf("2"), ids("", "login"))
    assertEquals(emptyList<String>(), ids("postgres", "login"))
  }

  @Test fun anUnknownTypeIsNotMistakenForAnother() {
    assertEquals(CredentialType.Other, credentialType("quantum"))
    assertEquals(CredentialType.ApiKey, credentialType("api_key"))
  }

  @Test fun projectsGroupByClientWithTheUnnamedLast() {
    val groups = listOf(Project("1", "x"), Project("2", "y", "zeta"), Project("3", "z", "Acme"), Project("4", "w", " ")).byClient()
    assertEquals(listOf("Acme", "zeta", null), groups.map { it.first })
    assertEquals(listOf("1", "4"), groups.last().second.map { it.id })
  }

  @Test fun devicesAreNamedLikeOnTheWeb() {
    assertEquals("Warpkey app on Android", describeDevice("Warpkey/0.1.0 (Android 16; Pixel) Mobile"))
    assertEquals("Edge on Windows", describeDevice("Mozilla/5.0 (Windows NT 10.0) Chrome/140 Safari/537 Edg/140"))
    assertEquals("Safari on iOS", describeDevice("Mozilla/5.0 (iPhone; CPU iPhone OS like Mac OS X) Safari/604"))
    assertEquals("Unknown device", describeDevice(null))
  }

  @Test fun theCacheRoundTripsAndClears() {
    val cache = SearchCache(File(folder.root, "index.json"))
    assertNull(cache.read())
    cache.write(index) { true }
    assertEquals(index, cache.read())
    cache.clear()
    assertNull(cache.read())
  }

  @Test fun aReplyThatOutlivedItsSessionIsNotCached() {
    val cache = SearchCache(File(folder.root, "index.json"))
    cache.write(index) { false }
    assertNull(cache.read())
  }
}
