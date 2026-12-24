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
