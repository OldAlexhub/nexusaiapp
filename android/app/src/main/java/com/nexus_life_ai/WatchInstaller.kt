package com.nexus_life_ai

import android.content.Context
import android.content.pm.PackageInfo
import android.net.nsd.NsdManager
import android.net.nsd.NsdServiceInfo
import android.os.Build
import android.sun.security.x509.AlgorithmId
import android.sun.security.x509.CertificateAlgorithmId
import android.sun.security.x509.CertificateExtensions
import android.sun.security.x509.CertificateIssuerName
import android.sun.security.x509.CertificateSerialNumber
import android.sun.security.x509.CertificateSubjectName
import android.sun.security.x509.CertificateValidity
import android.sun.security.x509.CertificateVersion
import android.sun.security.x509.CertificateX509Key
import android.sun.security.x509.KeyIdentifier
import android.sun.security.x509.SubjectKeyIdentifierExtension
import android.sun.security.x509.X500Name
import android.sun.security.x509.X509CertImpl
import android.sun.security.x509.X509CertInfo
import android.util.Base64
import android.util.Log
import androidx.core.content.pm.PackageInfoCompat
import io.github.muntashirakon.adb.AbsAdbConnectionManager
import io.github.muntashirakon.adb.AdbAuthenticationFailedException
import io.github.muntashirakon.adb.AdbPairingRequiredException
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.io.File
import java.net.Inet4Address
import java.net.NetworkInterface
import java.security.KeyFactory
import java.security.KeyPairGenerator
import java.security.PrivateKey
import java.security.SecureRandom
import java.security.cert.Certificate
import java.security.cert.CertificateFactory
import java.security.spec.PKCS8EncodedKeySpec
import java.util.Collections
import java.util.Date
import java.util.concurrent.CountDownLatch
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Installs the Galaxy Watch app that ships inside this phone APK (assets/watch/nexus-watch.apk) over the
 * watch's Wireless debugging: the same ADB pairing and TLS connection a computer would use, so no PC.
 *
 *  1. Watch: Developer options → Wireless debugging → Pair new device (it shows a 6-digit code).
 *  2. Phone: type the code. The phone finds the watch on the Wi-Fi (mDNS), pairs, connects, installs,
 *     grants the microphone and notification permissions, opens the watch app with the mic on and
 *     switches Wireless debugging off again.
 *
 * Updates need only Wireless debugging switched on: both sides remember the pairing. The phone's ADB key
 * lives in no-backup storage, sealed with the Android Keystore key NexusStore uses.
 */
object WatchInstaller {
  private const val ASSET = "watch/nexus-watch.apk"
  private const val PACKAGE = "com.nexus_life_ai"
  private const val ACTIVITY = "$PACKAGE/com.nexus_life_ai.wear.WatchMainActivity"
  /** Extra the watch app reads to switch its microphone on after an install from the phone. */
  private const val ARM_EXTRA = "com.nexus_life_ai.ARM"
  private const val PAIRING = "_adb-tls-pairing._tcp"
  private const val CONNECT = "_adb-tls-connect._tcp"
  private val busy = AtomicBoolean(false)
  private val cancelled = AtomicBoolean(false)
  @Volatile private var identity: Identity? = null

  internal class Identity(val key: PrivateKey, val cert: Certificate)

  internal class Link(private val id: Identity) : AbsAdbConnectionManager() {
    init {
      // The watch runs Wear OS 3 or later (Android 11+): ADB over TLS, 1 MB packets.
      setApi(30)
      setTimeout(15, TimeUnit.SECONDS)
      setThrowOnUnauthorised(true)
    }
    override fun getPrivateKey(): PrivateKey = id.key
    override fun getCertificate(): Certificate = id.cert
    override fun getDeviceName(): String = "Nexus phone"
    // The library's close() destroys the private key. Pairing and every subsequent connection share
    // this identity, so close only the connection; keep the saved pairing usable until app removal.
    override fun close() = disconnect()
  }

  private fun prefs(context: Context) = context.getSharedPreferences("nexus-watch-install", Context.MODE_PRIVATE)

