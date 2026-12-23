# An endpoint in Spring Boot

A complete feature: a reader's own reservations. The files are compiled and tested by this plugin's CI (Spring Boot 4.1, PostgreSQL),
with another reader, invalid input, paging and parallel requests.

## Controller

```java file=spring-postgres/src/main/java/com/example/library/lending/internal/ReservationController.java
package com.example.library.lending.internal;

import com.example.library.lending.Reservation;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.PositiveOrZero;
import java.net.URI;
import java.security.Principal;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** The signed-in reader's own reservations. The reader comes from the session, never from the request. */
@RestController
@RequestMapping("/api/reservations")
class ReservationController {

  record NewReservation(@NotNull @Positive Long bookId) {}

  /** {@code next} is the {@code after} of the next page, or null at the end. */
  record ReservationPage(List<Reservation> items, Long next) {}

  private final ReservationService reservations;

  ReservationController(ReservationService reservations) {
    this.reservations = reservations;
  }

  @GetMapping
  ReservationPage listReservations(Principal reader, @RequestParam(defaultValue = "0") @PositiveOrZero long after, @RequestParam(defaultValue = "20") @Min(1) @Max(100) int limit) {
    List<Reservation> found = reservations.of(reader.getName(), after, limit + 1);
    if (found.size() <= limit) return new ReservationPage(found, null);
    return new ReservationPage(found.subList(0, limit), found.get(limit - 1).id());
  }

  @GetMapping("/{id}")
  Reservation getReservation(Principal reader, @PathVariable long id) {
    return reservations.get(reader.getName(), id);
  }

  @PostMapping
  @ResponseStatus(HttpStatus.CREATED) // for the OpenAPI document, which otherwise says 200
  ResponseEntity<Reservation> createReservation(Principal reader, @Valid @RequestBody NewReservation request) {
    Reservation reservation = reservations.reserve(reader.getName(), request.bookId());
    return ResponseEntity.created(URI.create("/api/reservations/" + reservation.id())).body(reservation);
  }

  @DeleteMapping("/{id}")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  void cancelReservation(Principal reader, @PathVariable long id) {
    reservations.cancel(reader.getName(), id);
  }

  /** The same answer for a reservation that does not exist and for another reader's. */
  @ExceptionHandler(ReservationService.NotFound.class)
  ProblemDetail notFound() {
    return problem(HttpStatus.NOT_FOUND, "reservation-not-found", "Reservation not found");
  }

  @ExceptionHandler(ReservationService.AlreadyReserved.class)
  ProblemDetail alreadyReserved() {
    return problem(HttpStatus.CONFLICT, "already-reserved", "You have already reserved this book");
  }

  private static ProblemDetail problem(HttpStatus status, String type, String title) {
    ProblemDetail problem = ProblemDetail.forStatus(status);
    problem.setType(URI.create("urn:problem:" + type));
    problem.setTitle(title);
    return problem;
  }
}
```

- **Unique method names.** springdoc makes the operation id from them. Two controllers with a `get` become `get` and `get_1`, the numbers
  move when a controller is added, and generated clients rename their methods.
- **`@ResponseStatus(CREATED)` next to `ResponseEntity.created`:** without it the OpenAPI document says 200.
- **`subList` and `limit + 1`:** one row more than asked tells whether there is a next page, without a `count`.

## Service

```java file=spring-postgres/src/main/java/com/example/library/lending/internal/ReservationService.java
package com.example.library.lending.internal;

import com.example.library.catalog.CatalogService;
import com.example.library.lending.Reservation;
import java.util.List;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
class ReservationService {

  static class NotFound extends RuntimeException {}

  static class AlreadyReserved extends RuntimeException {}

  private final ReservationRepository reservations;
  private final CatalogService catalog;

  ReservationService(ReservationRepository reservations, CatalogService catalog) {
    this.reservations = reservations;
    this.catalog = catalog;
  }

  @Transactional(readOnly = true)
  public List<Reservation> of(String reader, long after, int limit) {
    return reservations.find(reader, after, limit);
  }

  @Transactional(readOnly = true)
  public Reservation get(String reader, long id) {
    return reservations.findOne(reader, id).orElseThrow(NotFound::new);
  }

  @Transactional
  public Reservation reserve(String reader, long bookId) {
    catalog.get(bookId); // throws when there is no such book
    return reservations.insert(reader, bookId).orElseThrow(AlreadyReserved::new);
  }

  @Transactional
  public void cancel(String reader, long id) {
    if (!reservations.delete(reader, id)) throw new NotFound();
  }
}
```

`catalog.get` is another module's public API. Its exception passes through this controller, so the catalog handles it in an advice:

```java file=spring-postgres/src/main/java/com/example/library/catalog/internal/CatalogErrors.java
package com.example.library.catalog.internal;

import com.example.library.catalog.BookNotFound;
import java.net.URI;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

/** For every controller: other modules call the catalog too, and its exceptions pass through theirs. */
@RestControllerAdvice
class CatalogErrors {

  @ExceptionHandler(BookNotFound.class)
  ProblemDetail notFound(BookNotFound e) {
    ProblemDetail problem = ProblemDetail.forStatus(HttpStatus.NOT_FOUND);
    problem.setType(URI.create("urn:problem:book-not-found"));
    problem.setTitle("Book not found");
    return problem;
  }
}
```

