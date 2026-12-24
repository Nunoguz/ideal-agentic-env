package com.example.library.abuse;

import static org.assertj.core.api.Assertions.assertThat;

import com.example.library.abuse.AbuseMatrix.Expect;
import com.example.library.abuse.AbuseMatrix.Rule;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.json.JsonMapper;

/** The proof that the abuse tests notice something: a small service with one hole at a time. No database, no Spring context. */
class PlantedHolesTests {

  private static final List<Rule> RULES = List.of(
      new Rule("GET /orders/{id}", null, new Expect("ada", 200), new Expect("bob", 404), new Expect(null, 401)),
      new Rule("PATCH /orders/{id}", "{\"note\":\"changed\"}", new Expect("ada", 200), new Expect("bob", 404), new Expect(null, 401)),
      new Rule("GET /admin/orders", null, new Expect("root", 200), new Expect("ada", 403), new Expect(null, 401)));

  private final JsonMapper json = JsonMapper.builder().build();

  private static AbuseMatrix.Send client(Orders orders) {
    MockMvc mvc = MockMvcBuilders.standaloneSetup(orders).build();
    return (method, path, user, body) -> {
      var request = MockMvcRequestBuilders.request(HttpMethod.valueOf(method), path);
      if (user != null) request.header("user", user);
      if (body != null) request.contentType(MediaType.APPLICATION_JSON).content(body);
      return mvc.perform(request).andReturn().getResponse();
    };
  }

  @ParameterizedTest
  @CsvSource(delimiter = '|', textBlock = """
      none                 | ''
      read                 | GET /orders/{id} as bob: 200 instead of 404
      change               | PATCH /orders/{id} as bob: 200 instead of 404; PATCH /orders/{id} as bob: the record changed
      changes-then-refuses | PATCH /orders/{id} as bob: the record changed
      admin                | GET /admin/orders as ada: 200 instead of 403
      anonymous            | GET /admin/orders as nobody: 200 instead of 401
      """)
  void theMatrixFindsAPlantedHole(String hole, String expected) throws Exception {
    var orders = new Orders(hole);
    assertThat(String.join("; ", AbuseMatrix.findAbuse(client(orders), RULES, () -> orders.add("ada", "own", false).id(), id -> orders.rows.get(id)))).isEqualTo(expected);
  }

  @ParameterizedTest
  @CsvSource(delimiter = '|', textBlock = """
      none        | ''
      extra-field | POST /orders: a client can set "ownerId"; POST /orders: a client can set "paid"
      """)
  void aPlantedMassAssignmentIsFound(String hole, String expected) throws Exception {
    var found = AbuseMatrix.findExtraFields(client(new Orders(hole)), "POST /orders", "ada", Map.of("note", "n"), new java.util.TreeMap<>(Map.of("ownerId", "bob", "paid", true)),
        json::writeValueAsString, reply -> json.readValue(reply.getContentAsString(), Map.class));
    assertThat(String.join("; ", found)).isEqualTo(expected);
  }

  @Test
  void anEndpointThatNobodyDecidedAboutIsFound() {
    assertThat(AbuseMatrix.uncovered(List.of("GET /orders/{id}", "DELETE /orders/{id}", "GET /health"), RULES, "GET /health")).containsExactly("DELETE /orders/{id}");
  }

  record Order(String id, String ownerId, String note, boolean paid) {}

  record NewOrder(String note, String ownerId, Boolean paid) {}

  @RestController
  static class Orders {
    final Map<Object, Order> rows = new ConcurrentHashMap<>();
    private final String hole;

    Orders(String hole) {
      this.hole = hole;
    }

    Order add(String owner, String note, boolean paid) {
      var order = new Order(UUID.randomUUID().toString(), owner, note, paid);
      rows.put(order.id(), order);
      return order;
    }

    private static String signedIn(String user) {
      if (user == null) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
      return user;
    }

    @PostMapping("/orders")
    Order create(@RequestHeader(required = false) String user, @RequestBody NewOrder body) {
      if (!hole.equals("extra-field")) return add(signedIn(user), body.note(), false);
      return add(body.ownerId() == null ? user : body.ownerId(), body.note(), Boolean.TRUE.equals(body.paid()));
    }

    @GetMapping("/orders/{id}")
    Order get(@RequestHeader(required = false) String user, @PathVariable String id) {
      Order order = rows.get(id);
      if (!signedIn(user).equals(order.ownerId()) && !hole.equals("read")) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
      return order;
    }

    @PatchMapping("/orders/{id}")
    Order change(@RequestHeader(required = false) String user, @PathVariable String id, @RequestBody NewOrder body) {
      Order order = rows.get(id);
      boolean own = signedIn(user).equals(order.ownerId());
      if (own || hole.startsWith("change")) rows.put(id, new Order(id, order.ownerId(), body.note(), order.paid()));
      if (!own && !hole.equals("change")) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
      return rows.get(id);
    }

    @GetMapping("/admin/orders")
    int count(@RequestHeader(required = false) String user) {
      if (user == null && hole.equals("anonymous")) return rows.size();
      if (!signedIn(user).equals("root") && !hole.equals("admin")) throw new ResponseStatusException(HttpStatus.FORBIDDEN);
      return rows.size();
    }
  }
}