  /** What this phone carries, what the watch last reported, and whether the two have been paired. */
  fun info(context: Context): JSONObject {
    val bundled = runCatching { bundledInfo(context) }.getOrNull()
    val status = WatchBridge.watchStatus(context)
    val p = prefs(context)
    return JSONObject()
      .put("bundled", bundled?.let { JSONObject().put("versionCode", PackageInfoCompat.getLongVersionCode(it)).put("versionName", it.versionName) } ?: JSONObject.NULL)
      .put("watch", status?.takeIf { it.has("appVersionCode") }?.let {
        JSONObject().put("versionCode", it.optLong("appVersionCode")).put("versionName", it.optString("appVersionName"))
      } ?: JSONObject.NULL)
      .put("paired", p.getLong("pairedAt", 0) > 0).put("pairedAt", p.getLong("pairedAt", 0))
      .put("installedAt", p.getLong("installedAt", 0)).put("installedVersion", p.getString("installedVersion", null) ?: JSONObject.NULL)
      .put("busy", busy.get())
  }

  /**
   * Pairs (when [code] is given) and installs. [address] is optional: the "IP address & Port" from the
   * watch, used when mDNS cannot find it (pairing address with a code, connection address without).
   */
  fun install(context: Context, code: String, address: String, progress: (JSONObject) -> Unit): JSONObject {
    check(busy.compareAndSet(false, true)) { "The watch is already being set up" }
    cancelled.set(false)
    try {
      return run(context, code.trim(), address.trim(), progress)
    } finally {
      busy.set(false)
    }
  }

  fun cancelDiscovery() { cancelled.set(true) }
  private fun checkCancelled() { check(!cancelled.get()) { "Watch search cancelled. Any saved pairing is kept." } }

