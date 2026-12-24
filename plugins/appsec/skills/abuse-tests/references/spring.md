# Abuse tests in Spring Boot

Compiled and tested by the marketplace's CI (`fixtures/spring-postgres`), where planted holes prove that each kind of test
fails and `AccessMatrixTests` runs the matrix on a real module.

```java file=spring-postgres/src/test/java/com/example/library/abuse/AbuseMatrix.java
package com.example.library.abuse;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import org.springframework.mock.web.MockHttpServletResponse;

/** Who may do what, as requests. An empty list is the passing test. */
public final class AbuseMatrix {

  /** The test client of the application. {@code user} is null for nobody signed in, {@code json} for no body. */
  public interface Send {
    MockHttpServletResponse send(String method, String path, String user, String json) throws Exception;
  }

  public interface Create {
    /** Creates a record of the owner and returns its id. Called for every request. */
    Object create() throws Exception;
  }

  public interface Read {
    /** Reads that record, to see whether a refused request changed it all the same. */
    Object read(Object id) throws Exception;
  }

  /** The user of the access matrix and the status this user gets. */
  public record Expect(String user, int status) {}

  /**
   * @param action as in the OpenAPI document: {@code GET /api/orders/{id}}
   * @param json a valid body, so that a refusal comes from the permission and not from the validation
   */
  public record Rule(String action, String json, Expect... expect) {}

  private AbuseMatrix() {}

  public static List<String> findAbuse(Send client, List<Rule> rules, Create create, Read read) throws Exception {
    var found = new ArrayList<String>();
    for (Rule rule : rules) {
      String[] action = rule.action().split(" ");
      for (Expect expect : rule.expect()) {
        Object id = create.create();
        Object before = read.read(id);
        int status = client.send(action[0], action[1].replaceAll("\\{\\w+}", id.toString()), expect.user(), rule.json()).getStatus();
        String who = rule.action() + " as " + Objects.requireNonNullElse(expect.user(), "nobody");
        if (status != expect.status()) found.add(who + ": " + status + " instead of " + expect.status());
        if (expect.status() >= 400 && !Objects.equals(before, read.read(id))) found.add(who + ": the record changed");
      }
    }
    return found;
  }

  /** Operations ("GET /path") that no rule covers: a new endpoint fails until somebody decides who may call it. */
  public static List<String> uncovered(List<String> operations, List<Rule> rules, String... open) {
    Set<String> isOpen = Set.copyOf(Arrays.asList(open));
    return operations.stream().filter(o -> !isOpen.contains(o) && rules.stream().noneMatch(r -> r.action().equals(o))).sorted().toList();
  }

  public interface Stored {
    /** The created record where every column shows, not only those of the answer. */
    Map<String, ?> stored(MockHttpServletResponse reply) throws Exception;
  }

  public interface ToJson {
    String write(Object value) throws Exception;
  }

  /** Sends each field that a client must not set, one at a time, with a valid body. It must be refused (4xx) or have no effect. */
  public static List<String> findExtraFields(Send client, String action, String user, Map<String, ?> valid, Map<String, ?> extra, ToJson json, Stored stored) throws Exception {
    var found = new ArrayList<String>();
    String[] parts = action.split(" ");
    for (var field : extra.entrySet()) {
      Map<String, Object> body = new LinkedHashMap<>(valid);
      body.put(field.getKey(), field.getValue());
      MockHttpServletResponse reply = client.send(parts[0], parts[1], user, json.write(body));
      if (reply.getStatus() >= 500) found.add(action + " with \"" + field.getKey() + "\": " + reply.getStatus());
      if (reply.getStatus() < 400 && field.getValue().equals(stored.stored(reply).get(field.getKey()))) found.add(action + ": a client can set \"" + field.getKey() + "\"");
    }
    return found;
  }
}
```

## In a project

