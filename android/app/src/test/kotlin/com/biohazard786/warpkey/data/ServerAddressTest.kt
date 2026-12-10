package com.biohazard786.warpkey.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class ServerAddressTest {
  private fun parse(input: String, cleartext: Boolean = false) = parseServerAddress(input, cleartext)?.origin

  @Test fun addsHttpsAndReducesToTheOrigin() {
    assertEquals("https://vault.example.com", parse("  vault.example.com  "))
    assertEquals("https://vault.example.com", parse("HTTPS://Vault.Example.com:443/login?x=1#y"))
    assertEquals("https://vault.example.com:8443", parse("https://vault.example.com:8443/"))
  }

  @Test fun refusesCleartextInReleaseBuilds() {
    assertNull(parse("http://vault.example.com"))
    assertNull(parse("http://localhost:3000"))
  }

  @Test fun allowsCleartextOnlyForTheDevelopmentMachine() {
    assertEquals("http://localhost:3000", parse("http://localhost:3000", cleartext = true))
    assertEquals("http://10.0.2.2:3000", parse("http://10.0.2.2:3000", cleartext = true))
    assertNull(parse("http://vault.example.com", cleartext = true))
  }

  @Test fun refusesJunk() {
    assertNull(parse(""))
    assertNull(parse("not a url"))
    assertNull(parse("ftp://vault.example.com"))
    // Credentials in the URL usually mean a phishing-style address: https://real.com@evil.com
    assertNull(parse("https://vault.example.com@evil.example"))
  }
}
