package com.biohazard786.warpkey.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class PasswordsTest {
  private fun kind(c: Char) = if (c.isLowerCase()) 0 else if (c.isUpperCase()) 1 else if (c.isDigit()) 2 else 3

  @Test fun everyEnabledClassAppearsAtTheAskedLength() {
    repeat(50) {
      val password = generatePassword(12)
      assertEquals(12, password.length)
      assertEquals(setOf(0, 1, 2, 3), password.map(::kind).toSet())
      assertTrue(generatePassword(symbols = false).all { it.isLetterOrDigit() })
    }
  }

  @Test fun absurdLengthsAreClamped() {
    assertEquals(8, generatePassword(2).length)
    assertEquals(128, generatePassword(5000).length)
  }

  @Test fun guaranteedCharactersAreNotInFixedPlaces() {
    val passwords = List(400) { generatePassword() }
    assertEquals(400, passwords.toSet().size)
    assertEquals(4, passwords.map { kind(it.first()) }.toSet().size)
    assertEquals(4, passwords.map { kind(it.last()) }.toSet().size)
  }
}
