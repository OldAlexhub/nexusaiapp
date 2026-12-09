package com.nexus_life_ai

import org.junit.Assert.*
import org.junit.Test
import java.security.PrivateKey
import java.security.PublicKey
import java.security.cert.Certificate

class WatchInstallerTest {
  @Test fun acceptsWatchAddressAndOptionalHostFilter() {
    assertEquals("192.168.1.20" to 37123, WatchInstaller.parseAddress("192.168.1.20:37123"))
    assertEquals("192.168.1.20" to 0, WatchInstaller.parseAddress("192.168.1.20"))
    assertEquals("10.0.0.1" to 65535, WatchInstaller.parseAddress("10.0.0.1:65535"))
  }

  @Test fun rejectsInvalidAddressesBeforeOpeningConnections() {
    for (address in listOf("", "999.1.1.1:37123", "1.1.1.1:0", "1.1.1.1:65536",
      "1.1.1.1:-1", "1.1.1.1:", "1.1.1.1:37123; reboot", "example.com:37123")) {
      assertNull(address, WatchInstaller.parseAddress(address))
    }
  }

  @Test fun closingPairingAndConnectionKeepsSharedIdentityUsable() {
    // libadb's default close destroys this key. A single identity is reused after pairing and on
    // retries, so closing either link must not destroy it (even for providers that support destroy).
    var destroyed = false
    val key = object : PrivateKey {
      override fun getAlgorithm() = "RSA"
      override fun getFormat() = "PKCS#8"
      override fun getEncoded() = byteArrayOf()
      override fun destroy() { destroyed = true }
      override fun isDestroyed() = destroyed
    }
    val cert = object : Certificate("X.509") {
      override fun getEncoded() = byteArrayOf()
      override fun verify(key: PublicKey) {}
      override fun verify(key: PublicKey, provider: String) {}
      override fun getPublicKey(): PublicKey = throw UnsupportedOperationException()
      override fun toString() = "Test certificate"
    }
    val identity = WatchInstaller.Identity(key, cert)
    WatchInstaller.Link(identity).use { }
    WatchInstaller.Link(identity).use { }
    assertFalse("Pairing identity must survive connection cleanup", destroyed)
  }
}
