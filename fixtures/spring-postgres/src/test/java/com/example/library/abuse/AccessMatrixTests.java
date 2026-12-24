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

  private static final AtomicLong ISBN = new AtomicLong(9_770_000_000_000L);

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
