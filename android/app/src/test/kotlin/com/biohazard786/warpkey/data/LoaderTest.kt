package com.biohazard786.warpkey.data

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Before
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class LoaderTest {
  private var failure: ApiException? = null
  private var value = "first"
  private val loader = Loader { failure?.let { throw it } ?: value }

  @Before fun main() = Dispatchers.setMain(UnconfinedTestDispatcher())

  @After fun reset() = Dispatchers.resetMain()

  @Test fun aNetworkFailureKeepsWhatWasShowing() {
    loader.refresh()
    failure = ApiException(0, "NETWORK", "offline")
    loader.refresh()
    assertEquals(Loaded("first", error = "offline"), loader.state.value)
  }

  @Test fun losingAccessDropsWhatWasShowing() {
    loader.refresh()
    failure = ApiException(404, "NOT_FOUND", "Credential not found.")
    loader.refresh()
    assertNull(loader.state.value.data)
  }

  @Test fun aChangeReloads() {
    loader.refresh()
    loader.change { value = "second" }
    assertEquals("second", loader.state.value.data)
  }
}
