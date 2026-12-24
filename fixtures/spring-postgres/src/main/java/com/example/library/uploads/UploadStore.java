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
