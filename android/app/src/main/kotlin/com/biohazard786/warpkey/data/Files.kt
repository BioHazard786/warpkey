package com.biohazard786.warpkey.data

import java.io.InputStream

/** The whole stream, or null if it holds more than [limit] bytes. Never buffers beyond that. */
fun InputStream.readAtMost(limit: Int): ByteArray? {
  val buffer = ByteArray(limit + 1)
  var size = 0
  while (size < buffer.size) {
    val read = read(buffer, size, buffer.size - size)
    if (read < 0) return buffer.copyOf(size)
    size += read
  }
  return null
}
