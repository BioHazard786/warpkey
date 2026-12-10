package com.biohazard786.warpkey.ui.auth

import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.TextFieldLineLimits
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.biohazard786.warpkey.ui.AuthScaffold
import com.biohazard786.warpkey.ui.ErrorText
import com.biohazard786.warpkey.ui.PrimaryButton

@Composable
fun ServerScreen(vm: ServerViewModel) {
  val state by vm.state.collectAsStateWithLifecycle()
  val address = rememberTextFieldState()
  val connect = { vm.connect(address.text.toString()) }

  AuthScaffold("Your vault.", "Warpkey is self-hosted. Enter the address of your team's server.") {
    OutlinedTextField(
      state = address,
      label = { Text("Server address") },
      placeholder = { Text("vault.example.com") },
      lineLimits = TextFieldLineLimits.SingleLine,
      keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri, imeAction = ImeAction.Go),
      onKeyboardAction = { connect() },
      isError = state.error != null,
      modifier = Modifier.fillMaxWidth(),
    )
    ErrorText(state.error)
    PrimaryButton("Connect", state.loading, onClick = connect)
  }
}
