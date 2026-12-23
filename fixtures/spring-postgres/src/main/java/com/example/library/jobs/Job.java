package com.example.library.jobs;

import java.util.UUID;

/** The payload is JSON with ids. The id stays the same in every attempt. */
public record Job(UUID id, String kind, String payload, int attempts) {}
