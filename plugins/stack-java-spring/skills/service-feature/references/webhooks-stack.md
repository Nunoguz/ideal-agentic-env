# Webhooks and repeated requests in Spring Boot

Read `webhooks.md` first: it holds the decisions, the rules and the test list. The Java files below are compiled and tested
by this plugin's CI (Spring Boot 4.1, PostgreSQL).

## One effect per key

```sql
-- One row per processed request (webhook event or Idempotency-Key). Owned by com.example.library.webhooks.
CREATE TABLE once_key (
  scope       text NOT NULL,
  request_key text NOT NULL,
  request_hash text NOT NULL,
  status      integer,
  body        text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (scope, request_key)
);
CREATE INDEX once_key_created_at_ix ON once_key (created_at);
```

```java file=spring-postgres/src/main/java/com/example/library/webhooks/Once.java
package com.example.library.webhooks;

import java.util.function.Supplier;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Runs work once per key: the key, the effect and the answer are in one transaction. */
@Service
public class Once {

  public record Answer(int status, String body) {}

  public enum Kind { FIRST, REPEAT, MISMATCH }

  /** The answer is null for MISMATCH. */
  public record Result(Kind kind, Answer answer) {}

  private record Row(String requestHash, Integer status, String body) {}

  private final JdbcClient jdbc;

  Once(JdbcClient jdbc) {
    this.jdbc = jdbc;
  }

  @Transactional
  public Result run(String scope, String key, String requestHash, Supplier<Answer> work) {
    // PostgreSQL: a second request with the same key waits here until the first has committed or rolled back.
    int inserted = jdbc.sql("INSERT INTO once_key (scope, request_key, request_hash) VALUES (?, ?, ?) ON CONFLICT DO NOTHING")
        .params(scope, key, requestHash).update();
    if (inserted == 0) {
      Row known = jdbc.sql("SELECT request_hash, status, body FROM once_key WHERE scope = ? AND request_key = ?")
          .params(scope, key).query(Row.class).single();
      return known.requestHash().equals(requestHash)
          ? new Result(Kind.REPEAT, new Answer(known.status(), known.body()))
          : new Result(Kind.MISMATCH, null);
    }
    Answer answer = work.get();
    if (answer.status() >= 500) throw new IllegalStateException("A failed request is not stored."); // rolls back
    jdbc.sql("UPDATE once_key SET status = ?, body = ? WHERE scope = ? AND request_key = ?")
        .params(answer.status(), answer.body(), scope, key).update();
    return new Result(Kind.FIRST, answer);
  }
}
```

- Call it from another bean; a call inside the same class skips `@Transactional`. The work must not use `REQUIRES_NEW` or
  another thread, or it leaves the transaction.
- MySQL: `INSERT IGNORE`. SQL Server: catch `DuplicateKeyException` at the insert.

## Signatures

```java file=spring-postgres/src/main/java/com/example/library/webhooks/WebhookSignature.java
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
```

## Receiving

- Take the body as `@RequestBody byte[]`; a DTO parameter has lost the raw bytes.
- Give the path its own `SecurityFilterChain` with a lower `@Order`: `securityMatcher("/webhooks/**")`, `permitAll()`, CSRF off
  and stateless sessions. The chain of the application stays closed.
- `server.tomcat.max-http-form-post-size` does not limit JSON: limit the body at the proxy or read at most 1 MB.
- For `Idempotency-Key` the scope is `user:<id>:<operation>`; `MISMATCH` becomes 422.
- Slow work: publish an event and handle it in an `@ApplicationModuleListener`. With `spring-modulith-starter-jdbc` the event
  is stored in the same transaction, which makes it an outbox. Publish incomplete events again on a schedule, and make the
  listener safe for repeats too.

## Sending to an address a customer gave

The JDK's `HttpClient` cannot check the address it connects to. Send through an egress proxy that refuses private ranges, or
use Apache HttpClient 5 with a `DnsResolver` that throws for every address that is not public, with redirects off. Checking
the name first and connecting later is not safe. This part has no tested code here: write the refused cases of the list as
tests in the project.
