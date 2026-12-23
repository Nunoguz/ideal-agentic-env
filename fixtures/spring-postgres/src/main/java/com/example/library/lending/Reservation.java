package com.example.library.lending;

import java.time.Instant;

/** A reader's place in the queue for a book. */
public record Reservation(long id, long bookId, Instant createdAt) {}
