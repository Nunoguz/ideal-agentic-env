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
