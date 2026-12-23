package com.example.library.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import com.example.library.TestcontainersConfiguration;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.core.userdetails.User;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.provisioning.InMemoryUserDetailsManager;
import org.springframework.test.web.servlet.MockMvc;

@SpringBootTest
@AutoConfigureMockMvc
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

  @Autowired MockMvc mvc;
  @Autowired UserSessions sessions;
  @Autowired JdbcClient jdbc;

  private MockHttpServletResponse signIn(String user, String password, Cookie... cookies) throws Exception {
    var request = post("/auth/sign-in").param("username", user).param("password", password).with(csrf());
    if (cookies.length > 0) request.cookie(cookies);
    return mvc.perform(request).andReturn().getResponse();
  }

  private Cookie signedIn(String user, Cookie... cookies) throws Exception {
    MockHttpServletResponse response = signIn(user, "synthetic-password", cookies);
    assertThat(response.getStatus()).isEqualTo(204);
    return response.getCookie("__Host-session");
  }

  private int books(Cookie cookie) throws Exception {
    return mvc.perform(get("/api/books").cookie(cookie)).andReturn().getResponse().getStatus();
  }

  @Test
  void isClosedByDefaultAndARefusedRequestLeavesNoSession() throws Exception {
    long before = jdbc.sql("SELECT count(*) FROM spring_session").query(Long.class).single();
    assertThat(mvc.perform(get("/api/books")).andReturn().getResponse().getStatus()).isEqualTo(401);
    assertThat(mvc.perform(get("/no-such-route")).andReturn().getResponse().getStatus()).isEqualTo(401);
    assertThat(jdbc.sql("SELECT count(*) FROM spring_session").query(Long.class).single()).isEqualTo(before);
  }

  @Test
  void setsAStrictCookieAndEndsACopyOfItAtSignOut() throws Exception {
    Cookie cookie = signedIn("ada");
    assertThat(cookie.getSecure()).isTrue();
    assertThat(cookie.isHttpOnly()).isTrue();
    assertThat(cookie.getPath()).isEqualTo("/");
    assertThat(cookie.getDomain()).isNull();
    assertThat(cookie.getAttribute("SameSite")).isEqualToIgnoringCase("lax");
    assertThat(books(cookie)).isEqualTo(200);
    mvc.perform(post("/auth/sign-out").cookie(cookie).with(csrf()));
    assertThat(books(cookie)).isEqualTo(401);
  }

  @Test
  void aPlantedSessionDoesNotBecomeTheNextUsersSession() throws Exception {
    Cookie planted = signedIn("bob");
    Cookie own = signedIn("ada", planted);
    assertThat(own.getValue()).isNotEqualTo(planted.getValue());
    assertThat(books(planted)).isEqualTo(401);
    assertThat(books(own)).isEqualTo(200);
  }

  @Test
  void endsAllSessionsOfOneUserOnly() throws Exception {
    Cookie first = signedIn("ada");
    Cookie second = signedIn("ada");
    Cookie other = signedIn("bob");
    sessions.endAll("ada");
    assertThat(books(first)).isEqualTo(401);
    assertThat(books(second)).isEqualTo(401);
    assertThat(books(other)).isEqualTo(200);
  }

  @Test
  void answersTheSameForAnUnknownAccountAndAWrongPassword() throws Exception {
    MockHttpServletResponse wrong = signIn("ada", "wrong");
    MockHttpServletResponse unknown = signIn("nobody", "wrong");
    assertThat(wrong.getStatus()).isEqualTo(401);
    assertThat(unknown.getStatus()).isEqualTo(401);
    assertThat(unknown.getContentAsString()).isEqualTo(wrong.getContentAsString());
  }

  @Test
  void refusesAChangeWithoutTheCsrfToken() throws Exception {
    var request = post("/auth/sign-in").param("username", "ada").param("password", "synthetic-password");
    assertThat(mvc.perform(request).andReturn().getResponse().getStatus()).isIn(401, 403);
    assertThat(mvc.perform(post("/auth/sign-out").cookie(signedIn("ada"))).andReturn().getResponse().getStatus()).isEqualTo(403);
  }
}
