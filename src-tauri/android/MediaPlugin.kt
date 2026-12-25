// The person's own files on the phone (docs/ANDROID.md), copied into the
// generated Android project by scripts/build-android.sh.
//
// pick: the system picker (ACTION_OPEN_DOCUMENT) with a lasting read
// permission, so the app keeps the address of the file, never a copy.
// info / readImage: facts and image bytes through the content resolver.
// open / share: hand the file to another app (a player, the TikTok app).
// saveImage: an image the app made goes to the gallery, album Pictures/IMUNIXX.
// copyToCache / saveFile / network: files carried between the person's devices
// through their Google Drive (0.16): a copy to send, a received file kept in
// Download/IMUNIXX, and whether the phone is on Wi-Fi (no mobile data spent).
package app.imunixx.android

import android.annotation.TargetApi
import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.database.Cursor
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.DocumentsContract
import android.provider.MediaStore
import android.provider.OpenableColumns
import android.provider.Settings
import android.util.Base64
import androidx.activity.result.ActivityResult
import androidx.core.content.FileProvider
import app.tauri.annotation.ActivityCallback
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSArray
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import java.io.File

@InvokeArg
class PickArgs {
  var kind: String = "any"
  var multiple: Boolean = false
}

@InvokeArg
class UriArgs {
  var uri: String = ""
}

@InvokeArg
class ShareArgs {
  var uri: String = ""
  var target: String = "any"
}

@InvokeArg
class SaveImageArgs {
  var path: String = ""
  var name: String = ""
}

@InvokeArg
class CopyArgs {
  var uri: String = ""
  var max: Long = 0
}

@InvokeArg
class InstallArgs {
  var path: String = ""
}

@TauriPlugin
class MediaPlugin(private val activity: Activity) : Plugin(activity) {
  private val imageMax = 25L * 1024 * 1024
  // The TikTok app has one package name per region.
  private val tiktokPackages = listOf("com.zhiliaoapp.musically", "com.ss.android.ugc.trill")

  private fun ok(): JSObject = JSObject().apply { put("ok", true) }

