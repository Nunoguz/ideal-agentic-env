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
