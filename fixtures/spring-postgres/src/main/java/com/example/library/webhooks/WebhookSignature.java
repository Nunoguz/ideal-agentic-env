package com.example.library.webhooks;

import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.Base64;
import java.util.List;
import java.util.Optional;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

/** Standard Webhooks, symmetric signatures. */
public final class WebhookSignature {

  private static final long TOLERANCE_SECONDS = 300;

  private WebhookSignature() {}

  /** The value of the webhook-signature header. */
  public static String sign(String secret, String id, long timestamp, byte[] rawBody) {
    byte[] key = Base64.getDecoder().decode(secret.startsWith("whsec_") ? secret.substring(6) : secret);
    if (key.length < 24) throw new IllegalStateException("A webhook secret has at least 24 bytes.");
    try {
      Mac mac = Mac.getInstance("HmacSHA256");
      mac.init(new SecretKeySpec(key, "HmacSHA256"));
      mac.update((id + "." + timestamp + ".").getBytes(StandardCharsets.UTF_8));
      return "v1," + Base64.getEncoder().encodeToString(mac.doFinal(rawBody));
    } catch (GeneralSecurityException e) {
      throw new IllegalStateException(e);
    }
  }

  /** The event id when the request is genuine and recent. Pass the old and the new secret during a change. */
  public static Optional<String> verify(
      List<String> secrets, String id, String timestamp, String signatures, byte[] rawBody, Instant now) {
    if (id == null || id.isEmpty() || timestamp == null || signatures == null || !timestamp.matches("[0-9]{1,12}")) {
      return Optional.empty();
    }
    long sentAt = Long.parseLong(timestamp);
    if (Math.abs(now.getEpochSecond() - sentAt) > TOLERANCE_SECONDS) return Optional.empty();
    for (String secret : secrets) {
      byte[] expected = sign(secret, id, sentAt, rawBody).getBytes(StandardCharsets.UTF_8);
      for (String given : signatures.split(" ")) {
        if (MessageDigest.isEqual(given.getBytes(StandardCharsets.UTF_8), expected)) return Optional.of(id);
      }
    }
    return Optional.empty();
  }
}
