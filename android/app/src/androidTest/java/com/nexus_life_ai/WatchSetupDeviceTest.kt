package com.nexus_life_ai

import android.content.Context
import android.content.pm.PackageManager
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Assume.assumeTrue
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File
import java.security.Signature
import java.util.Arrays

/** Run only on a disposable emulator. No login, external network, microphone or owner data needed. */
@RunWith(AndroidJUnit4::class)
class WatchSetupDeviceTest {
  private val context get() = InstrumentationRegistry.getInstrumentation().targetContext

  @Test fun detectsAndroidWirelessDebuggingProtocolOnLoopback() {
    // The QA runner explicitly enables Wireless debugging on its disposable emulator and supplies
    // its real daemon port. Never change debugging settings automatically on an arbitrary device.
    val port = InstrumentationRegistry.getArguments().getString("wirelessDebugPort")?.toIntOrNull()
    assumeTrue("Optional real-adbd check requires wirelessDebugPort", port != null && port in 1..65535)
    assertEquals(port, WatchConnectionFinder.find("127.0.0.1", listOf(port!!), 5_000))
  }

  @Test fun embeddedWatchPackageMatchesPhoneVersionAndSigningIdentity() {
    val info = WatchInstaller.info(context).getJSONObject("bundled")
    assertEquals(BuildConfig.VERSION_CODE.toLong(), info.getLong("versionCode"))
    assertEquals(BuildConfig.VERSION_NAME, info.getString("versionName"))
    val watch = context.packageManager.getPackageArchiveInfo(File(context.cacheDir, "nexus-watch.apk").path, PackageManager.GET_SIGNING_CERTIFICATES)!!
    val phone = context.packageManager.getPackageInfo(context.packageName, PackageManager.GET_SIGNING_CERTIFICATES)
    assertEquals(phone.packageName, watch.packageName)
    assertTrue(Arrays.equals(phone.signingInfo!!.apkContentsSigners[0].toByteArray(), watch.signingInfo!!.apkContentsSigners[0].toByteArray()))
  }

  @Test fun adbCertificateAndEncryptedIdentitySurviveReload() {
    // Exercise the real Android certificate provider and Keystore storage, not JVM stubs.
    val method = WatchInstaller::class.java.getDeclaredMethod("identity", Context::class.java).apply { isAccessible = true }
    val first = method.invoke(WatchInstaller, context) as WatchInstaller.Identity
    first.cert.verify(first.cert.publicKey)
    WatchInstaller.Link(first).close()
    WatchInstaller::class.java.getDeclaredField("identity").apply { isAccessible = true }.set(null, null)
    val restored = method.invoke(WatchInstaller, context) as WatchInstaller.Identity
    assertArrayEquals(first.cert.encoded, restored.cert.encoded)
    val message = "Nexus test identity".toByteArray()
    val signature = Signature.getInstance("SHA256withRSA").run { initSign(restored.key); update(message); sign() }
    assertTrue(Signature.getInstance("SHA256withRSA").run { initVerify(first.cert); update(message); verify(signature) })
    assertFalse(File(context.noBackupFilesDir, "watch-adb-identity").readText().contains("\"key\""))
  }

  @Test fun cachedServerQuietHoursAreAvailableWithoutNetwork() {
    NexusStore(context).use { store ->
      val previous = store.cacheGet("/settings")
      try {
        store.cacheSet("/settings", JSONObject().put("preferences", JSONObject()
          .put("quietStart", "22:00").put("quietEnd", "07:00").put("timezone", "America/New_York")).toString())
        val hours = RecorderQuietHours.load(context)!!
        assertEquals("22:00", hours.start)
        assertEquals("07:00", hours.end)
        assertEquals("America/New_York", hours.timezone)
        assertTrue(RecorderQuietHours.status(context).getBoolean("configured"))
        store.cacheSet("/settings", "{}")
        assertNull(RecorderQuietHours.load(context))
      } finally { store.cacheSet("/settings", previous ?: "{}") }
    }
  }
}
