package com.example.library.lending;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;

import com.example.library.TestcontainersConfiguration;
import com.example.library.catalog.CatalogService;
import java.util.concurrent.atomic.AtomicLong;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class ReservationApiTests {

  private static final AtomicLong ISBN = new AtomicLong(9_790_000_000_000L);

  @Autowired MockMvc mvc;
  @Autowired CatalogService catalog;
  @Autowired JsonMapper json;

  private MockHttpServletResponse send(String reader, MockHttpServletRequestBuilder request) throws Exception {
    return mvc.perform(request.with(user(reader)).with(csrf())).andReturn().getResponse();
  }

  private MockHttpServletResponse get(String reader, String path) throws Exception {
    return send(reader, MockMvcRequestBuilders.get("/api/reservations" + path));
  }

  private MockHttpServletResponse reserve(String reader, Object bookId) throws Exception {
    return send(reader, MockMvcRequestBuilders.post("/api/reservations").contentType(MediaType.APPLICATION_JSON).content("{\"bookId\":" + bookId + "}"));
  }

  private long book() {
    return catalog.add(String.valueOf(ISBN.incrementAndGet()), "Synthetic Title").id();
  }

  private JsonNode body(MockHttpServletResponse response, int status) throws Exception {
    assertThat(response.getStatus()).as(response.getContentAsString()).isEqualTo(status);
    if (status >= 400) assertThat(response.getContentType()).startsWith("application/problem+json");
    return json.readTree(response.getContentAsString());
  }

  @Test
  void aReaderSeesAndCancelsOnlyTheirOwnReservations() throws Exception {
    long id = body(reserve("ada", book()), 201).get("id").asLong();
    assertThat(body(get("ada", "/" + id), 200).get("id").asLong()).isEqualTo(id);
    assertThat(body(get("bob", "/" + id), 404).get("title")).as("the same answer as for an unknown id").isEqualTo(body(get("bob", "/" + id + "000"), 404).get("title"));
    assertThat(send("bob", MockMvcRequestBuilders.delete("/api/reservations/" + id)).getStatus()).isEqualTo(404);
    assertThat(send("ada", MockMvcRequestBuilders.delete("/api/reservations/" + id)).getStatus()).isEqualTo(204);
    assertThat(get("ada", "/" + id).getStatus()).isEqualTo(404);
  }

  @Test
  void pagesHoldEveryReservationOnce() throws Exception {
    for (int i = 0; i < 5; i++) reserve("carol", book());
    reserve("dan", book());
    var seen = new java.util.ArrayList<Long>();
    String path = "?limit=2";
    for (int pages = 1; ; pages++) {
      JsonNode page = body(get("carol", path), 200);
      page.get("items").forEach(item -> seen.add(item.get("id").asLong()));
      if (page.get("next").isNull()) {
        assertThat(pages).isEqualTo(3);
        break;
      }
      path = "?limit=2&after=" + page.get("next").asLong();
    }
    assertThat(seen).hasSize(5).doesNotHaveDuplicates().isSorted();
  }

  @Test
  void invalidInputIsRefusedWithACodePerField() throws Exception {
    assertThat(body(reserve("ada", "null"), 400).get("errors").get("bookId").asString()).isEqualTo("NotNull");
    assertThat(body(reserve("ada", -1), 400).get("errors").get("bookId").asString()).isEqualTo("Positive");
    assertThat(reserve("ada", "\"x\"").getStatus()).isEqualTo(400);
    for (String query : new String[] {"?limit=0", "?limit=101", "?limit=x", "?after=-1"}) body(get("ada", query), 400);
  }

  @Test
  void anUnknownBookIs404AndASecondReservationIs409() throws Exception {
    assertThat(body(reserve("ada", 999_999_999), 404).get("type").asString()).isEqualTo("urn:problem:book-not-found");
    long book = book();
    body(reserve("ada", book), 201);
    assertThat(body(reserve("ada", book), 409).get("type").asString()).isEqualTo("urn:problem:already-reserved");
    body(reserve("bob", book), 201);
  }

  @Test
  void parallelRequestsCreateOneReservation() throws Exception {
    long book = book();
    int[] answers = IntStream.range(0, 10).parallel().map(i -> {
      try {
        return reserve("erin", book).getStatus();
      } catch (Exception e) {
        throw new IllegalStateException(e);
      }
    }).sorted().toArray();
    assertThat(answers).startsWith(201, 409).endsWith(409);
    assertThat(body(get("erin", ""), 200).get("items")).hasSize(1);
  }
}