  private fun run(context: Context, code: String, address: String, progress: (JSONObject) -> Unit): JSONObject {
    fun step(phase: String, percent: Int? = null) = progress(JSONObject().put("phase", phase).apply { if (percent != null) put("percent", percent) })
    val apk = bundledApk(context) ?: error("This phone build does not carry the watch app")
    val bundled = bundledInfo(context) ?: error("The bundled watch app could not be read")
    require(code.isEmpty() || code.matches(Regex("[0-9]{6}"))) { "The pairing code has 6 digits" }
    val typed = parseAddress(address)
    require(address.isEmpty() || typed != null) { "Type the address like 192.168.1.20:37123" }
    val id = identity(context)
    val p = prefs(context)
    var host: String? = typed?.first
    var pairingPort = 0

    if (code.isNotEmpty()) {
      step("searching")
      val target = typed?.takeIf { it.second > 0 }
        ?: discover(context, PAIRING, host, 20_000, true).firstOrNull()
        ?: error("Could not find the watch's pairing screen. Keep “Pair new device” open on the watch, with the phone and watch on the same Wi-Fi, or type the address it shows.")
      step("pairing")
      checkCancelled()
      pairingPort = target.second
      val paired = try {
        Link(id).use { it.pair(target.first, target.second, code) }
      } catch (e: Exception) {
        false
      }
      check(paired) { "Pairing failed. Check the 6-digit code: it changes every time “Pair new device” opens." }
      host = target.first
      p.edit().putLong("pairedAt", System.currentTimeMillis()).putString("host", host).putInt("port", 0).apply()
      step("paired")
    }

    step("connecting")
    checkCancelled()
    val candidates = mutableListOf<Pair<String, Int>>()
    if (code.isEmpty() && typed != null && typed.second > 0) candidates += typed
    else {
      val last = p.getString("host", null)
      val found = discover(context, CONNECT, host, if (host != null) 15_000 else 8_000, host != null)
      candidates += found.sortedBy { if (it.first == last) 0 else 1 }
    }

    // Pairing already told us where this watch is. Do not require mDNS a second time just to find its
    // random connection port. This also recovers an existing 1.9.3 pairing after an in-place update.
    val pairedHost = p.getString("host", null).takeIf {
      p.getLong("pairedAt", 0) > 0 && (host == null || host == it)
    }
    fun findDirect(): Pair<String, Int>? {
      if (pairedHost == null || pairedHost in ownAddresses()) return null
      step("locating", 0)
      return WatchConnectionFinder.find(pairedHost,
        WatchConnectionFinder.ports(if (p.getString("host", null) == pairedHost) p.getInt("port", 0) else 0, pairingPort),
        cancelled = { cancelled.get() }, onProgress = { step("locating", it) })?.let { pairedHost to it }
        .also { checkCancelled() }
    }
    var usedDirect = false
    if (candidates.isEmpty()) { findDirect()?.let { candidates += it }; usedDirect = true }
    checkCancelled()
    if (candidates.isEmpty()) error(if (p.getLong("pairedAt", 0) > 0)
      "Your pairing is saved. Keep the watch awake on the main Wireless debugging screen with Wireless debugging on, then tap Connect & install. Both devices must be on the same Wi-Fi."
      else "Could not find the watch. Open Wireless debugging on the watch and pair it with this phone first.")

    var link: Link? = null
    var refused = false
    var candidateIndex = 0
    while (candidateIndex < candidates.size) {
      val (h, port) = candidates[candidateIndex++]
      checkCancelled()
      val attempt = Link(id)
      var phase = "authentication"
      try {
        val connected = attempt.connect(h, port)
        phase = "watch identification"
        if (connected && attempt.shell("getprop ro.build.characteristics").contains("watch")) {
          link = attempt; host = h
          p.edit().putString("host", h).putInt("port", port).apply()
          break
        }
      } catch (e: Exception) {
        // Phase and exception type only: never log identity material, addresses or command output.
        Log.w("NexusWatchInstall", "$phase failed (${e.javaClass.simpleName})")
        if (e is AdbAuthenticationFailedException || e is AdbPairingRequiredException) refused = true
      }
      runCatching { attempt.close() }
      if (candidateIndex == candidates.size && !usedDirect) {
        usedDirect = true
        findDirect()?.let { if (it !in candidates) candidates += it }
      }
    }
    val watch = link ?: run {
      checkCancelled()
      error(if (refused && code.isEmpty()) "The watch has not been paired with this phone yet. On the watch open Wireless debugging → Pair new device and type the code here."
        else "Could not connect to the watch. Keep Wireless debugging on and try again.")
    }

    try {
      checkCancelled()
      step("checking")
      val installed = Regex("""package:${Regex.escape(PACKAGE)} versionCode:(\d+)""")
        .find(watch.shell("cmd package list packages --show-versioncode $PACKAGE"))?.groupValues?.get(1)?.toLongOrNull()
      val target = PackageInfoCompat.getLongVersionCode(bundled)
      val upToDate = installed != null && installed >= target
      if (!upToDate) {
        step("installing", 0)
        val output = push(watch, apk) { step("installing", it) }
        check(output.contains("Success")) { refusal(output) }
      }
      step("finishing")
      val microphoneReady = runCatching {
        watch.shell("pm grant $PACKAGE android.permission.RECORD_AUDIO && echo NEXUS_MIC_READY")
          .lineSequence().any { it.trim() == "NEXUS_MIC_READY" }
      }.getOrDefault(false)
      runCatching { watch.shell("pm grant $PACKAGE android.permission.POST_NOTIFICATIONS 2>/dev/null") }
      // A first install opens with the mic on; an update just reopens the app so listening resumes.
      val opened = runCatching {
        val output = watch.shell(if (installed == null) "am start -W -n $ACTIVITY --ez $ARM_EXTRA true" else "am start -W -n $ACTIVITY")
        output.lineSequence().any { it.trim() == "Status: ok" }
      }.getOrDefault(false)
      runCatching { WatchBridge.publish(context) }
      p.edit().putString("host", host).putLong("installedAt", System.currentTimeMillis()).putString("installedVersion", bundled.versionName).apply()
      // Wireless debugging is only needed for the install; switching it off ends this connection.
      // Do not claim success just because ADB accepted a stream. Some watches reject the setting;
      // others disconnect before acknowledging it. In either case the UI asks the owner to check.
      val off = runCatching {
        watch.shell("settings put global adb_wifi_enabled 0 && settings get global adb_wifi_enabled").trim() == "0"
      }.getOrDefault(false)
      step("done", 100)
      return JSONObject().put("installed", !upToDate).put("versionName", bundled.versionName)
        .put("previousVersionCode", installed ?: JSONObject.NULL).put("wirelessDebuggingOff", off)
        .put("needsWatchSetup", !microphoneReady || !opened)
    } finally {
      runCatching { watch.close() }
    }
  }

  private fun refusal(output: String): String {
    val reason = Regex("""Failure \[([A-Z_]+)""").find(output)?.groupValues?.get(1)
    return when (reason) {
      "INSTALL_FAILED_UPDATE_INCOMPATIBLE" ->
        "The watch has a Nexus app signed with a different key. Uninstall Nexus from the watch, then install again."
      "INSTALL_FAILED_INSUFFICIENT_STORAGE" -> "The watch is out of storage."
      null -> "The watch did not accept the app"
      else -> "The watch did not accept the app ($reason)"
    }
  }

