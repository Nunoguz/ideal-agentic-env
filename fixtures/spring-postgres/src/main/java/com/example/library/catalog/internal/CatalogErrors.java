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
