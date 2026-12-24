// The phone's vault for AI keys (docs/ANDROID.md), copied into the generated
// Android project by scripts/build-android.sh.
//
// A key of the Android Keystore (AES-256-GCM, never leaves the secure
// hardware when the phone has it) encrypts each secret; only the encrypted
// bytes are kept, in the app's private preferences. The secret is never
// logged and never goes to the WebView: only the Rust core asks for it.
package app.imunixx.android

import android.app.Activity
import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

@InvokeArg
class VaultArgs {
  var name: String = ""
  var secret: String = ""
}

@TauriPlugin
class VaultPlugin(private val activity: Activity) : Plugin(activity) {
  private val alias = "imunixx.vault.v1"
  private val prefs by lazy { activity.getSharedPreferences("imunixx_vault", Context.MODE_PRIVATE) }

  private fun key(): SecretKey {
    val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
    (store.getEntry(alias, null) as? KeyStore.SecretKeyEntry)?.let { return it.secretKey }
    val gen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
    gen.init(
      KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
        .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
        .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
        .setKeySize(256)
        .build()
    )
    return gen.generateKey()
  }

  private fun valid(name: String) = name.matches(Regex("^[a-z0-9._-]{1,64}$"))

  @Command
  fun get(invoke: Invoke) {
    val args = invoke.parseArgs(VaultArgs::class.java)
    if (!valid(args.name)) return invoke.reject("bad_name")
    val stored = prefs.getString(args.name, null)
    val out = JSObject()
    if (stored == null) {
      out.put("found", false)
      return invoke.resolve(out)
    }
    try {
      val bytes = Base64.decode(stored, Base64.NO_WRAP)
      val cipher = Cipher.getInstance("AES/GCM/NoPadding")
      cipher.init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, bytes, 0, 12))
      val plain = cipher.doFinal(bytes, 12, bytes.size - 12)
      out.put("found", true)
      out.put("secret", String(plain, Charsets.UTF_8))
      invoke.resolve(out)
    } catch (e: Exception) {
      // The Keystore key is gone (phone reset, backup restored elsewhere):
      // the old secret cannot be read again, so it is dropped.
      prefs.edit().remove(args.name).apply()
      out.put("found", false)
      invoke.resolve(out)
    }
  }

  @Command
  fun set(invoke: Invoke) {
    val args = invoke.parseArgs(VaultArgs::class.java)
    if (!valid(args.name) || args.secret.isEmpty()) return invoke.reject("bad_args")
    try {
      val cipher = Cipher.getInstance("AES/GCM/NoPadding")
      cipher.init(Cipher.ENCRYPT_MODE, key())
      val sealed = cipher.iv + cipher.doFinal(args.secret.toByteArray(Charsets.UTF_8))
      if (!prefs.edit().putString(args.name, Base64.encodeToString(sealed, Base64.NO_WRAP)).commit()) return invoke.reject("write_failed")
      invoke.resolve()
    } catch (e: Exception) {
      invoke.reject("keystore")
    }
  }

  @Command
  fun delete(invoke: Invoke) {
    val args = invoke.parseArgs(VaultArgs::class.java)
    if (!valid(args.name)) return invoke.reject("bad_name")
    prefs.edit().remove(args.name).commit()
    invoke.resolve()
  }
}