## Repository

```java file=spring-postgres/src/main/java/com/example/library/lending/internal/ReservationRepository.java
package com.example.library.lending.internal;

import com.example.library.lending.Reservation;
import java.util.List;
import java.util.Optional;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** Every query names the reader: there is no method that finds a reservation by its id alone. */
@Repository
class ReservationRepository {

  private final JdbcClient jdbc;

  ReservationRepository(JdbcClient jdbc) {
    this.jdbc = jdbc;
  }

  List<Reservation> find(String reader, long after, int limit) {
    return jdbc.sql("SELECT id, book_id, created_at FROM lending_reservation WHERE reader = :reader AND id > :after ORDER BY id LIMIT :limit")
        .param("reader", reader).param("after", after).param("limit", limit)
        .query(Reservation.class).list();
  }

  Optional<Reservation> findOne(String reader, long id) {
    return jdbc.sql("SELECT id, book_id, created_at FROM lending_reservation WHERE reader = :reader AND id = :id")
        .param("reader", reader).param("id", id)
        .query(Reservation.class).optional();
  }

  /** Empty when the reader has reserved this book already, also when two requests arrive at the same moment. */
  Optional<Reservation> insert(String reader, long bookId) {
    return jdbc.sql("INSERT INTO lending_reservation (reader, book_id) VALUES (:reader, :book) ON CONFLICT (reader, book_id) DO NOTHING RETURNING id, book_id, created_at")
        .param("reader", reader).param("book", bookId)
        .query(Reservation.class).optional();
  }

  boolean delete(String reader, long id) {
    return jdbc.sql("DELETE FROM lending_reservation WHERE reader = :reader AND id = :id").param("reader", reader).param("id", id).update() == 1;
  }
}
```

```sql file=spring-postgres/src/main/resources/db/migration/V4__reservations.sql
-- The lending module's reservations. book_id is the id of a catalog book; no foreign key across modules.
CREATE TABLE lending_reservation (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  reader text NOT NULL,
  book_id bigint NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (reader, book_id)
);
CREATE INDEX lending_reservation_reader_id_idx ON lending_reservation (reader, id);
```

With JPA the same rule holds: `findByReaderAndId`, never `findById` followed by a check that somebody can forget.

## Field errors

Spring's own answer to an invalid body does not name the fields. One advice for the whole application adds them:

```java file=spring-postgres/src/main/java/com/example/library/web/ApiErrors.java
package com.example.library.web;

import java.net.URI;
import java.util.TreeMap;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.context.request.WebRequest;
import org.springframework.web.servlet.mvc.method.annotation.ResponseEntityExceptionHandler;

/** ProblemDetails for every controller. An invalid body names each field with a code: {@code "errors": {"bookId": "NotNull"}}. */
@RestControllerAdvice
class ApiErrors extends ResponseEntityExceptionHandler {

  @Override
  protected ResponseEntity<Object> handleMethodArgumentNotValid(
      MethodArgumentNotValidException e, HttpHeaders headers, HttpStatusCode status, WebRequest request) {
    var errors = new TreeMap<String, String>();
    e.getBindingResult().getFieldErrors().forEach(error -> errors.merge(error.getField(), String.valueOf(error.getCode()), (a, b) -> a.compareTo(b) <= 0 ? a : b));
    ProblemDetail problem = e.getBody();
    problem.setType(URI.create("urn:problem:invalid"));
    problem.setProperty("errors", errors);
    return handleExceptionInternal(e, problem, headers, status, request);
  }
}
```

It replaces the handler that `spring.mvc.problemdetails.enabled` registers. The browser turns the codes into texts
(`stack-web`'s `feature` skill).

## The OpenAPI document

`org.springdoc:springdoc-openapi-starter-webmvc-api` in test scope: a test writes the file, and the running service publishes nothing.
Take the springdoc line that matches your Spring Boot line, published at least 14 days ago.

```java file=spring-postgres/src/test/java/com/example/library/OpenApiDocumentTests.java
package com.example.library;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.MockMvc;

/** Writes the OpenAPI document of the running API, so the committed copy is always the real one. */
@SpringBootTest(properties = {
  "springdoc.default-produces-media-type=application/json",
  "springdoc.writer-with-default-pretty-printer=true",
  "springdoc.writer-with-order-by-keys=true"
})
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class OpenApiDocumentTests {

  @Autowired MockMvc mvc;

  @Test
  void writesTheCommittedDocument() throws Exception {
    String document = mvc.perform(get("/v3/api-docs").with(user("synthetic"))).andReturn().getResponse().getContentAsString();
    assertThat(document).contains("\"/api/reservations/{id}\"").doesNotContain("_1\"", "*/*");
    Files.writeString(Path.of("openapi.json"), document.replace("\r\n", "\n") + "\n");
  }
}
```

## Tests

`ReservationApiTests` in `fixtures/spring-postgres` of the marketplace repository has them all. The parts that are easy to forget:

- `with(user("bob"))` against `ada`'s id for every method, `DELETE` too. Both answers, foreign and unknown, are the same 404.
- `with(csrf())` for changes, or the test proves only that CSRF protection works.
- Following `next` to the end: every row once, and `next` is null on the last page.
- Ten parallel `POST`s: one 201, nine 409, one row.
