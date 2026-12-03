package expo.modules.kakaonavigation

import android.content.Context
import android.os.Handler
import android.os.Looper
import android.util.AtomicFile
import com.android.installreferrer.api.InstallReferrerClient
import com.android.installreferrer.api.InstallReferrerStateListener
import java.net.URLDecoder
import java.io.File
import java.util.concurrent.atomic.AtomicBoolean

internal object InstallInvite {
  // Install state must not be restored from Android backup onto a new install.
  private fun stateFile(context: Context) = AtomicFile(File(context.noBackupFilesDir, "pinwork_install_invite"))
  @Synchronized private fun state(context: Context): Pair<Boolean, String?> = try {
    val text = stateFile(context).openRead().use { String(it.readBytes(), Charsets.UTF_8) }
    true to text.takeIf { it.matches(Regex("[A-Za-z0-9_-]{43}")) }
  } catch (_: Exception) { false to null }
  @Synchronized private fun save(context: Context, token: String?) {
    val file = stateFile(context)
    val stream = file.startWrite()
    try { stream.write((token ?: "").toByteArray(Charsets.UTF_8)); file.finishWrite(stream) }
    catch (failure: Exception) { file.failWrite(stream); throw failure }
  }

  fun acknowledge(context: Context) {
    save(context, null)
  }

  fun read(context: Context, resolve: (String?) -> Unit) {
    val saved = state(context)
    if (saved.first) { resolve(saved.second); return }
    val client = InstallReferrerClient.newBuilder(context).build()
    val finished = AtomicBoolean(false)
    val handler = Handler(Looper.getMainLooper())
    fun finish(token: String?) {
      if (!finished.compareAndSet(false, true)) return
      runCatching { client.endConnection() }
      resolve(token)
    }
    handler.postDelayed({ finish(null) }, 6000)
    try {
      client.startConnection(object : InstallReferrerStateListener {
        override fun onInstallReferrerSetupFinished(code: Int) {
          if (finished.get()) return
          if (code == InstallReferrerClient.InstallReferrerResponse.OK) {
            try {
              val referrer = client.installReferrer.installReferrer
              val values = referrer.split('&').mapNotNull {
                val pair = it.split('=', limit = 2)
                if (pair.size == 2 && URLDecoder.decode(pair[0], "UTF-8") == "pinwork_invite") URLDecoder.decode(pair[1], "UTF-8") else null
              }
              val token = values.singleOrNull()?.takeIf { it.matches(Regex("[A-Za-z0-9_-]{43}")) }
              // An explicit dismissal may have happened while Play was responding.
              val current = state(context)
              if (current.first) { finish(current.second); return }
              save(context, token)
              finish(token)
            } catch (_: Exception) { finish(null) }
          } else {
            if (code == InstallReferrerClient.InstallReferrerResponse.FEATURE_NOT_SUPPORTED) runCatching { save(context, null) }
            finish(null)
          }
        }
        override fun onInstallReferrerServiceDisconnected() { finish(null) }
      })
    } catch (_: Exception) { finish(null) }
  }
}