  /** Streams the APK into `cmd package install`, reporting whole percents. */
  private fun push(link: Link, apk: File, onPercent: (Int) -> Unit): String {
    val size = apk.length()
    val marker = WatchCommandOutput.marker()
    link.openStream("exec:" + WatchCommandOutput.command("cmd package install -r -S $size", marker)).use { stream ->
      val out = stream.openOutputStream()
      val buffer = ByteArray(64 * 1024)
      var sent = 0L
      var last = 0
      apk.inputStream().use { input ->
        while (true) {
          val n = input.read(buffer)
          if (n < 0) break
          out.write(buffer, 0, n)
          sent += n
          val percent = (sent * 100 / size).toInt()
          if (percent != last) { last = percent; onPercent(percent) }
        }
      }
      out.flush()
      return WatchCommandOutput.read(stream.openInputStream(), marker)
    }
  }

  private fun Link.shell(command: String): String {
    val marker = WatchCommandOutput.marker()
    return openStream("exec:" + WatchCommandOutput.command(command, marker)).use {
      WatchCommandOutput.read(it.openInputStream(), marker)
    }
  }

  /** "192.168.1.20:37123" → host and port; a bare IP gives port 0 (used only to pick the watch). */
  internal fun parseAddress(text: String): Pair<String, Int>? {
    if (text.isEmpty()) return null
    val m = Regex("""^([0-9]{1,3}(?:\.[0-9]{1,3}){3})(?:\s*[:\s]\s*([0-9]{1,5}))?$""").find(text) ?: return null
    if (m.groupValues[1].split('.').any { it.toInt() !in 0..255 }) return null
    val port = m.groupValues[2].toIntOrNull() ?: 0
    return if (m.groupValues[2].isEmpty() || port in 1..65535) m.groupValues[1] to port else null
  }

  // ── mDNS: the watch advertises its pairing and connection ports while Wireless debugging is on ──

  private fun discover(context: Context, type: String, host: String?, waitMs: Long, firstOnly: Boolean): List<Pair<String, Int>> {
    val nsd = context.getSystemService(NsdManager::class.java) ?: return emptyList()
    val found = LinkedBlockingQueue<NsdServiceInfo>()
    val results = Collections.synchronizedList(mutableListOf<Pair<String, Int>>())
    val own = ownAddresses()
    val listener = object : NsdManager.DiscoveryListener {
      override fun onServiceFound(info: NsdServiceInfo) { found.add(info) }
      override fun onServiceLost(info: NsdServiceInfo) {}
      override fun onDiscoveryStarted(type: String) {}
      override fun onDiscoveryStopped(type: String) {}
      override fun onStartDiscoveryFailed(type: String, code: Int) {}
      override fun onStopDiscoveryFailed(type: String, code: Int) {}
    }
    try { nsd.discoverServices(type, NsdManager.PROTOCOL_DNS_SD, listener) }
    catch (_: Exception) { return emptyList() }
    try {
      val deadline = System.currentTimeMillis() + waitMs
      while (true) {
        val left = deadline - System.currentTimeMillis()
        if (left <= 0) break
        checkCancelled()
        val info = found.poll(minOf(left, 500L), TimeUnit.MILLISECONDS) ?: continue
        val resolved = resolve(nsd, info) ?: resolve(nsd, info) ?: continue
        val addresses = addressesOf(resolved).filter { it !in own }
        if (addresses.isEmpty()) continue
        if (host != null && host !in addresses) continue
        if (resolved.port !in 1..65535) continue
        for (address in addresses) {
          val entry = address to resolved.port
          if (entry !in results) results += entry
        }
        if (firstOnly) break
      }
    } finally {
      runCatching { nsd.stopServiceDiscovery(listener) }
    }
    return results.toList()
  }

  @Suppress("DEPRECATION")
  private fun resolve(nsd: NsdManager, info: NsdServiceInfo): NsdServiceInfo? {
    val done = CountDownLatch(1)
    var out: NsdServiceInfo? = null
    try { nsd.resolveService(info, object : NsdManager.ResolveListener {
      override fun onResolveFailed(info: NsdServiceInfo, code: Int) { done.countDown() }
      override fun onServiceResolved(info: NsdServiceInfo) { out = info; done.countDown() }
    }) } catch (_: Exception) { return null }
    val deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(5)
    while (!done.await(100, TimeUnit.MILLISECONDS)) {
      checkCancelled()
      if (System.nanoTime() >= deadline) return null
    }
    return out
  }

