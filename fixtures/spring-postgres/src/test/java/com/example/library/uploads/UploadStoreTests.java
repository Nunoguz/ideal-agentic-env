package com.example.library.uploads;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.example.library.uploads.UploadStore.StoredFile;
import com.example.library.uploads.UploadStore.UploadRefused;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.List;
import java.util.Set;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

class UploadStoreTests {

  private static final Set<String> TYPES = Set.of("image/png", "image/jpeg", "image/webp", "application/pdf");
  private static final byte[] PNG = Arrays.copyOf("\u0089PNG\r\n\u001a\n".getBytes(StandardCharsets.ISO_8859_1), 200_000);

  @TempDir Path folder;

  private StoredFile save(byte[] bytes, long max, Set<String> types) throws IOException {
    return new UploadStore(folder).save(new ByteArrayInputStream(bytes), max, types);
  }

  private List<String> files() throws IOException {
    try (Stream<Path> found = Files.list(folder)) {
      return found.map(p -> p.getFileName().toString()).toList();
    }
  }

  @Test
  void storesTheFileUnderARandomId() throws IOException {
    StoredFile file = save(PNG, PNG.length, TYPES);
    assertThat(file.type()).isEqualTo("image/png");
    assertThat(file.size()).isEqualTo(PNG.length);
    assertThat(files()).containsExactly(file.id().toString());
    UploadStore store = new UploadStore(folder);
    try (InputStream stream = store.open(file.id())) {
      assertThat(stream.readAllBytes()).isEqualTo(PNG);
    }
    store.delete(file.id());
    assertThat(files()).isEmpty();
  }

  @ParameterizedTest
  @ValueSource(strings = {"<html><script>1</script>", "<svg xmlns='http://www.w3.org/2000/svg'/>", "RIFF1234WAVEfmt ", "%PD", ""})
  void refusesOtherContentAndLeavesNothing(String content) throws IOException {
    assertThatThrownBy(() -> save(content.getBytes(StandardCharsets.UTF_8), 1_000_000, TYPES))
        .isInstanceOfSatisfying(UploadRefused.class, e -> assertThat(e.status()).isEqualTo(415));
    assertThat(files()).isEmpty();
  }

  @Test
  void refusesOneByteTooManyAndATypeThisFeatureDoesNotTake() throws IOException {
    assertThatThrownBy(() -> save(PNG, PNG.length - 1, TYPES))
        .isInstanceOfSatisfying(UploadRefused.class, e -> assertThat(e.status()).isEqualTo(413));
    assertThatThrownBy(() -> save(PNG, 1_000_000, Set.of("application/pdf")))
        .isInstanceOfSatisfying(UploadRefused.class, e -> assertThat(e.status()).isEqualTo(415));
    assertThat(files()).isEmpty();
  }

  @ParameterizedTest
  @ValueSource(strings = {"a\r\nSet-Cookie: x=1.pdf", "x\".html", "fatura şubat.pdf"})
  void aFileNameCannotBreakOutOfTheHeader(String name) {
    var headers = DownloadHeaders.of("application/pdf", 3, name);
    assertThat(headers.getFirst("Content-Disposition")).startsWith("attachment;").matches("[ -~]+").doesNotContain("x\".html");
    assertThat(headers.getFirst("X-Content-Type-Options")).isEqualTo("nosniff");
    assertThat(headers.getFirst("Content-Security-Policy")).contains("sandbox");
  }
}
