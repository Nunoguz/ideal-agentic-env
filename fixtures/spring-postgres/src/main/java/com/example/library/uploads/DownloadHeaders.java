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
