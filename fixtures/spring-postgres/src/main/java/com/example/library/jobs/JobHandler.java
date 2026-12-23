package com.example.library.jobs;

/** A bean for one kind of job. It runs at least once, so a second run must do no harm. */
public interface JobHandler {

  String kind();

  /** Is interrupted when it takes too long. Throw {@link PermanentJobException} when another try cannot help. */
  void run(Job job) throws Exception;
}
