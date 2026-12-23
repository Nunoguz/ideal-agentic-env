package com.example.library.webhooks;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalStateException;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Arrays;
import java.util.Base64;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.Test;

class WebhookSignatureTests {

  private static final long AT = 1_800_000_000L;
  private static final byte[] BODY = "{\"type\":\"order.paid\"}".getBytes(StandardCharsets.UTF_8);
  private static final String SECRET = secret(1);
  private static final String SIGNATURE = "v1,Yj19w04/OoWZ8ain1DyhGEHxOD/sPbxICkO1q1/qd3A="; // computed with OpenSSL

  private static String secret(int fill) {
    byte[] key = new byte[24];
    Arrays.fill(key, (byte) fill);
    return "whsec_" + Base64.getEncoder().encodeToString(key);
  }

  private static Optional<String> verify(List<String> secrets, String id, String signatures, byte[] body, long now) {
    return WebhookSignature.verify(secrets, id, String.valueOf(AT), signatures, body, Instant.ofEpochSecond(now));
  }

  @Test
  void acceptsAFreshSignatureAndBothSecretsDuringAChange() {
    assertThat(WebhookSignature.sign(SECRET, "msg_1", AT, BODY)).isEqualTo(SIGNATURE);
    assertThat(verify(List.of(SECRET), "msg_1", "v2a,x " + SIGNATURE, BODY, AT + 300)).contains("msg_1");
    assertThat(verify(List.of(secret(2), SECRET), "msg_1", SIGNATURE, BODY, AT)).contains("msg_1");
  }

  @Test
  void refusesEverythingElse() {
    assertThat(verify(List.of(secret(2)), "msg_1", SIGNATURE, BODY, AT)).isEmpty();
    assertThat(verify(List.of(SECRET), "msg_2", SIGNATURE, BODY, AT)).isEmpty();
    assertThat(verify(List.of(SECRET), null, SIGNATURE, BODY, AT)).isEmpty();
    assertThat(verify(List.of(SECRET), "msg_1", null, BODY, AT)).isEmpty();
    assertThat(verify(List.of(SECRET), "msg_1", "", BODY, AT)).isEmpty();
    assertThat(verify(List.of(SECRET), "msg_1", SIGNATURE, "{}".getBytes(StandardCharsets.UTF_8), AT)).isEmpty();
    assertThat(verify(List.of(SECRET), "msg_1", SIGNATURE, BODY, AT + 301)).isEmpty();
    assertThat(verify(List.of(SECRET), "msg_1", SIGNATURE, BODY, AT - 301)).isEmpty();
    assertThatIllegalStateException().isThrownBy(() -> verify(List.of(""), "msg_1", SIGNATURE, BODY, AT));
  }
}
