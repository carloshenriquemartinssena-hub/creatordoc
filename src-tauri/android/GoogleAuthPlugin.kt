// Google sign-in for sync (docs/adr/0016-sincronizacao.md), copied into the
// generated Android project by scripts/build-android.sh. It asks Google
// Identity Services for a Drive token limited to the app's hidden folder
// (drive.appdata). Google keeps the consent; the app stores no token.
package app.imunixx.android

import android.accounts.Account
import android.app.Activity
import androidx.activity.result.ActivityResult
import androidx.activity.result.IntentSenderRequest
import app.tauri.annotation.ActivityCallback
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import com.google.android.gms.auth.api.identity.AuthorizationRequest
import com.google.android.gms.auth.api.identity.AuthorizationResult
import com.google.android.gms.auth.api.identity.Identity
import com.google.android.gms.common.api.Scope

@InvokeArg
class AuthorizeArgs {
  var interactive: Boolean = false
  var account: String? = null
}

@TauriPlugin
class GoogleAuthPlugin(private val activity: Activity) : Plugin(activity) {
  private val scope = Scope("https://www.googleapis.com/auth/drive.appdata")

  @Command
  fun authorize(invoke: Invoke) {
    val args = invoke.parseArgs(AuthorizeArgs::class.java)
    val request = AuthorizationRequest.builder().setRequestedScopes(listOf(scope))
    args.account?.takeIf { it.isNotBlank() }?.let { request.setAccount(Account(it, "com.google")) }
    activity.runOnUiThread {
      Identity.getAuthorizationClient(activity)
        .authorize(request.build())
        .addOnSuccessListener { result ->
          val pending = result.pendingIntent
          when {
            !result.hasResolution() -> answer(invoke, result)
            !args.interactive || pending == null -> invoke.reject("consent_required")
            else -> startIntentSenderForResult(invoke, IntentSenderRequest.Builder(pending.intentSender).build(), "onConsent")
          }
        }
        .addOnFailureListener { e -> invoke.reject(e.message ?: "authorization_failed") }
    }
  }

  @ActivityCallback
  private fun onConsent(invoke: Invoke, result: ActivityResult) {
    if (result.resultCode != Activity.RESULT_OK) {
      invoke.reject("cancelled")
      return
    }
    try {
      answer(invoke, Identity.getAuthorizationClient(activity).getAuthorizationResultFromIntent(result.data))
    } catch (e: Exception) {
      invoke.reject(e.message ?: "authorization_failed")
    }
  }

  private fun answer(invoke: Invoke, result: AuthorizationResult) {
    val token = result.accessToken
    if (token.isNullOrEmpty()) {
      invoke.reject("no_token")
      return
    }
    val out = JSObject()
    out.put("accessToken", token)
    invoke.resolve(out)
  }
}