  @Command
  fun pick(invoke: Invoke) {
    val args = invoke.parseArgs(PickArgs::class.java)
    val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
      addCategory(Intent.CATEGORY_OPENABLE)
      type = when (args.kind) {
        "image" -> "image/*"
        "video" -> "video/*"
        else -> "*/*"
      }
      putExtra(Intent.EXTRA_ALLOW_MULTIPLE, args.multiple)
      addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION)
    }
    try {
      startActivityForResult(invoke, intent, "onPicked")
    } catch (e: ActivityNotFoundException) {
      invoke.reject("no_app")
    }
  }

  @ActivityCallback
  private fun onPicked(invoke: Invoke, result: ActivityResult) {
    val files = JSArray()
    val data = result.data
    if (result.resultCode == Activity.RESULT_OK && data != null) {
      val uris = mutableListOf<Uri>()
      val clip = data.clipData
      if (clip != null) {
        for (i in 0 until clip.itemCount) clip.getItemAt(i).uri?.let { uris.add(it) }
      } else {
        data.data?.let { uris.add(it) }
      }
      for (uri in uris) {
        try {
          activity.contentResolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION)
        } catch (e: SecurityException) {
          // Some providers give only a one-time grant; the file still works now.
        }
        val facts = describe(uri)
        files.put(JSObject().apply {
          put("uri", uri.toString())
          put("name", facts.optString("name", ""))
        })
      }
    }
    invoke.resolve(JSObject().apply { put("files", files) })
  }

  private fun describe(uri: Uri): JSObject {
    val out = JSObject()
    out.put("exists", false)
    try {
      activity.contentResolver.query(uri, null, null, null, null)?.use { c: Cursor ->
        if (c.moveToFirst()) {
          out.put("exists", true)
          val name = c.getColumnIndex(OpenableColumns.DISPLAY_NAME)
          if (name >= 0 && !c.isNull(name)) out.put("name", c.getString(name))
          val size = c.getColumnIndex(OpenableColumns.SIZE)
          if (size >= 0 && !c.isNull(size)) out.put("size", c.getLong(size))
          val modified = c.getColumnIndex(DocumentsContract.Document.COLUMN_LAST_MODIFIED)
          if (modified >= 0 && !c.isNull(modified)) out.put("modified", c.getLong(modified))
        }
      }
    } catch (e: Exception) {
      // Deleted, moved, or the permission was taken back: reported as missing.
      out.put("exists", false)
    }
    return out
  }

  @Command
  fun info(invoke: Invoke) {
    val args = invoke.parseArgs(UriArgs::class.java)
    invoke.resolve(describe(Uri.parse(args.uri)))
  }

  @Command
  fun readImage(invoke: Invoke) {
    val args = invoke.parseArgs(UriArgs::class.java)
    val uri = Uri.parse(args.uri)
    try {
      val resolver = activity.contentResolver
      val mime = resolver.getType(uri) ?: "image/png"
      if (!mime.startsWith("image/")) {
        invoke.reject("not_image")
        return
      }
      val bytes = resolver.openInputStream(uri)?.use { input ->
        val buffer = java.io.ByteArrayOutputStream()
        val chunk = ByteArray(64 * 1024)
        var total = 0L
        while (true) {
          val n = input.read(chunk)
          if (n < 0) break
          total += n
          if (total > imageMax) throw IllegalStateException("too_large")
          buffer.write(chunk, 0, n)
        }
        buffer.toByteArray()
      } ?: run {
        invoke.reject("not_found")
        return
      }
      val data = Base64.encodeToString(bytes, Base64.NO_WRAP)
      invoke.resolve(JSObject().apply { put("dataUrl", "data:$mime;base64,$data") })
    } catch (e: IllegalStateException) {
      invoke.reject("too_large")
    } catch (e: Exception) {
      invoke.reject("not_found")
    }
  }

  @Command
  fun open(invoke: Invoke) {
    val args = invoke.parseArgs(UriArgs::class.java)
    val uri = Uri.parse(args.uri)
    val intent = Intent(Intent.ACTION_VIEW).apply {
      setDataAndType(uri, activity.contentResolver.getType(uri) ?: "*/*")
      addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
    }
    try {
      activity.startActivity(Intent.createChooser(intent, null))
      invoke.resolve(ok())
    } catch (e: ActivityNotFoundException) {
      invoke.reject("no_app")
    }
  }

  @Command
  fun share(invoke: Invoke) {
    val args = invoke.parseArgs(ShareArgs::class.java)
    val uri = Uri.parse(args.uri)
    val mime = activity.contentResolver.getType(uri) ?: "video/*"
    fun sendIntent(pkg: String?) = Intent(Intent.ACTION_SEND).apply {
      type = mime
      putExtra(Intent.EXTRA_STREAM, uri)
      clipData = ClipData.newRawUri("", uri)
      addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
      if (pkg != null) setPackage(pkg)
    }
    if (args.target == "tiktok") {
      for (pkg in tiktokPackages) {
        try {
          activity.startActivity(sendIntent(pkg))
          invoke.resolve(ok())
          return
        } catch (e: ActivityNotFoundException) {
          // Not this region's app; try the next.
        }
      }
      invoke.reject("tiktok_missing")
      return
    }
    try {
      activity.startActivity(Intent.createChooser(sendIntent(null), null))
      invoke.resolve(ok())
    } catch (e: ActivityNotFoundException) {
      invoke.reject("no_app")
    }
  }

  @Command
  fun saveImage(invoke: Invoke) {
    val args = invoke.parseArgs(SaveImageArgs::class.java)
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
      invoke.reject("unsupported")
      return
    }
    val resolver = activity.contentResolver
    val values = ContentValues().apply {
      put(MediaStore.Images.Media.DISPLAY_NAME, args.name)
      put(MediaStore.Images.Media.MIME_TYPE, "image/png")
      put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/IMUNIXX")
      put(MediaStore.Images.Media.IS_PENDING, 1)
    }
    val target = resolver.insert(MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY), values)
    if (target == null) {
      invoke.reject("not_saved")
      return
    }
    try {
      resolver.openOutputStream(target)?.use { out -> File(args.path).inputStream().use { it.copyTo(out) } }
        ?: throw IllegalStateException("no stream")
      values.clear()
      values.put(MediaStore.Images.Media.IS_PENDING, 0)
      resolver.update(target, values, null, null)
      invoke.resolve(ok())
    } catch (e: Exception) {
      // Only the entry this call created is removed: an unfinished image.
      resolver.delete(target, null, null)
      invoke.reject("not_saved")
    }
  }

  /** Copies a phone file into the cache, on a background thread (videos can be large). */
  @Command
  fun copyToCache(invoke: Invoke) {
    val args = invoke.parseArgs(CopyArgs::class.java)
    Thread {
      val uri = Uri.parse(args.uri)
      val dir = File(activity.cacheDir, "sync-up").apply { mkdirs() }
      val target = File(dir, "up-" + System.nanoTime())
      try {
        var total = 0L
        activity.contentResolver.openInputStream(uri)?.use { input ->
          target.outputStream().use { out ->
            val chunk = ByteArray(1024 * 1024)
            while (true) {
              val n = input.read(chunk)
              if (n < 0) break
              total += n
              if (args.max > 0 && total > args.max) throw IllegalStateException("too_large")
              out.write(chunk, 0, n)
            }
          }
        } ?: throw IllegalArgumentException("not_found")
        invoke.resolve(JSObject().apply {
          put("path", target.absolutePath)
          put("size", total)
        })
      } catch (e: IllegalStateException) {
        target.delete()
        invoke.reject("too_large")
      } catch (e: Exception) {
        target.delete()
        invoke.reject("not_found")
      }
    }.start()
  }

  /** Keeps a file the core downloaded in Download/IMUNIXX and answers its address. */
  @Command
  fun saveFile(invoke: Invoke) {
    val args = invoke.parseArgs(SaveImageArgs::class.java)
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
      invoke.reject("unsupported")
      return
    }
    Thread { writeDownload(invoke, args) }.start()
  }

  @TargetApi(Build.VERSION_CODES.Q)
  private fun writeDownload(invoke: Invoke, args: SaveImageArgs) {
    val resolver = activity.contentResolver
    val ext = args.name.substringAfterLast('.', "").lowercase()
    val mime = android.webkit.MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext) ?: "application/octet-stream"
    val values = ContentValues().apply {
      put(MediaStore.Downloads.DISPLAY_NAME, args.name)
      put(MediaStore.Downloads.MIME_TYPE, mime)
      put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/IMUNIXX")
      put(MediaStore.Downloads.IS_PENDING, 1)
    }
    val target = resolver.insert(MediaStore.Downloads.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY), values)
    if (target == null) {
      invoke.reject("not_saved")
      return
    }
    try {
      resolver.openOutputStream(target)?.use { out -> File(args.path).inputStream().use { it.copyTo(out, 1024 * 1024) } }
        ?: throw IllegalStateException("no stream")
      values.clear()
      values.put(MediaStore.Downloads.IS_PENDING, 0)
      resolver.update(target, values, null, null)
      invoke.resolve(JSObject().apply { put("uri", target.toString()) })
    } catch (e: Exception) {
      // Only the entry this call created is removed: an unfinished file.
      resolver.delete(target, null, null)
      invoke.reject("not_saved")
    }
  }

  /** Whether the phone is online, and whether the network counts data (mobile). */
  @Command
  fun network(invoke: Invoke) {
    val out = JSObject()
    try {
      val cm = activity.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
      val caps = cm.getNetworkCapabilities(cm.activeNetwork)
      out.put("connected", caps != null)
      out.put("metered", caps == null || !caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED))
    } catch (e: Exception) {
      out.put("connected", false)
      out.put("metered", true)
    }
    invoke.resolve(out)
  }

  /**
   * Opens Android's installer on an APK the core downloaded into the app's
   * cache (a new version of IMUNIXX). Android itself checks that it is signed
   * with the same key before installing over this copy, so data stays.
   * The first time, Android asks the person to allow installs from IMUNIXX:
   * the settings page opens and this rejects with "unknown_sources".
   */
  @Command
  fun installApk(invoke: Invoke) {
    val args = invoke.parseArgs(InstallArgs::class.java)
    val file = File(args.path)
    if (!file.isFile || !file.canonicalPath.startsWith(activity.cacheDir.canonicalPath)) {
      invoke.reject("not_found")
      return
    }
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !activity.packageManager.canRequestPackageInstalls()) {
      try {
        activity.startActivity(
          Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + activity.packageName))
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        )
      } catch (e: ActivityNotFoundException) {
        // Some phones hide this page; the message tells where to find it.
      }
      invoke.reject("unknown_sources")
      return
    }
    val uri = FileProvider.getUriForFile(activity, activity.packageName + ".fileprovider", file)
    val intent = Intent(Intent.ACTION_VIEW).apply {
      setDataAndType(uri, "application/vnd.android.package-archive")
      addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
    }
    try {
      activity.startActivity(intent)
      invoke.resolve(ok())
    } catch (e: ActivityNotFoundException) {
      invoke.reject("no_app")
    }
  }
}
