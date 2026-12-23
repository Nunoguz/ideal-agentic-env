package com.example.library.security;

import static org.assertj.core.api.Assertions.assertThat;

import com.example.library.TestcontainersConfiguration;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.userdetails.User;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.provisioning.InMemoryUserDetailsManager;

/** Over real HTTP: with MockMvc Spring Boot does not apply server.servlet.session.cookie. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@Import({TestcontainersConfiguration.class, SessionTests.Accounts.class})
class SessionTests {

  @TestConfiguration(proxyBeanMethods = false)
  static class Accounts {
    @Bean
    UserDetailsService accounts() {
      return new InMemoryUserDetailsManager(
          User.withUsername("ada").password("{noop}synthetic-password").build(),
          User.withUsername("bob").password("{noop}synthetic-password").build());
    }
  }

  private final HttpClient http = HttpClient.newHttpClient();
  @Value("${local.server.port}") int port;
  @Autowired UserSessions sessions;
  @Autowired JdbcClient jdbc;

  private HttpResponse<String> send(String method, String path, String cookie, String form, boolean csrf) throws Exception {
    HttpRequest.Builder request = HttpRequest.newBuilder(URI.create("http://localhost:" + port + path))
        .method(method, HttpRequest.BodyPublishers.ofString(form))
        .header("Content-Type", "application/x-www-form-urlencoded");
    String cookies = (cookie == null ? "" : cookie + "; ") + (csrf ? "XSRF-TOKEN=synthetic" : "");
    if (!cookies.isEmpty()) request.header("Cookie", cookies);
    if (csrf) request.header("X-XSRF-TOKEN", "synthetic");
    return http.send(request.build(), HttpResponse.BodyHandlers.ofString());
  }

  private HttpResponse<String> signIn(String user, String password, String cookie) throws Exception {
    return send("POST", "/auth/sign-in", cookie, "username=" + user + "&password=" + password, true);
  }

  /** The Set-Cookie header of a successful sign-in. */
  private String setCookie(String user, String cookie) throws Exception {
    HttpResponse<String> response = signIn(user, "synthetic-password", cookie);
    assertThat(response.statusCode()).isEqualTo(204);
    return response.headers().allValues("Set-Cookie").stream().filter(c -> c.startsWith("__Host-session=")).findFirst().orElseThrow();
  }

  private String signedIn(String user, String cookie) throws Exception {
    return setCookie(user, cookie).split(";")[0];
  }

  private int books(String cookie) throws Exception {
    return send("GET", "/api/books", cookie, "", false).statusCode();
  }

  @Test
  void isClosedByDefaultAndARefusedRequestLeavesNoSession() throws Exception {
    long before = jdbc.sql("SELECT count(*) FROM spring_session").query(Long.class).single();
    assertThat(books(null)).isEqualTo(401);
    assertThat(send("GET", "/no-such-route", null, "", false).statusCode()).isEqualTo(401);
    assertThat(jdbc.sql("SELECT count(*) FROM spring_session").query(Long.class).single()).isEqualTo(before);
  }

  @Test
  void setsAStrictCookieAndEndsACopyOfItAtSignOut() throws Exception {
    String header = setCookie("ada", null);
    assertThat(header.toLowerCase()).contains("; path=/", "; secure", "; httponly", "; samesite=lax").doesNotContain("domain");
    String cookie = header.split(";")[0];
    assertThat(books(cookie)).isEqualTo(200);
    assertThat(send("POST", "/auth/sign-out", cookie, "", true).statusCode()).isEqualTo(204);
    assertThat(books(cookie)).isEqualTo(401);
  }

  @Test
  void aPlantedSessionDoesNotBecomeTheNextUsersSession() throws Exception {
    String planted = signedIn("bob", null);
    String own = signedIn("ada", planted);
    assertThat(own).isNotEqualTo(planted);
    assertThat(books(planted)).isEqualTo(401);
    assertThat(books(own)).isEqualTo(200);
  }

  @Test
  void endsAllSessionsOfOneUserOnly() throws Exception {
    String first = signedIn("ada", null);
    String second = signedIn("ada", null);
    String other = signedIn("bob", null);
    sessions.endAll("ada");
    assertThat(books(first)).isEqualTo(401);
    assertThat(books(second)).isEqualTo(401);
    assertThat(books(other)).isEqualTo(200);
  }

  @Test
  void answersTheSameForAnUnknownAccountAndAWrongPassword() throws Exception {
    HttpResponse<String> wrong = signIn("ada", "wrong", null);
    HttpResponse<String> unknown = signIn("nobody", "wrong", null);
    assertThat(wrong.statusCode()).isEqualTo(401);
    assertThat(unknown.statusCode()).isEqualTo(401);
    assertThat(unknown.body()).isEqualTo(wrong.body());
  }

  @Test
  void refusesAChangeWithoutTheCsrfToken() throws Exception {
    String form = "username=ada&password=synthetic-password";
    assertThat(send("POST", "/auth/sign-in", null, form, false).statusCode()).isIn(401, 403);
    assertThat(send("POST", "/auth/sign-out", signedIn("ada", null), "", false).statusCode()).isEqualTo(403);
  }
}
