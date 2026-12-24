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
