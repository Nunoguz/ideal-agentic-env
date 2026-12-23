package com.example.library.live;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.example.library.Application;
import com.example.library.TestcontainersConfiguration;
import com.example.library.live.Changes.Subscription;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.function.BooleanSupplier;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.boot.jdbc.autoconfigure.JdbcConnectionDetails;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.userdetails.User;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.provisioning.InMemoryUserDetailsManager;
import org.springframework.transaction.support.TransactionTemplate;

/** Live updates over real HTTP, with PostgreSQL's NOTIFY between the change and the page. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {"library.live.heartbeat=50ms", "library.live.max-age=4s", "library.live.per-user=2"})
@Import({TestcontainersConfiguration.class, LiveTests.Accounts.class})
class LiveTests {

  @TestConfiguration(proxyBeanMethods = false)
  static class Accounts {
    @Bean
    UserDetailsService accounts() {
      return new InMemoryUserDetailsManager(Stream.of("ada", "bob", "carol", "eve", "fred")
          .map(name -> User.withUsername(name).password("{noop}synthetic-password").build()).toList());
    }
  }

  @Autowired Changes changes;
  @Autowired JdbcConnectionDetails database;
  @Autowired TransactionTemplate transaction;
  @Autowired JdbcClient jdbc;
  @LocalServerPort int port;
  private final HttpClient http = HttpClient.newHttpClient();

  /** An open page: the lines it has received. */
  private record Page(HttpResponse<Stream<String>> response, List<String> lines, Thread reader) {
    long count(String line) {
      return lines.stream().filter(line::equals).count();
    }
  }

  private String signIn(String user, int port) throws IOException, InterruptedException {
    var request = HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/auth/sign-in"))
        .header("Content-Type", "application/x-www-form-urlencoded").header("Cookie", "XSRF-TOKEN=synthetic").header("X-XSRF-TOKEN", "synthetic")
        .POST(HttpRequest.BodyPublishers.ofString("username=" + user + "&password=synthetic-password")).build();
    return http.send(request, HttpResponse.BodyHandlers.discarding()).headers().allValues("Set-Cookie").stream()
        .filter(c -> c.startsWith("__Host-session=")).findFirst().orElseThrow().split(";")[0];
  }

  private Page open(String user) throws IOException, InterruptedException {
    return open(user, port);
  }

  private Page open(String user, int port) throws IOException, InterruptedException {
    var request = HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/api/changes")).header("Cookie", signIn(user, port)).build();
    var response = http.send(request, HttpResponse.BodyHandlers.ofLines());
    List<String> lines = new CopyOnWriteArrayList<>();
    return new Page(response, lines, Thread.ofVirtual().start(() -> response.body().forEach(lines::add)));
  }

  private static void until(BooleanSupplier condition) throws InterruptedException {
    Instant end = Instant.now().plusSeconds(10);
    while (!condition.getAsBoolean()) {
      assertThat(Instant.now()).as("waited too long").isBefore(end);
      Thread.sleep(20);
    }
  }

  @Test
  void aChangeReachesItsUserAfterTheCommitAndNobodyElse() throws Exception {
    Page ada = open("ada");
    Page bob = open("bob");
    until(() -> ada.count("data: \"all\"") == 1 && bob.count("data: \"all\"") == 1);
    assertThatThrownBy(() -> transaction.executeWithoutResult(t -> {
      changes.publish("refused", "ada");
      throw new IllegalStateException("rolled back");
    })).hasMessage("rolled back");
    transaction.executeWithoutResult(t -> changes.publish("reservations", "ada"));
    until(() -> ada.count("data: \"reservations\"") == 1);
    assertThat(ada.lines()).doesNotContain("data: \"refused\"");
    assertThat(bob.lines()).doesNotContain("data: \"reservations\"");
    assertThat(ada.response().headers().firstValue("cache-control")).hasValue("no-store");
    until(() -> ada.lines().contains(": ")); // the heartbeat
    ada.reader().join(Duration.ofSeconds(8)); // its age
    assertThat(ada.reader().isAlive()).isFalse();
    until(() -> changes.count("ada") == 0);
  }

  @Test
  void aLostDatabaseConnectionMeansLoadEverythingAgain() throws Exception {
    Page eve = open("eve");
    until(() -> eve.count("data: \"all\"") == 1);
    jdbc.sql("SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE query LIKE 'LISTEN%' AND pid <> pg_backend_pid()").query().listOfRows();
    until(() -> eve.count("data: \"all\"") == 2);
  }

  @Test
  void aUserHasALimitedNumberOfPages() throws Exception {
    open("carol");
    open("carol");
    assertThat(open("carol").response().statusCode()).isEqualTo(429);
  }

  @Test
  void openPagesDoNotHoldUpTheShutdown() throws Exception {
    // An instance of its own: the shared one is still needed.
    ConfigurableApplicationContext own = new SpringApplicationBuilder(Application.class, Accounts.class).run("--server.port=0",
        "--spring.datasource.url=" + database.getJdbcUrl(), "--spring.datasource.username=" + database.getUsername(), "--spring.datasource.password=" + database.getPassword());
    Page fred = open("fred", own.getEnvironment().getRequiredProperty("local.server.port", Integer.class));
    until(() -> fred.count("data: \"all\"") == 1);
    Instant started = Instant.now();
    own.close();
    assertThat(Duration.between(started, Instant.now())).isLessThan(Duration.ofSeconds(10)); // Spring would wait 30 s
    assertThat(fred.reader().join(Duration.ofSeconds(2))).isTrue();
  }

  @Test
  void aSlowPageGetsEachTopicOnce() throws Exception {
    try (Subscription slow = changes.subscribe("dan", 1).orElseThrow()) {
      for (int i = 0; i < 1000; i++) changes.deliver(i % 2 == 0 ? "a" : "b", "dan");
      assertThat(slow.next(Duration.ZERO)).hasValue("a");
      assertThat(slow.next(Duration.ZERO)).hasValue("b");
      assertThat(slow.next(Duration.ZERO)).isEmpty();
    }
    assertThat(changes.count("dan")).isZero();
  }
}