```java file=spring-postgres/src/test/java/com/example/library/abuse/AccessMatrixTests.java
package com.example.library.abuse;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;

import com.example.library.TestcontainersConfiguration;
import com.example.library.abuse.AbuseMatrix.Expect;
import com.example.library.abuse.AbuseMatrix.Rule;
import com.example.library.catalog.CatalogService;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicLong;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;
import tools.jackson.databind.json.JsonMapper;

/** The access matrix of this application's own endpoints. */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class AccessMatrixTests {

  private static final AtomicLong ISBN = new AtomicLong(9_780_000_000_000L);

  @Autowired MockMvc mvc;
  @Autowired CatalogService catalog;
  @Autowired JdbcClient jdbc;
  @Autowired JsonMapper json;
  @Autowired @Qualifier("requestMappingHandlerMapping") RequestMappingHandlerMapping mappings;

  private long book;

  @BeforeEach
  void book() {
    book = catalog.add(String.valueOf(ISBN.incrementAndGet()), "Synthetic Title").id();
  }

  private MockHttpServletResponse send(String method, String path, String reader, String body) throws Exception {
    var request = MockMvcRequestBuilders.request(HttpMethod.valueOf(method), path).with(csrf());
    if (reader != null) request.with(user(reader));
    if (body != null) request.contentType(MediaType.APPLICATION_JSON).content(body);
    return mvc.perform(request).andReturn().getResponse();
  }

  private Object reserveNewBook() throws Exception {
    long own = catalog.add(String.valueOf(ISBN.incrementAndGet()), "Synthetic Title").id();
    return json.readTree(send("POST", "/api/reservations", "ada", "{\"bookId\":" + own + "}").getContentAsString()).get("id").asLong();
  }

  private Map<String, Object> row(Object id) {
    return jdbc.sql("SELECT * FROM lending_reservation WHERE id = :id").param("id", id).query().singleRow();
  }

  private List<Rule> rules() {
    return List.of(
        new Rule("GET /api/reservations", null, new Expect("ada", 200), new Expect(null, 401)),
        new Rule("POST /api/reservations", "{\"bookId\":" + book + "}", new Expect("bob", 201), new Expect(null, 401)),
        new Rule("GET /api/reservations/{id}", null, new Expect("ada", 200), new Expect("bob", 404), new Expect(null, 401)),
        new Rule("DELETE /api/reservations/{id}", null, new Expect("ada", 204), new Expect("bob", 404), new Expect(null, 401)));
  }

  @Test
  void nobodyGetsMoreThanTheAccessMatrixAllows() throws Exception {
    assertThat(AbuseMatrix.findAbuse(this::send, rules(), this::reserveNewBook, this::row)).isEmpty();
  }

  @Test
  void everyReservationEndpointIsInTheMatrix() {
    List<String> operations = mappings.getHandlerMethods().keySet().stream()
        .flatMap(m -> m.getMethodsCondition().getMethods().stream().flatMap(method -> m.getPatternValues().stream().map(path -> method + " " + path)))
        .filter(operation -> operation.contains("/api/reservations")).toList();
    assertThat(operations).hasSize(4);
    assertThat(AbuseMatrix.uncovered(operations, rules())).isEmpty();
  }

  @Test
  void aReaderCannotReserveInAnotherReadersName() throws Exception {
    assertThat(AbuseMatrix.findExtraFields(this::send, "POST /api/reservations", "ada", Map.of("bookId", book), Map.of("reader", "bob"),
        json::writeValueAsString, reply -> row(json.readTree(reply.getContentAsString()).get("id").asLong()))).isEmpty();
  }
}
```

- Read the row with `JdbcClient`, not through the service: the service hides other readers' rows.
- `csrf()` belongs in the request. Without it every change answers 403, and the test never reaches the permission.
- For roles, `user("root").roles("ADMIN")`. Method security (`@PreAuthorize`) needs `@EnableMethodSecurity`; without it the annotation
  does nothing, and only a test like this one notices.
- Actuator endpoints are operations too. Test that an ordinary user gets 403 on all but `health`.
