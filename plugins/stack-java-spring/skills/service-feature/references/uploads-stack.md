# File uploads in Spring Boot

Read `uploads.md` first: it holds the decisions, the rules and the test list. The Java files below are compiled and tested by
this plugin's CI (Spring Boot 4.1).

## Libraries

| Need | Use |
| --- | --- |
| Decoding and writing images again | `ImageIO`: read width and height from the `ImageReader` before `read`; WebP needs a plugin |
| Object storage | The storage's own client; the AWS SDK's `S3Presigner` for presigned addresses |

## Accepting a stream

```java file=spring-postgres/src/main/java/com/example/library/uploads/UploadStore.java
package com.example.library.uploads;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.Arrays;
import java.util.HexFormat;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

/** Stores uploads in a folder outside the web root, under random ids. */
public class UploadStore {

  public record StoredFile(UUID id, String type, long size, String sha256) {}

  /** Answer with this status: 413 (too large) or 415 (type not accepted). */
  public static class UploadRefused extends RuntimeException {
    private final int status;

    UploadRefused(int status) {
      super(status == 413 ? "The file is too large." : "This type of file is not accepted.");
      this.status = status;
    }

    public int status() {
      return status;
    }
  }

  private final Path folder;

  public UploadStore(Path folder) {
    this.folder = folder;
  }

  /** The type by content. Extend the list only with types that cannot carry scripts. */
  static Optional<String> detectType(byte[] head) {
    if (startsWith(head, 0, "\u0089PNG\r\n\u001a\n")) return Optional.of("image/png");
    if (startsWith(head, 0, "\u00ff\u00d8\u00ff")) return Optional.of("image/jpeg");
    if (startsWith(head, 0, "RIFF") && startsWith(head, 8, "WEBP")) return Optional.of("image/webp");
    if (startsWith(head, 0, "%PDF-")) return Optional.of("application/pdf");
    return Optional.empty();
  }

  private static boolean startsWith(byte[] head, int at, String text) {
    byte[] expected = text.getBytes(StandardCharsets.ISO_8859_1);
    return head.length >= at + expected.length && Arrays.equals(head, at, at + expected.length, expected, 0, expected.length);
  }

  /** Whatever goes wrong, no part of the file stays. The caller closes the source. */
  public StoredFile save(InputStream source, long maxBytes, Set<String> types) throws IOException {
    UUID id = UUID.randomUUID();
    Path partial = folder.resolve(id + ".partial");
    try {
      byte[] head = source.readNBytes(12);
      String type = detectType(head).filter(types::contains).orElseThrow(() -> new UploadRefused(415));
      MessageDigest hash = MessageDigest.getInstance("SHA-256");
      long size = 0;
      try (OutputStream target = Files.newOutputStream(partial, StandardOpenOption.CREATE_NEW)) {
        byte[] buffer = new byte[65536];
        System.arraycopy(head, 0, buffer, 0, head.length);
        for (int read = head.length; read >= 0; read = source.read(buffer)) {
          size += read;
          if (size > maxBytes) throw new UploadRefused(413);
          hash.update(buffer, 0, read);
          target.write(buffer, 0, read);
        }
      }
      Files.move(partial, pathOf(id));
      return new StoredFile(id, type, size, HexFormat.of().formatHex(hash.digest()));
    } catch (NoSuchAlgorithmException e) {
      throw new IllegalStateException(e);
    } finally {
      Files.deleteIfExists(partial);
    }
  }

  public InputStream open(UUID id) throws IOException {
    return Files.newInputStream(pathOf(id));
  }

  public void delete(UUID id) throws IOException {
    Files.deleteIfExists(pathOf(id));
  }

  private Path pathOf(UUID id) {
    return folder.resolve(id.toString());
  }
}
```

```java file=spring-postgres/src/main/java/com/example/library/uploads/DownloadHeaders.java
package com.example.library.uploads;

import java.nio.charset.StandardCharsets;
import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;

/** Response headers for a stored file. */
public final class DownloadHeaders {

  private DownloadHeaders() {}

  /** `name` is what the user called the file. */
  public static HttpHeaders of(String type, long size, String name) {
    HttpHeaders headers = new HttpHeaders();
    headers.setContentType(MediaType.parseMediaType(type));
    headers.setContentLength(size);
    headers.setContentDisposition(ContentDisposition.attachment().filename(name, StandardCharsets.UTF_8).build());
    headers.setCacheControl(CacheControl.noStore().cachePrivate());
    headers.set("X-Content-Type-Options", "nosniff");
    headers.set("Content-Security-Policy", "default-src 'none'; sandbox");
    return headers;
  }
}
```

- Set `spring.servlet.multipart.max-file-size` and `max-request-size` a little above `maxBytes`. The defaults are 1 MB and
  10 MB. Map `MaxUploadSizeExceededException` to 413 as well.
- Take a `MultipartFile` and pass `getInputStream()`. Never use `getOriginalFilename()` in a path.
- Register `UploadStore` as a bean with the folder from `@ConfigurationProperties`, and map `UploadRefused` to a
  `ProblemDetail` with its status in the `@RestControllerAdvice`.
- Download: load the row with the owner in the `WHERE`, then return `new InputStreamResource(store.open(id))` with
  `DownloadHeaders.of(…)`.
- Spring Security sets its own `Cache-Control` and `nosniff` headers and keeps the ones that are already there.
