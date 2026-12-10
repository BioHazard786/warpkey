package com.biohazard786.warpkey.data

import java.security.SecureRandom

// Port of generate-password.ts: look-alike characters are left out.
private const val LOWER = "abcdefghijkmnopqrstuvwxyz"
private const val UPPER = "ABCDEFGHJKLMNPQRSTUVWXYZ"
private const val DIGITS = "23456789"
private const val SYMBOLS = "!@#$%^&*-_=+?"

private val random = SecureRandom()

private fun String.pick() = this[random.nextInt(length)]

fun generatePassword(length: Int = 20, symbols: Boolean = true): String {
  val classes = listOfNotNull(LOWER, UPPER, DIGITS, SYMBOLS.takeIf { symbols })
  val all = classes.joinToString("")
  // One guaranteed character per class, the rest uniform, then shuffled so none sits in a fixed place.
  val chars = classes.map { it.pick() }.toMutableList()
  repeat(length.coerceIn(8, 128) - classes.size) { chars += all.pick() }
  chars.shuffle(random)
  return chars.joinToString("")
}