  @Suppress("DEPRECATION")
  private fun addressesOf(info: NsdServiceInfo): List<String> {
    val all = if (Build.VERSION.SDK_INT >= 34) info.hostAddresses else listOfNotNull(info.host)
    return all.sortedBy { if (it is Inet4Address) 0 else 1 }.mapNotNull { it.hostAddress }.distinct()
  }

  private fun ownAddresses(): Set<String> = runCatching {
    NetworkInterface.getNetworkInterfaces().toList().flatMap { it.inetAddresses.toList() }.mapNotNull { it.hostAddress }.toSet()
  }.getOrDefault(emptySet())

  // ── The watch app inside this APK ──

  @Synchronized
  private fun bundledApk(context: Context): File? {
    val file = File(context.cacheDir, "nexus-watch.apk")
    val installedAt = context.packageManager.getPackageInfo(context.packageName, 0).lastUpdateTime
    if (file.exists() && file.length() > 0 && file.lastModified() >= installedAt) return file
    val temporary = File(context.cacheDir, "nexus-watch.apk.part")
    try {
      context.assets.open(ASSET).use { input -> temporary.outputStream().use { input.copyTo(it, 65536) } }
    } catch (e: java.io.IOException) {
      temporary.delete()
      return null
    }
    file.delete()
    check(temporary.renameTo(file)) { "Could not prepare the watch app" }
    return file
  }

  private fun bundledInfo(context: Context): PackageInfo? =
    bundledApk(context)?.let { context.packageManager.getPackageArchiveInfo(it.path, 0) }

  // ── This phone's ADB identity (RSA key + self-signed certificate), created once ──

  @Synchronized
  private fun identity(context: Context): Identity {
    identity?.let { return it }
    val file = File(context.noBackupFilesDir, "watch-adb-identity")
    val store = NexusStore(context)
    val loaded = runCatching {
      val json = JSONObject(store.open(file.readText()))
      Identity(
        KeyFactory.getInstance("RSA").generatePrivate(PKCS8EncodedKeySpec(Base64.decode(json.getString("key"), Base64.NO_WRAP))),
        CertificateFactory.getInstance("X.509").generateCertificate(ByteArrayInputStream(Base64.decode(json.getString("cert"), Base64.NO_WRAP))),
      )
    }.getOrNull()
    val result = loaded ?: create().also {
      file.writeText(store.seal(JSONObject()
        .put("key", Base64.encodeToString(it.key.encoded, Base64.NO_WRAP))
        .put("cert", Base64.encodeToString(it.cert.encoded, Base64.NO_WRAP)).toString()))
    }
    identity = result
    return result
  }

  private fun create(): Identity {
    val pair = KeyPairGenerator.getInstance("RSA").apply { initialize(2048) }.generateKeyPair()
    val name = X500Name("CN=Nexus phone")
    val from = Date()
    val until = Date(from.time + 30L * 365 * 86_400_000)
    val info = X509CertInfo().apply {
      set(X509CertInfo.VERSION, CertificateVersion(CertificateVersion.V3))
      set(X509CertInfo.SERIAL_NUMBER, CertificateSerialNumber(SecureRandom().nextInt() and Int.MAX_VALUE))
      set(X509CertInfo.ALGORITHM_ID, CertificateAlgorithmId(AlgorithmId.get("SHA512withRSA")))
      set(X509CertInfo.SUBJECT, CertificateSubjectName(name))
      set(X509CertInfo.KEY, CertificateX509Key(pair.public))
      set(X509CertInfo.VALIDITY, CertificateValidity(from, until))
      set(X509CertInfo.ISSUER, CertificateIssuerName(name))
      set(X509CertInfo.EXTENSIONS, CertificateExtensions().apply {
        set(SubjectKeyIdentifierExtension.NAME, SubjectKeyIdentifierExtension(KeyIdentifier(pair.public).identifier))
      })
    }
    val signed = X509CertImpl(info).apply { sign(pair.private, "SHA512withRSA") }
    val cert = CertificateFactory.getInstance("X.509").generateCertificate(ByteArrayInputStream(signed.encoded))
    return Identity(pair.private, cert)
  }
}
