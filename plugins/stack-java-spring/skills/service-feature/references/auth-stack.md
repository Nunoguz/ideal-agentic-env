# Sign-in in Spring Boot

Read `auth.md` first: it holds the decisions, the rules and the test list. The Java files below are compiled and tested
by this plugin's CI (Spring Boot 4.1, Spring Security 7, PostgreSQL). Spring Security does the work; do not write filters
that check passwords or tokens.

## Libraries

| Need | Use |
| --- | --- |
| Sessions in the database | `spring-boot-starter-session-jdbc` |
| Sign-in with a provider | `spring-boot-starter-security-oauth2-client`, `oauth2Login()` |
| Access tokens of another issuer | `spring-boot-starter-security-oauth2-resource-server`, `issuer-uri` and `audiences` set |
| Passkeys | `webAuthn()` with `spring-security-webauthn` |
| Second factor | `@EnableMultiFactorAuthentication` (Spring Security 7) |
| Sign-in by e-mail link | `oneTimeTokenLogin()` with the JDBC token service |

## Sessions for a single-page application

```java file=spring-postgres/src/main/java/com/example/library/security/SecurityConfiguration.java
package com.example.library.security;

import jakarta.servlet.http.HttpServletResponse;
import java.time.Clock;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpStatus;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.HttpStatusEntryPoint;
import org.springframework.security.web.authentication.logout.HttpStatusReturningLogoutSuccessHandler;
import org.springframework.security.web.context.SecurityContextHolderFilter;

/** Cookie sessions for a single-page application: closed by default, CSRF on, answers instead of redirects. */
@Configuration(proxyBeanMethods = false)
class SecurityConfiguration {

  @Bean
  SecurityFilterChain security(HttpSecurity http) throws Exception {
    return http
        .authorizeHttpRequests(requests -> requests
            .requestMatchers("/actuator/health/**").permitAll()
            .anyRequest().authenticated())
        .csrf(csrf -> csrf.spa())
        .requestCache(cache -> cache.disable()) // otherwise every refused request creates a session
        .formLogin(login -> login
            .loginPage("/sign-in") // the application's own page; without it Spring generates one
            .loginProcessingUrl("/auth/sign-in")
            .successHandler((request, response, user) -> response.setStatus(HttpServletResponse.SC_NO_CONTENT))
            // The same answer for an unknown account, a wrong password and a locked account.
            .failureHandler((request, response, error) -> response.setStatus(HttpServletResponse.SC_UNAUTHORIZED)))
        .logout(logout -> logout
            .logoutUrl("/auth/sign-out")
            .logoutSuccessHandler(new HttpStatusReturningLogoutSuccessHandler(HttpStatus.NO_CONTENT)))
        .exceptionHandling(errors -> errors.authenticationEntryPoint(new HttpStatusEntryPoint(HttpStatus.UNAUTHORIZED)))
        .addFilterBefore(new AbsoluteSessionLimit(Clock.systemUTC()), SecurityContextHolderFilter.class)
        .build();
  }
}
```

```java file=spring-postgres/src/main/java/com/example/library/security/AbsoluteSessionLimit.java
package com.example.library.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import java.io.IOException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import org.springframework.web.filter.OncePerRequestFilter;

/** Ends a session some time after it began, however busy it is. The idle limit is spring.session.timeout. */
class AbsoluteSessionLimit extends OncePerRequestFilter {

  static final Duration LIMIT = Duration.ofDays(90);

  private final Clock clock;

  AbsoluteSessionLimit(Clock clock) {
    this.clock = clock;
  }

  @Override
  protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
      throws ServletException, IOException {
    HttpSession session = request.getSession(false);
    if (session != null && Instant.ofEpochMilli(session.getCreationTime()).plus(LIMIT).isBefore(clock.instant())) {
      session.invalidate();
    }
    chain.doFilter(request, response);
  }
}
```

```java file=spring-postgres/src/main/java/com/example/library/security/UserSessions.java
package com.example.library.security;

import org.springframework.session.FindByIndexNameSessionRepository;
import org.springframework.session.Session;
import org.springframework.stereotype.Service;

/** Ends every session of a user: after a password change or reset, a removed factor or a blocked account. */
@Service
public class UserSessions {

  private final FindByIndexNameSessionRepository<? extends Session> sessions;

  UserSessions(FindByIndexNameSessionRepository<? extends Session> sessions) {
    this.sessions = sessions;
  }

  public void endAll(String username) {
    sessions.findByPrincipalName(username).keySet().forEach(sessions::deleteById);
  }
}
```

```yaml
spring:
  session:
    timeout: 14d
    jdbc:
      initialize-schema: never # Flyway creates the tables
server:
  servlet:
    session:
      cookie:
        name: __Host-session
        path: /
        secure: true
        http-only: true
        same-site: lax
```

- Copy the tables from Spring Session's `schema-postgresql.sql` (or the one for your database) into a migration.
- `csrf.spa()` puts the token in the `XSRF-TOKEN` cookie; the client sends it back as `X-XSRF-TOKEN`. The token changes at
  sign-in, so read the cookie before each request.
- Spring Security changes the session id at sign-in by itself. Leave `sessionFixation` alone.
- Without `requestCache.disable()` every refused request writes a session row: anybody could fill the table.
- `principal_name` has 100 characters. Use the user id as the principal's name, not the e-mail address.
- Behind a proxy set `server.forward-headers-strategy` and let only the proxy reach the port.
- A server-rendered application keeps `csrf` at its default and drops `spa()` and the status handlers.

## Passwords

`DelegatingPasswordEncoder` stores the algorithm with the hash and upgrades old hashes at sign-in when the
`UserDetailsPasswordService` is implemented. Its default, bcrypt, takes at most 72 bytes, so long passphrases need Argon2:
`new Argon2PasswordEncoder(16, 32, 1, 19456, 2)` as the encoding default (needs Bouncy Castle). `DaoAuthenticationProvider`
already hides unknown accounts and spends the same time on them. Spring has no rate limit: add one on `/auth/sign-in` per
account and per address.

## OpenID Connect

`oauth2Login()` checks `state`, `nonce` and the ID token. Turn on PKCE for confidential clients too. Map the user in an
`OidcUserService` by issuer and `sub`. The registration's secret comes from the environment. This part is not covered by
the CI test; prove it against the project's provider.

## Tests

`spring-boot-starter-security-test`: `.with(csrf())` for changes and `@WithMockUser` where sign-in is not the subject. For
the session rules use a real server (`webEnvironment = RANDOM_PORT`) and the real cookie: with MockMvc Spring Boot does not
apply `server.servlet.session.cookie`, so a wrong setting stays hidden.
For "every route is closed" read the routes from `RequestMappingHandlerMapping`.
