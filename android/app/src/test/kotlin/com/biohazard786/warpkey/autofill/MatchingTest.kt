package com.biohazard786.warpkey.autofill

import android.text.InputType
import com.biohazard786.warpkey.data.SearchCredential
import com.biohazard786.warpkey.data.SearchIndex
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class MatchingTest {
  private val text = InputType.TYPE_CLASS_TEXT

  // Stands in for the public suffix list, which only loads on a device: the last two labels, null for IPs.
  private fun site(address: String?) =
    siteOf(address) { url -> url.host.split('.').takeLast(2).joinToString(".").takeUnless { url.host.first().isDigit() } }

  @Test fun declaredHintsWin() {
    assertEquals(FieldKind.Password, fieldKind(listOf("password"), text))
    assertEquals(FieldKind.Username, fieldKind(listOf("emailAddress"), text))
    assertEquals(FieldKind.Password, fieldKind(emptyList(), text, autocomplete = "current-password"))
    assertEquals(FieldKind.Username, fieldKind(emptyList(), text, autocomplete = "username"))
  }

  @Test fun htmlAndInputTypes() {
    assertEquals(FieldKind.Password, fieldKind(emptyList(), text, htmlType = "password"))
    assertEquals(FieldKind.Username, fieldKind(emptyList(), text, htmlType = "email"))
    assertEquals(FieldKind.Password, fieldKind(emptyList(), text or InputType.TYPE_TEXT_VARIATION_PASSWORD))
    assertEquals(FieldKind.Password, fieldKind(emptyList(), InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_VARIATION_PASSWORD))
    assertEquals(FieldKind.Username, fieldKind(emptyList(), text or InputType.TYPE_TEXT_VARIATION_WEB_EMAIL_ADDRESS))
  }

  @Test fun namesAreTheLastResort() {
    assertEquals(FieldKind.Password, fieldKind(emptyList(), text, idEntry = "et_pass"))
    assertEquals(FieldKind.Username, fieldKind(emptyList(), text, hint = "Login"))
    assertNull(fieldKind(emptyList(), text, idEntry = "search_box"))
  }

  @Test fun anUnnamedFieldBeforeThePasswordIsTheUsername() {
    val (users, passwords) = pickFields(listOf("search" to null, "user" to null, "pw" to FieldKind.Password, "after" to null))
    assertEquals(listOf("user"), users)
    assertEquals(listOf("pw"), passwords)
  }

  @Test fun aNamedUsernameIsKeptAndNothingIsGuessed() {
    assertEquals(listOf("u") to listOf("p"), pickFields(listOf("u" to FieldKind.Username, "x" to null, "p" to FieldKind.Password)))
    assertEquals(emptyList<String>() to emptyList<String>(), pickFields(listOf("a" to null, "b" to null)))
    assertEquals(listOf("u") to emptyList<String>(), pickFields(listOf("u" to FieldKind.Username)))
  }

  @Test fun sitesIgnoreSchemesPathsAndPorts() {
    assertEquals("example.com", site("https://app.example.com/login"))
    assertEquals("example.com", site("example.com"))
    assertEquals("example.com", site("accounts.example.com:8443"))
    assertEquals("10.0.0.5", site("10.0.0.5:3389"))
    assertNull(site("postgres://db.example.com/app"))
    assertNull(site(" "))
    assertNull(site(null))
  }

  @Test fun onlyFillableCredentialsOfTheSameSiteMatch() {
    fun item(id: String, type: String, url: String?, archived: Boolean = false) =
      SearchCredential(id, "p", "Project", id, type, archived, url)
    val index =
      SearchIndex(
        listOf(
          item("login", "login", "https://www.example.com"),
          item("archived", "login", "example.com", archived = true),
          item("api", "api_key", "https://example.com"),
          item("other", "login", "https://example.org"),
          item("nourl", "login", null),
        ),
        emptyList(),
      )
    assertEquals(listOf("login"), index.forSite("login.example.com", ::site).map { it.id })
  }
}
