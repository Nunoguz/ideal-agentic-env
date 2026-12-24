package com.example.library.jobs;

/** Another try cannot help, for example because the record is gone. */
public class PermanentJobException extends RuntimeException {

  public PermanentJobException(String message) {
    super(message);
  }
}
